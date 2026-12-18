#!/bin/bash
set -euo pipefail

# Locate project root. The script may run from <project>/scripts or be copied beside the project directory.
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
BASE_DIR="${PROJECT_DIR:-}"
if [ -z "$BASE_DIR" ]; then
  for CANDIDATE in "$SCRIPT_DIR" "$SCRIPT_DIR/.." "$SCRIPT_DIR/ktb" "$SCRIPT_DIR/../ktb"; do
    if [ -f "$CANDIDATE/package.json" ]; then
      BASE_DIR="$( cd "$CANDIDATE" && pwd )"
      break
    fi
  done
fi
if [ -z "$BASE_DIR" ] || [ ! -f "$BASE_DIR/package.json" ]; then
  echo "Cannot locate project root; set PROJECT_DIR explicitly"
  exit 1
fi
PORT="${PORT:-3000}"
echo "Using port: $PORT"

# 先清理旧进程
pm2 delete ktb 2>/dev/null || true

# 启动项目
cd "$BASE_DIR"
export PORT=$PORT
pm2 start npm --name "ktb" -- start -- -p "$PORT"

pm2 status

echo -e "\nPort information:"
echo "Next.js running on port: $PORT"
echo -e "\nTo view logs in real-time, use:"
echo "PM2 logs: pm2 logs ktb"

# AUTH_BEARER may not be exported in the shell even when Next.js loads it from .env.
if [ -z "${AUTH_BEARER:-}" ]; then
  for ENV_FILE in "$BASE_DIR/.env" "$BASE_DIR/.env-product"; do
    if [ -f "$ENV_FILE" ]; then
      AUTH_BEARER="$(grep -E '^AUTH_BEARER=' "$ENV_FILE" | tail -n 1 | cut -d '=' -f2- | sed -e "s/^[\"']//" -e "s/[\"']$//")"
      if [ -n "$AUTH_BEARER" ]; then
        break
      fi
    fi
  done
fi

if [ -z "${AUTH_BEARER:-}" ]; then
  echo "AUTH_BEARER is not configured; cannot initialize cron jobs"
  exit 1
fi

RESPONSE_FILE="$(mktemp)"
trap 'rm -f "$RESPONSE_FILE"' EXIT

echo "Initializing cron jobs..."
INIT_OK=0
HTTP_CODE="000"
for _ in $(seq 1 30); do
  HTTP_CODE="$(curl -sS -o "$RESPONSE_FILE" -w '%{http_code}' \
    --location "http://localhost:$PORT/api/admin/task" \
    --header 'Content-Type: application/json' \
    --header "Authorization: Bearer $AUTH_BEARER" \
    --data '{"func":"init"}' 2>/dev/null || true)"
  if [ "$HTTP_CODE" = "200" ]; then
    INIT_OK=1
    break
  fi
  sleep 2
done

cat "$RESPONSE_FILE" 2>/dev/null || true
echo

if [ "$INIT_OK" != "1" ]; then
  echo "Cron initialization failed with HTTP $HTTP_CODE"
  exit 1
fi

echo "Cron jobs initialized"
