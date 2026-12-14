@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "URL=http://127.0.0.1:8765/"
curl.exe --noproxy "*" -fsS --max-time 2 "%URL%api/status" 2>nul | findstr /C:"last_available" >nul
if not errorlevel 1 goto open
if not exist ".venv\Scripts\python.exe" goto problem
start "QNYZ monitor - close to stop" /min ".venv\Scripts\python.exe" -u app.py --no-reload --host 127.0.0.1 --port 8765
curl.exe --noproxy "*" -fsS --retry-connrefused --retry 20 --retry-delay 1 --max-time 2 "%URL%api/status" 2>nul | findstr /C:"last_available" >nul
if not errorlevel 1 goto open
:problem
echo Could not open QNYZ Monitor. Check port 8765 and the .venv folder.
pause
exit /b 1
:open
start "" "%URL%"
