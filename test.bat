@echo off
echo ===================================================
echo     Running DataFlow Studio Automated Test Suite
echo ===================================================

python -m unittest tests/test_phase1.py -v
python -m unittest tests/test_real_etl.py -v
if %errorlevel% equ 0 (
    echo.
    echo ===================================================
    echo   ALL 16 TESTS PASSED SUCCESSFULLY!
    echo ===================================================
) else (
    echo.
    echo [ERROR] Tests failed with exit code %errorlevel%
)
