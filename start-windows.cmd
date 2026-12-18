@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    py -3.12 -m venv .venv
    if errorlevel 1 goto failed
)
fc /b requirements-windows.txt ".venv\installed-windows.txt" >nul 2>&1
if errorlevel 1 (
    ".venv\Scripts\python.exe" -m pip install -r requirements-windows.txt
    if errorlevel 1 goto failed
    copy /y requirements-windows.txt ".venv\installed-windows.txt" >nul
)
".venv\Scripts\python.exe" phonedeck.py %*
if errorlevel 1 goto failed
exit /b 0
:failed
echo Check that 64-bit Python 3.12 with the py launcher is installed and the bridge port is free.
pause
exit /b 1
