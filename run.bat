@echo off
echo ==========================================================
echo Starting BigQuery Release Notes Web Application...
echo ==========================================================
cd /d "%~dp0"
if not exist .venv (
    echo Error: Virtual environment .venv not found.
    echo Please ensure the project was initialized properly.
    pause
    exit /b 1
)
call .venv\Scripts\activate.bat
python app.py
pause
