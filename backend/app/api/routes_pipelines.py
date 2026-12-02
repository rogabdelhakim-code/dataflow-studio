import json
import uuid
from datetime import datetime
from fastapi import APIRouter, HTTPException, Body
from typing import Dict, Any, List
from backend.app.etl_engine.executor import ETLExecutor
from backend.app.etl_engine.pipeline_dag import PipelineDAGValidator
from backend.app.api.websocket_manager import ws_manager
from backend.app.database.meta_db import get_meta_db_conn

router = APIRouter(prefix="/pipelines", tags=["ETL Pipelines"])

@router.post("/validate")
def validate_pipeline_endpoint(payload: Dict[str, Any] = Body(...)):
    nodes = payload.get("nodes", [])
    edges = payload.get("edges", [])
    return PipelineDAGValidator.validate(nodes, edges)

@router.post("/preview-node")
def preview_node_endpoint(payload: Dict[str, Any] = Body(...)):
    node_id = payload.get("nodeId")
    nodes = payload.get("nodes", [])
    edges = payload.get("edges", [])
    sample_size = payload.get("sampleSize", 20)
    if not node_id:
        raise HTTPException(status_code=400, detail="nodeId is required.")
    try:
        return ETLExecutor.preview_single_node(node_id, nodes, edges, sample_size=sample_size)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/preview")
def preview_pipeline_endpoint(payload: Dict[str, Any] = Body(...)):
    source_conn_id = payload.get("sourceConnectionId")
    source_table = payload.get("sourceTable")
    transforms = payload.get("transforms", [])
    sample_size = payload.get("sampleSize", 20)

    if not source_conn_id or not source_table:
        raise HTTPException(status_code=400, detail="sourceConnectionId and sourceTable are required.")

    try:
        return ETLExecutor.preview_pipeline(
            source_conn_id=source_conn_id,
            source_table=source_table,
            transforms=transforms,
            sample_size=sample_size
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/dry-run")
def dry_run_pipeline_endpoint(payload: Dict[str, Any] = Body(...)):
    source_conn_id = payload.get("sourceConnectionId")
    source_table = payload.get("sourceTable")
    transforms = payload.get("transforms", [])

    if not source_conn_id or not source_table:
        raise HTTPException(status_code=400, detail="sourceConnectionId and sourceTable are required.")

    try:
        return ETLExecutor.dry_run_pipeline(
            source_conn_id=source_conn_id,
            source_table=source_table,
            transforms=transforms
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/dry-run-graph")
def dry_run_graph_endpoint(payload: Dict[str, Any] = Body(...)):
    nodes = payload.get("nodes", [])
    edges = payload.get("edges", [])
    try:
        return ETLExecutor.dry_run_graph(nodes=nodes, edges=edges)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/execute")
async def execute_pipeline_endpoint(payload: Dict[str, Any] = Body(...)):
    source_conn_id = payload.get("sourceConnectionId")
    source_table = payload.get("sourceTable")
    target_conn_id = payload.get("targetConnectionId")
    target_table = payload.get("targetTable")
    transforms = payload.get("transforms", [])
    mode = payload.get("mode", "append")

    if not all([source_conn_id, source_table, target_conn_id, target_table]):
        raise HTTPException(status_code=400, detail="Source and Target connection and table parameters are required.")

    try:
        result = ETLExecutor.execute_pipeline(
            source_conn_id=source_conn_id,
            source_table=source_table,
            target_conn_id=target_conn_id,
            target_table=target_table,
            transforms=transforms,
            mode=mode
        )
        await ws_manager.broadcast_json({"type": "JOB_FINISHED", "data": result})
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/execute-graph")
async def execute_graph_endpoint(payload: Dict[str, Any] = Body(...)):
    nodes = payload.get("nodes", [])
    edges = payload.get("edges", [])
    pipeline_name = payload.get("pipelineName", "Visual ETL Pipeline")

    if not nodes:
        raise HTTPException(status_code=400, detail="Pipeline canvas has no nodes.")

    try:
        result = ETLExecutor.execute_graph(
            nodes=nodes,
            edges=edges,
            pipeline_name=pipeline_name
        )
        await ws_manager.broadcast_json({"type": "JOB_FINISHED", "data": result})
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/save")
def save_visual_pipeline(payload: Dict[str, Any] = Body(...)):
    pipe_id = payload.get("id") or f"pipe-{uuid.uuid4().hex[:8]}"
    name = payload.get("name", "Untitled Pipeline")
    desc = payload.get("description", "")
    nodes = payload.get("nodes", [])
    edges = payload.get("edges", [])

    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        now = datetime.now().isoformat()
        cursor.execute("""
            INSERT INTO pipelines (id, name, description, nodes_json, edges_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name=excluded.name,
                description=excluded.description,
                nodes_json=excluded.nodes_json,
                edges_json=excluded.edges_json,
                updated_at=excluded.updated_at
        """, (pipe_id, name, desc, json.dumps(nodes), json.dumps(edges), now, now))
        conn.commit()

    return {"id": pipe_id, "name": name, "message": "Pipeline saved successfully."}

@router.get("/list")
def list_saved_pipelines():
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, name, description, created_at, updated_at FROM pipelines ORDER BY updated_at DESC")
        rows = [dict(r) for r in cursor.fetchall()]
        return rows

@router.get("/{pipe_id}")
def get_saved_pipeline(pipe_id: str):
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM pipelines WHERE id = ?", (pipe_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Pipeline not found.")
        d = dict(row)
        d["nodes"] = json.loads(d["nodes_json"] or "[]")
        d["edges"] = json.loads(d["edges_json"] or "[]")
        return d
