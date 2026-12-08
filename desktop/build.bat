@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo Активация виртуального окружения...
if exist "..\.venv\Scripts\activate.bat" (
    call "..\.venv\Scripts\activate.bat"
) else if exist ".venv\Scripts\activate.bat" (
    call ".venv\Scripts\activate.bat"
) else (
    echo Внимание: Виртуальное окружение .venv не найдено.
    echo Если библиотеки не установлены глобально, сборка завершится с ошибкой.
)

echo.
echo Очистка старых сборок...
if exist build rmdir /s /q build
if exist dist rmdir /s /q dist
if exist WindyBal_Calc rmdir /s /q WindyBal_Calc

echo.
echo ===== Сборка основного приложения (WindBal_Calc) =====
pyinstaller --clean --noconfirm --onedir --windowed ^
    --name WindBal_Calc ^
    --add-data "app;app" ^
    --collect-all dearpygui ^
    WindBal_Calc.py

echo.
echo ===== Сборка TableViewer =====
pyinstaller --noconfirm --onedir --windowed ^
    --name TableViewer ^
    --collect-all dearpygui ^
    --hidden-import app ^
    --hidden-import app.ballistics ^
    --hidden-import app.constants ^
    --hidden-import app.i18n ^
    --add-data "app;app" ^
    app/table_viewer.py

echo.
echo Копирование TableViewer в папку основного приложения...
copy /Y "dist\TableViewer\TableViewer.exe" "dist\WindBal_Calc\"

echo.
echo Создание папки данных рядом с exe...
if not exist "dist\WindBal_Calc\app\data" mkdir "dist\WindBal_Calc\app\data"
copy /Y "app\data\profiles.json" "dist\WindBal_Calc\app\data\" 2>nul
copy /Y "app\data\session_logs.json" "dist\WindBal_Calc\app\data\" 2>nul
copy /Y "app\data\session_wind.json" "dist\WindBal_Calc\app\data\" 2>nul

echo.
echo Переименование dist в WindyBal_Calc...
rename dist WindyBal_Calc

echo.
echo ============================================
echo   Сборка завершена!
echo   Программа: WindyBal_Calc\WindBal_Calc\WindBal_Calc.exe
echo   TableViewer: WindyBal_Calc\WindBal_Calc\TableViewer.exe
echo ============================================
pause
