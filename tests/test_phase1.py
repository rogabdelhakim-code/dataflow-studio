import unittest
import os
import shutil
import pandas as pd
from backend.app.config import settings
from backend.app.database.meta_db import (
    init_metadata_db, save_connection, get_connection, list_connections,
    set_app_setting, get_app_setting
)
from backend.app.database.demo_db import init_demo_environment
from backend.app.security import encrypt_secret, decrypt_secret, mask_secret
from backend.app.connectors.registry import get_connector
from backend.app.services.schema_svc import inspect_connection_schema, profile_table_data
from backend.app.services.data_svc import fetch_table_page, analyze_sql_safety, execute_custom_sql
from backend.app.etl_engine.executor import ETLExecutor
from backend.app.services.ai_svc import get_ai_status

class TestDataFlowPhase1(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_metadata_db()
        init_demo_environment()

    def test_01_secret_encryption(self):
        raw = "my-secret-password-12345"
        encrypted = encrypt_secret(raw)
        self.assertNotEqual(raw, encrypted)
        decrypted = decrypt_secret(encrypted)
        self.assertEqual(raw, decrypted)
        masked = mask_secret(raw)
        self.assertTrue(masked.startswith("my••••••••"))

    def test_02_metadata_connections(self):
        conns = list_connections()
        self.assertGreaterEqual(len(conns), 4)
        conn_names = [c.name for c in conns]
        self.assertIn("Demo SQLite Database", conn_names)
        self.assertIn("Marketing Leads (CSV)", conn_names)

    def test_03_sqlite_connector_diagnostics(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        cfg = get_connection(sqlite_conn.id)
        connector = get_connector(cfg)
        diag = connector.test_connection()
        self.assertTrue(diag.success)
        self.assertGreaterEqual(len(diag.checks), 3)

    def test_04_schema_inspection(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        tree = inspect_connection_schema(sqlite_conn.id)
        self.assertIn("main", tree.schemas)
        tables = [t.name for t in tree.schemas["main"]]
        self.assertIn("customers", tables)
        self.assertIn("products", tables)
        self.assertIn("orders", tables)

    def test_05_data_browsing_and_pagination(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        page = fetch_table_page(sqlite_conn.id, "customers", page=1, page_size=10)
        self.assertEqual(len(page.rows), 10)
        self.assertEqual(page.total_rows, 100)
        self.assertIn("email", page.columns)

    def test_06_table_profiler(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        profile = profile_table_data(sqlite_conn.id, "customers")
        self.assertEqual(profile.total_rows, 100)
        self.assertGreaterEqual(profile.quality_score, 80.0)
        email_prof = next(p for p in profile.column_profiles if p.column_name == "email")
        self.assertEqual(email_prof.null_count, 0)
        self.assertEqual(email_prof.unique_count, 100)

    def test_07_file_connectors(self):
        csv_conn = next(c for c in list_connections() if c.connector_type == "csv")
        cfg = get_connection(csv_conn.id)
        connector = get_connector(cfg)
        diag = connector.test_connection()
        self.assertTrue(diag.success)
        schema = connector.inspect_schema()
        self.assertTrue(len(schema.schemas["default"]) > 0)

    def test_08_sql_safety_guard(self):
        safe_sql = "SELECT * FROM customers WHERE status = 'ACTIVE'"
        safe_analysis = analyze_sql_safety(safe_sql)
        self.assertFalse(safe_analysis["isDestructive"])

        destructive_sql = "DROP TABLE customers;"
        dest_analysis = analyze_sql_safety(destructive_sql)
        self.assertTrue(dest_analysis["isDestructive"])
        self.assertIn("DROP", dest_analysis["destructiveOperations"])

    def test_09_etl_preview_and_dryrun(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        transforms = [
            {"name": "Filter Active", "type": "filter_rows", "params": {"column": "status", "operator": "==", "value": "ACTIVE"}},
            {"name": "Rename ID", "type": "rename_columns", "params": {"mapping": {"customer_id": "client_id"}}}
        ]
        preview = ETLExecutor.preview_pipeline(sqlite_conn.id, "customers", transforms, sample_size=15)
        self.assertEqual(len(preview["stepPreviews"]), 3)

        dry_run = ETLExecutor.dry_run_pipeline(sqlite_conn.id, "customers", transforms)
        self.assertEqual(dry_run["mode"], "DRY_RUN")
        self.assertGreater(dry_run["expectedOutputRows"], 0)

    def test_10_etl_pipeline_execution(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")
        transforms = [
            {"name": "Filter Active", "type": "filter_rows", "params": {"column": "status", "operator": "==", "value": "ACTIVE"}},
            {"name": "Rename ID", "type": "rename_columns", "params": {"mapping": {"customer_id": "client_id"}}}
        ]
        res = ETLExecutor.execute_pipeline(
            source_conn_id=sqlite_conn.id,
            source_table="customers",
            target_conn_id=sqlite_conn.id,
            target_table="test_output_customers",
            transforms=transforms,
            mode="replace"
        )
        self.assertEqual(res["status"], "COMPLETED")
        self.assertGreater(res["rowsWritten"], 0)

    def test_11_ai_status_privacy(self):
        st = get_ai_status()
        self.assertEqual(st["provider"], "OpenRouter")
        self.assertIsNotNone(st["selectedModel"])

if __name__ == "__main__":
    unittest.main()
