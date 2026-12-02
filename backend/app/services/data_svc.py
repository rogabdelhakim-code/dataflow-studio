import re
from typing import Optional, Dict, Any, List
import sqlparse
from backend.app.models.schema import TableDataPage
from backend.app.database.meta_db import get_connection
from backend.app.connectors.registry import get_connector

def fetch_table_page(
    conn_id: str,
    table_name: str,
    page: int = 1,
    page_size: int = 50,
    sort_by: Optional[str] = None,
    sort_desc: bool = False,
    filters: Optional[Dict[str, Any]] = None,
    schema_name: Optional[str] = None
) -> TableDataPage:
    cfg = get_connection(conn_id)
    if not cfg:
        raise ValueError(f"Connection ID '{conn_id}' not found.")
    connector = get_connector(cfg)
    return connector.fetch_page(
        table_name=table_name,
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_desc=sort_desc,
        filters=filters,
        schema_name=schema_name
    )

def analyze_sql_safety(sql: str) -> Dict[str, Any]:
    parsed = sqlparse.parse(sql)
    destructive_keywords = ["DROP", "DELETE", "TRUNCATE", "ALTER", "UPDATE"]
    found_destructive = []
    
    clean_sql = re.sub(r'--.*?$|/\*.*?\*/', '', sql, flags=re.MULTILINE).strip().upper()
    tokens = clean_sql.split()

    for kw in destructive_keywords:
        if kw in tokens or any(re.search(r'\b' + kw + r'\b', clean_sql) for _ in [0]):
            found_destructive.append(kw)

    is_destructive = len(found_destructive) > 0
    return {
        "isDestructive": is_destructive,
        "destructiveOperations": found_destructive,
        "safetyLevel": "DESTRUCTIVE" if is_destructive else "SAFE_READ",
        "warning": f"Query contains destructive operation(s): {', '.join(found_destructive)}. Confirmation is required before execution." if is_destructive else None
    }

def execute_custom_sql(conn_id: str, sql: str, limit: int = 1000) -> TableDataPage:
    cfg = get_connection(conn_id)
    if not cfg:
        raise ValueError(f"Connection ID '{conn_id}' not found.")
    connector = get_connector(cfg)
    return connector.execute_query(sql, limit=limit)
