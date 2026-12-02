from fastapi import APIRouter, HTTPException
from typing import List
from backend.app.models.connection import ConnectionConfig, ConnectionResponse, DiagnosticResult
from backend.app.services.connection_svc import (
    get_all_connections, get_connection_by_id, create_or_update_connection,
    remove_connection, test_connection_by_config, test_connection_by_id
)

router = APIRouter(prefix="/connections", tags=["Connections"])

@router.get("", response_model=List[ConnectionResponse])
def list_all_connections():
    return get_all_connections()

@router.post("", response_model=ConnectionResponse)
def save_conn(config: ConnectionConfig):
    saved = create_or_update_connection(config)
    return ConnectionResponse(
        id=saved.id,
        name=saved.name,
        environment=saved.environment,
        connector_type=saved.connector_type,
        host=saved.host,
        port=saved.port,
        database=saved.database,
        username=saved.username,
        ssl=saved.ssl,
        file_path=saved.file_path,
        options=saved.options,
        is_active=saved.is_active,
        created_at=saved.created_at,
        updated_at=saved.updated_at,
        password_masked="••••••••" if saved.password else None
    )

@router.get("/{conn_id}", response_model=ConnectionResponse)
def get_one_connection(conn_id: str):
    from backend.app.security import mask_secret
    conn = get_connection_by_id(conn_id)
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found")
    return ConnectionResponse(
        id=conn.id,
        name=conn.name,
        environment=conn.environment,
        connector_type=conn.connector_type,
        host=conn.host,
        port=conn.port,
        database=conn.database,
        username=conn.username,
        ssl=conn.ssl,
        file_path=conn.file_path,
        options=conn.options,
        is_active=conn.is_active,
        created_at=conn.created_at,
        updated_at=conn.updated_at,
        password_masked=mask_secret(conn.password) if conn.password else None
    )

@router.delete("/{conn_id}")
def delete_one_connection(conn_id: str):
    success = remove_connection(conn_id)
    if not success:
        raise HTTPException(status_code=404, detail="Connection not found")
    return {"success": True, "deletedId": conn_id}

@router.post("/test", response_model=DiagnosticResult)
def test_new_connection(config: ConnectionConfig):
    return test_connection_by_config(config)

@router.post("/{conn_id}/test", response_model=DiagnosticResult)
def test_existing_connection(conn_id: str):
    return test_connection_by_id(conn_id)
