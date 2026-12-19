#!/usr/bin/env bash
# Tests for scripts/sample-quilts/make.py and build.py: each case works on a temp copy of the app, samples/ and
# scripts/sample-quilts/, then checks the exit code (and the file named in the output). make.py without --check opens
# every sample quilt in a browser (Playwright, so tests/.venv), which takes a second or two per file.
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(dirname "$here")"
python="$here/.venv/bin/python"
[[ -x $python ]] || python=python3
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# make_root NAME: a copy of the repository's app, sample files and make step at $tmp/NAME.
make_root() {
  local r="$tmp/$1"
  mkdir -p "$r/scripts"
  (cd "$repo" && cp -r index.html manifest.webmanifest sw.js js css icons samples "$r/")
  cp -r "$repo/scripts/sample-quilts" "$r/scripts/sample-quilts"
  echo "$r"
}

# edit_quilt ROOT SLUG PYTHON: runs the PYTHON statements on q, the parsed samples/SLUG.quilt, and writes it back.
# A sample is a format 2 file: its pieces are q['layout']['centre']['pieces'].
edit_quilt() {
  "$python" - "$1/samples/$2.quilt" "$3" <<'PY'
import json, sys
path, code = sys.argv[1], sys.argv[2]
q = json.load(open(path, encoding='utf-8'))
exec(code)
with open(path, 'w', encoding='utf-8') as out:
    out.write(json.dumps(q, indent=1, ensure_ascii=False) + '\n')
PY
}

# run_make ROOT [ARGS]: the root's own copy of make.py, finding its root from its own location.
run_make() { local r="$1"; shift; "$python" "$r/scripts/sample-quilts/make.py" "$@" 2>&1; }

# report NAME OK DETAIL: one PASS or FAIL line.
report() {
  if [[ $2 -eq 1 ]]; then
    echo "PASS $1"
  else
    echo "FAIL $1 ($3)"
    failures=$((failures + 1))
  fi
}

# expect NAME CODE WORD OUTPUT RC: the exit code is CODE and, when WORD is given, the output names it.
expect() {
  local name="$1" code="$2" word="$3" out="$4" rc="$5" ok=0
  [[ $rc -eq $code && ( -z $word || $out == *"$word"* ) ]] && ok=1
  report "$name" "$ok" "exit $rc, wanted $code${word:+, output naming $word}"
  [[ $ok -eq 1 ]] || sed 's/^/     /' <<<"$out"
}

# check_root NAME ROOT CODE [WORD]: make.py --check on the root exits CODE and names WORD.
check_root() {
  local out rc
  out="$(run_make "$2" --check)"; rc=$?
  expect "$1" "$3" "${4:-}" "$out" "$rc"
}

# refused NAME OUTPUT RC WORD...: make.py exited 1 with no traceback and its output names every WORD.
refused() {
  local name="$1" out="$2" rc="$3" ok=1 word
  shift 3
  [[ $rc -eq 1 && $out != *Traceback* ]] || ok=0
  for word in "$@"; do [[ $out == *"$word"* ]] || ok=0; done
  report "$name" "$ok" "exit $rc, wanted 1, no traceback, output naming: $*"
  [[ $ok -eq 1 ]] || sed 's/^/     /' <<<"$out"
}

# script_unchanged NAME ROOT: the root's script is the repository's, so nothing was written.
script_unchanged() {
  cmp -s "$repo/js/sample-quilt-files.js" "$2/js/sample-quilt-files.js"
  report "$1" "$(($? == 0))" "the script differs from the repository's, or is missing"
}

out="$("$python" "$repo/scripts/sample-quilts/make.py" --check 2>&1)"; rc=$?
expect "the repository as it is passes --check" 0 "" "$out" "$rc"

out="$("$python" -OO "$repo/scripts/sample-quilts/make.py" --check 2>&1)"; rc=$?
expect "--check runs under python -OO, which drops docstrings" 0 "" "$out" "$rc"

