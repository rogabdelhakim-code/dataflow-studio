@echo off
setlocal enabledelayedexpansion

echo ===================================================
echo        Starting DataFlow Studio Enterprise
echo ===================================================

REM Check Python
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not found in PATH! Please install Python 3.10+
    pause
    exit /b 1
)

REM Configure PATH for portable Node.js if available
if exist "%~dp0tools\nodejs\node.exe" (
    set "PATH=%~dp0tools\nodejs;!PATH!"
)

REM Build frontend if not built yet
if not exist "%~dp0frontend\dist\index.html" (
    echo [INFO] Building frontend production bundle...
    cd "%~dp0frontend"
    call npm run build
    cd "%~dp0"
)

echo [INFO] Initializing metadata and launching DataFlow Studio on http://localhost:8000 ...
start "" "http://localhost:8000"
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
