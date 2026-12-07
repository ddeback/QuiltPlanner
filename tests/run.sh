#!/usr/bin/env bash
# Run the browser test page (tests/index.html) in headless Chrome from file:// and report the result.
# Prints one PASS/FAIL line per test; exits 0 only when the page reports "RESULT: PASS".
# Dev tooling only: nothing here ships with the app.
set -uo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
page="file://$here/index.html"

browser=""
for candidate in google-chrome chromium chromium-browser; do
  if command -v "$candidate" >/dev/null 2>&1; then
    browser=$candidate
    break
  fi
done
if [[ -z "$browser" ]]; then
  echo "run.sh: no browser found (tried google-chrome, chromium, chromium-browser)" >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# A throwaway profile keeps the run independent of any Chrome the user has open.
timeout 120 "$browser" \
  --headless=new --disable-gpu --no-sandbox --no-first-run --no-default-browser-check \
  --user-data-dir="$work/profile" --allow-file-access-from-files \
  --virtual-time-budget=10000 --dump-dom "$page" >"$work/dom.html" 2>"$work/browser.log"
status=$?

# One line per test, from the <li> elements the harness renders.
grep -o '<li class="\(pass\|fail\)">[^<]*</li>' "$work/dom.html" |
  sed -e 's/<[^>]*>//g' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&quot;/"/g' -e 's/&amp;/\&/g'

summary=$(grep -o 'RESULT: \(PASS\|FAIL\) [0-9/]*' "$work/dom.html" | head -n 1)
if [[ -z "$summary" ]]; then
  echo "run.sh: no result marker in the page ($browser exit $status). Browser log tail:" >&2
  tail -n 20 "$work/browser.log" >&2
  exit 1
fi

echo "$summary"
[[ "$summary" == "RESULT: PASS"* ]]
