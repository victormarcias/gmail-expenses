#!/bin/bash
# Mutation testing of the sources in tests/stryker.config.json. It runs on a
# copy of the sources and tests.
# Usage: ./tests/mutation.sh

cd "$(dirname "$0")/.." || exit 1
root=$PWD
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cp -R source tests package.json "$TMP/"
ln -s "$root/node_modules" "$TMP/node_modules"

cd "$TMP" && npx --no-install stryker run tests/stryker.config.json
