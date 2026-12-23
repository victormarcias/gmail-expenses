#!/bin/bash
# Checks the syntax of every script and runs the parser tests, all offline.
# Usage: ./tests/run-tests.sh

cd "$(dirname "$0")/.." || exit 1
failed=0

for file in source/*.js public/*.js; do
  node --check "$file" || { echo "Syntax error: $file"; failed=1; }
done

for file in *.sh scripts/*.sh tests/*.sh; do
  bash -n "$file" || failed=1
done

npx --no-install vitest run || failed=1

exit $failed
