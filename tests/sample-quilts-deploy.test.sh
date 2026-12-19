#!/usr/bin/env bash
# Tests the deploy's "Check the sample quilts" step: runs the workflow's own script, read from pages.yml, on a temp
# copy of samples/ and js/sample-quilt-files.js, and checks that scripts/sample-quilts/make.py --check exits the same
# way on the same copy. make.py is not on the remote, so only the step guards the deploy.
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(dirname "$here")"
python="$here/.venv/bin/python"
[[ -x $python ]] || python=python3
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0
total=0

# report NAME OK DETAIL: one PASS or FAIL line.
report() {
  total=$((total + 1))
  if [[ $2 -eq 1 ]]; then
    echo "PASS $1"
  else
    echo "FAIL $1 ($3)"
    failures=$((failures + 1))
  fi
}

finish() {
  [[ $failures -eq 0 ]] && echo "all $total tests passed" || echo "$failures of $total tests failed"
  exit $((failures > 0))
}

step_name='Check the sample quilts'
if ! order="$(python3 - "$repo/.github/workflows/pages.yml" "$step_name" "$tmp/step.sh" <<'PY'
import pathlib, sys, yaml
path, name, out = sys.argv[1:]
steps = yaml.safe_load(open(path, encoding='utf-8'))['jobs']['deploy']['steps']
names = [step.get('name') for step in steps]
if name not in names:
    sys.exit(f'pages.yml has no step named {name!r}')
pathlib.Path(out).write_text(steps[names.index(name)]['run'], encoding='utf-8')
print('before' if names.index(name) < names.index('Collect the app files') else 'after')
PY
)"; then
  report "pages.yml has a step named '$step_name'" 0 "see the line above"
  finish
fi
report "the step runs before the app files are collected" "$([[ $order == before ]] && echo 1 || echo 0)" "it runs $order"

# make_root NAME: a copy of the repository's sample quilts and their script, as a checkout holds them.
make_root() {
  local r="$tmp/$1"
  mkdir -p "$r/js"
  cp -r "$repo/samples" "$r/samples"
  cp "$repo/js/sample-quilt-files.js" "$r/js/"
  echo "$r"
}

# run_step ROOT: the step as the runner runs it (bash -e, in the checkout's root), output in ROOT.log.
run_step() { (cd "$1" && bash -e "$tmp/step.sh" >"$1.log" 2>&1); }

# check_root NAME ROOT CODE [WORD]: the step exits CODE and, when WORD is given, prints an ::error:: line naming it;
# make.py --check exits with the same code.
check_root() {
  local name="$1" root="$2" code="$3" word="${4:-}" rc make_rc ok=0
  run_step "$root"; rc=$?
  [[ $rc -eq $code ]] && { [[ -z $word ]] || grep -F '::error::' "$root.log" | grep -qF -- "$word"; } && ok=1
  report "$name" "$ok" "exit $rc, wanted $code${word:+, an ::error:: line naming $word}"
  [[ $ok -eq 1 ]] || sed 's/^/     /' "$root.log"
  "$python" "$repo/scripts/sample-quilts/make.py" --check "$root" >/dev/null 2>&1; make_rc=$?
  report "$name: make.py --check exits the same" "$((make_rc == rc))" "the step exited $rc, make.py $make_rc"
}

r="$(make_root as-is)"
check_root "the repository as it is passes" "$r" 0

r="$(make_root number)"
sed -i '0,/"x": [0-9.]*/s//"x": 99/' "$r/samples/ohio-star.quilt"
check_root "one number changed in ohio-star.quilt" "$r" 1 "ohio-star"

r="$(make_root card-line)"
sed -i 's/A good first quilt: squares only\./A good first quilt: squares and more./' "$r/samples/index.json"
check_root "a card line changed in index.json" "$r" 1 "patchwork-squares"

r="$(make_root deleted)"; rm "$r/samples/nine-patch.quilt"
check_root "a listed nine-patch.quilt is deleted" "$r" 1 "nine-patch"

r="$(make_root unlisted)"; cp "$r/samples/nine-patch.quilt" "$r/samples/extra-block.quilt"
check_root "extra-block.quilt is not listed" "$r" 1 "extra-block"

r="$(make_root hand-edited)"
sed -i '2s/"locked":false/"locked":0/' "$r/js/sample-quilt-files.js"
check_root "\"locked\":false hand-edited to 0 in the script" "$r" 1 "patchwork-squares"

r="$(make_root first-line)"
sed -i '1s/Do not edit/Edit freely/' "$r/js/sample-quilt-files.js"
check_root "the script's first line changed" "$r" 1 "sample-quilt-files.js"

# Byte for byte past line 1: make.py writes LF line ends and a final newline.
r="$(make_root crlf)"; sed -i 's/$/\r/' "$r/js/sample-quilt-files.js"
check_root "the script with CRLF line ends" "$r" 1 "sample-quilt-files.js"

r="$(make_root no-final-newline)"; truncate -s -1 "$r/js/sample-quilt-files.js"
check_root "the script without its final newline" "$r" 1 "sample-quilt-files.js"

r="$(make_root no-script)"; rm "$r/js/sample-quilt-files.js"
check_root "the script is missing" "$r" 1 "sample-quilt-files.js"

r="$(make_root broken-json)"; echo '{"broken":' >"$r/samples/rail-fence.quilt"
check_root "rail-fence.quilt is not valid JSON" "$r" 1 "rail-fence"

# make.py writes U+2028 and U+2029 as escapes; a step that left them raw would differ from the script by those bytes.
# make.py opens each sample in a copy of the app, so this root holds the app too.
r="$(make_root line-separators)"
(cd "$repo" && cp -r index.html manifest.webmanifest sw.js js css icons "$r/")
python3 - "$r/samples/index.json" <<'PY'
import json, sys
path = sys.argv[1]
entries = json.load(open(path, encoding='utf-8'))
entries[0]['line'] = 'one\u2028two\u2029three'
json.dump(entries, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
PY
out="$("$python" "$repo/scripts/sample-quilts/make.py" "$r" 2>&1)"; rc=$?
report "make.py rewrites the script for a card line holding U+2028 and U+2029" "$((rc == 0))" "make.py exited $rc: $out"
check_root "a card line holding U+2028 and U+2029, script rewritten by make.py" "$r" 0

finish
