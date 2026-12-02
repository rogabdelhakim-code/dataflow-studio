@echo off
setlocal enabledelayedexpansion

echo ===================================================
echo   Starting DataFlow Studio (Development Mode)
echo ===================================================

if exist "%~dp0tools\nodejs\node.exe" (
    set "PATH=%~dp0tools\nodejs;!PATH!"
)

echo Starting FastAPI Backend on http://localhost:8000 ...
start "DataFlow Backend" cmd /k "python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload"

echo Starting Vite Dev Server on http://localhost:5173 ...
cd "%~dp0frontend"
start "DataFlow Frontend" cmd /k "npm run dev"
cd "%~dp0"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"
