#!/usr/bin/env bash
# Hazri Khata: one command to run the app on http://localhost:3000. No keys or .env needed.
#   1. Docker (Docker Desktop, Docker Engine, OrbStack, Colima…): docker compose up --build
#   2. No Docker? Node.js 22+: builds and runs it directly.
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-3000}"
URL="http://localhost:${PORT}"

say() { printf '\n\033[1;32m▶ %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

open_when_ready() {
  # wait in the background, then open the browser (best effort)
  (
    for _ in $(seq 1 180); do
      if curl -fsS "${URL}/api/health" >/dev/null 2>&1; then
        printf '\n\033[1;32m✓ Hazri Khata is running: %s  (use Chrome or Edge, allow the mic)\033[0m\n\n' "$URL"
        if command -v open >/dev/null 2>&1; then open "$URL"
        elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
        fi
        exit 0
      fi
      sleep 2
    done
  ) &
}

compose_cmd() {
  if docker compose version >/dev/null 2>&1; then echo "docker compose"
  elif command -v docker-compose >/dev/null 2>&1; then echo "docker-compose"
  fi
}

# ---- 1. Docker ----
if command -v docker >/dev/null 2>&1; then
  if docker info >/dev/null 2>&1; then
    COMPOSE="$(compose_cmd)"
    if [ -n "$COMPOSE" ]; then
      say "Starting with Docker ($COMPOSE up --build). First build takes a few minutes. Ctrl+C to stop."
      open_when_ready
      exec $COMPOSE up --build
    fi
    say "Docker is installed but the Compose plugin is missing; trying Node.js instead."
  else
    say "Docker is installed but not running. Start Docker Desktop (or your Docker engine) and re-run, or continue with Node.js."
  fi
fi

# ---- 2. Node.js fallback ----
command -v node >/dev/null 2>&1 || fail "Need Docker (https://docs.docker.com/get-docker/) or Node.js 22+ (https://nodejs.org)."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || fail "Node.js 22+ needed (found $(node -v)). Or install Docker."

if command -v pnpm >/dev/null 2>&1; then PNPM="pnpm"
elif command -v corepack >/dev/null 2>&1; then PNPM="corepack pnpm"
else PNPM="npx -y pnpm@12.21.0"
fi

say "Installing dependencies ($PNPM install)…"
$PNPM install --frozen-lockfile
say "Building…"
$PNPM build

say "Starting on $URL (demo data, no keys). Ctrl+C to stop."
open_when_ready
export PORT DEMO_MODE="${DEMO_MODE:-true}" WEB_DIST="$PWD/apps/web/dist" DATABASE_PATH="${DATABASE_PATH:-$PWD/data/hazri.db}"
exec node apps/server/dist/main.js
