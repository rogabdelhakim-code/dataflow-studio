import unittest
import os
import sqlite3
import pandas as pd
from backend.app.config import settings
from backend.app.database.meta_db import (
    init_metadata_db, save_connection, get_connection, list_connections
)
from backend.app.database.demo_db import init_demo_environment
from backend.app.connectors.registry import get_connector
from backend.app.etl_engine.executor import ETLExecutor
from backend.app.services.data_svc import fetch_table_page, execute_custom_sql

class TestRealETLEndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_metadata_db()
        init_demo_environment()
        cls.conns = {c.connector_type: c for c in list_connections()}

    def test_01_csv_to_target_pipeline(self):
        csv_conn = next(c for c in list_connections() if c.connector_type == "csv")
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")

        transforms = [
            {"name": "Filter High Score", "type": "filter_rows", "params": {"column": "score", "operator": ">", "value": 70}},
            {"name": "Rename Contact Name", "type": "rename_columns", "params": {"mapping": {"contact_name": "lead_contact", "company": "company_name"}}},
            {"name": "Deduplicate", "type": "deduplicate", "params": {"columns": ["email"], "keep": "first"}}
        ]

        # 1. Test Preview
        preview = ETLExecutor.preview_pipeline(csv_conn.id, "marketing_leads", transforms, sample_size=5)
        self.assertIn("stepPreviews", preview)
        self.assertEqual(len(preview["stepPreviews"]), 4) # Source + 3 transforms
        self.assertIn("lead_contact", preview["finalColumns"])

        # 2. Test Dry Run
        dry_run = ETLExecutor.dry_run_pipeline(csv_conn.id, "marketing_leads", transforms)
        self.assertEqual(dry_run["mode"], "DRY_RUN")
        self.assertGreater(dry_run["expectedOutputRows"], 0)

        # 3. Test Execute
        target_table = "etl_test_csv_leads"
        res = ETLExecutor.execute_pipeline(
            source_conn_id=csv_conn.id,
            source_table="marketing_leads",
            target_conn_id=sqlite_conn.id,
            target_table=target_table,
            transforms=transforms,
            mode="replace"
        )
        self.assertEqual(res["status"], "COMPLETED")
        self.assertGreater(res["rowsWritten"], 0)

        # 4. Verify actual target table data
        page = fetch_table_page(sqlite_conn.id, target_table, page=1, page_size=10)
        self.assertEqual(len(page.rows), res["rowsWritten"])
        self.assertIn("lead_contact", page.columns)
        self.assertIn("company_name", page.columns)

    def test_02_xlsx_to_target_pipeline(self):
        xlsx_conn = next(c for c in list_connections() if c.connector_type == "xlsx")
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")

        transforms = [
            {"name": "Filter In Stock", "type": "filter_rows", "params": {"column": "available_units", "operator": ">", "value": 20}},
            {"name": "Rename SKU", "type": "rename_columns", "params": {"mapping": {"sku": "product_code"}}}
        ]

        # 1. Test Preview
        preview = ETLExecutor.preview_pipeline(xlsx_conn.id, "Stock Levels", transforms, sample_size=5)
        self.assertIn("product_code", preview["finalColumns"])

        # 2. Test Dry Run
        dry_run = ETLExecutor.dry_run_pipeline(xlsx_conn.id, "Stock Levels", transforms)
        self.assertEqual(dry_run["mode"], "DRY_RUN")

        # 3. Test Execute
        target_table = "etl_test_xlsx_inventory"
        res = ETLExecutor.execute_pipeline(
            source_conn_id=xlsx_conn.id,
            source_table="Stock Levels",
            target_conn_id=sqlite_conn.id,
            target_table=target_table,
            transforms=transforms,
            mode="replace"
        )
        self.assertEqual(res["status"], "COMPLETED")
        self.assertGreater(res["rowsWritten"], 0)

        # 4. Verify actual data written
        page = fetch_table_page(sqlite_conn.id, target_table, page=1, page_size=10)
        self.assertIn("product_code", page.columns)

    def test_03_json_to_target_pipeline(self):
        json_conn = next(c for c in list_connections() if c.connector_type == "json")
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")

        transforms = [
            {"name": "Rename Event ID", "type": "rename_columns", "params": {"mapping": {"event_id": "audit_event_id"}}}
        ]

        # Execute
        target_table = "etl_test_json_events"
        res = ETLExecutor.execute_pipeline(
            source_conn_id=json_conn.id,
            source_table="partner_events",
            target_conn_id=sqlite_conn.id,
            target_table=target_table,
            transforms=transforms,
            mode="replace"
        )
        self.assertEqual(res["status"], "COMPLETED")
        self.assertGreater(res["rowsWritten"], 0)

        page = fetch_table_page(sqlite_conn.id, target_table, page=1, page_size=10)
        self.assertIn("audit_event_id", page.columns)

    def test_04_txt_to_target_pipeline(self):
        txt_conn = next(c for c in list_connections() if c.connector_type == "txt")
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")

        transforms = [
            {"name": "Filter 200 OK", "type": "filter_rows", "params": {"column": "status_code", "operator": "==", "value": 200}},
            {"name": "Rename", "type": "rename_columns", "params": {"mapping": {"ip_address": "client_ip"}}}
        ]

        target_table = "etl_test_txt_logs"
        res = ETLExecutor.execute_pipeline(
            source_conn_id=txt_conn.id,
            source_table="server_access",
            target_conn_id=sqlite_conn.id,
            target_table=target_table,
            transforms=transforms,
            mode="replace"
        )
        self.assertEqual(res["status"], "COMPLETED")
        self.assertGreater(res["rowsWritten"], 0)

        page = fetch_table_page(sqlite_conn.id, target_table, page=1, page_size=10)
        self.assertIn("client_ip", page.columns)

    def test_05_sql_studio_execution_and_safety(self):
        sqlite_conn = next(c for c in list_connections() if c.connector_type == "sqlite")

        # 1. Read query
        page = execute_custom_sql(sqlite_conn.id, "SELECT count(*) as total FROM customers")
        self.assertEqual(page.rows[0]["total"], 100)

        # 2. Destructive query executed safely on test table
        execute_custom_sql(sqlite_conn.id, "CREATE TABLE IF NOT EXISTS test_temp_drop (id INT)")
        execute_custom_sql(sqlite_conn.id, "DROP TABLE test_temp_drop")

if __name__ == "__main__":
    unittest.main()
