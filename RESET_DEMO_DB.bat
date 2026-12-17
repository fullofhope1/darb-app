@echo off
title Reset DARB Demo Database
color 0E
echo Resetting DARB database to clean graduation demo state...
echo (Make sure Backend window is closed before resetting!)
echo.
cd /d "%~dp0backend"
node scripts/reset_demo_db.js
echo.
pause
