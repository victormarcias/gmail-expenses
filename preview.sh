#!/bin/bash
# Serves web/ on http://localhost:8080 and opens it. Ctrl+C stops it.
# Usage: ./preview.sh [port]

cd "$(dirname "$0")/web" || exit 1
PORT="${1:-8080}"

(sleep 1 && open "http://localhost:$PORT") &
python3 -m http.server "$PORT"
