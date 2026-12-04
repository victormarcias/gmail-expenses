#!/bin/bash
# Checks the syntax of every script and runs the parser tests, all offline.
# Usage: ./tests/run-tests.sh

cd "$(dirname "$0")/.." || exit 1
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

failed=0

for file in source/*.gs public/*.js; do
  # node --check only takes .js
  copy="$TMP/$(basename "${file%.*}").js"
  cp "$file" "$copy"
  node --check "$copy" || { echo "Syntax error: $file"; failed=1; }
done

for file in *.sh scripts/*.sh tests/*.sh; do
  bash -n "$file" || failed=1
done

npx --no-install vitest run || failed=1

exit $failed
