#!/usr/bin/env bash
# Tests for check-offline-cache.sh: builds fixture roots in a temp dir and checks
# the exit code (and the named file) for each case.
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
checker="$here/check-offline-cache.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# make_root NAME: a complete, consistent root at $tmp/NAME.
make_root() {
  local r="$tmp/$1"
  mkdir -p "$r/js" "$r/css" "$r/icons"
  touch "$r/manifest.webmanifest" "$r/js/app.js" "$r/css/styles.css" "$r/icons/icon.png"
  cat > "$r/index.html" <<'HTML'
<!doctype html>
<html><head>
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="apple-touch-icon" href="icons/icon.png">
  <link rel="stylesheet" href="css/styles.css">
</head><body>
  <script src="js/app.js"></script>
  <script>inline();</script>
</body></html>
HTML
  cat > "$r/sw.js" <<'JS'
const CACHE = 'x';
const CORE = [
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'icons/icon.png',
];
self.addEventListener('install', () => {});
JS
  echo "$r"
}

# drop_core ROOT ENTRY: remove one entry from the root's CORE list.
drop_core() { sed -i "\#^  '$2',\$#d" "$1/sw.js"; }

# expect NAME ROOT CODE [WORD]: run the checker, assert exit code and that WORD is in the output.
expect() {
  local name="$1" root="$2" code="$3" word="${4:-}" out rc
  out="$("$checker" "$root" 2>&1)"; rc=$?
  if [[ $rc -eq $code && ( -z $word || $out == *"$word"* ) ]]; then
    echo "PASS $name"
  else
    echo "FAIL $name (exit $rc, wanted $code${word:+, output naming $word})"
    sed 's/^/     /' <<<"$out"
    failures=$((failures + 1))
  fi
}

expect "good root passes" "$(make_root good)" 0

r="$(make_root query-string)"
sed -i 's#js/app.js"#js/app.js?v=dev"#; s#css/styles.css"#css/styles.css?v=abc123"#' "$r/index.html"
expect "query strings are stripped" "$r" 0

r="$(make_root data-and-remote)"
sed -i 's#</head>#<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='"'"'http://www.w3.org/2000/svg'"'"'%3E%3C/svg%3E">\n<link rel="stylesheet" href="https://cdn.example.com/x.css">\n&#; s#</body>#<script src="http://cdn.example.com/a.js"></script><script src="//cdn.example.com/b.js"></script>\n&#' "$r/index.html"
expect "data: and remote URLs are ignored" "$r" 0

r="$(make_root dot-slash)"; sed -i "s#^  'index.html',#  './',\n&#" "$r/sw.js"
expect "CORE entry ./ is allowed" "$r" 0

r="$(make_root missing-script)"; touch "$r/extra.js"
sed -i 's#</body>#<script src="extra.js?v=1"></script>\n&#' "$r/index.html"
expect "script in index.html missing from CORE" "$r" 1 "extra.js"

r="$(make_root missing-stylesheet)"; touch "$r/print.css"
sed -i 's#</head>#<link rel="stylesheet" href="print.css?v=dev">\n&#' "$r/index.html"
expect "stylesheet missing from CORE" "$r" 1 "print.css"

r="$(make_root missing-manifest)"; drop_core "$r" manifest.webmanifest
expect "manifest missing from CORE" "$r" 1 "manifest.webmanifest"

r="$(make_root missing-touch-icon)"; touch "$r/touch.png"
sed -i 's#href="icons/icon.png"#href="touch.png"#' "$r/index.html"
expect "apple-touch-icon missing from CORE" "$r" 1 "touch.png"

r="$(make_root missing-icon)"; touch "$r/favicon.png"
sed -i 's#</head>#<link rel="icon" href="favicon.png">\n&#' "$r/index.html"
expect "icon missing from CORE" "$r" 1 "favicon.png"

r="$(make_root unlisted-js)"; touch "$r/js/new-feature.js"
expect "js file missing from CORE" "$r" 1 "js/new-feature.js"

r="$(make_root unlisted-css)"; touch "$r/css/print.css"
expect "css file missing from CORE" "$r" 1 "css/print.css"

r="$(make_root unlisted-icon)"; touch "$r/icons/icon-512.png"
expect "icons file missing from CORE" "$r" 1 "icons/icon-512.png"

r="$(make_root stale-entry)"; sed -i "s#^  'index.html',#  'js/old.js',\n&#" "$r/sw.js"
expect "CORE entry for a missing file" "$r" 1 "js/old.js"

[[ $failures -eq 0 ]] && echo "all tests passed" || echo "$failures test(s) failed"
exit $(( failures > 0 ))
