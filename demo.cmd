@echo off
REM G2 Work Brief — full local flow. Run once, then open the link below.
cd /d "%~dp0"
echo [1/2] Starting backend :8787 ...
start "g2-server" cmd /k "node server/index.mjs"
timeout /t 30 /nobreak >nul
echo [2/2] Starting glasses app ...
start "g2-app" cmd /k "npm.cmd run dev"
timeout /t 8 /nobreak >nul
echo.
echo Backend:  http://localhost:8787/health
echo App (open this): http://localhost:5173
echo Simulator: evenhub-simulator.cmd http://localhost:5173
echo Phone on same Wi-Fi: run "ipconfig", then evenhub.cmd qr --url http://YOUR-LAN-IP:5173
echo.
pause
