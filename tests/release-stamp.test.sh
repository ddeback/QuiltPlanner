#!/usr/bin/env bash
# Tests the deploy's "Stamp the release" step: runs the workflow's own script, read from pages.yml, on a copy of
# the app inside a throwaway repository whose commit date is fixed.
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

sha=abc1234fedcba9876543210fedcba9876543210f
# Late in the evening, west of Greenwich: in UTC this is already the next day.
committed=2026-12-07T23:30:00-07:00

python3 - "$root/.github/workflows/pages.yml" >"$tmp/stamp.sh" <<'PY'
import sys, yaml
steps = yaml.safe_load(open(sys.argv[1]))['jobs']['deploy']['steps']
print(next(s['run'] for s in steps if s.get('name') == 'Stamp the release'))
PY

# make_workspace NAME: a checkout like the runner's, with the app collected into _site.
make_workspace() {
  local w="$tmp/$1"
  mkdir -p "$w/_site" "$w/scripts"
  cp "$root/scripts/stamp-release.mjs" "$w/scripts/"
  cp -R "$root/js" "$root/css" "$w/_site/"
  cp "$root/index.html" "$root/sw.js" "$w/_site/"
  echo 2.3.4 >"$w/VERSION"
  printf '# Changelog\n\n## [Unreleased]\n\n## [2.3.4] - 2026-12-07\n' >"$w/CHANGELOG.md"
  git -C "$w" init -q
  GIT_COMMITTER_DATE="$committed" git -C "$w" -c user.name=t -c user.email=t@example.invalid \
    commit -q --allow-empty --no-verify -m release
  echo "$w"
}

# run_stamp DIR: the step as the runner runs it (bash -e, in UTC), output in DIR/log. In UTC, a date taken in the
# machine's zone instead of the commit's own would show as the next day.
run_stamp() {
  (cd "$1" && GITHUB_SHA="$sha" TZ=UTC bash -e "$tmp/stamp.sh" >log 2>&1)
}

check() {
  if "${@:2}"; then
    echo "ok   $1"
  else
    echo "FAIL $1"
    failures=$((failures + 1))
  fi
}

count() { [[ "$(grep -oF -- "$1" "$2" | wc -l)" -eq "$3" ]]; }

w="$(make_workspace stamped)"
check "the step succeeds" run_stamp "$w"
check "the release is the VERSION file's number and the commit's own date" \
  count '<meta name="release" content="2.3.4 · 7 Dec 2026">' "$w/_site/index.html" 1
check "no file link keeps the dev stamp" count '?v=dev' "$w/_site/index.html" 0
check "the offline cache is named for the release" count "'quilt-planner-abc1234f'" "$w/_site/sw.js" 1
check "the page and worker pin every script and stylesheet to this release's bytes" python3 - "$w/_site" <<'PYTHON'
import base64, hashlib, json, pathlib, re, sys
site = pathlib.Path(sys.argv[1])
worker = (site / 'sw.js').read_text()
hashes, _ = json.JSONDecoder().raw_decode(worker.split('const INTEGRITY = ')[1])
files = [*site.glob('js/*.js'), *site.glob('css/*.css')]
assert hashes == {p.relative_to(site).as_posix(): 'sha384-' + base64.b64encode(
    hashlib.sha384(p.read_bytes()).digest()).decode() for p in files}

html = (site / 'index.html').read_text()
assert set(re.findall(r'\?v=([^"]+)"', html)) == {'abc1234f'}
mapping = json.loads(re.search(r'<script type="importmap">(.*?)</script>', html, re.S)[1])
assert mapping['imports'] == {'./' + path: './' + path + '?v=abc1234f' for path in hashes if path.endswith('.js')}
assert mapping['integrity'] == {url: hashes[path[2:]] for path, url in mapping['imports'].items()}
assert f'<link rel="stylesheet" href="css/styles.css?v=abc1234f" integrity="{hashes["css/styles.css"]}">' in html
PYTHON

refused() { ! run_stamp "$w"; }

w="$(make_workspace untagged)"
sed -i '/name="release"/d' "$w/_site/index.html"
check "a page with no release tag stops the deploy" refused

w="$(make_workspace missing_map)"
sed -i '/<script type="importmap">/d' "$w/_site/index.html"
check "a missing import map stops the deploy" refused

w="$(make_workspace missing_entry)"
sed -i '/"\.\/js\/cut-recipes\.js":/d' "$w/_site/index.html"
check "a missing module mapping stops the deploy" refused

w="$(make_workspace missing_module)"
rm "$w/_site/js/cut-recipes.js"
check "a missing module stops the deploy" refused

w="$(make_workspace missing_css)"
rm "$w/_site/css/styles.css"
check "a missing stylesheet stops the deploy" refused

w="$(make_workspace missing_link)"
sed -i '/rel="stylesheet"/d' "$w/_site/index.html"
check "a missing stylesheet link stops the deploy" refused

w="$(make_workspace unversioned)"
rm "$w/VERSION"
check "a checkout with no VERSION stops the deploy" refused

w="$(make_workspace unlisted)"
echo 2.4.0 >"$w/VERSION"
check "a version the changelog does not list stops the deploy" refused

w="$(make_workspace stale)"
sed -i 's/^## \[2\.3\.4\]/## [2.4.0] - 2026-12-08\n\n&/' "$w/CHANGELOG.md"
check "a VERSION older than the newest entry stops the deploy" refused

w="$(make_workspace garbled)"
echo next >"$w/VERSION"
printf '## [next] - 2026-12-07\n' >>"$w/CHANGELOG.md"
check "a VERSION that is not X.Y.Z stops the deploy" refused

if [[ "$failures" -gt 0 ]]; then
  echo "$failures failed"
  exit 1
fi
echo "all tests passed"
