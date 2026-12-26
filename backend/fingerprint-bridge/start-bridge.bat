@echo off
REM Starts the TTS fingerprint bridge on http://localhost:8001
cd /d "%~dp0"
if not exist venv\Scripts\python.exe (
  echo Creating Python environment...
  py -3.12 -m venv venv || python -m venv venv
  venv\Scripts\python -m pip install -r requirements.txt
)
venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8001
pause
