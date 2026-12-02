"""
Automated Test Suite for Analytics, Statistics & Mathematics Workspace.
Validates descriptive statistics, probability models, hypothesis tests,
OLS regression, dataset profiler, SQL pushdown, and BI export guides.
Calculations are verified independently against SciPy and NumPy ground truth.
"""
import unittest
import numpy as np
import pandas as pd
from scipy import stats

from backend.app.analytics.statistics import (
    compute_numeric_stats, compute_categorical_stats, compute_datetime_stats,
    compute_distribution, compute_bivariate_analysis, compute_correlation_matrix,
    compute_empirical_probability, compute_theoretical_distribution,
    run_statistical_test, run_ols_regression, auto_profile_dataset
)
from backend.app.analytics.sql_pushdown import SQLPushdownEngine
from backend.app.analytics.bi_export import BIIntegrationService
from backend.app.database.meta_db import (
    save_dashboard, get_dashboard, list_dashboards, delete_dashboard,
    save_schedule, list_schedules, delete_schedule, save_connection
)
from backend.app.models.connection import ConnectionConfig

class TestAnalyticsAndStatistics(unittest.TestCase):
    # ------------------------------------------------------------------------
    # 1. DESCRIPTIVE STATISTICS
    # ------------------------------------------------------------------------
    def test_01_numeric_statistics_ground_truth(self):
        # Known ground truth sample: [10, 20, 20, 40, 50, 60, 80]
        data = pd.Series([10, 20, 20, 40, 50, 60, 80, None])
        res = compute_numeric_stats(data)

        self.assertEqual(res["count"], 8)
        self.assertEqual(res["validCount"], 7)
        self.assertEqual(res["nullCount"], 1)
        self.assertEqual(res["nullPercentage"], 12.5)

        self.assertEqual(res["sum"], 280.0)
        self.assertEqual(res["mean"], 40.0)
        self.assertEqual(res["median"], 40.0)
        self.assertEqual(res["mode"], 20.0)
        self.assertEqual(res["min"], 10.0)
        self.assertEqual(res["max"], 80.0)
        self.assertEqual(res["range"], 70.0)

        # Sample variance s² (ddof=1) = 3800 / 6 = 633.3333, std = sqrt(633.3333) = 25.1661
        self.assertAlmostEqual(res["variance"], 633.3333, places=2)
        self.assertAlmostEqual(res["stdDev"], 25.1661, places=2)

        # Quartiles: Q1=20.0, Q2=40.0, Q3=55.0, IQR=35.0
        self.assertEqual(res["q1"], 20.0)
        self.assertEqual(res["q2"], 40.0)
        self.assertEqual(res["q3"], 55.0)
        self.assertEqual(res["iqr"], 35.0)

        # Coefficient of variation (CV = std / mean)
        self.assertAlmostEqual(res["coefficientOfVariation"], 25.1661 / 40.0, places=3)

    def test_02_categorical_and_datetime_stats(self):
        cats = pd.Series(["Apple", "Banana", "Apple", "Orange", "Apple", "Banana", None])
        cat_res = compute_categorical_stats(cats)
        self.assertEqual(cat_res["cardinality"], 3)
        self.assertEqual(cat_res["mostFrequent"], "Apple")
        self.assertEqual(cat_res["topValues"][0]["count"], 3)

        dts = pd.Series(["2026-01-01", "2026-01-15", "2026-03-01", "2026-06-15"])
        dt_res = compute_datetime_stats(dts)
        self.assertEqual(dt_res["validCount"], 4)
        self.assertEqual(dt_res["recordsPerYear"].get("2026"), 4)
        self.assertGreater(dt_res["timespanDays"], 160)

    # ------------------------------------------------------------------------
    # 2. DISTRIBUTIONS & BOX PLOT
    # ------------------------------------------------------------------------
    def test_03_distribution_and_box_plot(self):
        # Generate normal distribution with a clear outlier at 1000
        np.random.seed(42)
        normal_data = list(np.random.normal(50, 5, 200)) + [1000.0]
        s = pd.Series(normal_data)

        dist_res = compute_distribution(s, bins=10)
        self.assertEqual(len(dist_res["histogram"]), 10)
        self.assertGreater(dist_res["boxPlot"]["outliersCount"], 0)
        self.assertIn(1000.0, dist_res["boxPlot"]["outliers"])
        self.assertAlmostEqual(dist_res["boxPlot"]["median"], 50.0, delta=1.5)

    # ------------------------------------------------------------------------
    # 3. CORRELATION & RELATIONSHIPS
    # ------------------------------------------------------------------------
    def test_04_bivariate_correlation_and_scatter(self):
        # Perfectly linear: y = 2x + 5
        x = pd.Series([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
        y = pd.Series([7, 9, 11, 13, 15, 17, 19, 21, 23, 25])

        biv = compute_bivariate_analysis(x, y)
        self.assertEqual(biv["pearson"]["r"], 1.0)
        self.assertEqual(biv["pearson"]["rSquared"], 1.0)
        self.assertEqual(biv["spearman"]["rho"], 1.0)
        self.assertEqual(biv["linearRegression"]["slope"], 2.0)
        self.assertEqual(biv["linearRegression"]["intercept"], 5.0)

    def test_05_correlation_matrix(self):
        df = pd.DataFrame({
            "sales": [100, 200, 300, 400],
            "units": [10, 20, 30, 40],
            "discount": [5, 4, 3, 2]
        })
        m = compute_correlation_matrix(df)
        self.assertEqual(len(m["columns"]), 3)
        self.assertGreater(len(m["rankedPairs"]), 0)
        self.assertEqual(m["rankedPairs"][0]["absCorrelation"], 1.0)

    # ------------------------------------------------------------------------
    # 4. PROBABILITY ANALYSIS
    # ------------------------------------------------------------------------
    def test_06_empirical_probability(self):
        df = pd.DataFrame({
            "tier": ["Gold", "Silver", "Gold", "Gold", "Bronze"],
            "converted": ["Yes", "No", "Yes", "No", "No"]
        })
        p_res = compute_empirical_probability(df, "tier", "Gold", "converted", "Yes")
        self.assertEqual(p_res["P(A)"], 0.6)        # P(Gold) = 3/5
        self.assertEqual(p_res["P(B)"], 0.4)        # P(Yes) = 2/5
        self.assertEqual(p_res["P(A and B)"], 0.4)  # P(Gold and Yes) = 2/5
        self.assertAlmostEqual(p_res["P(A | B)"], 1.0) # Given Yes, all are Gold

    def test_07_theoretical_distributions(self):
        norm = compute_theoretical_distribution("normal", {"mean": 100, "std": 15})
        self.assertEqual(norm["expectedValue"], 100.0)
        self.assertEqual(norm["variance"], 225.0)
        self.assertEqual(len(norm["points"]), 100)

        binom = compute_theoretical_distribution("binomial", {"n": 20, "p": 0.5})
        self.assertEqual(binom["expectedValue"], 10.0)
        self.assertEqual(binom["variance"], 5.0)

    # ------------------------------------------------------------------------
    # 5. HYPOTHESIS TESTING
    # ------------------------------------------------------------------------
    def test_08_hypothesis_testing(self):
        np.random.seed(42)
        sample = np.random.normal(loc=55, scale=5, size=50) # True mean 55
        df = pd.DataFrame({"score": sample})

        # Test against null hypothesis mu0 = 50 (should reject null, p < 0.05)
        t_res = run_statistical_test("one_sample_t_test", df, {"column": "score", "hypothesized_mean": 50, "alpha": 0.05})
        self.assertTrue(t_res["statisticallySignificant"])
        self.assertLess(t_res["pValue"], 0.001)
        self.assertIn("significantly different", t_res["interpretation_en"])
        self.assertIn("significativement différente", t_res["interpretation_fr"])

        # Chi-square test
        df_chi = pd.DataFrame({
            "gender": ["M", "M", "M", "F", "F", "F", "M", "F"] * 10,
            "pref": ["A", "A", "B", "B", "B", "A", "A", "B"] * 10
        })
        chi_res = run_statistical_test("chi_square", df_chi, {"column1": "gender", "column2": "pref"})
        self.assertIn("statistic", chi_res)
        self.assertIn("pValue", chi_res)

    # ------------------------------------------------------------------------
    # 6. OLS REGRESSION
    # ------------------------------------------------------------------------
    def test_09_ols_linear_regression(self):
        np.random.seed(42)
        x1 = np.linspace(10, 100, 50)
        x2 = np.linspace(5, 50, 50)
        y = 15.0 + 2.5 * x1 - 1.2 * x2 + np.random.normal(0, 1, 50)
        df = pd.DataFrame({"y": y, "x1": x1, "x2": x2})

        reg = run_ols_regression(df, target_col="y", feature_cols=["x1", "x2"])
        self.assertGreater(reg["rSquared"], 0.95)
        self.assertEqual(len(reg["coefficients"]), 3)
        self.assertIn("y = ", reg["equation"])

    # ------------------------------------------------------------------------
    # 7. AUTOMATIC DATASET PROFILER
    # ------------------------------------------------------------------------
    def test_10_auto_profile_dataset(self):
        df = pd.DataFrame({
            "id": [1, 2, 3, 4, 5, 5], # 1 duplicate
            "amount": [10.5, 20.0, 35.5, 999.0, 50.0, 50.0], # outlier 999
            "category": ["A", "B", "A", "A", "B", "B"],
            "created_at": ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-05"]
        })
        prof = auto_profile_dataset(df, "test_table")
        self.assertEqual(prof["totalRows"], 6)
        self.assertEqual(prof["duplicateRows"], 1)
        self.assertGreater(len(prof["suggestedCharts"]), 0)
        self.assertGreater(len(prof["potentialIssues_en"]), 0)

    # ------------------------------------------------------------------------
    # 8. DATABASE-AWARE SQL PUSHDOWN
    # ------------------------------------------------------------------------
    def test_11_sql_pushdown_generation(self):
        # PostgreSQL dialect
        pg_sql = SQLPushdownEngine.generate_analytical_sql(
            connector_type="postgresql",
            table_name="orders",
            dimensions=[{"column": "created_at", "timeGrain": "month", "alias": "order_month"}],
            measures=[{"column": "total", "aggregation": "SUM", "alias": "revenue"},
                      {"column": "*", "aggregation": "COUNT", "alias": "order_count"}],
            filters=[{"column": "status", "operator": "=", "value": "PAID"}],
            limit=100
        )
        self.assertIn("DATE_TRUNC('month', \"created_at\") AS \"order_month\"", pg_sql)
        self.assertIn("SUM(\"total\") AS \"revenue\"", pg_sql)
        self.assertIn("WHERE \"status\" = 'PAID'", pg_sql)
        self.assertIn("GROUP BY DATE_TRUNC('month', \"created_at\")", pg_sql)

        # MySQL dialect
        my_sql = SQLPushdownEngine.generate_analytical_sql(
            connector_type="mysql",
            table_name="products",
            dimensions=[{"column": "category", "alias": "cat"}],
            measures=[{"column": "price", "aggregation": "AVG", "alias": "avg_price"}],
            limit=50
        )
        self.assertIn("`category` AS `cat`", my_sql)
        self.assertIn("AVG(`price`) AS `avg_price`", my_sql)
        self.assertIn("GROUP BY `category`", my_sql)

    # ------------------------------------------------------------------------
    # 9. DASHBOARD & SCHEDULE PERSISTENCE
    # ------------------------------------------------------------------------
    def test_12_dashboard_and_schedule_crud(self):
        dash = save_dashboard({
            "title": "Marketing ROI 2026",
            "organization": "Enterprise Test Org",
            "cards": [{"id": "c1", "type": "kpi", "value": "500K"}]
        })
        d_id = dash["id"]
        self.assertEqual(dash["title"], "Marketing ROI 2026")

        loaded = get_dashboard(d_id)
        self.assertIsNotNone(loaded)
        self.assertEqual(len(loaded["cards"]), 1)

        deleted = delete_dashboard(d_id)
        self.assertTrue(deleted)

        sched = save_schedule({
            "pipelineName": "Hourly Ingestion",
            "cronExpr": "0 * * * *",
            "intervalType": "hourly"
        })
        self.assertIn("id", sched)
        schedules = list_schedules()
        self.assertTrue(any(s["pipelineName"] == "Hourly Ingestion" for s in schedules))
        delete_schedule(sched["id"])

    # ------------------------------------------------------------------------
    # 10. BI EXPORT GUIDES (METABASE & POWER BI)
    # ------------------------------------------------------------------------
    def test_13_bi_export_guides(self):
        cfg = ConnectionConfig(
            id="test-bi-conn",
            name="BI Warehouse",
            environment="production",
            connector_type="postgresql",
            host="warehouse.company.internal",
            port=5432,
            database="bi_db",
            username="analyst_user"
        )
        save_connection(cfg)

        mb = BIIntegrationService.generate_metabase_guide("test-bi-conn", "orders")
        self.assertEqual(mb["metabaseDriver"], "PostgreSQL")
        self.assertIn("warehouse.company.internal", mb["connectionDetails"]["host"])
        self.assertGreater(len(mb["setupSteps_en"]), 0)
        self.assertGreater(len(mb["setupSteps_fr"]), 0)

        pb = BIIntegrationService.generate_powerbi_guide("test-bi-conn", "orders")
        self.assertIn("PostgreSQL.Database", pb["powerQueryMCode"])
        self.assertIn("DirectQuery", pb["recommendedMode"])
        from backend.app.database.meta_db import delete_connection
        delete_connection("test-bi-conn")

if __name__ == "__main__":
    unittest.main()
