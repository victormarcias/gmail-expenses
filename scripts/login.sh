#!/usr/bin/env bash
# Gmail Expenses: makes sure clasp is signed in as the account in .env
# (CLASP_ACCOUNT), and logs out and in again when it isn't. It uses its own
# named clasp user, so other projects' sessions are left alone.
# author: @victormarcias
#
# Usage: ./scripts/login.sh   (deploy.sh runs it first)

set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || {
  echo "✖ .env is missing: copy .env.example and fill it" >&2
  exit 1
}
set -a
# shellcheck source=../.env.example
source .env
set +a

clasp() { command clasp --user gmail-expenses "$@"; }
: "${CLASP_ACCOUNT:?✖ CLASP_ACCOUNT is empty in .env}"

# clasp fails when no account is stored yet: that must reach the login
# below instead of ending the script
signed_in_as() {
  { clasp show-authorized-user 2>/dev/null || true; } |
    sed -nE 's/.*logged in as ([^ ]+)\.$/\1/p'
}

current=$(signed_in_as)
if [ "$current" != "$CLASP_ACCOUNT" ]; then
  echo "clasp is signed in as ${current:-nobody}: signing in as $CLASP_ACCOUNT"
  clasp logout || true
  clasp login
  current=$(signed_in_as)
  [ "$current" = "$CLASP_ACCOUNT" ] || {
    echo "✖ signed in as ${current:-nobody}, not $CLASP_ACCOUNT" >&2
    exit 1
  }
fi

# The Firebase CLI keeps several accounts; deploy.sh picks this one
grep -qF "$CLASP_ACCOUNT" < <(firebase login:list 2>/dev/null) || {
  echo "Signing the Firebase CLI in as $CLASP_ACCOUNT"
  firebase login:add "$CLASP_ACCOUNT" || firebase login
}
