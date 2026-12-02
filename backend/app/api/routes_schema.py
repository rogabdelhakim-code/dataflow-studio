from fastapi import APIRouter, HTTPException, Query
from typing import Optional
from backend.app.services.schema_svc import (
    inspect_connection_schema, get_table_details, profile_table_data, get_er_diagram_data
)

router = APIRouter(prefix="/schema", tags=["Schema Explorer"])

@router.get("/{conn_id}")
def get_schema_tree(conn_id: str):
    try:
        return inspect_connection_schema(conn_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/{conn_id}/tables/{table_name}")
def get_table_metadata_endpoint(conn_id: str, table_name: str, schema_name: Optional[str] = None):
    try:
        return get_table_details(conn_id, table_name, schema_name)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/{conn_id}/tables/{table_name}/profile")
def get_table_profile_endpoint(
    conn_id: str,
    table_name: str,
    schema_name: Optional[str] = None,
    sample_rows: int = Query(5000, le=50000)
):
    try:
        return profile_table_data(conn_id, table_name, schema_name, max_sample_rows=sample_rows)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/{conn_id}/er-diagram")
def get_er_diagram_endpoint(conn_id: str):
    try:
        return get_er_diagram_data(conn_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
