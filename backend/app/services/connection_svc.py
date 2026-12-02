from typing import List, Optional
from backend.app.models.connection import ConnectionConfig, ConnectionResponse, DiagnosticResult
from backend.app.database.meta_db import save_connection, get_connection, list_connections, delete_connection
from backend.app.connectors.registry import get_connector

def get_all_connections() -> List[ConnectionResponse]:
    return list_connections()

def get_connection_by_id(conn_id: str) -> Optional[ConnectionConfig]:
    return get_connection(conn_id)

def create_or_update_connection(config: ConnectionConfig) -> ConnectionConfig:
    return save_connection(config)

def remove_connection(conn_id: str) -> bool:
    return delete_connection(conn_id)

def test_connection_by_config(config: ConnectionConfig) -> DiagnosticResult:
    try:
        connector = get_connector(config)
        return connector.test_connection()
    except Exception as e:
        from backend.app.models.connection import DiagnosticCheck
        return DiagnosticResult(
            success=False,
            connection_name=config.name,
            connector_type=config.connector_type,
            checks=[DiagnosticCheck(
                name="Initialization Error",
                status="failed",
                message=f"Failed to initialize connector: {str(e)}",
                details=str(e)
            )],
            troubleshooting_tips=[f"Check connection parameters for {config.connector_type.upper()}.", str(e)]
        )

def test_connection_by_id(conn_id: str) -> DiagnosticResult:
    conn = get_connection(conn_id)
    if not conn:
        from backend.app.models.connection import DiagnosticCheck
        return DiagnosticResult(
            success=False,
            connection_id=conn_id,
            connection_name="Unknown",
            connector_type="unknown",
            checks=[DiagnosticCheck(
                name="Connection Lookup",
                status="failed",
                message=f"Connection ID '{conn_id}' was not found.",
                details="Record does not exist in metadata database."
            )],
            troubleshooting_tips=["Select an existing connection."]
        )
    return test_connection_by_config(conn)
