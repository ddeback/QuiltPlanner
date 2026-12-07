#!/usr/bin/env bash
# Dev check: the service worker's CORE list (sw.js) must cover every local file the app
# needs offline, and name only files that exist.
# Usage: tests/check-offline-cache.sh [root]   (root defaults to the repo root)
set -u

root="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
cd "$root" || exit 1

# Quoted entries between `const CORE = [` and `];`, with a leading ./ dropped ('./' itself is index.html).
core="$(awk '/const CORE = \[/{on=1; next} on && /\];/{exit} on' sw.js \
  | grep -oE "['\"][^'\"]*['\"]" | tr -d "'\"" | sed 's#^\./$#index.html#; s#^\./##' | sort -u)"
if [[ -z $core ]]; then
  echo "no CORE list found in $root/sw.js"
  exit 1
fi

# Local assets index.html loads: script src, and link href for the rels the app needs offline.
index_refs() {
  {
    grep -oE '<script[^>]*src="[^"]*"' index.html | sed -E 's/.*src="([^"]*)"/\1/'
    grep -oE '<link[^>]*>' index.html \
      | grep -E 'rel="([^"]* )?(stylesheet|manifest|icon|apple-touch-icon)( [^"]*)?"' \
      | sed -nE 's/.*href="([^"]*)".*/\1/p'
  } | grep -vE '^(data:|https?:|//)' | sed -E 's/[?#].*//; s#^\./##' | sort -u
}

in_core() { grep -qxF -- "$1" <<<"$core"; }

problems=0
report() { echo "$1"; problems=$((problems + 1)); }

while read -r ref; do
  if ! in_core "$ref"; then report "missing from CORE in sw.js: $ref (referenced by index.html)"; fi
done < <(index_refs)

while read -r file; do
  if ! in_core "$file"; then report "missing from CORE in sw.js: $file"; fi
done < <(find js css icons -type f ! -name '.*' 2>/dev/null | sort)

while read -r entry; do
  if [[ ! -f $entry ]]; then report "CORE entry in sw.js has no file: $entry"; fi
done <<<"$core"

if ((problems)); then
  echo "offline cache check failed: $problems problem(s)"
  exit 1
fi
echo "offline cache OK: $(wc -l <<<"$core") files"
