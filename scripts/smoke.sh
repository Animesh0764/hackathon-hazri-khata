#!/usr/bin/env bash
# Starts the app exactly like a judge would (no .env), checks it serves the real app, then cleans up.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="hk-smoke-$$"
URL="http://localhost:3000"
cleanup() { docker compose -p "$PROJECT" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

if [[ -f .env ]]; then
  echo "note: .env exists locally; smoke test ignores it by using an empty env file"
fi

echo "▶ building and starting (no keys)…"
docker compose -p "$PROJECT" --env-file /dev/null up -d --build

echo "▶ waiting for /api/health…"
for i in $(seq 1 60); do
  if curl -fsS "$URL/api/health" >/dev/null 2>&1; then break; fi
  sleep 1
  if [[ $i -eq 60 ]]; then
    echo "✗ app did not become healthy"; docker compose -p "$PROJECT" logs; exit 1
  fi
done

health=$(curl -fsS "$URL/api/health")
echo "  health: $health"
echo "$health" | grep -q '"ok":true' || { echo "✗ health not ok"; exit 1; }

caps=$(curl -fsS "$URL/api/capabilities")
echo "  capabilities: $caps"
echo "$caps" | grep -q '"llm":false' || { echo "✗ expected no keys"; exit 1; }

page=$(curl -fsS "$URL/")
echo "$page" | grep -q 'data-app="hazri-khata"' || { echo "✗ / is not the app"; exit 1; }

deep=$(curl -fsS "$URL/workers/some-client-route")
echo "$deep" | grep -q 'data-app="hazri-khata"' || { echo "✗ SPA fallback broken"; exit 1; }

echo "✓ smoke test passed"
