from contextlib import closing
import os
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor

from backend.app.database.meta_db import init_metadata_db, save_connection, delete_connection
from backend.app.models.connection import ConnectionConfig
from backend.app.etl_engine.executor import ETLExecutor
from backend.app.etl_engine.pipeline_dag import PipelineDAGValidator


class TestMultiDBAndDAGPipelines(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_metadata_db()
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_a_path = os.path.join(cls.tmp_dir.name, "source_a.db")
        cls.db_b_path = os.path.join(cls.tmp_dir.name, "target_b.db")

        # Populate DB A with students (5 rows) and scores (5 rows) + big_table (4500 rows)
        with closing(sqlite3.connect(cls.db_a_path)) as conn:
            with conn:
                conn.execute("CREATE TABLE students (student_id INTEGER, name TEXT)")
                conn.executemany(
                    "INSERT INTO students (student_id, name) VALUES (?, ?)",
                    [(1, "Alice"), (2, "Bob"), (3, "Charlie"), (4, "Diana"), (5, "Eve")],
                )
                conn.execute("CREATE TABLE scores (student_id INTEGER, mark_20 REAL)")
                conn.executemany(
                    "INSERT INTO scores (student_id, mark_20) VALUES (?, ?)",
                    [(1, 16.0), (2, 12.5), (3, 18.0), (4, 14.0), (5, 9.5)],
                )
                conn.execute("CREATE TABLE big_table (id INTEGER, grp TEXT)")
                conn.executemany(
                    "INSERT INTO big_table (id, grp) VALUES (?, ?)",
                    [(i, f"g{i % 3}") for i in range(4500)],
                )

        # Empty target DB B
        with closing(sqlite3.connect(cls.db_b_path)) as conn:
            with conn:
                pass

        cls.conn_a_id = "test-multi-db-a"
        cls.conn_b_id = "test-multi-db-b"
        save_connection(ConnectionConfig(
            id=cls.conn_a_id,
            name="Test Multi A",
            environment="test",
            connector_type="sqlite",
            file_path=cls.db_a_path,
        ))
        save_connection(ConnectionConfig(
            id=cls.conn_b_id,
            name="Test Multi B",
            environment="test",
            connector_type="sqlite",
            file_path=cls.db_b_path,
        ))

    @classmethod
    def tearDownClass(cls):
        delete_connection(cls.conn_a_id)
        delete_connection(cls.conn_b_id)
        cls.tmp_dir.cleanup()

    def test_01_multichunk_replace_preserves_all_rows(self):
        """Ensure replace mode across >2000-row chunks keeps all 4500 rows, not just final chunk."""
        res = ETLExecutor.execute_pipeline(
            source_conn_id=self.conn_a_id,
            source_table="big_table",
            target_conn_id=self.conn_b_id,
            target_table="big_table_copy",
            transforms=[],
            mode="replace",
        )
        self.assertEqual(res["rowsRead"], 4500)
        self.assertEqual(res["rowsWritten"], 4500)
        with closing(sqlite3.connect(self.db_b_path)) as conn:
            count = conn.execute("SELECT COUNT(*) FROM big_table_copy").fetchone()[0]
        self.assertEqual(count, 4500)

    def test_02_multi_source_join_and_multi_target_fanout(self):
        """2 Sources -> Join -> Calculate (/20 -> /100) -> 2 Targets in different DBs."""
        nodes = [
            {
                "id": "src-students",
                "type": "custom",
                "position": {"x": 50, "y": 50},
                "data": {"category": "source", "label": "Students", "connectionId": self.conn_a_id, "table": "students"},
            },
            {
                "id": "src-scores",
                "type": "custom",
                "position": {"x": 50, "y": 250},
                "data": {"category": "source", "label": "Scores", "connectionId": self.conn_a_id, "table": "scores"},
            },
            {
                "id": "tr-join",
                "type": "custom",
                "position": {"x": 350, "y": 150},
                "data": {
                    "category": "transform",
                    "label": "Join Student Scores",
                    "transformType": "join",
                    "params": {"left_on": "student_id", "right_on": "student_id", "how": "inner"},
                },
            },
            {
                "id": "tr-scale",
                "type": "custom",
                "position": {"x": 650, "y": 150},
                "data": {
                    "category": "transform",
                    "label": "Scale to 100",
                    "transformType": "calculate_column",
                    "params": {"target_column": "mark_100", "formula": "col('mark_20') * 5"},
                },
            },
            {
                "id": "tgt-a",
                "type": "custom",
                "position": {"x": 950, "y": 50},
                "data": {"category": "target", "label": "Target DB A", "connectionId": self.conn_a_id, "table": "student_report_a", "mode": "replace"},
            },
            {
                "id": "tgt-b",
                "type": "custom",
                "position": {"x": 950, "y": 250},
                "data": {"category": "target", "label": "Target DB B", "connectionId": self.conn_b_id, "table": "student_report_b", "mode": "replace"},
            },
        ]
        edges = [
            {"id": "e1", "source": "src-students", "target": "tr-join"},
            {"id": "e2", "source": "src-scores", "target": "tr-join"},
            {"id": "e3", "source": "tr-join", "target": "tr-scale"},
            {"id": "e4", "source": "tr-scale", "target": "tgt-a"},
            {"id": "e5", "source": "tr-scale", "target": "tgt-b"},
        ]

        val = PipelineDAGValidator.validate(nodes, edges)
        self.assertTrue(val["isValid"], val)

        dry = ETLExecutor.dry_run_graph(nodes, edges)
        self.assertEqual(dry["sourceRowsDetected"], 10)
        self.assertEqual(len(dry["targetPreviews"]), 2)
        self.assertEqual(dry["expectedOutputRows"], 10)  # 5 rows * 2 targets

        preview_join = ETLExecutor.preview_single_node("tr-join", nodes, edges, sample_size=10)
        self.assertIn("mark_20", preview_join["afterColumns"])
        self.assertEqual(preview_join["rowsOut"], 5)

        exec_res = ETLExecutor.execute_graph(nodes, edges, pipeline_name="Join Fanout Test")
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(len(exec_res["targetsExecuted"]), 2)
        self.assertEqual(exec_res["rowsWritten"], 10)

        with closing(sqlite3.connect(self.db_a_path)) as conn:
            rows_a = conn.execute("SELECT name, mark_100 FROM student_report_a ORDER BY student_id").fetchall()
        with closing(sqlite3.connect(self.db_b_path)) as conn:
            rows_b = conn.execute("SELECT name, mark_100 FROM student_report_b ORDER BY student_id").fetchall()

        self.assertEqual(len(rows_a), 5)
        self.assertEqual(rows_a[0], ("Alice", 80.0))
        self.assertEqual(rows_a, rows_b)

    def test_03_concurrent_multi_pipeline_execution_no_locks(self):
        """Run 4 concurrent pipelines targeting the same SQLite DB + metadata DB simultaneously."""
        def _run_worker(idx: int):
            return ETLExecutor.execute_pipeline(
                source_conn_id=self.conn_a_id,
                source_table="students",
                target_conn_id=self.conn_b_id,
                target_table=f"concurrent_out_{idx % 2}",
                transforms=[],
                mode="replace",
            )

        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(_run_worker, range(4)))

        for r in results:
            self.assertEqual(r["status"], "COMPLETED")
            self.assertEqual(r["rowsWritten"], 5)


if __name__ == "__main__":
    unittest.main()
