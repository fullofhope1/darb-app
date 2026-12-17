@echo off
title DARB Live Security & SAST/DAST Demo
color 0B
echo ============================================================
echo   1. Running Backend Security, Functional & TLS 1.3 Tests
echo ============================================================
cd /d "%~dp0backend"
call npm.cmd test
echo.
echo ============================================================
echo   2. Running Dependency Vulnerability Audit (SCA - npm audit)
echo ============================================================
call npm.cmd audit
echo.
echo ============================================================
echo   3. Running SAST + Active DAST Attack Simulation
echo ============================================================
node scripts/run_sast_dast_audit.mjs
echo.
echo ============================================================
echo   4. Running Flutter Static Analysis (SAST)
echo ============================================================
cd /d "%~dp0mobile_app"
call flutter analyze
echo.
echo ============================================================
echo   ALL SECURITY CHECKS COMPLETED!
echo ============================================================
pause
