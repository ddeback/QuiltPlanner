#!/usr/bin/env bash
# Tests scripts/release.sh in throwaway repositories: the number it picks, the files it writes, the commit and tag
# it makes, and every case it refuses.
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0
site=https://example.invalid/quilt

check() {
  if "${@:2}"; then
    echo "ok   $1"
  else
    echo "FAIL $1"
    failures=$((failures + 1))
  fi
}

# make_repo VERSION UNRELEASED: a released project on main, tagged vVERSION, with UNRELEASED (printf escapes)
# committed under [Unreleased]. Sets $repo.
make_repo() {
  repo="$(mktemp -d "$tmp/repo.XXXXXX")"
  mkdir "$repo/scripts"
  cp "$root/scripts/release.sh" "$repo/scripts/"
  echo "$1" >"$repo/VERSION"
  {
    printf '# Changelog\n\n## [Unreleased]\n\n'
    printf '%b' "$2"
    printf '## [%s] - 2026-01-01\n\n### Added\n\n- First.\n\n' "$1"
    printf '[Unreleased]: %s/compare/v%s...HEAD\n[%s]: %s/releases/tag/v%s\n' "$site" "$1" "$1" "$site" "$1"
  } >"$repo/CHANGELOG.md"
  echo app >"$repo/app.js"
  echo /scripts/ >"$repo/.gitignore"
  git -C "$repo" init -q -b main
  git -C "$repo" config user.name t
  git -C "$repo" config user.email t@example.invalid
  git -C "$repo" config core.hooksPath /dev/null
  git -C "$repo" add VERSION CHANGELOG.md app.js .gitignore
  git -C "$repo" commit -qm start
  git -C "$repo" tag -a "v$1" -m "Release v$1"
}

release() { (cd "$repo" && RELEASE_DATE=2026-12-08 bash scripts/release.sh "$@" >"$tmp/log" 2>&1); }
is() { [[ "$1" == "$2" ]] || { printf '     got: %s\n' "$1"; return 1; }; }
said() { grep -qF -- "$1" "$tmp/log" || { sed 's/^/     log: /' "$tmp/log"; return 1; }; }
not() { ! "$@"; }

fixed='### Fixed\n\n- A fix.\n\n'
added='### Added\n\n- A feature.\n\n'

# ---- one release, in full
make_repo 0.1.0 "$fixed"
check "a release succeeds" release
check "VERSION is bumped" is "$(cat "$repo/VERSION")" 0.1.1
expected="# Changelog

## [Unreleased]

## [0.1.1] - 2026-12-08

### Fixed

- A fix.

## [0.1.0] - 2026-01-01

### Added

- First.

[Unreleased]: $site/compare/v0.1.1...HEAD
[0.1.1]: $site/compare/v0.1.0...v0.1.1
[0.1.0]: $site/releases/tag/v0.1.0"
check "the changelog is promoted and its links updated" is "$(cat "$repo/CHANGELOG.md")" "$expected"
check "the commit is named for the release" is "$(git -C "$repo" log -1 --format=%s)" 'chore(release): v0.1.1'
check "the commit holds the version and the changelog only" \
  is "$(git -C "$repo" show --name-only --format= HEAD)" $'CHANGELOG.md\nVERSION'
check "the tag is annotated" is "$(git -C "$repo" cat-file -t v0.1.1)" tag
check "the tag is on the release commit" \
  is "$(git -C "$repo" rev-parse 'v0.1.1^{commit}')" "$(git -C "$repo" rev-parse HEAD)"
check "it says how to publish, and does not push" said 'git push --follow-tags origin main'

# ---- the number it picks: version before, [Unreleased], argument, version after
bumps() {
  make_repo "$2" "$3"
  # shellcheck disable=SC2086 # an empty argument must pass nothing
  release $4
  check "$1" is "$(cat "$repo/VERSION")" "$5"
}
# Unasked, it raises z whatever the headings say: y and x are raised only when asked for.
bumps "Added, unasked, raises z" 0.1.4 "$added$fixed" '' 0.1.5
bumps "Deprecated, unasked, raises z" 1.2.3 '### Deprecated\n\n- Old thing.\n\n' '' 1.2.4
bumps "Removed, unasked, raises z" 1.2.3 '### Removed\n\n- Old thing.\n\n' '' 1.2.4
bumps "Changed and Security alone raise z" 1.2.3 '### Changed\n\n- Tweak.\n\n### Security\n\n- Hole.\n\n' '' 1.2.4
bumps "an empty heading does not count" 0.1.0 "### Added\n\n$fixed" '' 0.1.1
bumps "a breaking change released as asked: y" 0.4.2 '### Changed\n\n- **BREAKING:** Old files.\n\n' y 0.5.0

# A breaking change is never released as z by default: unasked, it stops and says to name the number.
for v in 0.4.2 1.4.2; do
  make_repo "$v" '### Removed\n\n- **UI:** **BREAKING:** Old files.\n\n'
  check "a breaking change, unasked, is refused ($v)" not release
  check "  and VERSION is left at $v" is "$(cat "$repo/VERSION")" "$v"
  check "  and it says to name the number" said 'name the number'
