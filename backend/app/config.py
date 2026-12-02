import os
from pathlib import Path
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data"
METADATA_DIR = DATA_DIR / "metadata"
DEMO_DIR = DATA_DIR / "demo"
UPLOADS_DIR = DATA_DIR / "uploads"
PROJECTS_DIR = DATA_DIR / "projects"

for folder in [METADATA_DIR, DEMO_DIR, UPLOADS_DIR, PROJECTS_DIR]:
    folder.mkdir(parents=True, exist_ok=True)

class Settings(BaseModel):
    APP_NAME: str = "DataFlow Studio"
    APP_VERSION: str = "1.0.0"
    ENV: str = os.getenv("ENVIRONMENT", "development")
    DATA_DIR: Path = DATA_DIR
    METADATA_DIR: Path = METADATA_DIR
    DEMO_DIR: Path = DEMO_DIR
    UPLOADS_DIR: Path = UPLOADS_DIR
    PROJECTS_DIR: Path = PROJECTS_DIR
    METADATA_DB_PATH: Path = METADATA_DIR / "dataflow_meta.db"
    DEMO_DB_PATH: Path = DEMO_DIR / "dataflow_demo.db"
    MASTER_KEY_PATH: Path = METADATA_DIR / ".master.key"
    OPENROUTER_BASE_URL: str = "https://openrouter.ai/api/v1"
    SECRET_KEY: str = os.getenv("DATAFLOW_SECRET_KEY", "")
    LEGACY_SECRET_KEY: str = "dataflow-studio-default-key-2027"
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

settings = Settings()
