@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. See README.md.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  if not exist "node_modules\.bin\vite.cmd" (
    call npm.cmd ci
    if errorlevel 1 goto error
  )
  call npm.cmd run build
  if errorlevel 1 goto error
)
set HOST=127.0.0.1
set PORT=5194
echo Open http://127.0.0.1:5194/ in your browser.
echo Keep this window open during the demo. Press Ctrl+C to stop.
node server/start.mjs
if errorlevel 1 goto error
exit /b 0
:error
echo If the address is in use, check whether DawaSaathi is already running.
pause
exit /b 1
