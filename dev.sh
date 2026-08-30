#!/usr/bin/env bash
# Wright — dev orchestration (bash equivalent of the PowerShell Makefile).
# Runs the FastAPI backend (:8000) and the Vite frontend (:5173) together.
# Ctrl-C stops both. Usage: ./dev.sh [backend|frontend]  (no arg = both)

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

VENV=".venv"
PY="$VENV/bin/python"

run_backend() {
  if [ ! -d "$VENV" ]; then
    echo "==> No venv found at $VENV — creating one and installing backend deps"
    python3 -m venv "$VENV"
    "$PY" -m pip install --upgrade pip
    "$PY" -m pip install -r backend/requirements.txt
  fi
  cd backend
  exec ../"$PY" -m uvicorn app:app --reload --port 8000
}

run_frontend() {
  cd frontend
  if [ ! -d node_modules ]; then
    echo "==> No node_modules found — running npm install"
    npm install
  fi
  exec npm run dev
}

case "${1:-}" in
  backend) run_backend ;;
  frontend) run_frontend ;;
  "")
    # Run both concurrently; Ctrl-C (SIGINT) kills the whole group.
    trap 'kill 0' SIGINT SIGTERM EXIT
    ( run_backend ) &
    ( run_frontend ) &
    wait
    ;;
  *)
    echo "Usage: $0 [backend|frontend]" >&2
    exit 1
    ;;
esac
