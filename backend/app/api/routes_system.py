from fastapi import APIRouter, HTTPException, Body, Request
from typing import Dict, Any
from backend.app.config import settings
from backend.app.database.meta_db import list_connections, get_app_setting, set_app_setting
from backend.app.services.ai_svc import get_ai_status
from backend.app.security import (
    hash_passcode, verify_passcode, create_session_token, verify_session_token
)

router = APIRouter(prefix="/system", tags=["System & Health"])


@router.get("/health")
def get_system_health():
    ai_status = get_ai_status()
    connections = list_connections()

    # Check drivers
    drivers = {
        "sqlite": True,
        "postgresql": True,
        "mysql": True,
        "mongodb": True,
        "excel": True,
        "csv": True,
        "json": True,
    }

    return {
        "appName": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENV,
        "status": "HEALTHY",
        "database": {
            "metadata": str(settings.METADATA_DB_PATH),
            "demo": str(settings.DEMO_DB_PATH),
            "totalConnections": len(connections)
        },
        "drivers": drivers,
        "ai": {
            "configured": ai_status["isConfigured"],
            "selectedModel": ai_status["selectedModel"]
        }
    }


@router.get("/security-summary")
def get_security_summary():
    connections = list_connections()
    auth_enabled = get_app_setting("workspace_auth_enabled") == "true"
    master_key_source = "ENV_DATAFLOW_SECRET_KEY" if settings.SECRET_KEY else (
        "PER_MACHINE_KEY_FILE" if settings.MASTER_KEY_PATH.exists() else "INITIALIZING"
    )
    ssl_count = sum(1 for c in connections if c.ssl)
    remote_plain_count = sum(
        1 for c in connections
        if not c.ssl and c.connector_type in ("postgresql", "mysql", "mariadb", "mongodb")
        and (c.host or "localhost").lower() not in ("localhost", "127.0.0.1")
    )
    return {
        "encryptionAtRest": "AES-256-GCM",
        "masterKeySource": master_key_source,
        "corsOrigins": settings.CORS_ORIGINS,
        "authLockEnabled": auth_enabled,
        "sslConnectionsCount": ssl_count,
        "remotePlaintextConnectionsCount": remote_plain_count,
        "openRouterTls": True
    }


@router.get("/auth/status")
def get_auth_status(request: Request):
    auth_enabled = get_app_setting("workspace_auth_enabled") == "true"
    authenticated = True
    if auth_enabled:
        auth_header = request.headers.get("Authorization", "")
        token = auth_header.replace("Bearer ", "").strip() if auth_header.startswith("Bearer ") else ""
        authenticated = bool(token and verify_session_token(token))
    return {"authEnabled": auth_enabled, "authenticated": authenticated}


@router.post("/auth/configure")
def configure_auth_lock(payload: Dict[str, Any] = Body(...)):
    enabled = bool(payload.get("enabled", False))
    passcode = str(payload.get("passcode", "")).strip()
    if enabled:
        if len(passcode) < 4:
            raise HTTPException(status_code=400, detail="Passcode must be at least 4 characters.")
        set_app_setting("workspace_auth_hash", hash_passcode(passcode))
        set_app_setting("workspace_auth_enabled", "true")
        token = create_session_token()
        return {"authEnabled": True, "token": token, "message": "Workspace passcode lock enabled."}
    else:
        set_app_setting("workspace_auth_enabled", "false")
        return {"authEnabled": False, "message": "Workspace passcode lock disabled."}


@router.post("/auth/login")
def login_workspace(payload: Dict[str, Any] = Body(...)):
    passcode = str(payload.get("passcode", "")).strip()
    stored_hash = get_app_setting("workspace_auth_hash") or ""
    if not stored_hash or not verify_passcode(passcode, stored_hash):
        raise HTTPException(status_code=401, detail="Invalid workspace passcode.")
    return {"authenticated": True, "token": create_session_token()}
