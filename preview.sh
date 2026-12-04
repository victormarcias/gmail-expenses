#!/bin/bash
# Serves public/ on http://localhost:8080 with the Firebase project's
# configuration, and opens it. Ctrl+C stops it.
# Usage: ./preview.sh [port]

cd "$(dirname "$0")" || exit 1
PORT="${1:-8080}"

(sleep 3 && open "http://localhost:$PORT") &
firebase serve --only hosting --port "$PORT"
