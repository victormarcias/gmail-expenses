#!/bin/bash
# Mutation testing of the sources in tests/stryker.config.json. Stryker skips the
# .gs extension, so it runs on a copy with the sources renamed to .js.
# Usage: ./tests/mutation.sh

cd "$(dirname "$0")/.." || exit 1
root=$PWD
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir "$TMP/source"
for file in source/*.gs; do
  cp "$file" "$TMP/source/$(basename "${file%.gs}").js"
done
cp -R tests package.json "$TMP/"
ln -s "$root/node_modules" "$TMP/node_modules"

cd "$TMP" && npx --no-install stryker run tests/stryker.config.json
