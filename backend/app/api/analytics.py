"""
Analytics and Dashboard API Router for DataFlow Studio.
Provides endpoints for descriptive statistics, distributions, correlations,
probability, hypothesis testing, OLS regression, dataset profiling,
and dashboard CRUD.
"""
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
import pandas as pd

from backend.app.database.meta_db import (
    get_connection, save_dashboard, get_dashboard,
    list_dashboards, delete_dashboard, save_schedule,
    list_schedules, delete_schedule
)
from backend.app.connectors.registry import get_connector
from backend.app.analytics.statistics import (
    compute_numeric_stats, compute_categorical_stats, compute_datetime_stats,
    compute_distribution, compute_bivariate_analysis, compute_correlation_matrix,
    compute_empirical_probability, compute_theoretical_distribution,
    run_statistical_test, run_ols_regression, auto_profile_dataset
)
from backend.app.analytics.sql_pushdown import SQLPushdownEngine
from backend.app.analytics.pivot import compute_pivot_crosstab

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

# Helper to fetch sample or full DataFrame for non-pushdown math operations
def get_table_df(connection_id: str, table_name: str, max_rows: int = 10000) -> pd.DataFrame:
    cfg = get_connection(connection_id)
    if not cfg:
        raise HTTPException(status_code=404, detail="Connection not found")
    connector = get_connector(cfg)
    
    # Try chunk reading
    df_chunks = []
    total = 0
    for chunk in connector.read_chunks(table_name, chunk_size=min(5000, max_rows)):
        df_chunks.append(chunk)
        total += len(chunk)
        if total >= max_rows:
            break
    if not df_chunks:
        return pd.DataFrame()
    return pd.concat(df_chunks, ignore_index=True)


class AnalyticsQueryRequest(BaseModel):
    connectionId: str
    tableName: str
    dimensions: List[Dict[str, Any]] = []
    measures: List[Dict[str, Any]] = []
    filters: Optional[List[Dict[str, Any]]] = None
    sortBy: Optional[str] = None
    sortDesc: bool = True
    limit: int = 500

