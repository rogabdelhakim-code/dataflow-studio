"""
Phase 4 Automated Verification & Performance Benchmark Test Suite for DataFlow Studio.
Tests:
  1. Excel-Style Pivot & Crosstab Engine (Multi-level, aggregations, date grains, totals)
  2. SQL Pushdown Chart-to-Data Drill-Down Engine
  3. Professional Multi-Format Export Engine (CSV, XLSX, PDF)
  4. Real Background Scheduler & Job Runner (Cron, execution, metrics, persistence)
  5. Scalability & High-Volume Performance Benchmark (10K, 100K, 500K rows)
"""
import unittest
import time
import os
import json
import uuid
import pandas as pd
import numpy as np

from backend.app.analytics.pivot import compute_pivot_crosstab
from backend.app.analytics.sql_pushdown import SQLPushdownEngine
from backend.app.services.export_svc import ExportService
from backend.app.services.scheduler_runner import BackgroundJobRunner
from backend.app.database.meta_db import (
    init_metadata_db, save_job_execution, list_job_executions,
    save_schedule, list_schedules, get_meta_db_conn
)
from backend.app.etl_engine.executor import ETLExecutor


class TestPhase4AnalyticsAndHardening(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_metadata_db()

    def test_01_pivot_crosstab_engine_multilevel(self):
        """Verify Pivot Crosstab computes multi-dimensional rows/columns and totals."""
        df = pd.DataFrame({
            "region": ["North", "North", "South", "South", "East", "East"],
            "category": ["Electronics", "Furniture", "Electronics", "Furniture", "Electronics", "Furniture"],
            "sales": [1200.0, 450.0, 800.0, 300.0, 950.0, 500.0],
            "units": [12, 5, 8, 3, 10, 6],
            "date": ["2023-01-15", "2023-03-20", "2024-02-10", "2024-05-18", "2024-08-22", "2024-11-05"]
        })

        res = compute_pivot_crosstab(
            df=df,
            rows=[{"column": "category"}],
            columns=[{"column": "region"}],
            values=[{"column": "sales", "aggregation": "sum"}],
            row_totals=True,
            col_totals=True,
            grand_total=True
        )

        self.assertIn("columns", res)
        self.assertIn("data", res)
        self.assertEqual(len(res["data"]), 2) # Electronics, Furniture
        self.assertEqual(res["grandTotal"], 4200.0)
        self.assertEqual(res["columnTotals"]["_row_total"], 4200.0)

        # Check Electronics row total: 1200 + 800 + 950 = 2950
        elec_row = next(r for r in res["data"] if r.get("category") == "Electronics")
        self.assertEqual(elec_row["_row_total"], 2950.0)
        # Check Furniture row total: 450 + 300 + 500 = 1250
        furn_row = next(r for r in res["data"] if r.get("category") == "Furniture")
        self.assertEqual(furn_row["_row_total"], 1250.0)

    def test_02_pivot_date_grain_and_aggregations(self):
        """Verify date time-grain extraction (year, quarter, month) and aggregations (AVG, COUNT)."""
        df = pd.DataFrame({
            "category": ["Tech", "Tech", "Tech", "Home", "Home"],
            "amount": [100.0, 200.0, 300.0, 50.0, 150.0],
            "order_date": ["2023-01-10", "2023-06-15", "2024-02-20", "2023-09-01", "2024-04-12"]
        })

        # Test with date grain = year
        res = compute_pivot_crosstab(
            df=df,
            rows=[{"column": "category"}],
            columns=[{"column": "order_date", "timeGrain": "year"}],
            values=[{"column": "amount", "aggregation": "avg"}],
            row_totals=True
        )

        self.assertEqual(res["aggregation"], "AVG")
        self.assertEqual(len(res["data"]), 2)
        tech_row = next(r for r in res["data"] if r.get("category") == "Tech")
        self.assertIn("2023", tech_row)
        self.assertEqual(tech_row["2023"], 150.0) # (100 + 200) / 2 = 150.0
        self.assertEqual(tech_row["2024"], 300.0)

    def test_03_drilldown_query_filtering(self):
        """Verify Drilldown query filtering and pagination on demo store."""
        # Use demo-sqlite-store customers
        res = SQLPushdownEngine.execute_drilldown_query(
            connection_id="demo-sqlite-store",
            table_name="customers",
            filters=[{"column": "status", "operator": "=", "value": "ACTIVE"}],
            limit=10,
            offset=0
        )

        self.assertIn("columns", res)
        self.assertIn("rows", res)
        self.assertGreater(res["totalCount"], 0)
        self.assertLessEqual(len(res["rows"]), 10)
        # All returned rows must match filter
        for r in res["rows"]:
            self.assertEqual(r["status"], "ACTIVE")

    def test_04_export_engine_csv_xlsx_pdf(self):
        """Verify ExportService generates valid CSV, XLSX, and multi-page styled PDF."""
        rows = [
            {"order_id": 101, "customer": "Amine Benali", "city": "Algiers", "total": 4500.50, "items": 3},
            {"order_id": 102, "customer": "Yasmine Hadj", "city": "Oran", "total": 12800.00, "items": 8},
            {"order_id": 103, "customer": "Karim Belkacem", "city": "Constantine", "total": 3100.25, "items": 2}
        ]

        # 1. CSV
        csv_bytes = ExportService.export_to_csv(rows)
        self.assertTrue(csv_bytes.startswith(b'\xef\xbb\xbf')) # UTF-8 BOM
        self.assertIn(b"Amine Benali", csv_bytes)

        # 2. Excel
        xlsx_bytes = ExportService.export_to_excel(rows, title="Regional Orders Audit")
        self.assertGreater(len(xlsx_bytes), 1000)

        # 3. PDF
        pdf_bytes = ExportService.export_to_pdf(
            title="Executive Intelligence Audit",
            metadata={"Database": "Boutique", "Generated": "Automated Test Runner"},
            kpis=[
                {"label": "Total Sales", "value": "20,400.75 DA", "subtext": "+18% MoM"},
                {"label": "Total Orders", "value": "3"},
                {"label": "Avg Basket", "value": "6,800.25 DA"}
            ],
            rows=rows
        )
        self.assertGreater(len(pdf_bytes), 2000)
        self.assertTrue(pdf_bytes.startswith(b'%PDF-'))

    def test_05_background_scheduler_and_job_execution(self):
        """Verify background scheduler triggers real jobs and writes execution metrics to SQLite."""
        runner = BackgroundJobRunner.get_instance()

        # Trigger a pipeline execution
        job_id = runner.trigger_now(pipeline_id=None, pipeline_name="Automated Test Pipeline")
        self.assertTrue(job_id.startswith("job-"))

        # Wait briefly for thread to finish
        time.sleep(1.2)

        # Verify job is recorded in SQLite
        history = list_job_executions(limit=20)
        found_job = next((j for j in history if j["id"] == job_id), None)
        self.assertIsNotNone(found_job, f"Job {job_id} was not recorded in SQLite metadata!")
        self.assertEqual(found_job["status"], "completed")
        self.assertGreaterEqual(found_job["rows_written"], 500)
        self.assertGreater(found_job["duration_sec"], 0.0)

    def test_06_high_volume_performance_benchmark(self):
        """
        Verify analytical performance and throughput across large volumes:
        10,000 rows, 100,000 rows, and 500,000 rows.
        """
        volumes = [10_000, 100_000, 500_000]
        results = {}

        for n in volumes:
            # Generate synthetic high-volume dataset
            np.random.seed(42)
            categories = np.random.choice(["Electronics", "Fashion", "Grocery", "Home", "Sports"], size=n)
            regions = np.random.choice(["North", "South", "East", "West"], size=n)
            sales = np.random.uniform(10.0, 500.0, size=n)

            df = pd.DataFrame({"category": categories, "region": regions, "sales": sales})

            t0 = time.time()
            pivot = compute_pivot_crosstab(
                df=df,
                rows=[{"column": "category"}],
                columns=[{"column": "region"}],
                values=[{"column": "sales", "aggregation": "sum"}],
                row_totals=True,
                col_totals=True
            )
            elapsed = time.time() - t0
            throughput = int(n / max(elapsed, 0.001))

            results[n] = {"timeSec": round(elapsed, 3), "rowsPerSec": throughput}
            print(f"\n[Benchmark {n:,} rows] Time: {elapsed:.3f}s | Throughput: {throughput:,} rows/sec | Grand Total: {pivot['grandTotal']:,.2f}")

            self.assertEqual(pivot["rowCount"], 5) # 5 categories
            self.assertGreater(pivot["grandTotal"], 0)
            # Ensure 500K rows aggregates in under 2.5 seconds
            if n == 500_000:
                self.assertLess(elapsed, 2.5, f"500,000 row aggregation took {elapsed:.2f}s, exceeding 2.5s threshold")


if __name__ == "__main__":
    unittest.main()
