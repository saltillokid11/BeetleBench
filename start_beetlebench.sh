#!/usr/bin/env bash
# Launch BeetleBench — Hardware, Firmware & Embedded Android QA Workbench
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${BEETLEBENCH_PORT:-8765}"

echo "Starting BeetleBench on http://127.0.0.1:${PORT} ..."
if command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "http://127.0.0.1:${PORT}" >/dev/null 2>&1) &
elif command -v open >/dev/null 2>&1; then
  (sleep 1 && open "http://127.0.0.1:${PORT}" >/dev/null 2>&1) &
fi
exec python3 "${SCRIPT_DIR}/server.py"
