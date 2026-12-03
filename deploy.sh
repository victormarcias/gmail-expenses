#!/usr/bin/env bash
# Gmail Expenses: deploys the code to Apps Script. Uploads it, then creates
# the web app that serves the manual entry app's API the first time, or moves
# it to a new version, so its URL never changes. Prints the API URL (and
# copies it) and the Apps Script project URL. With --open it also opens the
# project in the browser, to run dryRun() there.
# author: @victormarcias
#
# Usage: ./deploy.sh [--open]

set -euo pipefail
cd "$(dirname "$0")"

command -v clasp >/dev/null \
  || { echo "✖ clasp is missing: run ./scripts/setup.sh" >&2; exit 1; }

clasp() { command clasp --user gmail-expenses "$@"; }

DESCRIPTION="Gmail Expenses web app"

open=false
case "${1:-}" in
  '') ;;
  --open) open=true ;;
  *) echo "Usage: ./deploy.sh [--open]" >&2; exit 1 ;;
esac

./scripts/login.sh

# The version this deploy creates, written into the code before it goes up so
# the app can show it
last=$(clasp list-versions | sed -nE 's/^([0-9]+) .*/\1/p' | sort -n |
  tail -n 1)
version=$((${last:-0} + 1))
cat > source/Version.gs <<GS
// Written by deploy.sh
const DEPLOY_VERSION = $version;
GS

clasp push --force

# The deployment made by this script, found by its description. Deployment
# IDs are long tokens; the HEAD one has no version and is never this one.
id=$(clasp deployments 2>/dev/null | grep -F "$DESCRIPTION" |
  grep -oE '[A-Za-z0-9_-]{30,}' | head -n 1 || true)

if [[ -n "$id" ]]; then
  echo "Updating the existing web app…"
  clasp redeploy "$id" --description "$DESCRIPTION"
else
  echo "Creating the web app…"
  id=$(clasp deploy --description "$DESCRIPTION" |
    grep -oE '[A-Za-z0-9_-]{30,}' | head -n 1)
  [[ -n "$id" ]] || { echo "✖ couldn't read the deployment ID" >&2; exit 1; }
fi

url="https://script.google.com/macros/s/$id/exec"
command -v pbcopy >/dev/null && printf '%s' "$url" | pbcopy

script_id=$(sed -nE 's/.*"scriptId" *: *"([^"]+)".*/\1/p' .clasp.json)
project="https://script.google.com/home/projects/$script_id/edit"

cat <<MSG

✔ API ready (URL copied to the clipboard):
  $url

Apps Script project:
  $project

The app's Ajustes take this URL and the API_KEY of Script Properties.
MSG

if $open; then clasp open-script; fi
