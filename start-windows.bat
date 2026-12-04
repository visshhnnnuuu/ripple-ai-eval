@echo off
setlocal
cd /d "%~dp0"
echo Starting RIPPLE local workspace...
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created .env - review RIPPLE_SESSION_SECRET before production use.
)
if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 goto :error
)
call npm run dev
goto :eof
:error
echo Setup failed. Check that Node.js 20 or newer is installed.
pause
exit /b 1
