"""Compares two gate captures file by file.

usage: compare.py OLD NEW [--expect FILE] [--diff]

Each file is read as text in a form a line diff can show: JSON pretty-printed, HTML broken at every "><". Prints each
file that differs, or that only one capture holds (its text read as empty), as its path relative to the capture, then
"N differences". --diff also prints a unified diff of each.

--expect FILE names the expected differences, one a line (blank lines and lines starting with # are skipped):

    PATH contains-only:REGEX

PATH is a path relative to the capture or a glob whose *, ? and [...] stay inside one path segment. A differing file
is expected when some line's PATH matches it and every line removed or added (in the readable text) matches, by
re.search, one of the REGEXes of the lines whose PATH matches it. An expect line that matches no differing file is
reported as "expected but unchanged". Exits 0 only when every difference is expected and every expect line was used.
Dev tooling only.
"""
import argparse
import difflib
import fnmatch
import json
import pathlib
import re
import sys
from dataclasses import dataclass

CONTAINS_ONLY = " contains-only:"


@dataclass
class Expectation:
    line: str
    path_pattern: str
    allowed: re.Pattern
    used: bool = False

    def matches_path(self, path):
        pattern, parts = self.path_pattern.split("/"), path.split("/")
        return len(pattern) == len(parts) and all(fnmatch.fnmatchcase(p, q) for p, q in zip(parts, pattern))


def read_expectations(path):
    expectations = []
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines() if path else [], 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if CONTAINS_ONLY not in line:
            sys.exit(f"compare.py: {path}:{number}: expected 'PATH contains-only:REGEX', got {line!r}")
        path_pattern, regex = line.split(CONTAINS_ONLY, 1)
        try:
            expectations.append(Expectation(line, path_pattern.strip(), re.compile(regex)))
        except re.error as error:
            sys.exit(f"compare.py: {path}:{number}: bad regex: {error}")
    return expectations


def readable_lines(path):
    """The file's text as a line diff should show it; [] when the file is missing."""
    if not path.is_file():
        return []
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".json":
        text = json.dumps(json.loads(text), indent=1, ensure_ascii=False)
    elif path.suffix == ".html":
        text = text.replace("><", ">\n<")
    return text.splitlines()


def changed_lines(old_lines, new_lines):
    """Every line removed from old or added in new."""
    changed = []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, old_lines, new_lines, autojunk=False).get_opcodes():
        if tag != "equal":
            changed += old_lines[i1:i2] + new_lines[j1:j2]
    return changed


def files_of(root):
    return {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}


def differences(old, new):
    """Each relative path that differs between the captures, with why: 'differs', 'only in OLD' or 'only in NEW'."""
    old_files, new_files = files_of(old), files_of(new)
    found = []
    for path in sorted(old_files | new_files):
        if path not in new_files:
            found.append((path, "only in OLD"))
        elif path not in old_files:
            found.append((path, "only in NEW"))
        elif (old / path).read_bytes() != (new / path).read_bytes():
            found.append((path, "differs"))
    return found


def unexplained_line(path, changed, expectations):
    """None when an expectation covers every changed line of the file; else the first line none allows ('' when no
    expect line names the file)."""
    named = [e for e in expectations if e.matches_path(path)]
    for e in named:
        e.used = True
    if not named:
        return ""
    return next((line for line in changed if not any(e.allowed.search(line) for e in named)), None)


def main():
    parser = argparse.ArgumentParser(description="Compares two gate captures.")
    parser.add_argument("old", type=pathlib.Path)
    parser.add_argument("new", type=pathlib.Path)
    parser.add_argument("--expect", type=pathlib.Path, help="the expected differences: 'PATH contains-only:REGEX' a line")
    parser.add_argument("--diff", action="store_true", help="print a unified diff of each differing file")
    args = parser.parse_args()
    for root in (args.old, args.new):
        if not root.is_dir():
            sys.exit(f"compare.py: {root} is not a folder")
    expectations = read_expectations(args.expect)
    found = differences(args.old, args.new)
    failures = 0
    for path, why in found:
        old_lines, new_lines = readable_lines(args.old / path), readable_lines(args.new / path)
        offending = unexplained_line(path, changed_lines(old_lines, new_lines), expectations)
        if offending is None:
            print(f"{path}: {why} (expected)")
        else:
            failures += 1
            print(f"{path}: {why}" + (f" (not the expected change: {offending.strip()[:160]!r})" if offending else ""))
        if args.diff:
            sys.stdout.writelines(line + "\n" for line in difflib.unified_diff(
                old_lines, new_lines, f"OLD/{path}", f"NEW/{path}", lineterm=""))
    unused = [e for e in expectations if not e.used]
    for e in unused:
        print(f"expected but unchanged: {e.line}")
    summary = f"{len(found)} differences"
    if args.expect:
        summary += f", {failures} not expected, {len(unused)} expected but unchanged"
    print(summary)
    sys.exit(1 if failures or unused else 0)


if __name__ == "__main__":
    main()
