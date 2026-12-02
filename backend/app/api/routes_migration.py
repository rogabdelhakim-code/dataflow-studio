from fastapi import APIRouter, HTTPException, Body
from typing import Dict, Any, List, Optional
from backend.app.services.migration_svc import MigrationPlanner
from backend.app.services.mapping_svc import generate_automatic_mapping, generate_ai_mapping_proposal
from backend.app.models.schema import ColumnMetadata

router = APIRouter(prefix="/migration", tags=["Database Migration & Mapping Engine"])

@router.post("/plan")
def generate_migration_plan_endpoint(payload: Dict[str, str] = Body(...)):
    source_conn_id = payload.get("sourceConnectionId")
    target_conn_id = payload.get("targetConnectionId")
    if not source_conn_id or not target_conn_id:
        raise HTTPException(status_code=400, detail="sourceConnectionId and targetConnectionId are required.")
    try:
        return MigrationPlanner.generate_plan(source_conn_id, target_conn_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/execute")
def execute_migration_endpoint(payload: Dict[str, Any] = Body(...)):
    source_conn_id = payload.get("sourceConnectionId")
    target_conn_id = payload.get("targetConnectionId")
    selected_tables = payload.get("selectedTables")
    if not source_conn_id or not target_conn_id:
        raise HTTPException(status_code=400, detail="sourceConnectionId and targetConnectionId are required.")
    try:
        return MigrationPlanner.execute_migration_plan(source_conn_id, target_conn_id, selected_tables)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/auto-map")
def auto_map_columns_endpoint(payload: Dict[str, Any] = Body(...)):
    source_cols_raw = payload.get("sourceColumns", [])
    target_cols_raw = payload.get("targetColumns", [])
    
    src_cols = [ColumnMetadata(**c) if isinstance(c, dict) else ColumnMetadata(name=str(c), data_type="TEXT") for c in source_cols_raw]
    tgt_cols = [ColumnMetadata(**c) if isinstance(c, dict) else ColumnMetadata(name=str(c), data_type="TEXT") for c in target_cols_raw]

    try:
        return generate_automatic_mapping(src_cols, tgt_cols)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/ai-map")
async def ai_map_columns_endpoint(payload: Dict[str, Any] = Body(...)):
    source_table_meta = payload.get("sourceTableMeta", {})
    target_table_meta = payload.get("targetTableMeta", {})
    try:
        return await generate_ai_mapping_proposal(source_table_meta, target_table_meta)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
