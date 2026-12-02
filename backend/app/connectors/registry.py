from typing import Dict, Type
from backend.app.connectors.base import BaseConnector
from backend.app.connectors.sqlite_conn import SQLiteConnector
from backend.app.connectors.file_conn import FileConnector
from backend.app.connectors.postgres_conn import PostgreSQLConnector
from backend.app.connectors.mysql_conn import MySQLConnector
from backend.app.connectors.mongo_conn import MongoDBConnector
from backend.app.models.connection import ConnectionConfig

CONNECTOR_MAP: Dict[str, Type[BaseConnector]] = {
    "sqlite": SQLiteConnector,
    "csv": FileConnector,
    "xlsx": FileConnector,
    "xls": FileConnector,
    "json": FileConnector,
    "txt": FileConnector,
    "tsv": FileConnector,
    "postgresql": PostgreSQLConnector,
    "postgres": PostgreSQLConnector,
    "mysql": MySQLConnector,
    "mariadb": MySQLConnector,
    "mongodb": MongoDBConnector,
}

def get_connector(config: ConnectionConfig) -> BaseConnector:
    c_type = config.connector_type.lower()
    if c_type not in CONNECTOR_MAP:
        raise ValueError(f"Unsupported connector type: '{config.connector_type}'. Supported types: {list(CONNECTOR_MAP.keys())}")
    connector_cls = CONNECTOR_MAP[c_type]
    return connector_cls(config)
