from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field
from datetime import datetime
import uuid

class EnvironmentEnum:
    LOCAL = "LOCAL"
    DEVELOPMENT = "DEVELOPMENT"
    TEST = "TEST"
    PRODUCTION = "PRODUCTION"
    CUSTOM = "CUSTOM"

class ConnectionConfig(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    environment: str = EnvironmentEnum.LOCAL
    connector_type: str  # sqlite, postgresql, mysql, mongodb, csv, xlsx, json, txt
    host: Optional[str] = None
    port: Optional[int] = None
    database: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    ssl: bool = False
    file_path: Optional[str] = None
    options: Dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True
    created_at: str = Field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now().isoformat())

class ConnectionResponse(BaseModel):
    id: str
    name: str
    environment: str
    connector_type: str
    host: Optional[str] = None
    port: Optional[int] = None
    database: Optional[str] = None
    username: Optional[str] = None
    ssl: bool = False
    file_path: Optional[str] = None
    options: Dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True
    created_at: str
    updated_at: str
    password_masked: Optional[str] = None

class DiagnosticCheck(BaseModel):
    name: str
    status: str  # "ok", "failed", "warning", "skipped"
    latency_ms: Optional[float] = None
    message: str
    details: Optional[str] = None

class DiagnosticResult(BaseModel):
    success: bool
    connection_id: Optional[str] = None
    connection_name: str
    connector_type: str
    checks: List[DiagnosticCheck]
    troubleshooting_tips: List[str]
    timestamp: str = Field(default_factory=lambda: datetime.now().isoformat())
