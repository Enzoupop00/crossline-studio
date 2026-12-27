@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Installe d abord Node.js : https://nodejs.org & pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npx electron-builder --win || (pause & exit /b 1)
explorer dist
pause
