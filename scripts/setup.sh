#!/usr/bin/env bash
# Gmail Expenses: guided setup. Installs clasp and the Firebase CLI, creates
# (or links) the Apps Script project, uploads the code and walks through the
# steps that can only be done in the browser. Safe to run again: it skips what's already done.
# author: @victormarcias
#
# Usage: ./scripts/setup.sh

set -euo pipefail
cd "$(dirname "$0")/.."

bold=$'\e[1m'
dim=$'\e[2m'
reset=$'\e[0m'

step() { printf '\n%s▸ %s%s\n' "$bold" "$1" "$reset"; }
info() { printf '  %s\n' "$1"; }
pause() { read -rp "  ${dim}Press Enter when done…${reset} " _; }
fail() { printf '\n✖ %s\n' "$1" >&2; exit 1; }

open_url() {
  info "Opening $1"
  if command -v open >/dev/null; then open "$1"
  elif command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1
  fi
}

# Puts the value on the clipboard when possible, and always prints it
copy() {
  if command -v pbcopy >/dev/null; then
    printf '%s' "$1" | pbcopy
    info "Copied to the clipboard: $1"
  else
    info "Copy this: $1"
  fi
}

script_id() {
  sed -n 's/.*"scriptId": *"\([^"]*\)".*/\1/p' .clasp.json
}

# Browser steps can't be checked from here, so each one finished is written
# to this git-ignored file and skipped on the next run. Project steps carry
# the script ID, so a new project goes through them again. Deleting the
# file repeats them all.
DONE_FILE=scripts/.setup-done
done_before() { [[ -f $DONE_FILE ]] && grep -qxF "$1" "$DONE_FILE"; }
mark_done() { printf '%s\n' "$1" >> "$DONE_FILE"; }

# 1. clasp -------------------------------------------------------------------

step "clasp (Google's CLI for Apps Script)"
command -v npm >/dev/null \
  || fail "Node.js is needed: install it from https://nodejs.org and re-run."
if command -v clasp >/dev/null; then
  info "Installed ($(clasp --version))."
else
  info "Installing it with npm…"
  npm install -g @google/clasp
fi

if command -v firebase >/dev/null; then
  info "Firebase CLI installed ($(firebase --version))."
else
  info "Installing the Firebase CLI with npm…"
  npm install -g firebase-tools
fi

# Its own named clasp user, so other projects' sessions are left alone
clasp() { command clasp --user gmail-expenses "$@"; }

if grep -q 'logged in as' < <(clasp show-authorized-user 2>&1); then
  info "Already logged in."
else
  info "Log in with the Google account whose Gmail will be read."
  clasp login
fi

step "Apps Script API"
if done_before api; then
  info "Already turned on."
else
  info "Turn on \"Google Apps Script API\" (clasp needs it to upload code)."
  open_url "https://script.google.com/home/usersettings"
  pause
  mark_done api
fi

# 2. Apps Script project -------------------------------------------------------

step "Apps Script project"
if [[ -f .clasp.json ]]; then
  info "Linked to $(script_id)."
else
  read -rp "  Script ID of an existing project (Enter to create one): " id
  if [[ -n "$id" ]]; then
    sed "s/YOUR_SCRIPT_ID/$id/" .clasp.example.json > .clasp.json
  else
    # create-script overwrites appsscript.json and pulls a sample Code.js
    manifest=$(mktemp)
    cp source/appsscript.json "$manifest"
    created=true
    clasp create-script --type standalone --title "Gmail Expenses" \
      --rootDir source || created=false
    mv "$manifest" source/appsscript.json
    rm -f source/Code.js
    $created || fail "clasp couldn't create the project."
  fi
  info "Linked to $(script_id)."
fi

info "Uploading the code…"
clasp push --force

# 3. The sheet -----------------------------------------------------------------

step "Google Sheet"
if done_before "sheet $(script_id)"; then
  info "Already set in Script Properties."
else
  info "Create a sheet (or use an existing one), and set"
  info "File → Settings → Locale to Argentina."
  open_url "https://sheets.new"
  read -rp "  Paste the sheet's URL (or its ID): " url
  file_id=$(printf '%s' "$url" | sed -E 's#.*/d/([^/?#]+).*#\1#')
  [[ -n "$file_id" ]] || fail "Couldn't read an ID from that URL."

  step "Script Properties"
  info "In Project Settings → Script Properties, add a property named"
  info "FILE_ID with the sheet's ID as its value."
  copy "$file_id"
  open_url "https://script.google.com/home/projects/$(script_id)/settings"
  pause
  mark_done "sheet $(script_id)"
fi

# 4. Firebase ------------------------------------------------------------------

step "Firebase project"
if [[ -f .firebaserc ]]; then
  info "Linked."
else
  info "Create a project with the same Google account, without Analytics."
  info "In it: create the Firestore database (production mode), turn on the"
  info "Google provider in Authentication, and add a web app."
  open_url "https://console.firebase.google.com"
  read -rp "  Paste the project ID: " project
  [[ -n "$project" ]] || fail "The project ID is needed."
  sed "s/your-project-id/$project/" .firebaserc.example > .firebaserc
fi
project=$(sed -nE 's/.*"default" *: *"([^"]+)".*/\1/p' .firebaserc)

if [[ ! -f firestore.rules ]]; then
  read -rp "  Google account that signs in to the app: " owner
  [[ -n "$owner" ]] || fail "The account is needed."
  sed "s/OWNER@example.com/$owner/" firestore.rules.example \
    > firestore.rules
fi

step "Connecting Apps Script to Firebase"
if done_before "firebase $(script_id) $project"; then
  info "Already connected."
else
  info "1. In Script Properties, add FIREBASE_PROJECT_ID."
  info "2. In Project Settings → Google Cloud Platform project, change it"
  info "   to the Firebase project's number. Its OAuth consent screen has"
  info "   to be set up, and published (In production)."
  info "3. Turn on the Gmail, Sheets and Firestore APIs in that project."
  copy "$project"
  open_url "https://script.google.com/home/projects/$(script_id)/settings"
  open_url "https://console.cloud.google.com/apis/library?project=$project"
  pause
  mark_done "firebase $(script_id) $project"
fi

# 5. The trigger ---------------------------------------------------------------

step "Trigger"
if done_before "trigger $(script_id)"; then
  info "Already installed."
else
  info "In the editor, pick install in the function menu, click Run and"
  info "accept the permissions. It creates the hourly trigger."
  open_url "https://script.google.com/home/projects/$(script_id)/edit"
  pause
  mark_done "trigger $(script_id)"
fi

printf '\n%s✔ Done.%s Publish the app with ./deploy.sh\n' \
  "$bold" "$reset"
