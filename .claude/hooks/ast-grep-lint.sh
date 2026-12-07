#!/usr/bin/env bash
# PostToolUse hook: lint a JS/HTML file Claude just wrote against the project's ast-grep rules
# (the browser-only invariant, see CLAUDE.md). Exit 2 sends the findings back to Claude.
set -uo pipefail

file=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
case "$file" in
  *.js | *.html) ;;
  *) exit 0 ;;
esac
[[ -f "$file" ]] || exit 0

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
command -v ast-grep >/dev/null || { echo "ast-grep not installed; browser-only lint skipped" >&2; exit 0; }

if ! out=$(ast-grep scan --color never "$file" 2>&1); then
  printf 'ast-grep found browser-only invariant violations in %s:\n%s\n' "$file" "$out" >&2
  exit 2
fi
exit 0
