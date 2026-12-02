import os
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse

from backend.app.config import settings
from backend.app.database.meta_db import init_metadata_db, get_app_setting
from backend.app.security import verify_session_token
from backend.app.database.demo_db import init_demo_environment
from backend.app.api.routes_connections import router as conn_router
from backend.app.api.routes_schema import router as schema_router
from backend.app.api.routes_data import router as data_router
from backend.app.api.routes_pipelines import router as pipeline_router
from backend.app.api.routes_ai import router as ai_router
from backend.app.api.routes_system import router as system_router
from backend.app.api.routes_migration import router as migration_router
from backend.app.api.analytics import router as analytics_router
from backend.app.api.routes_jobs import router as jobs_router, export_router
from backend.app.services.scheduler_runner import BackgroundJobRunner
from backend.app.api.websocket_manager import ws_manager

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: initialize database and demo datasets
    init_metadata_db()
    init_demo_environment()
    try:
        ws_manager.set_loop(asyncio.get_running_loop())
    except Exception:
        pass
    runner = BackgroundJobRunner.get_instance()
    runner.start()
    yield
    # Shutdown
    runner.stop()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Professional ETL & Data Integration Platform",
    lifespan=lifespan
)

# CORS restricted to configured local origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def workspace_auth_middleware(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and not path.startswith("/api/v1/system/auth/") and path != "/api/v1/system/health":
        if get_app_setting("workspace_auth_enabled") == "true":
            auth_header = request.headers.get("Authorization", "")
            token = auth_header.replace("Bearer ", "").strip() if auth_header.startswith("Bearer ") else ""
            if not token or not verify_session_token(token):
                return JSONResponse(status_code=401, content={"detail": "Workspace locked. Please sign in."})
    return await call_next(request)

# Mount REST API
API_V1 = "/api/v1"
app.include_router(conn_router, prefix=API_V1)
app.include_router(schema_router, prefix=API_V1)
app.include_router(data_router, prefix=API_V1)
app.include_router(pipeline_router, prefix=API_V1)
app.include_router(ai_router, prefix=API_V1)
app.include_router(system_router, prefix=API_V1)
app.include_router(migration_router, prefix=API_V1)
app.include_router(analytics_router, prefix=API_V1)
app.include_router(analytics_router)
app.include_router(jobs_router, prefix=API_V1)
app.include_router(jobs_router, prefix="/api")
app.include_router(export_router, prefix=API_V1)
app.include_router(export_router, prefix="/api")

# WebSocket for live job logs & execution streaming
@app.websocket("/ws/jobs")
async def websocket_jobs_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            # Echo or process client command
            await websocket.send_text(f'{{"received": true, "timestamp": "{data}"}}')
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)

# Serve compiled frontend if frontend/dist exists
frontend_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/assets", StaticFiles(directory=str(frontend_dist / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        file_path = frontend_dist / full_path
        if file_path.exists() and file_path.is_file():
            return FileResponse(str(file_path))
        return FileResponse(str(frontend_dist / "index.html"))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host=settings.HOST, port=settings.PORT, reload=True)
