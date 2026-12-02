@echo off
echo ===================================================
echo        Stopping DataFlow Studio
echo ===================================================

for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8000') do (
    echo Terminating backend process PID: %%a
    taskkill /F /PID %%a >nul 2>&1
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5173') do (
    echo Terminating dev frontend process PID: %%a
    taskkill /F /PID %%a >nul 2>&1
)

echo DataFlow Studio stopped successfully.
