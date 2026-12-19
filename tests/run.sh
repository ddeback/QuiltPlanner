#!/usr/bin/env bash
# Run the browser test page (tests/index.html) from file:// in headless Chromium, in real time, and report the result.
# Prints one PASS/FAIL line per test, a CONSOLE line per console or page error, then the RESULT line;
# exits 0 only when the page reports "RESULT: PASS" and logged no error. The driver is tests/run-page.py,
# run with the pinned Playwright in tests/.venv. Dev tooling only: nothing here ships with the app.
set -uo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
python="$here/.venv/bin/python"

if [[ ! -x "$python" ]]; then
  echo "run.sh: missing $here/.venv (Python with Playwright 1.63.0). From the repo root, make it with:" >&2
  echo "  uv venv tests/.venv" >&2
  echo "  uv pip install --python tests/.venv/bin/python playwright==1.63.0" >&2
  exit 1
fi

exec timeout 120 "$python" "$here/run-page.py" "file://$here/index.html"
