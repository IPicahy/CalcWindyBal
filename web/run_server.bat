@echo off
chcp 65001 >nul
title Windy Calc Server - http://localhost:3001
cd /d "%~dp0"

echo ============================================================
echo   Windy Calc Web - Ballistic Station (v2.0)
echo   Server with SQLite database and WebSocket
echo   URL: http://localhost:3001
echo ============================================================
echo.

REM 1. Check Node.js
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" (
        set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
    ) else if exist "%ProgramFiles%\nodejs\node.exe" (
        set "PATH=%ProgramFiles%\nodejs;%PATH%"
    ) else (
        echo [ERROR] Node.js not found!
        echo Please download and install Node.js: https://nodejs.org/
        echo.
        pause
        exit /b 1
    )
)

REM 2. Check server build
if not exist "server\dist\index.js" (
    echo [INFO] Server not built. Building...
    call npm run build:server
)
if not exist "server\dist\index.js" (
    echo [ERROR] Server build failed!
    pause
    exit /b 1
)

REM 3. Check web build
if not exist "client\dist\index.html" (
    echo [INFO] Web client not built. Building...
    call npm run build:web
)
if not exist "client\dist\index.html" (
    echo [ERROR] Web build failed!
    pause
    exit /b 1
)

echo [OK] Starting server on port 3001...
echo Opening browser: http://localhost:3001
echo.
echo To stop the server close this window or press Ctrl + C.
echo ------------------------------------------------------------

start "" "http://localhost:3001"

node server/dist/index.js
pause