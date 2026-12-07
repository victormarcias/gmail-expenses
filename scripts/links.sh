#!/usr/bin/env bash
# Gmail Expenses: prints every link of the project: the app, Apps Script,
# Firebase and the repository. The IDs come from .clasp.json and .firebaserc.
# author: @victormarcias
#
# Usage: ./scripts/links.sh   (deploy.sh runs it last)

set -euo pipefail
cd "$(dirname "$0")/.."

for file in .clasp.json .firebaserc; do
  [ -f "$file" ] \
    || { echo "✖ $file is missing: run ./scripts/setup.sh" >&2; exit 1; }
done

project=$(sed -nE 's/.*"default" *: *"([^"]+)".*/\1/p' .firebaserc)
script_id=$(sed -nE 's/.*"scriptId" *: *"([^"]+)".*/\1/p' .clasp.json)
script="https://script.google.com/home/projects/$script_id"
console="https://console.firebase.google.com/project/$project"
repo=$(git remote get-url origin 2>/dev/null || true)

cat <<MSG

App
  https://$project.firebaseapp.com
  http://localhost:8080  (./preview.sh)

Apps Script
  Editor:      $script/edit
  Executions:  $script/executions
  Settings:    $script/settings  (FILE_ID: the sheet's ID)

Firebase
  Console:     $console/overview
  Firestore:   $console/firestore/data
  Hosting:     $console/hosting/sites

Repository
  ${repo%.git}
MSG