@router.post("/query")
def execute_analytics_query(req: AnalyticsQueryRequest):
    try:
        return SQLPushdownEngine.execute_analytics_query(
            connection_id=req.connectionId,
            table_name=req.tableName,
            dimensions=req.dimensions,
            measures=req.measures,
            filters=req.filters,
            sort_by=req.sortBy,
            sort_desc=req.sortDesc,
            limit=req.limit
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class PivotRequest(BaseModel):
    connectionId: str
    tableName: str
    rows: List[Dict[str, Any]] = []
    columns: List[Dict[str, Any]] = []
    values: List[Dict[str, Any]] = []
    filters: Optional[List[Dict[str, Any]]] = None
    rowTotals: bool = True
    colTotals: bool = True
    grandTotal: bool = True
    sortBy: Optional[str] = None
    sortDesc: bool = False
    maxRows: int = 50000

@router.post("/pivot")
def execute_pivot_crosstab(req: PivotRequest):
    try:
        df = get_table_df(req.connectionId, req.tableName, req.maxRows)
        return compute_pivot_crosstab(
            df=df,
            rows=req.rows,
            columns=req.columns,
            values=req.values,
            filters=req.filters,
            row_totals=req.rowTotals,
            col_totals=req.colTotals,
            grand_total=req.grandTotal,
            sort_by=req.sortBy,
            sort_desc=req.sortDesc
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class DrilldownRequest(BaseModel):
    connectionId: str
    tableName: str
    filters: Optional[List[Dict[str, Any]]] = None
    limit: int = 100
    offset: int = 0

@router.post("/drilldown")
def execute_drilldown(req: DrilldownRequest):
    try:
        return SQLPushdownEngine.execute_drilldown_query(
            connection_id=req.connectionId,
            table_name=req.tableName,
            filters=req.filters,
            limit=req.limit,
            offset=req.offset
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class StatsRequest(BaseModel):
    connectionId: str
    tableName: str
    column: str
    maxRows: int = 15000

@router.post("/stats/numeric")
def get_numeric_stats(req: StatsRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    if req.column not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{req.column}' not in table.")
    return compute_numeric_stats(df[req.column])

@router.post("/stats/categorical")
def get_categorical_stats(req: StatsRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    if req.column not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{req.column}' not in table.")
    return compute_categorical_stats(df[req.column])

@router.post("/stats/datetime")
def get_datetime_stats(req: StatsRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    if req.column not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{req.column}' not in table.")
    return compute_datetime_stats(df[req.column])


class DistributionRequest(BaseModel):
    connectionId: str
    tableName: str
    column: str
    bins: int = 20
    maxRows: int = 15000

@router.post("/distribution")
def get_distribution(req: DistributionRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    if req.column not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{req.column}' not in table.")
    return compute_distribution(df[req.column], bins=req.bins)


class BivariateRequest(BaseModel):
    connectionId: str
    tableName: str
    columnX: str
    columnY: str
    maxRows: int = 15000

@router.post("/bivariate")
def get_bivariate(req: BivariateRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    if req.columnX not in df.columns or req.columnY not in df.columns:
        raise HTTPException(status_code=400, detail="One or both columns not found.")
    return compute_bivariate_analysis(df[req.columnX], df[req.columnY])


class CorrMatrixRequest(BaseModel):
    connectionId: str
    tableName: str
    method: str = "pearson"
    maxRows: int = 10000

@router.post("/correlation-matrix")
def get_correlation_matrix(req: CorrMatrixRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    return compute_correlation_matrix(df, method=req.method)


class ProbabilityRequest(BaseModel):
    connectionId: str
    tableName: str
    columnA: str
    valueA: Any
    columnB: Optional[str] = None
    valueB: Optional[Any] = None
    maxRows: int = 15000

@router.post("/probability")
def get_probability(req: ProbabilityRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    return compute_empirical_probability(df, req.columnA, req.valueA, req.columnB, req.valueB)


class TheoreticalDistRequest(BaseModel):
    distributionType: str
    parameters: Dict[str, Any]

@router.post("/theoretical-distribution")
def get_theoretical_distribution(req: TheoreticalDistRequest):
    return compute_theoretical_distribution(req.distributionType, req.parameters)


class StatTestRequest(BaseModel):
    connectionId: str
    tableName: str
    testType: str
    parameters: Dict[str, Any]
    maxRows: int = 15000

@router.post("/statistical-test")
def execute_statistical_test(req: StatTestRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    return run_statistical_test(req.testType, df, req.parameters)


class RegressionRequest(BaseModel):
    connectionId: str
    tableName: str
    targetColumn: str
    featureColumns: List[str]
    maxRows: int = 15000

@router.post("/regression")
def execute_regression(req: RegressionRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    return run_ols_regression(df, req.targetColumn, req.featureColumns)


class AutoProfileRequest(BaseModel):
    connectionId: str
    tableName: str
    maxRows: int = 15000

@router.post("/auto-profile")
def profile_table(req: AutoProfileRequest):
    df = get_table_df(req.connectionId, req.tableName, req.maxRows)
    return auto_profile_dataset(df, req.tableName)


# --- BI WORKFLOWS ---
from backend.app.analytics.bi_export import BIIntegrationService

@router.get("/bi/metabase")
def get_metabase_guide(connectionId: str = Query(...), tableName: Optional[str] = Query(None)):
    try:
        return BIIntegrationService.generate_metabase_guide(connectionId, tableName)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/bi/powerbi")
def get_powerbi_guide(connectionId: str = Query(...), tableName: Optional[str] = Query(None)):
    try:
        return BIIntegrationService.generate_powerbi_guide(connectionId, tableName)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

# --- DASHBOARD CRUD ---

@router.get("/dashboards")
def get_all_dashboards():
    return list_dashboards()

@router.post("/dashboards")
def create_or_update_dashboard(data: Dict[str, Any]):
    return save_dashboard(data)

@router.get("/dashboards/{dashboard_id}")
def get_single_dashboard(dashboard_id: str):
    dash = get_dashboard(dashboard_id)
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found")
    return dash

@router.delete("/dashboards/{dashboard_id}")
def remove_dashboard(dashboard_id: str):
    success = delete_dashboard(dashboard_id)
    return {"success": success}


# --- SCHEDULES CRUD ---

@router.get("/schedules")
def get_all_schedules():
    return list_schedules()

@router.post("/schedules")
def create_or_update_schedule(data: Dict[str, Any]):
    return save_schedule(data)

@router.delete("/schedules/{schedule_id}")
def remove_schedule(schedule_id: str):
    success = delete_schedule(schedule_id)
    return {"success": success}
