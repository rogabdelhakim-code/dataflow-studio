from fastapi import APIRouter, HTTPException, Query, Body
from typing import Optional, Dict, Any
from backend.app.services.data_svc import (
    fetch_table_page, execute_custom_sql, analyze_sql_safety
)

router = APIRouter(prefix="/data", tags=["Data Explorer & SQL Studio"])

@router.post("/{conn_id}/tables/{table_name}/browse")
def browse_table_data(
    conn_id: str,
    table_name: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, le=500),
    sort_by: Optional[str] = None,
    sort_desc: bool = False,
    schema_name: Optional[str] = None,
    filters: Optional[Dict[str, Any]] = Body(default=None)
):
    try:
        return fetch_table_page(
            conn_id=conn_id,
            table_name=table_name,
            page=page,
            page_size=page_size,
            sort_by=sort_by,
            sort_desc=sort_desc,
            filters=filters,
            schema_name=schema_name
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/sql/analyze")
def analyze_sql_endpoint(payload: Dict[str, str] = Body(...)):
    sql = payload.get("sql", "")
    return analyze_sql_safety(sql)

@router.post("/{conn_id}/sql/execute")
def execute_sql_endpoint(
    conn_id: str,
    payload: Dict[str, Any] = Body(...),
    limit: int = Query(500, le=5000)
):
    sql = payload.get("sql", "")
    if not sql.strip():
        raise HTTPException(status_code=400, detail="SQL query cannot be empty.")
    
    # Check safety
    safety = analyze_sql_safety(sql)
    confirmed = payload.get("confirmedDestructive", False)
    if safety["isDestructive"] and not confirmed:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "Destructive query blocked. Confirmation required.",
                "operations": safety["destructiveOperations"],
                "warning": safety["warning"]
            }
        )

    try:
        return execute_custom_sql(conn_id, sql, limit=limit)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
