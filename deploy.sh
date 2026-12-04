#!/usr/bin/env bash
# Gmail Expenses: deploys everything. Uploads the code to Apps Script, and
# publishes the app (public/) and the Firestore rules to Firebase. Prints the
# app's URL and the Apps Script project URL. With --open it also opens the
# project in the browser, to run dryRun() there.
# author: @victormarcias
#
# Usage: ./deploy.sh [--open]

set -euo pipefail
cd "$(dirname "$0")"

for tool in clasp firebase; do
  command -v "$tool" >/dev/null \
    || { echo "✖ $tool is missing: run ./scripts/setup.sh" >&2; exit 1; }
done
for file in .firebaserc firestore.rules; do
  [ -f "$file" ] \
    || { echo "✖ $file is missing: run ./scripts/setup.sh" >&2; exit 1; }
done

clasp() { command clasp --user gmail-expenses "$@"; }

open=false
case "${1:-}" in
  '') ;;
  --open) open=true ;;
  *) echo "Usage: ./deploy.sh [--open]" >&2; exit 1 ;;
esac

./scripts/login.sh
set -a; source .env; set +a
clasp push --force
firebase deploy --only hosting,firestore:rules --account "$CLASP_ACCOUNT"

app=$(sed -nE 's/.*"default" *: *"([^"]+)".*/\1/p' .firebaserc)
script_id=$(sed -nE 's/.*"scriptId" *: *"([^"]+)".*/\1/p' .clasp.json)

cat <<MSG

✔ App:
  https://$app.firebaseapp.com

Apps Script project:
  https://script.google.com/home/projects/$script_id/edit
MSG

if $open; then clasp open-script; fi
