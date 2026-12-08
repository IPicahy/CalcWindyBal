@echo off
chcp 65001 >nul
setlocal

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not found in PATH.
    pause
    exit /b 1
)

python "%~dp0site_audit.py" %*
set EXIT_CODE=%errorlevel%

set "ARGS=%*"
if defined ARGS (
    echo %ARGS% | findstr /C:"--no-pause" >nul && exit /b %EXIT_CODE%
    echo %ARGS% | findstr /C:"--help" >nul && exit /b %EXIT_CODE%
    echo %ARGS% | findstr /C:"-h" >nul && exit /b %EXIT_CODE%
)

pause
exit /b %EXIT_CODE%
