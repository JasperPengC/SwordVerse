@echo off
cd /d "%~dp0"

set "PORT="
for %%P in (8765 8766 8767 8768 8769 5173 5174 3000 3001 9090 9150) do (
    if not defined PORT (
        python -c "import socket; s=socket.socket(); s.bind(('127.0.0.1', %%P)); s.close()" >nul 2>nul && set "PORT=%%P"
    )
)

if not defined PORT (
    echo No available local port found. Please make sure Python 3 is installed and try again.
    pause
    exit /b 1
)

set "URL=http://127.0.0.1:%PORT%/"
set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"
set "CHROME_X86=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

start "SwordVerse Server" cmd /k python -m http.server %PORT% --bind 127.0.0.1
%SystemRoot%\System32\timeout.exe /t 1 /nobreak >nul

if exist "%CHROME%" (
    start "" "%CHROME%" "%URL%"
) else if exist "%CHROME_X86%" (
    start "" "%CHROME_X86%" "%URL%"
) else if exist "%EDGE%" (
    start "" "%EDGE%" "%URL%"
) else (
    start "" "%URL%"
)
