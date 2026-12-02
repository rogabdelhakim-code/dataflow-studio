from typing import Optional, List, Dict, Any
from backend.app.models.schema import SchemaTree, TableMetadata, TableProfile
from backend.app.database.meta_db import get_connection
from backend.app.connectors.registry import get_connector

def inspect_connection_schema(conn_id: str) -> SchemaTree:
    cfg = get_connection(conn_id)
    if not cfg:
        raise ValueError(f"Connection ID '{conn_id}' not found.")
    connector = get_connector(cfg)
    return connector.inspect_schema()

def get_table_details(conn_id: str, table_name: str, schema_name: Optional[str] = None) -> TableMetadata:
    cfg = get_connection(conn_id)
    if not cfg:
        raise ValueError(f"Connection ID '{conn_id}' not found.")
    connector = get_connector(cfg)
    return connector.get_table_metadata(table_name, schema_name=schema_name)

def profile_table_data(conn_id: str, table_name: str, schema_name: Optional[str] = None, max_sample_rows: int = 10000) -> TableProfile:
    cfg = get_connection(conn_id)
    if not cfg:
        raise ValueError(f"Connection ID '{conn_id}' not found.")
    connector = get_connector(cfg)
    return connector.profile_table(table_name, schema_name=schema_name, max_sample_rows=max_sample_rows)

def get_er_diagram_data(conn_id: str) -> Dict[str, Any]:
    schema_tree = inspect_connection_schema(conn_id)
    nodes = []
    edges = []
    
    table_map = {}
    for schema_name, tables in schema_tree.schemas.items():
        for t in tables:
            table_map[t.name] = t
            nodes.append({
                "id": t.name,
                "label": t.name,
                "schema": schema_name,
                "columns": [{"name": c.name, "type": c.data_type, "pk": c.primary_key, "nullable": c.nullable} for c in t.columns],
                "rowCount": t.row_count or 0
            })
            for fk in t.foreign_keys:
                edges.append({
                    "id": f"{t.name}_{fk.constrained_column}->{fk.referred_table}_{fk.referred_column}",
                    "source": t.name,
                    "target": fk.referred_table,
                    "sourceHandle": fk.constrained_column,
                    "targetHandle": fk.referred_column,
                    "label": f"{fk.constrained_column} → {fk.referred_column}"
                })

    return {
        "connectionId": conn_id,
        "database": schema_tree.database_name,
        "nodes": nodes,
        "edges": edges
    }