# U+2028 and U+2029 are written as escapes in the sources, so an editor cannot drop them without a trace.
raw="$("$python" -c '
import sys
for path in sys.argv[1:]:
    text = open(path, encoding="utf-8").read()
    if "\u2028" in text or "\u2029" in text:
        print(path)' "$here/sample-quilt-files.test.sh" "$repo"/scripts/sample-quilts/*.py)"
report "no source file holds a raw line separator" "$([[ -z $raw ]] && echo 1 || echo 0)" "found one in: $raw"

r="$(make_root rewrite)"
out="$(run_make "$r")"; rc=$?
expect "make.py on the repository's files exits 0" 0 "" "$out" "$rc"
cmp -s "$repo/js/sample-quilt-files.js" "$r/js/sample-quilt-files.js"; same=$?
report "make.py changes no byte of the script" "$((same == 0))" "cmp exit $same"
diff -r "$repo/samples" "$r/samples" >/dev/null; same=$?
report "make.py changes no byte of samples/" "$((same == 0))" "diff exit $same"

r="$(make_root unused-shape)"
edit_quilt "$r" churn-dash "q['shapes'].append({'id': 'shape-unused', 'name': 'Unused square', 'type': 'square', 'params': {'size': 1}})"
out="$(run_make "$r")"; rc=$?
expect "an unused shape added to churn-dash.quilt: make.py" 0 "" "$out" "$rc"
cmp -s "$repo/samples/churn-dash.quilt" "$r/samples/churn-dash.quilt"; same=$?
report "make.py removes the unused shape" "$((same == 0))" "churn-dash.quilt is not as in the repository"
before="$(cd "$r" && sha256sum samples/* js/sample-quilt-files.js)"
out="$(run_make "$r")"; rc=$?
after="$(cd "$r" && sha256sum samples/* js/sample-quilt-files.js)"
expect "the second run exits 0" 0 "" "$out" "$rc"
report "the second run changes nothing" "$([[ $before == "$after" ]] && echo 1 || echo 0)" "a file differs"

r="$(make_root image-fabric)"
edit_quilt "$r" nine-patch "q['fabrics'][0]['kind'] = 'image'"
out="$(run_make "$r")"; rc=$?
refused "a fabric in use that is a picture is refused" "$out" "$rc" "nine-patch.quilt" "solid colours"
script_unchanged "a refused picture fabric writes no script" "$r"

r="$(make_root border)"
edit_quilt "$r" nine-patch "q['layout']['borders'].append({'width': 2, 'fabric': 'fabric-cream', 'own': {}})"
out="$(run_make "$r")"; rc=$?
refused "a border in a sample is refused" "$out" "$rc" "nine-patch.quilt" "loose pieces only"
script_unchanged "a refused border writes no script" "$r"

r="$(make_root null-fabric)"
edit_quilt "$r" patchwork-squares "q['layout']['centre']['pieces'][0]['fabricId'] = None"
out="$(run_make "$r")"; rc=$?
refused "a piece with a null fabricId is refused" "$out" "$rc" "patchwork-squares.quilt" "piece-0001 has no fabric"
script_unchanged "a refused null fabricId writes no script" "$r"

r="$(make_root repaired)"
edit_quilt "$r" nine-patch "q['layout']['centre']['width'] = 2000"
out="$(run_make "$r")"; rc=$?
refused "a centre wider than the app allows is refused" "$out" "$rc" "nine-patch.quilt" "the app repaired it on opening" "sidesReduced"
script_unchanged "a refused repair writes no script" "$r"

# The app saves flipX true as 1: equal as Python values, not as saved text.
r="$(make_root flip-true)"
edit_quilt "$r" nine-patch "q['layout']['centre']['pieces'][0]['flipX'] = True"
out="$(run_make "$r")"; rc=$?
refused "a piece with flipX true is refused" "$out" "$rc" "nine-patch.quilt" "the app does not save it again unchanged"
script_unchanged "a refused flipX true writes no script" "$r"

