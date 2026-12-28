#!/usr/bin/env bash
# Local entry point. Names may be combined. Run each requested group once.
set -euo pipefail
cd "$(dirname "$0")/.."

usage() {
  echo 'Usage: bash tests/check.sh [static|production|modules|ui|all] ...'
  echo 'Default: static production. See tests/README.md for prerequisites and filters.'
}

if [[ $# == 0 ]]; then set -- static production; fi
declare -a groups=()
for requested in "$@"; do
  case "$requested" in
    static|production|modules|ui) groups+=("$requested") ;;
    all) groups+=(static production modules ui) ;;
    --help|-h) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
done

for group in static production modules ui; do
  [[ " ${groups[*]} " == *" $group "* ]] || continue
  printf '\n== %s ==\n' "$group"
  case "$group" in
    static)
      for file in js/*.js sw.js tests/*.js tests/*.mjs scripts/*.mjs; do node --check "$file"; done
      node scripts/sync-samples.mjs --check
      node tests/sync-samples.test.mjs
      node scripts/check-module-dag.mjs --self-test
      node scripts/check-module-dag.mjs
      node tests/headless-invariants.test.mjs
      bash tests/check-offline-cache.test.sh
      bash tests/check-offline-cache.sh
      bash tests/release-stamp.test.sh
      ;;
    production) node tests/domain-model.test.mjs
      node tests/assembly-orientation.test.mjs
      node tests/angled-coverage.test.mjs
      node tests/physical-cuts.test.mjs
      node tests/sample-production.test.mjs ;;
    modules)
      npm run check:types
      node scripts/run-browser-tests.mjs tests/index.html
      ;;
    ui)
      for width in 1280 390; do
        "${PYTHON:-python3}" tests/browser/run.py all --width "$width" --jobs "${BROWSER_JOBS:-1}"
      done
      ;;
  esac
done
