"""
Live Database Integration Tests for DataFlow Studio.
Tests actual live PostgreSQL, MySQL, and MongoDB instances.
Zero mocked connections - all tests run against real database engines.
"""
import unittest
import os
import time
import json
import uuid
from datetime import datetime, timezone
import pandas as pd
import pg8000.native
import pymysql
import pymongo

from backend.app.models.connection import ConnectionConfig
from backend.app.database.meta_db import (
    save_connection, get_connection, delete_connection,
    list_job_executions
)
from backend.app.connectors.registry import get_connector
from backend.app.connectors.postgres_conn import PostgreSQLConnector
from backend.app.connectors.mysql_conn import MySQLConnector
from backend.app.connectors.mongo_conn import MongoDBConnector
from backend.app.etl_engine.executor import ETLExecutor
from backend.app.services.mapping_svc import generate_automatic_mapping, calculate_name_similarity
from backend.app.services.migration_svc import MigrationPlanner

class TestLiveDatabaseIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Database connection configurations for live services
        # PostgreSQL on localhost:5432
        cls.pg_cfg = ConnectionConfig(
            id="live-pg-test",
            name="Live PostgreSQL Test DB",
            environment="test",
            connector_type="postgresql",
            host="localhost",
            port=5432,
            database="boutique",
            username="postgres",
            password=os.getenv("DATAFLOW_TEST_PG_PASSWORD", "")
        )
        save_connection(cls.pg_cfg)

        # MySQL on localhost:3307
        cls.my_cfg = ConnectionConfig(
            id="live-mysql-test",
            name="Live MySQL Test DB",
            environment="test",
            connector_type="mysql",
            host="localhost",
            port=3307,
            database="dataflow_mysql_test",
            username="root",
            password=os.getenv("DATAFLOW_TEST_MYSQL_PASSWORD", "")
        )
        save_connection(cls.my_cfg)

        # MongoDB on localhost:27017
        cls.mg_cfg = ConnectionConfig(
            id="live-mongo-test",
            name="Live MongoDB Test DB",
            environment="test",
            connector_type="mongodb",
            host="localhost",
            port=27017,
            database="dataflow_mongo_test",
            username="",
            password=""
        )
        save_connection(cls.mg_cfg)

        cls.pg_conn = get_connector(cls.pg_cfg)
        cls.my_conn = get_connector(cls.my_cfg)
        cls.mg_conn = get_connector(cls.mg_cfg)

    # ---------------------------------------------------------
    # 1. REAL POSTGRESQL -> POSTGRESQL TEST
    # ---------------------------------------------------------
    def test_01_postgresql_to_postgresql(self):
        print("\n--- Running Test 01: PostgreSQL -> PostgreSQL ---")
        # 1. Direct DDL setup on source
        raw_pg = self.pg_conn._get_connection()
        try:
            raw_pg.run('DROP TABLE IF EXISTS "public"."test_pg_src_cust"')
            raw_pg.run('DROP TABLE IF EXISTS "public"."test_pg_tgt_cust"')
            raw_pg.run("""
                CREATE TABLE "public"."test_pg_src_cust" (
                    cust_id INT PRIMARY KEY,
                    full_name VARCHAR(100) NOT NULL,
                    city VARCHAR(50),
                    balance NUMERIC(10, 2),
                    status VARCHAR(20),
                    joined_at TIMESTAMP
                )
            """)
            # Seed 200 rows with some null cities and varying statuses
            for i in range(1, 201):
                city_val = f"City_{i % 5}" if i % 10 != 0 else None
                status_val = "ACTIVE" if i % 2 == 0 else "INACTIVE"
                raw_pg.run("""
                    INSERT INTO "public"."test_pg_src_cust" 
                    (cust_id, full_name, city, balance, status, joined_at)
                    VALUES (:p0, :p1, :p2, :p3, :p4, :p5)
                """, p0=i, p1=f"Customer {i}", p2=city_val, p3=round(10.5 * i, 2),
                     p4=status_val, p5="2026-01-15 10:30:00")
        finally:
            raw_pg.close()

        # 2. Verify Schema Discovery & Table Browsing
        schema = self.pg_conn.inspect_schema()
        self.assertIn("test_pg_src_cust", [t.name for t in schema.schemas.get("public", [])])
        meta = self.pg_conn.get_table_metadata("test_pg_src_cust")
        self.assertEqual(meta.row_count, 200)
        self.assertIn("cust_id", [c.name for c in meta.columns])

        # 3. Dry Run ETL: Filter status == 'ACTIVE' and Uppercase City
        transforms = [
            {"type": "filter_rows", "params": {"column": "status", "operator": "equals", "value": "ACTIVE"}},
            {"type": "trim_whitespace", "params": {"columns": ["full_name"]}}
        ]
        dry_res = ETLExecutor.dry_run_pipeline("live-pg-test", "test_pg_src_cust", transforms)
        self.assertEqual(dry_res["mode"], "DRY_RUN")
        self.assertEqual(dry_res["sourceRowsDetected"], 200)
        self.assertEqual(dry_res["expectedOutputRows"], 100)

        # 4. Execute ETL with Staging enabled
        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="live-pg-test",
            source_table="test_pg_src_cust",
            target_conn_id="live-pg-test",
            target_table="test_pg_tgt_cust",
            transforms=transforms,
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 200)
        self.assertEqual(exec_res["rowsWritten"], 100)

        # 5. Independent Target Verification with Native Driver
        verify_pg = self.pg_conn._get_connection()
        try:
            cnt = verify_pg.run('SELECT COUNT(*) FROM "public"."test_pg_tgt_cust"')[0][0]
            self.assertEqual(cnt, 100)
            # Verify that only ACTIVE rows were copied
            statuses = verify_pg.run('SELECT DISTINCT status FROM "public"."test_pg_tgt_cust"')
            self.assertEqual(statuses, [["ACTIVE"]])
        finally:
            verify_pg.close()

    # ---------------------------------------------------------
    # 2. REAL MYSQL -> MYSQL TEST
    # ---------------------------------------------------------
    def test_02_mysql_to_mysql(self):
        print("\n--- Running Test 02: MySQL -> MySQL ---")
        # 1. Native MySQL Setup
        my_raw = self.my_conn._get_connection()
        try:
            with my_raw.cursor() as cur:
                cur.execute("DROP TABLE IF EXISTS `test_my_src_products`")
                cur.execute("DROP TABLE IF EXISTS `test_my_tgt_products`")
                cur.execute("""
                    CREATE TABLE `test_my_src_products` (
                        sku INT PRIMARY KEY,
                        product_name VARCHAR(120),
                        category VARCHAR(50),
                        price DECIMAL(10, 2),
                        stock INT
                    )
                """)
                for i in range(1, 151):
                    cur.execute("""
                        INSERT INTO `test_my_src_products` (sku, product_name, category, price, stock)
                        VALUES (%s, %s, %s, %s, %s)
                    """, (i, f"Product {i} ", "Electronics" if i % 2 == 0 else "Apparel", round(5.0 * i, 2), i * 10))
            my_raw.commit()
        finally:
            my_raw.close()

        # 2. Schema Discovery
        tables = self.my_conn.get_tables()
        self.assertIn("test_my_src_products", tables)
        meta = self.my_conn.get_table_metadata("test_my_src_products")
        self.assertEqual(meta.row_count, 150)

        # 3. ETL: Filter category == 'Electronics', Trim product_name
        transforms = [
            {"type": "filter_rows", "params": {"column": "category", "operator": "equals", "value": "Electronics"}},
            {"type": "trim_whitespace", "params": {"columns": ["product_name"]}}
        ]
        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="live-mysql-test",
            source_table="test_my_src_products",
            target_conn_id="live-mysql-test",
            target_table="test_my_tgt_products",
            transforms=transforms,
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 150)
        self.assertEqual(exec_res["rowsWritten"], 75)

        # 4. Independent MySQL Verification
        my_verify = self.my_conn._get_connection()
        try:
            with my_verify.cursor() as cur:
                cur.execute("SELECT COUNT(*) as cnt FROM `test_my_tgt_products`")
                cnt = cur.fetchone()["cnt"]
                self.assertEqual(cnt, 75)
        finally:
            my_verify.close()

    # ---------------------------------------------------------
    # 3. REAL CROSS-DATABASE: MYSQL -> POSTGRESQL
    # ---------------------------------------------------------
    def test_03_cross_database_mysql_to_postgresql(self):
        print("\n--- Running Test 03: MySQL -> PostgreSQL ---")
        # 1. Setup MySQL source orders table
        my_raw = self.my_conn._get_connection()
        try:
            with my_raw.cursor() as cur:
                cur.execute("DROP TABLE IF EXISTS `test_my_orders`")
                cur.execute("""
                    CREATE TABLE `test_my_orders` (
                        order_id INT PRIMARY KEY,
                        customer_id INT,
                        total_amount DECIMAL(12, 2),
                        order_date DATETIME,
                        notes TEXT,
                        status VARCHAR(20)
                    )
                """)
                for i in range(1, 301):
                    notes_val = f"Special delivery note {i}" if i % 4 != 0 else None
                    cur.execute("""
                        INSERT INTO `test_my_orders` (order_id, customer_id, total_amount, order_date, notes, status)
                        VALUES (%s, %s, %s, %s, %s, %s)
                    """, (i, 100 + (i % 20), round(25.75 * i, 2), "2026-03-20 14:15:00", notes_val, "PAID"))
            my_raw.commit()
        finally:
            my_raw.close()

        # Clean target in Postgres
        pg_raw = self.pg_conn._get_connection()
        try:
            pg_raw.run('DROP TABLE IF EXISTS "public"."test_pg_orders_from_mysql"')
        finally:
            pg_raw.close()

        # 2. Execute Cross-Database ETL: MySQL -> PostgreSQL
        # Transforms: calculate 10% tax column
        transforms = [
            {"type": "calculate_column", "params": {"target_column": "tax_amount", "formula": "col('total_amount') * 0.10"}}
        ]
        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="live-mysql-test",
            source_table="test_my_orders",
            target_conn_id="live-pg-test",
            target_table="test_pg_orders_from_mysql",
            transforms=transforms,
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 300)
        self.assertEqual(exec_res["rowsWritten"], 300)

        # 3. Independent Verification in PostgreSQL
        pg_verify = self.pg_conn._get_connection()
        try:
            cnt = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_orders_from_mysql"')[0][0]
            self.assertEqual(cnt, 300)
            null_notes_cnt = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_orders_from_mysql" WHERE notes IS NULL')[0][0]
            self.assertEqual(null_notes_cnt, 75)
            # Verify numeric tax calculation
            sample = pg_verify.run('SELECT total_amount, tax_amount FROM "public"."test_pg_orders_from_mysql" WHERE order_id = 1')[0]
            self.assertAlmostEqual(float(sample[0]) * 0.10, float(sample[1]), places=2)
        finally:
            pg_verify.close()

    # ---------------------------------------------------------
    # 4. REAL REVERSE CROSS-DATABASE: POSTGRESQL -> MYSQL
    # ---------------------------------------------------------
    def test_04_reverse_cross_database_postgresql_to_mysql(self):
        print("\n--- Running Test 04: PostgreSQL -> MySQL (Reverse) ---")
        # 1. Setup Postgres inventory table
        pg_raw = self.pg_conn._get_connection()
        try:
            pg_raw.run('DROP TABLE IF EXISTS "public"."test_pg_inventory"')
            pg_raw.run("""
                CREATE TABLE "public"."test_pg_inventory" (
                    item_id INT PRIMARY KEY,
                    item_code VARCHAR(30),
                    quantity INT,
                    last_restocked TIMESTAMP
                )
            """)
            for i in range(1, 101):
                pg_raw.run("""
                    INSERT INTO "public"."test_pg_inventory" (item_id, item_code, quantity, last_restocked)
                    VALUES (:p0, :p1, :p2, :p3)
                """, p0=i, p1=f"CODE-{i:04d}", p2=i * 5, p3="2026-05-10 09:00:00")
        finally:
            pg_raw.close()

        # Clean target in MySQL
        my_raw = self.my_conn._get_connection()
        try:
            with my_raw.cursor() as cur:
                cur.execute("DROP TABLE IF EXISTS `test_my_inventory_from_pg`")
            my_raw.commit()
        finally:
            my_raw.close()

        # 2. Execute Reverse Migration
        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="live-pg-test",
            source_table="test_pg_inventory",
            target_conn_id="live-mysql-test",
            target_table="test_my_inventory_from_pg",
            transforms=[],
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 100)
        self.assertEqual(exec_res["rowsWritten"], 100)

        # 3. Independent Verification in MySQL
        my_verify = self.my_conn._get_connection()
        try:
            with my_verify.cursor() as cur:
                cur.execute("SELECT COUNT(*) as cnt, SUM(quantity) as total_qty FROM `test_my_inventory_from_pg`")
                row = cur.fetchone()
                self.assertEqual(row["cnt"], 100)
                expected_sum = sum(i * 5 for i in range(1, 101))
                self.assertEqual(row["total_qty"], expected_sum)
        finally:
            my_verify.close()

    # ---------------------------------------------------------
    # 5. REAL MONGODB -> POSTGRESQL TEST (with nested docs & arrays)
    # ---------------------------------------------------------
    def test_05_mongodb_to_postgresql_nested_data(self):
        print("\n--- Running Test 05: MongoDB -> PostgreSQL (Nested & Array fields) ---")
        client = pymongo.MongoClient("mongodb://localhost:27017/", serverSelectionTimeoutMS=3000)
        try:
            db = client["dataflow_mongo_test"]
            coll = db["user_profiles"]
            coll.drop()

            # Seed MongoDB with strings, numbers, dates, nulls, nested objects, and arrays
            docs = []
            for i in range(1, 121):
                docs.append({
                    "user_id": i,
                    "username": f"user_{i}",
                    "score": round(85.5 + (i * 0.1), 1),
                    "created_at": "2026-02-01 12:00:00",
                    "optional_bio": f"Bio of user {i}" if i % 3 != 0 else None,
                    "address": {
                        "street": f"{i} Main St",
                        "city": "Metropolis" if i % 2 == 0 else "Gotham",
                        "zip": 10000 + i
                    },
                    "tags": ["member", "verified" if i % 2 == 0 else "prospect", "beta"]
                })
            coll.insert_many(docs)
        finally:
            client.close()

        # Clean target table in Postgres
        pg_raw = self.pg_conn._get_connection()
        try:
            pg_raw.run('DROP TABLE IF EXISTS "public"."test_pg_users_from_mongo"')
        finally:
            pg_raw.close()

        # Execute ETL from MongoDB to PostgreSQL
        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="live-mongo-test",
            source_table="user_profiles",
            target_conn_id="live-pg-test",
            target_table="test_pg_users_from_mongo",
            transforms=[],
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 120)
        self.assertEqual(exec_res["rowsWritten"], 120)

        # Independent Verification in PostgreSQL
        pg_verify = self.pg_conn._get_connection()
        try:
            cnt = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_users_from_mongo"')[0][0]
            self.assertEqual(cnt, 120)

            # Verify that nested 'address' and 'tags' were preserved as structured JSON without data loss
            sample_row = pg_verify.run('SELECT address, tags, optional_bio FROM "public"."test_pg_users_from_mongo" WHERE user_id = 1')[0]
            address_json = json.loads(sample_row[0])
            tags_json = json.loads(sample_row[1])
            self.assertEqual(address_json["street"], "1 Main St")
            self.assertEqual(address_json["city"], "Gotham")
            self.assertIn("member", tags_json)

            # Verify null handling
            null_bios = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_users_from_mongo" WHERE optional_bio IS NULL')[0][0]
            self.assertEqual(null_bios, 40)
        finally:
            pg_verify.close()

    # ---------------------------------------------------------
    # 6. TRANSACTION / STAGING & ROLLBACK VERIFICATION
    # ---------------------------------------------------------
    def test_06_staging_and_rollback_on_failure(self):
        print("\n--- Running Test 06: Staging & Transaction Rollback on Failure ---")
        # 1. Setup clean baseline table in Postgres
        pg_raw = self.pg_conn._get_connection()
        try:
            pg_raw.run('DROP TABLE IF EXISTS "public"."test_pg_staged_target"')
            pg_raw.run("""
                CREATE TABLE "public"."test_pg_staged_target" (
                    id INT PRIMARY KEY,
                    data_val VARCHAR(50)
                )
            """)
            # Pre-existing 5 rows
            for i in range(1, 6):
                pg_raw.run('INSERT INTO "public"."test_pg_staged_target" (id, data_val) VALUES (:p0, :p1)',
                           p0=i, p1=f"Original {i}")
        finally:
            pg_raw.close()

        # 2. Intentionally inject an invalid transformation that raises an exception halfway
        def faulty_transform(df):
            if len(df) > 50:
                raise ValueError("Simulated network drop or constraint violation!")
            return df

        # Execute pipeline with intentional failure during staging
        failed = False
        try:
            # We use an invalid custom python transform that fails
            transforms = [
                {"type": "python_transform", "params": {"script": "raise RuntimeError('Simulated ETL failure mid-transfer')"}}
            ]
            ETLExecutor.execute_pipeline(
                source_conn_id="live-pg-test",
                source_table="test_pg_src_cust",
                target_conn_id="live-pg-test",
                target_table="test_pg_staged_target",
                transforms=transforms,
                mode="replace",
                staging=True
            )
        except Exception as e:
            failed = True
            self.assertIn("Simulated ETL failure mid-transfer", str(e))

        self.assertTrue(failed, "ETL should have failed and raised an error.")

        # 3. Verify that target table was NOT corrupted and contains the original 5 rows!
        pg_verify = self.pg_conn._get_connection()
        try:
            cnt = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_staged_target"')[0][0]
            self.assertEqual(cnt, 5, "Target table must remain untouched and uncorrupted after failed staging!")
            val = pg_verify.run('SELECT data_val FROM "public"."test_pg_staged_target" WHERE id = 1')[0][0]
            self.assertEqual(val, "Original 1")

            # Check that no temporary staging tables remain
            stg_tables = pg_verify.run("""
                SELECT table_name FROM information_schema.tables 
                WHERE table_schema = 'public' AND table_name LIKE '_stg_test_pg_staged_target_%'
            """)
            self.assertEqual(len(stg_tables), 0, "All temporary staging tables must be cleaned up!")
        finally:
            pg_verify.close()

        # 4. Verify failure is recorded in meta_db job history
        jobs = list_job_executions(limit=10)
        failed_jobs = [j for j in jobs if j["status"] == "FAILED"]
        self.assertGreater(len(failed_jobs), 0)
        self.assertIn("Simulated ETL failure", failed_jobs[0]["error_message"])

    # ---------------------------------------------------------
    # 7. PERFORMANCE & STREAMING TEST (5,000+ Rows)
    # ---------------------------------------------------------
    def test_07_performance_streaming_large_dataset(self):
        print("\n--- Running Test 07: Performance & Streaming (5,000 Rows) ---")
        # 1. Seed 5,000 rows in MySQL
        my_raw = self.my_conn._get_connection()
        try:
            with my_raw.cursor() as cur:
                cur.execute("DROP TABLE IF EXISTS `test_my_perf_source`")
                cur.execute("DROP TABLE IF EXISTS `test_my_perf_target`")
                cur.execute("""
                    CREATE TABLE `test_my_perf_source` (
                        record_id INT PRIMARY KEY,
                        device_uuid VARCHAR(64),
                        reading_val DOUBLE,
                        is_alert TINYINT(1),
                        recorded_at DATETIME
                    )
                """)
                # Bulk insert in batches of 1000
                for batch in range(5):
                    vals = []
                    for i in range(1, 1001):
                        rec_id = batch * 1000 + i
                        vals.append((rec_id, f"uuid-{rec_id:06d}", 23.45 + (rec_id * 0.01), 1 if rec_id % 50 == 0 else 0, "2026-06-01 08:00:00"))
                    cur.executemany("""
                        INSERT INTO `test_my_perf_source` (record_id, device_uuid, reading_val, is_alert, recorded_at)
                        VALUES (%s, %s, %s, %s, %s)
                    """, vals)
            my_raw.commit()
        finally:
            my_raw.close()

        # 2. Stream into PostgreSQL in chunks
        t0 = time.time()
        chunk_updates = []
        def on_progress(p):
            chunk_updates.append(p)

        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="live-mysql-test",
            source_table="test_my_perf_source",
            target_conn_id="live-pg-test",
            target_table="test_pg_perf_target",
            transforms=[
                {"type": "filter_rows", "params": {"column": "is_alert", "operator": "equals", "value": 0}}
            ],
            mode="replace",
            staging=True,
            progress_callback=on_progress
        )
        duration = exec_res["durationSec"]
        rows_read = exec_res["rowsRead"]
        rows_written = exec_res["rowsWritten"]
        speed = exec_res["speedRowsPerSec"]

        print(f"Streaming Complete: {rows_read} rows read -> {rows_written} written in {duration}s ({speed} rows/s)")
        self.assertEqual(rows_read, 5000)
        self.assertEqual(rows_written, 4900) # 100 alerts filtered out
        self.assertGreater(len(chunk_updates), 1, "Progress callback should have reported multiple chunk batches!")

        # 3. Independent Verification in PostgreSQL
        pg_verify = self.pg_conn._get_connection()
        try:
            cnt = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_perf_target"')[0][0]
            self.assertEqual(cnt, 4900)
        finally:
            pg_verify.close()

    # ---------------------------------------------------------
    # 8. MAPPING ENGINE VERIFICATION
    # ---------------------------------------------------------
    def test_08_cross_database_mapping_engine(self):
        print("\n--- Running Test 08: Column Mapping Engine Verification ---")
        src_cols = [
            {"name": "customer_id", "data_type": "INT"},
            {"name": "first_name", "data_type": "VARCHAR(50)"},
            {"name": "created_at", "data_type": "DATETIME"},
            {"name": "price", "data_type": "DECIMAL(10,2)"}
        ]
        tgt_cols = [
            {"name": "client_id", "data_type": "INTEGER"},
            {"name": "prenom", "data_type": "VARCHAR(60)"},
            {"name": "date_creation", "data_type": "TIMESTAMP"},
            {"name": "prix", "data_type": "NUMERIC(10,2)"}
        ]
        mappings = generate_automatic_mapping(src_cols, tgt_cols)
        matched_pairs = {m["sourceColumn"]: m["targetColumn"] for m in mappings if m["targetColumn"]}
        
        self.assertEqual(matched_pairs.get("customer_id"), "client_id")
        self.assertEqual(matched_pairs.get("first_name"), "prenom")
        self.assertEqual(matched_pairs.get("created_at"), "date_creation")
        self.assertEqual(matched_pairs.get("price"), "prix")

        for m in mappings:
            self.assertGreaterEqual(m["confidence"], 0.90)
            self.assertIn(m["status"], ["GREEN", "YELLOW"])

    # ---------------------------------------------------------
    # 9. FAILURE AND SAFETY TESTING
    # ---------------------------------------------------------
    def test_09_failure_scenarios(self):
        print("\n--- Running Test 09: Intentionally Tested Failure Scenarios ---")
        # Scenario A: Wrong password diagnostics
        bad_pw_cfg = ConnectionConfig(
            id="bad-pw-test",
            name="Bad Password Test",
            environment="test",
            connector_type="postgresql",
            host="localhost",
            port=5432,
            database="boutique",
            username="postgres",
            password="WrongPassword123!"
        )
        bad_pw_conn = get_connector(bad_pw_cfg)
        diag = bad_pw_conn.test_connection()
        self.assertFalse(diag.success)
        self.assertTrue(any("password" in c.message.lower() or "failed" in c.status for c in diag.checks))
        self.assertGreater(len(diag.troubleshooting_tips), 0)

        # Scenario B: Wrong port / connection refused
        bad_port_cfg = ConnectionConfig(
            id="bad-port-test",
            name="Bad Port Test",
            environment="test",
            connector_type="mysql",
            host="localhost",
            port=19999,
            database="testdb",
            username="root",
            password="pwd"
        )
        bad_port_conn = get_connector(bad_port_cfg)
        diag_port = bad_port_conn.test_connection()
        self.assertFalse(diag_port.success)
        self.assertTrue(any("refused" in c.message.lower() or "failed" in c.status for c in diag_port.checks))

        # Scenario C: Non-existent source table
        with self.assertRaises(Exception):
            ETLExecutor.execute_pipeline(
                source_conn_id="live-pg-test",
                source_table="non_existent_table_xyz_123",
                target_conn_id="live-pg-test",
                target_table="dummy_target",
                transforms=[],
                mode="append"
            )

    # ---------------------------------------------------------
    # 10. REAL FILE -> DATABASE: CSV -> POSTGRESQL
    # ---------------------------------------------------------
    def test_10_csv_to_postgresql(self):
        print("\n--- Running Test 10: CSV -> PostgreSQL ---")
        csv_cfg = ConnectionConfig(
            id="test-csv-source",
            name="Marketing Leads CSV",
            environment="test",
            connector_type="csv",
            file_path="data/demo/marketing_leads.csv"
        )
        save_connection(csv_cfg)

        # Clean target table
        pg_raw = self.pg_conn._get_connection()
        try:
            pg_raw.run('DROP TABLE IF EXISTS "public"."test_pg_from_csv"')
        finally:
            pg_raw.close()

        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="test-csv-source",
            source_table="marketing_leads",
            target_conn_id="live-pg-test",
            target_table="test_pg_from_csv",
            transforms=[
                {"type": "trim_whitespace", "params": {"columns": ["email", "company"]}}
            ],
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 5)
        self.assertEqual(exec_res["rowsWritten"], 5)

        # Independent check in Postgres
        pg_verify = self.pg_conn._get_connection()
        try:
            cnt = pg_verify.run('SELECT COUNT(*) FROM "public"."test_pg_from_csv"')[0][0]
            self.assertEqual(cnt, 5)
        finally:
            pg_verify.close()

    # ---------------------------------------------------------
    # 11. REAL FILE -> DATABASE: XLSX -> MYSQL
    # ---------------------------------------------------------
    def test_11_xlsx_to_mysql(self):
        print("\n--- Running Test 11: XLSX -> MySQL ---")
        xlsx_cfg = ConnectionConfig(
            id="test-xlsx-source",
            name="Inventory XLSX",
            environment="test",
            connector_type="xlsx",
            file_path="data/demo/inventory_q4.xlsx"
        )
        save_connection(xlsx_cfg)

        # Clean target table in MySQL
        my_raw = self.my_conn._get_connection()
        try:
            with my_raw.cursor() as cur:
                cur.execute("DROP TABLE IF EXISTS `test_my_from_xlsx`")
            my_raw.commit()
        finally:
            my_raw.close()

        exec_res = ETLExecutor.execute_pipeline(
            source_conn_id="test-xlsx-source",
            source_table="Current Stock",
            target_conn_id="live-mysql-test",
            target_table="test_my_from_xlsx",
            transforms=[],
            mode="replace",
            staging=True
        )
        self.assertEqual(exec_res["status"], "COMPLETED")
        self.assertEqual(exec_res["rowsRead"], 4)
        self.assertEqual(exec_res["rowsWritten"], 4)

        # Independent check in MySQL
        my_verify = self.my_conn._get_connection()
        try:
            with my_verify.cursor() as cur:
                cur.execute("SELECT COUNT(*) as cnt FROM `test_my_from_xlsx`")
                cnt = cur.fetchone()["cnt"]
                self.assertEqual(cnt, 4)
        finally:
            my_verify.close()

    @classmethod
    def tearDownClass(cls):
        for cid in ["live-pg-test", "live-mysql-test", "live-mongo-test", "test-csv-source", "test-xlsx-source"]:
            delete_connection(cid)

if __name__ == "__main__":
    unittest.main()
