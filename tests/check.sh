#!/usr/bin/env bash
# Standing checks from ROADMAP.md, in one command:  bash tests/check.sh
# 1 syntax, 2 unit tests, 3 load test, 4 no layout knowledge outside the site folder.
set -u
cd "$(dirname "$0")/.."
fail=0
echo "== 1. syntax"
for f in $(git ls-files '*.js' '*.mjs') $(git ls-files --others --exclude-standard '*.js' '*.mjs'); do
  node --check "$f" >/dev/null 2>&1 || { echo "  syntax error: $f"; node --check "$f"; fail=1; }
done
echo "== 2. unit tests"
node tests/lib/minidom.selftest.js >/dev/null || { echo "  minidom selftest failed"; fail=1; }
node tests/run.js | tail -1; [ "${PIPESTATUS[0]}" -eq 0 ] || fail=1
echo "== 3. load test"
PY=$(command -v python3 || command -v python || true)
if [ -z "$PY" ]; then
  echo "  no Python found (looked for python3 and python); install Python 3 to run the load test"
  fail=1
else
  "$PY" tests/load.py || fail=1
fi
echo "== 4. selectors only in site code; manifest generated from sites"
node tools/gen-manifest.js --check || fail=1
# Site-specific ids/classes must not appear in core files.
hits=$(grep -rnE "#currentBid|product-title|card-search|btnPostBid|btnAcceptbid|app-ux-timer|lnkAssetDetailLocation" src \
  --include=*.js | grep -vE "^src/sites/[^/]+/" || true)
[ -z "$hits" ] || { echo "$hits"; fail=1; }
if [ "${1:-}" = "--e2e" ] && [ -n "$PY" ]; then
  echo "== 5. offline end-to-end (background checks)"
  (cd tests && "$PY" e2e_checks.py) || fail=1
  echo "== 6. offline end-to-end (dashboard, 5,000 records)"
  (cd tests && "$PY" e2e_dashboard.py) || fail=1
fi
[ $fail -eq 0 ] && echo "ALL CHECKS PASSED" || echo "CHECKS FAILED"
exit $fail
