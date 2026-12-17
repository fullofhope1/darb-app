@echo off
title DARB Graduation Demo Launcher
color 0A
echo ============================================================
echo   DARB Secure Cloud-Based Mobile Marketplace - Demo Mode
echo ============================================================
echo.
echo [1/3] Detecting Laptop LAN IP (for Android phone on same Wi-Fi):
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do echo    -> http://%%a:3000/api/v1
echo.
echo [2/3] Starting Backend Cloud API + Web Admin Portal (Port 3000)...
start "DARB Backend (Port 3000)" cmd /k "cd /d "%~dp0backend" && npm.cmd start"
timeout /t 3 /nobreak >nul
echo.
echo [3/3] Starting Flutter Web Application (Port 8080)...
start "DARB Flutter Web (Port 8080)" cmd /k "cd /d "%~dp0mobile_app" && flutter run -d web-server --web-port 8080 --web-hostname 127.0.0.1"
timeout /t 8 /nobreak >nul
start http://127.0.0.1:3000/admin/
start http://127.0.0.1:8080/
echo.
echo ============================================================
echo   READY!
echo   - Mobile Web App : http://127.0.0.1:8080/
echo   - Admin Portal   : http://127.0.0.1:3000/admin/
echo ============================================================
pause