done
bumps "an asked-for level wins" 0.1.0 "$added" patch 0.1.1
bumps "major is honoured before 1.0" 0.1.0 "$fixed" major 1.0.0
bumps "an asked-for number wins" 0.1.0 "$fixed" 1.0.0 1.0.0
bumps "z raises the third number" 0.4.1 "$added" z 0.4.2
bumps "y raises the second number and sets the third to 0" 0.4.1 "$fixed" y 0.5.0
bumps "x raises the first number and sets the others to 0" 0.4.1 "$fixed" x 1.0.0
bumps "minor is another name for y" 0.4.1 "$fixed" minor 0.5.0

# ---- it says which number it raises
make_repo 0.4.1 "$fixed"
check "a release it picks names the number it raises" release --dry-run
check "z, picked from Changed or Fixed alone" said 'release: 0.4.1 -> 0.4.2 (z)'
make_repo 0.4.1 "$added"
release --dry-run
check "z, picked from Added too" said 'release: 0.4.1 -> 0.4.2 (z)'
release x --dry-run
check "x, asked for" said 'release: 0.4.1 -> 1.0.0 (x)'
release major --dry-run
check "an old name is said as its letter" said 'release: 0.4.1 -> 1.0.0 (x)'
release 0.7.0 --dry-run
check "a number asked for names no letter" said 'release: 0.4.1 -> 0.7.0'
check "a number asked for names no letter (none follows)" not said '0.7.0 ('

# ---- dry run
make_repo 0.1.0 "$added"
before="$(git -C "$repo" rev-parse HEAD)"
check "a dry run succeeds" release --dry-run
check "a dry run names the next version" said '0.1.0 -> 0.1.1'
check "a dry run changes nothing" is "$(git -C "$repo" status --porcelain) $(git -C "$repo" rev-parse HEAD)" " $before"

# ---- what is left out, and what comes along
make_repo 0.1.0 "$fixed"
echo notes >"$repo/pattern.pdf"
sed -i 's/- A fix\./- A better-worded fix./' "$repo/CHANGELOG.md"
check "an untracked file and an edited changelog do not stop a release" release
check "the untracked file is named in a warning" said 'pattern.pdf'
check "the untracked file stays out of the commit" is "$(git -C "$repo" ls-files pattern.pdf)" ''
check "the edited changelog is in the commit" is "$(git -C "$repo" status --porcelain CHANGELOG.md)" ''

# ---- refusals: nothing is committed, tagged or rewritten
refuses() {
  local name="$1" message="$2" before after
  before="$(git -C "$repo" rev-parse HEAD) $(git -C "$repo" tag) $(cat "$repo/VERSION" "$repo/CHANGELOG.md")"
  shift 2
  check "$name: refused" not release "$@"
  check "$name: says why" said "$message"
  after="$(git -C "$repo" rev-parse HEAD) $(git -C "$repo" tag) $(cat "$repo/VERSION" "$repo/CHANGELOG.md")"
  check "$name: nothing changed" is "$after" "$before"
}

make_repo 0.1.0 ''
refuses "an empty [Unreleased]" 'nothing to release'
make_repo 0.1.0 '### Added\n\n'
refuses "a heading with no bullets" 'nothing to release'
make_repo 0.1.0 '### Breaking\n\n- Gone.\n\n'
refuses "a heading Keep a Changelog does not have" 'unknown heading'
make_repo 0.1.0 "$fixed"
echo changed >"$repo/app.js"
refuses "an uncommitted app change" 'app.js'
make_repo 0.1.0 "$fixed"
echo new >"$repo/new.js"
git -C "$repo" add new.js
refuses "a staged unrelated file" 'new.js'
make_repo 0.1.0 "$fixed"
git -C "$repo" switch -qc feature
refuses "a branch other than main" 'main'
make_repo 0.1.0 "$fixed"
echo 0.1.9 >"$repo/VERSION"
git -C "$repo" commit -qam drift
refuses "VERSION out of step with the changelog" 'VERSION'
make_repo 0.1.0 "$fixed"
git -C "$repo" tag -d v0.1.0 >/dev/null
refuses "a missing tag for the current version" 'v0.1.0'
make_repo 0.1.0 "$fixed"
refuses "a number that goes backwards" 'not after' 0.0.9
refuses "the same number again" 'not after' 0.1.0
refuses "an argument it does not know" 'usage' soon
refuses "the usage names x, y and z" 'scripts/release.sh [x|y|z|X.Y.Z] [--dry-run]' w

# ---- a release that stops part way says how to finish it
finish_tag="git tag -a v0.1.1 -m 'Release v0.1.1'"
make_repo 0.1.0 "$fixed"
mkdir "$repo/.git/no-commit"
printf '#!/bin/sh\nexit 1\n' >"$repo/.git/no-commit/pre-commit"
chmod +x "$repo/.git/no-commit/pre-commit"
git -C "$repo" config core.hooksPath "$repo/.git/no-commit"
check "a refused commit fails the release" not release
check "it says how to finish the commit and tag" \
  said "git add VERSION CHANGELOG.md && git commit -m 'chore(release): v0.1.1' && $finish_tag"

make_repo 0.1.0 "$fixed"
: >"$repo/.git/refs/tags/v0.1.1.lock"
check "a refused tag fails the release" not release
check "it says the commit is made and the tag is not" said "committed but not tagged. Finish with: $finish_tag"

if [[ "$failures" -gt 0 ]]; then
  echo "$failures failed"
  exit 1
fi
echo "all tests passed"
