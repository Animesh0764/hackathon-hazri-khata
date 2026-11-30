@echo off
REM Hazri Khata on Windows: runs the app on http://localhost:3000. No keys or .env needed.
REM Uses Docker Desktop if it is running; otherwise Node.js 22+.
setlocal
cd /d "%~dp0"

docker info >nul 2>&1
if %errorlevel%==0 (
  echo Starting with Docker. First build takes a few minutes. Ctrl+C to stop.
  start "" cmd /c "timeout /t 90 >nul & start http://localhost:3000"
  docker compose up --build
  goto :eof
)

where node >nul 2>&1
if errorlevel 1 (
  echo Need Docker Desktop ^(https://docs.docker.com/get-docker/^) or Node.js 22+ ^(https://nodejs.org^).
  exit /b 1
)

echo Docker is not running. Using Node.js instead.
call corepack pnpm install --frozen-lockfile || exit /b 1
call corepack pnpm build || exit /b 1
set DEMO_MODE=true
set WEB_DIST=%cd%\apps\web\dist
set DATABASE_PATH=%cd%\data\hazri.db
echo Open http://localhost:3000 in Chrome or Edge. Ctrl+C to stop.
node apps\server\dist\main.js
