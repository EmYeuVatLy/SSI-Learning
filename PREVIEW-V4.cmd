@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js 24 LTS. & pause & exit /b 1)
where npm >nul 2>nul || (echo npm is required. & pause & exit /b 1)
if not exist "node_modules\.bin\vite.cmd" (
  echo Installing dependencies from package-lock.json...
  call npm ci
  if errorlevel 1 goto failed
)
if not defined V4_LEARNER_PORT set "V4_LEARNER_PORT=4181"
if not defined V4_ADMIN_PORT set "V4_ADMIN_PORT=4182"
echo Building V4 and starting the isolated local demo...
echo Learner: http://127.0.0.1:%V4_LEARNER_PORT%/hoc-vien/hieu-suat
echo Admin:   http://127.0.0.1:%V4_ADMIN_PORT%/quan-tri
call npm run preview:qa
if errorlevel 1 goto failed
exit /b 0
:failed
echo Preview could not start. See the error above.
pause
exit /b 1
