import sqlite3
import json
import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from backend.app.config import settings
from backend.app.models.connection import ConnectionConfig, ConnectionResponse
from backend.app.security import encrypt_secret, decrypt_secret, mask_secret

def get_meta_db_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(settings.METADATA_DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 30000;")
    return conn

def init_metadata_db():
    conn = get_meta_db_conn()
    try:
        try:
            conn.execute("PRAGMA journal_mode = WAL;")
        except Exception:
            pass
        cursor = conn.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS connections (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                environment TEXT NOT NULL,
                connector_type TEXT NOT NULL,
                host TEXT,
                port INTEGER,
                database TEXT,
                username TEXT,
                password_encrypted TEXT,
                ssl INTEGER DEFAULT 0,
                file_path TEXT,
                options_json TEXT,
                is_active INTEGER DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS pipelines (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                nodes_json TEXT NOT NULL,
                edges_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                pipeline_id TEXT,
                pipeline_name TEXT,
                status TEXT NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT,
                duration_sec REAL,
                rows_read INTEGER DEFAULT 0,
                rows_written INTEGER DEFAULT 0,
                rows_rejected INTEGER DEFAULT 0,
                metrics_json TEXT,
                logs_json TEXT,
                error_message TEXT
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS dashboards (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT,
                organization TEXT,
                layout_json TEXT,
                cards_json TEXT,
                refresh_sec INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS schedules (
                id TEXT PRIMARY KEY,
                pipeline_id TEXT,
                pipeline_name TEXT,
                cron_expr TEXT,
                interval_type TEXT,
                is_active INTEGER DEFAULT 1,
                last_run_at TEXT,
                next_run_at TEXT,
                created_at TEXT NOT NULL
            )
        """)
        conn.commit()
    finally:
        conn.close()
    _migrate_legacy_secrets_if_needed()


def _migrate_legacy_secrets_if_needed():
    """Re-encrypts any secrets saved under the old fallback key to the active per-machine key."""
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT value FROM settings WHERE key = 'master_key_migrated'")
        row = cursor.fetchone()
        if row and row["value"] == "1":
            return

        # Re-encrypt connection passwords
        cursor.execute("SELECT id, password_encrypted FROM connections WHERE password_encrypted IS NOT NULL AND password_encrypted != ''")
        for c_row in cursor.fetchall():
            plain = decrypt_secret(c_row["password_encrypted"])
            if plain:
                cursor.execute(
                    "UPDATE connections SET password_encrypted = ? WHERE id = ?",
                    (encrypt_secret(plain), c_row["id"])
                )

        # Re-encrypt OpenRouter key if present
        cursor.execute("SELECT value FROM settings WHERE key = 'openrouter_api_key'")
        ai_row = cursor.fetchone()
        if ai_row and ai_row["value"]:
            plain_ai = decrypt_secret(ai_row["value"])
            if plain_ai:
                cursor.execute(
                    "UPDATE settings SET value = ?, updated_at = ? WHERE key = 'openrouter_api_key'",
                    (encrypt_secret(plain_ai), datetime.now().isoformat())
                )

        cursor.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES ('master_key_migrated', '1', ?) "
            "ON CONFLICT(key) DO UPDATE SET value='1', updated_at=excluded.updated_at",
            (datetime.now().isoformat(),)
        )
        conn.commit()

# Connection CRUD
def save_connection(config: ConnectionConfig) -> ConnectionConfig:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        encrypted_pw = encrypt_secret(config.password or "") if config.password else None
        cursor.execute("""
            INSERT INTO connections (
                id, name, environment, connector_type, host, port, database,
                username, password_encrypted, ssl, file_path, options_json, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name=excluded.name,
                environment=excluded.environment,
                connector_type=excluded.connector_type,
                host=excluded.host,
                port=excluded.port,
                database=excluded.database,
                username=excluded.username,
                password_encrypted=COALESCE(excluded.password_encrypted, connections.password_encrypted),
                ssl=excluded.ssl,
                file_path=excluded.file_path,
                options_json=excluded.options_json,
                is_active=excluded.is_active,
                updated_at=excluded.updated_at
        """, (
            config.id, config.name, config.environment, config.connector_type,
            config.host, config.port, config.database, config.username,
            encrypted_pw, 1 if config.ssl else 0, config.file_path,
            json.dumps(config.options), 1 if config.is_active else 0,
            config.created_at, config.updated_at
        ))
        conn.commit()
    return config

def get_connection(connection_id: str) -> Optional[ConnectionConfig]:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM connections WHERE id = ?", (connection_id,))
        row = cursor.fetchone()
        if not row:
            return None
        decrypted_pw = decrypt_secret(row["password_encrypted"] or "") if row["password_encrypted"] else None
        return ConnectionConfig(
            id=row["id"],
            name=row["name"],
            environment=row["environment"],
            connector_type=row["connector_type"],
            host=row["host"],
            port=row["port"],
            database=row["database"],
            username=row["username"],
            password=decrypted_pw,
            ssl=bool(row["ssl"]),
            file_path=row["file_path"],
            options=json.loads(row["options_json"] or "{}"),
            is_active=bool(row["is_active"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"]
        )

def list_connections() -> List[ConnectionResponse]:
    init_metadata_db()
    connections = []
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM connections ORDER BY created_at DESC")
        for row in cursor.fetchall():
            masked_pw = None
            if row["password_encrypted"]:
                raw_pw = decrypt_secret(row["password_encrypted"])
                masked_pw = mask_secret(raw_pw)
            connections.append(ConnectionResponse(
                id=row["id"],
                name=row["name"],
                environment=row["environment"],
                connector_type=row["connector_type"],
                host=row["host"],
                port=row["port"],
                database=row["database"],
                username=row["username"],
                ssl=bool(row["ssl"]),
                file_path=row["file_path"],
                options=json.loads(row["options_json"] or "{}"),
                is_active=bool(row["is_active"]),
                created_at=row["created_at"],
                updated_at=row["updated_at"],
                password_masked=masked_pw
            ))
    return connections

def delete_connection(connection_id: str) -> bool:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM connections WHERE id = ?", (connection_id,))
        conn.commit()
        return cursor.rowcount > 0

# App Settings CRUD
def set_app_setting(key: str, value: str):
    init_metadata_db()
    from datetime import datetime
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
        """, (key, value, datetime.now().isoformat()))
        conn.commit()

def get_app_setting(key: str) -> Optional[str]:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT value FROM settings WHERE key = ?", (key,))
        row = cursor.fetchone()
        return row["value"] if row else None

# Job History CRUD
def save_job_execution(
    job_id: str,
    pipeline_id: Optional[str],
    pipeline_name: Optional[str],
    status: str,
    start_time: str,
    end_time: Optional[str] = None,
    duration_sec: float = 0.0,
    rows_read: int = 0,
    rows_written: int = 0,
    rows_rejected: int = 0,
    error_message: Optional[str] = None,
    metrics: Optional[Dict[str, Any]] = None
):
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO jobs (
                id, pipeline_id, pipeline_name, status, start_time, end_time,
                duration_sec, rows_read, rows_written, rows_rejected, metrics_json, error_message
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                status=excluded.status,
                end_time=excluded.end_time,
                duration_sec=excluded.duration_sec,
                rows_read=excluded.rows_read,
                rows_written=excluded.rows_written,
                rows_rejected=excluded.rows_rejected,
                metrics_json=excluded.metrics_json,
                error_message=excluded.error_message
        """, (
            job_id, pipeline_id, pipeline_name, status, start_time, end_time,
            duration_sec, rows_read, rows_written, rows_rejected,
            json.dumps(metrics or {}), error_message
        ))
        conn.commit()

def list_job_executions(limit: int = 50) -> List[Dict[str, Any]]:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM jobs ORDER BY start_time DESC LIMIT ?", (limit,))
        return [dict(row) for row in cursor.fetchall()]

# Dashboards CRUD
def save_dashboard(data: Dict[str, Any]) -> Dict[str, Any]:
    init_metadata_db()
    d_id = data.get("id") or f"dash-{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now().isoformat()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO dashboards (
                id, title, description, organization, layout_json, cards_json, refresh_sec, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title=excluded.title,
                description=excluded.description,
                organization=excluded.organization,
                layout_json=excluded.layout_json,
                cards_json=excluded.cards_json,
                refresh_sec=excluded.refresh_sec,
                updated_at=excluded.updated_at
        """, (
            d_id,
            data.get("title", "Untitled Dashboard"),
            data.get("description", ""),
            data.get("organization", "Personal Analysis"),
            json.dumps(data.get("layout", {})),
            json.dumps(data.get("cards", [])),
            data.get("refreshSec", 0),
            data.get("createdAt", now_iso),
            now_iso
        ))
        conn.commit()
    return get_dashboard(d_id)

def get_dashboard(dashboard_id: str) -> Optional[Dict[str, Any]]:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM dashboards WHERE id = ?", (dashboard_id,))
        row = cursor.fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "title": row["title"],
            "description": row["description"],
            "organization": row["organization"],
            "layout": json.loads(row["layout_json"] or "{}"),
            "cards": json.loads(row["cards_json"] or "[]"),
            "refreshSec": row["refresh_sec"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"]
        }

def list_dashboards() -> List[Dict[str, Any]]:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM dashboards ORDER BY updated_at DESC")
        res = []
        for row in cursor.fetchall():
            res.append({
                "id": row["id"],
                "title": row["title"],
                "description": row["description"],
                "organization": row["organization"],
                "cardsCount": len(json.loads(row["cards_json"] or "[]")),
                "refreshSec": row["refresh_sec"],
                "createdAt": row["created_at"],
                "updatedAt": row["updated_at"]
            })
        return res

def delete_dashboard(dashboard_id: str) -> bool:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM dashboards WHERE id = ?", (dashboard_id,))
        conn.commit()
        return cursor.rowcount > 0

# Schedules CRUD
def save_schedule(data: Dict[str, Any]) -> Dict[str, Any]:
    init_metadata_db()
    s_id = data.get("id") or f"sched-{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now().isoformat()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO schedules (
                id, pipeline_id, pipeline_name, cron_expr, interval_type, is_active, last_run_at, next_run_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                pipeline_id=excluded.pipeline_id,
                pipeline_name=excluded.pipeline_name,
                cron_expr=excluded.cron_expr,
                interval_type=excluded.interval_type,
                is_active=excluded.is_active,
                last_run_at=excluded.last_run_at,
                next_run_at=excluded.next_run_at
        """, (
            s_id,
            data.get("pipelineId"),
            data.get("pipelineName", "Pipeline"),
            data.get("cronExpr", "0 * * * *"),
            data.get("intervalType", "hourly"),
            1 if data.get("isActive", True) else 0,
            data.get("lastRunAt"),
            data.get("nextRunAt"),
            now_iso
        ))
        conn.commit()
    return {"id": s_id, **data}

def list_schedules() -> List[Dict[str, Any]]:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM schedules ORDER BY created_at DESC")
        res = []
        for row in cursor.fetchall():
            res.append({
                "id": row["id"],
                "pipelineId": row["pipeline_id"],
                "pipelineName": row["pipeline_name"],
                "cronExpr": row["cron_expr"],
                "intervalType": row["interval_type"],
                "isActive": bool(row["is_active"]),
                "lastRunAt": row["last_run_at"],
                "nextRunAt": row["next_run_at"],
                "createdAt": row["created_at"]
            })
        return res

def delete_schedule(schedule_id: str) -> bool:
    init_metadata_db()
    with get_meta_db_conn() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM schedules WHERE id = ?", (schedule_id,))
        conn.commit()
        return cursor.rowcount > 0


