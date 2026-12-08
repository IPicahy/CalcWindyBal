@echo off
setlocal enabledelayedexpansion

:: Фиксируем рабочую папку на папку со скриптом (даже при запуске от имени администратора)
cd /d "%~dp0"

echo ============================================================
echo   Windy Calc - Hosting Deployer (SprintHost)
echo   Folder: %CD%
echo ============================================================
echo.

echo [1/2] Checking web build...
if not exist "client\dist\index.html" (
    echo Building project...
    call npm run build --prefix client
) else (
    echo Build already exists in client\dist.
)

echo.
echo [2/2] Uploading files to SprintHost...
python deploy.py

echo.
echo ============================================================
pause