r="$(make_root unknown-fabric)"
edit_quilt "$r" rail-fence "q['layout']['centre']['pieces'][0]['fabricId'] = 'fabric-nothing'"
out="$(run_make "$r")"; rc=$?
refused "a piece naming a fabric the file lacks is refused" "$out" "$rc" "rail-fence.quilt" "fabric-nothing"

r="$(make_root unknown-shape)"
edit_quilt "$r" log-cabin "q['layout']['centre']['pieces'][0]['shapeId'] = 'shape-nothing'"
out="$(run_make "$r")"; rc=$?
refused "a piece naming a shape the file lacks is refused" "$out" "$rc" "log-cabin.quilt" "shape-nothing"

r="$(make_root moved-square)"
edit_quilt "$r" patchwork-squares "q['layout']['centre']['pieces'][0]['x'] = q['layout']['centre']['width'] + 10"
out="$(run_make "$r")"; rc=$?
refused "a square 10 inches off the quilt is refused with the guide's checks" "$out" "$rc" \
  "patchwork-squares.quilt" "warn: 1 piece reaches outside the quilt" "guideNotes in samples/index.json says none"
script_unchanged "a refused square off the quilt writes no script" "$r"

r="$(make_root bad-guide-notes)"
"$python" - "$r/samples/index.json" <<'PY'
import json, sys
path = sys.argv[1]
entries = json.load(open(path, encoding='utf-8'))
entries[0]['guideNotes'] = 'none'
json.dump(entries, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
PY
out="$(run_make "$r")"; rc=$?
refused "guideNotes that is not a list is refused" "$out" "$rc" "guideNotes"
check_root "guideNotes do not reach the script: --check" "$r" 0

r="$(make_root build)"
mkdir "$tmp/built" "$tmp/build-work"
out="$("$python" "$r/scripts/sample-quilts/build.py" "$r" "$tmp/built" "$tmp/build-work" 2>&1)"; rc=$?
expect "build.py exits 0" 0 "" "$out" "$rc"
differing=""
for slug in patchwork-squares nine-patch rail-fence log-cabin half-log-cabin pinwheel churn-dash sawtooth-star hunters-star ohio-star card-trick irish-chain-on-point; do
  cmp -s "$repo/samples/$slug.quilt" "$tmp/built/$slug.quilt" || differing="$differing $slug"
done
report "build.py makes the twelve files as they are in samples/" "$([[ -z $differing ]] && echo 1 || echo 0)" "differing:$differing"
made="$(ls "$tmp/built" | wc -l)"
report "build.py makes twelve files and no Tumbling Blocks" "$((made == 12))" "$made files"

r="$(make_root rewrite-missing-script)"; rm -f "$r/js/sample-quilt-files.js"
out="$(run_make "$r")"; rc=$?
expect "make.py with no script exits 0" 0 "" "$out" "$rc"
cmp -s "$repo/js/sample-quilt-files.js" "$r/js/sample-quilt-files.js"; same=$?
report "make.py writes the script when there is none" "$((same == 0))" "cmp exit $same"

r="$(make_root explicit-root)"
out="$("$python" "$repo/scripts/sample-quilts/make.py" --check "$r" 2>&1)"; rc=$?
expect "ROOT names the folder to check" 0 "" "$out" "$rc"

r="$(make_root moved-piece)"
sed -i '0,/"x": [0-9.]*/s//"x": 99/' "$r/samples/rail-fence.quilt"
check_root "one piece moved in rail-fence.quilt" "$r" 1 "rail-fence"

r="$(make_root hand-edited)"
sed -i '2s/"locked":false/"locked":0/' "$r/js/sample-quilt-files.js"
check_root "\"locked\":false hand-edited to 0 in the script" "$r" 1 "patchwork-squares"

r="$(make_root first-line)"
sed -i '1s/Do not edit/Edit freely/' "$r/js/sample-quilt-files.js"
check_root "the script's first line changed" "$r" 1 "first line"

r="$(make_root no-script)"; rm -f "$r/js/sample-quilt-files.js"
check_root "the script is missing" "$r" 1 "sample-quilt-files.js"

r="$(make_root missing-file)"; rm "$r/samples/nine-patch.quilt"
check_root "a listed nine-patch.quilt is missing: --check" "$r" 1 "nine-patch"
out="$(run_make "$r")"; rc=$?
expect "a listed nine-patch.quilt is missing: make.py" 1 "nine-patch" "$out" "$rc"

r="$(make_root stray-file)"; cp "$r/samples/nine-patch.quilt" "$r/samples/stray.quilt"
check_root "stray.quilt is not listed: --check" "$r" 1 "stray"
out="$(run_make "$r")"; rc=$?
expect "stray.quilt is not listed: make.py" 1 "stray" "$out" "$rc"

r="$(make_root card-line)"
sed -i 's/A good first quilt: squares only\./A good first quilt: squares and more./' "$r/samples/index.json"
check_root "a card line changed in index.json" "$r" 1 "list"

r="$(make_root awkward-card-line)"
sed -i 's/A good first quilt: squares only\./Squares = easy; nothing else;/' "$r/samples/index.json"
out="$(run_make "$r")"; rc=$?
expect "a card line holding ' = ' and ';': make.py" 0 "" "$out" "$rc"
check_root "a card line holding ' = ' and ';': --check" "$r" 0

r="$(make_root line-separators)"
"$python" - "$r/samples/index.json" <<'PY'
import json, sys
path = sys.argv[1]
entries = json.load(open(path, encoding='utf-8'))
entries[0]['line'] = 'one\u2028two\u2029three'
json.dump(entries, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
PY
out="$(run_make "$r")"; rc=$?
expect "a card line holding U+2028 and U+2029: make.py" 0 "" "$out" "$rc"
raw="$("$python" -c 'import sys; t = open(sys.argv[1], encoding="utf-8").read(); print("\u2028" in t or "\u2029" in t)' "$r/js/sample-quilt-files.js")"
clean=0; [[ $raw == False ]] && clean=1
report "the script holds no raw line separator" "$clean" "found one (or could not read the script)"
escaped="$("$python" -c 'import sys; t = open(sys.argv[1], encoding="utf-8").read(); print("\\u2028" in t and "\\u2029" in t)' "$r/js/sample-quilt-files.js")"
has=0; [[ $escaped == True ]] && has=1
report "the script holds the six-character escapes \\u2028 and \\u2029" "$has" "an escape is missing (or could not read the script)"
check_root "a card line holding U+2028 and U+2029: --check" "$r" 0

r="$(make_root duplicate-slug)"
"$python" - "$r/samples/index.json" <<'PY'
import json, sys
path = sys.argv[1]
entries = json.load(open(path, encoding='utf-8'))
entries.append(dict(entries[0]))
json.dump(entries, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
PY
check_root "a sample quilt listed twice: --check" "$r" 1 "patchwork-squares is listed twice"
out="$(run_make "$r")"; rc=$?
expect "a sample quilt listed twice: make.py" 1 "patchwork-squares is listed twice" "$out" "$rc"

r="$(make_root no-js-folder)"; rm -rf "$r/js"
out="$(run_make "$r")"; rc=$?
refused "no js/ folder: make.py names it" "$out" "$rc" "make.py: " "js missing"
report "no js/ folder: make.py says it in one line" "$([[ $out != *$'\n'* ]] && echo 1 || echo 0)" "more than one line"

[[ $failures -eq 0 ]] && echo "all tests passed" || echo "$failures test(s) failed"
exit $(( failures > 0 ))
