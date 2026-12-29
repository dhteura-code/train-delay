@echo off
cd /d "%~dp0"
call npm run update-schedule && call npm run publish-app
pause
