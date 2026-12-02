import unittest
import pandas as pd
from backend.app.database.meta_db import init_metadata_db, list_connections, get_connection
from backend.app.database.demo_db import init_demo_environment
from backend.app.etl_engine.transforms import TransformationRegistry
from backend.app.etl_engine.pipeline_dag import PipelineDAGValidator
from backend.app.etl_engine.executor import ETLExecutor
from backend.app.services.mapping_svc import generate_automatic_mapping, calculate_name_similarity, evaluate_type_compatibility
from backend.app.services.migration_svc import MigrationPlanner, TYPE_CONVERSION_MATRIX
from backend.app.models.schema import ColumnMetadata
from backend.app.connectors.postgres_conn import PostgreSQLConnector
from backend.app.connectors.mysql_conn import MySQLConnector
from backend.app.connectors.mongo_conn import MongoDBConnector
from backend.app.models.connection import ConnectionConfig

class TestDataFlowPhase2(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_metadata_db()
        init_demo_environment()
        cls.conns = {c.connector_type: c for c in list_connections()}

    def test_01_advanced_transforms_join_and_aggregate(self):
        # Sample customers and orders
        customers_df = pd.DataFrame([
            {"cid": 1, "name": "Alice", "city": "Paris"},
            {"cid": 2, "name": "Bob", "city": "Lyon"},
            {"cid": 3, "name": "Charlie", "city": "Paris"}
        ])
        orders_df = pd.DataFrame([
            {"cid": 1, "order_id": 101, "amount": 250.0},
            {"cid": 1, "order_id": 102, "amount": 150.0},
            {"cid": 2, "order_id": 103, "amount": 300.0}
        ])

        # 1. Test Join
        join_spec = {
            "type": "join",
            "params": {"left_on": "cid", "right_on": "cid", "how": "inner"}
        }
        res_join = TransformationRegistry.execute(customers_df, join_spec, lookup_df=orders_df)
        self.assertEqual(len(res_join.df), 3)
        self.assertIn("amount", res_join.df.columns)

        # 2. Test Aggregate
        agg_spec = {
            "type": "aggregate",
            "params": {"group_by": ["city"], "aggregate_column": "amount", "function": "sum"}
        }
        res_agg = TransformationRegistry.execute(res_join.df, agg_spec)
        self.assertEqual(len(res_agg.df), 2)
        self.assertIn("amount_sum", res_agg.df.columns)

    def test_02_sql_and_python_transforms(self):
        df = pd.DataFrame([
            {"id": 1, "product": "Laptop", "price": 1200},
            {"id": 2, "product": "Mouse", "price": 40},
            {"id": 3, "product": "Monitor", "price": 300}
        ])

        # 1. Custom in-memory SQL
        sql_spec = {
            "type": "sql_transform",
            "params": {"query": "SELECT product, price * 1.2 as price_vat FROM input_table WHERE price > 50"}
        }
        res_sql = TransformationRegistry.execute(df, sql_spec)
        self.assertEqual(len(res_sql.df), 2)
        self.assertIn("price_vat", res_sql.df.columns)

        # 2. Custom Python Transform
        py_spec = {
            "type": "python_transform",
            "params": {"code": "df['product_upper'] = df['product'].str.upper()"}
        }
        res_py = TransformationRegistry.execute(df, py_spec)
        self.assertIn("product_upper", res_py.df.columns)
        self.assertEqual(res_py.df.iloc[0]["product_upper"], "LAPTOP")

    def test_03_single_node_preview(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        nodes = [
            {"id": "src", "type": "source", "data": {"category": "source", "connectionId": sqlite_conn.id, "table": "customers"}},
            {"id": "filt", "type": "transform", "data": {"category": "transform", "label": "Filter Paris", "transformType": "filter_rows", "params": {"column": "city", "operator": "==", "value": "Paris"}}},
            {"id": "tgt", "type": "target", "data": {"category": "target", "connectionId": sqlite_conn.id, "table": "out"}}
        ]
        edges = [
            {"source": "src", "target": "filt"},
            {"source": "filt", "target": "tgt"}
        ]
        preview = ETLExecutor.preview_single_node("filt", nodes, edges, sample_size=20)
        self.assertEqual(preview["nodeId"], "filt")
        self.assertIn("rowsIn", preview)
        self.assertIn("rowsOut", preview)
        self.assertIn("beforeSample", preview)
        self.assertIn("afterSample", preview)

    def test_04_pipeline_dag_validator(self):
        # 1. Valid DAG
        valid_nodes = [
            {"id": "1", "data": {"category": "source", "connectionId": "c1", "table": "t1"}},
            {"id": "2", "data": {"category": "transform", "transformType": "filter_rows"}},
            {"id": "3", "data": {"category": "target", "connectionId": "c2", "table": "t2"}}
        ]
        valid_edges = [{"source": "1", "target": "2"}, {"source": "2", "target": "3"}]
        res_valid = PipelineDAGValidator.validate(valid_nodes, valid_edges)
        self.assertTrue(res_valid["isValid"])
        self.assertEqual(res_valid["executionOrder"], ["1", "2", "3"])

        # 2. Cycle Detection
        cyclic_edges = [{"source": "1", "target": "2"}, {"source": "2", "target": "3"}, {"source": "3", "target": "1"}]
        res_cyclic = PipelineDAGValidator.validate(valid_nodes, cyclic_edges)
        self.assertFalse(res_cyclic["isValid"])
        self.assertTrue(any("Circular dependency" in e["message"] for e in res_cyclic["errors"]))

        # 3. Missing Source
        no_source_nodes = [{"id": "2", "data": {"category": "transform"}}, {"id": "3", "data": {"category": "target"}}]
        res_no_source = PipelineDAGValidator.validate(no_source_nodes, [])
        self.assertFalse(res_no_source["isValid"])
        self.assertTrue(any("missing a Source" in e["message"] for e in res_no_source["errors"]))

    def test_05_column_auto_mapping_engine(self):
        src_cols = [
            ColumnMetadata(name="customer_id", data_type="INTEGER", primary_key=True),
            ColumnMetadata(name="first_name", data_type="TEXT"),
            ColumnMetadata(name="email", data_type="TEXT"),
            ColumnMetadata(name="created_at", data_type="DATETIME")
        ]
        tgt_cols = [
            ColumnMetadata(name="client_id", data_type="INTEGER", primary_key=True),
            ColumnMetadata(name="prenom", data_type="VARCHAR(100)"),
            ColumnMetadata(name="email", data_type="VARCHAR(255)"),
            ColumnMetadata(name="creation_date", data_type="TIMESTAMP")
        ]

        proposals = generate_automatic_mapping(src_cols, tgt_cols)
        self.assertEqual(len(proposals), 4)

        id_map = next(p for p in proposals if p["sourceColumn"] == "customer_id")
        self.assertEqual(id_map["targetColumn"], "client_id")
        self.assertEqual(id_map["status"], "GREEN")
        self.assertGreaterEqual(id_map["confidence"], 90.0)

        date_map = next(p for p in proposals if p["sourceColumn"] == "created_at")
        self.assertEqual(date_map["status"], "YELLOW") # date conversion needed

    def test_06_database_migration_planner(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        csv_conn = next(c for c in list_connections() if c.connector_type == "csv")

        plan = MigrationPlanner.generate_plan(sqlite_conn.id, sqlite_conn.id)
        self.assertIn("tableDiffs", plan)
        self.assertIn("migrationSteps", plan)
        self.assertEqual(plan["safetyModel"], "STAGED_MIGRATION (Zero risk to production target schema)")
        self.assertGreater(plan["estimatedRows"], 0)

    def test_07_database_connectors_integration_check(self):
        # 1. PostgreSQL Driver Check & Diagnostic Handshake
        pg_conn = PostgreSQLConnector(ConnectionConfig(name="PG Test", connector_type="postgresql", host="127.0.0.1", port=5432))
        pg_diag = pg_conn.test_connection()
        self.assertIsNotNone(pg_diag)
        self.assertTrue(len(pg_diag.checks) >= 2)

        # 2. MySQL Driver Check & Diagnostic Handshake
        my_conn = MySQLConnector(ConnectionConfig(name="MySQL Test", connector_type="mysql", host="127.0.0.1", port=3306))
        my_diag = my_conn.test_connection()
        self.assertIsNotNone(my_diag)
        self.assertTrue(len(my_diag.checks) >= 2)

        # 3. MongoDB Driver Check & Diagnostic Handshake
        mo_conn = MongoDBConnector(ConnectionConfig(name="Mongo Test", connector_type="mongodb", host="127.0.0.1", port=27017))
        mo_diag = mo_conn.test_connection()
        self.assertIsNotNone(mo_diag)
        self.assertTrue(len(mo_diag.checks) >= 2)

        # 4. Dialect Type Conversion Matrix Check
        self.assertEqual(TYPE_CONVERSION_MATRIX[("mysql", "postgresql")]["int"], "INTEGER")
        self.assertEqual(TYPE_CONVERSION_MATRIX[("mysql", "postgresql")]["datetime"], "TIMESTAMP")
        self.assertEqual(TYPE_CONVERSION_MATRIX[("postgresql", "mysql")]["timestamp"], "DATETIME")

if __name__ == "__main__":
    unittest.main()
