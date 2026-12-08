@echo off
chcp 65001 >nul
title Windy Calc Web (Vite Dev Mode)
cd /d "%~dp0client"

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" (
        set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
    ) else if exist "%ProgramFiles%\nodejs\node.exe" (
        set "PATH=%ProgramFiles%\nodejs;%PATH%"
    )
)

echo Starting Windy Calc Web (Vite Dev Mode with Hot Reload)...
call npm run dev
pause
