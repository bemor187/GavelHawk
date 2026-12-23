#!/usr/bin/env bash
# Builds the Chrome Web Store upload: dist/gavelhawk-<version>.zip
# Only what the extension runs is packed: manifest.json, icons/ and src/
# (minus docs and site.json build inputs). Tests, tools and notes stay out.
#   bash tools/pack.sh
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/gen-manifest.js --check
version=$(node -p "require('./manifest.json').version")
out="dist/gavelhawk-$version.zip"
mkdir -p dist
rm -f "$out"
files=$( (echo manifest.json; git ls-files icons src) | grep -vE '\.md$|/site\.json$' )
# shellcheck disable=SC2086
zip -q -X "$out" $files
# The packed copy must still load: every file the manifest names is inside.
node -e '
  const m = require("./manifest.json"), z = new Set(process.argv.slice(1));
  const need = [m.background.service_worker, m.action.default_popup, m.options_page,
    ...Object.values(m.icons), ...m.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])])];
  const miss = need.filter((f) => !z.has(f));
  if (miss.length) { console.error("missing from zip:", miss.join(" ")); process.exit(1); }
' $files
echo "$out ($(du -h "$out" | cut -f1), $(echo "$files" | wc -l) files)"
