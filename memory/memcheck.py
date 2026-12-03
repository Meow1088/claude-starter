"""memcheck - self-verifying memory.

Any "fact" in a memory file can carry a command that proves it, written right in the file body:

    - check: `test -f ~/.claude/scripts/tool.py` - tool.py still exists in scripts/

Exit code 0 = still true · 77 = cannot be checked right now (e.g. not on the home network) · anything else = FAIL.
The command must be READ-ONLY and finish within 20 seconds. It runs with bash (Git Bash on Windows), cwd = ~/.claude.

It also checks structure: MEMORY.md under the 10 KB cap, index links pointing at live files,
every memory file having a line in the index.

    python memory/memcheck.py            # silent if everything holds; prints FAIL lines, exit code 1
    python memory/memcheck.py -v         # prints everything + coverage (files without a check, oversized T2 files)
    python memory/memcheck.py <dir>      # check another memory directory
    python memory/memcheck.py --dry-run  # list every check command (file:line + command), run nothing
    python memory/memcheck.py --selftest

By default it scans every projects/<slug>/memory whose slug belongs to this machine (slug starts with HOME).
"""
import os, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HOME = Path.home()
CONFIG = Path(os.environ.get("CLAUDE_CONFIG_DIR") or HOME / ".claude")
CHECK_CWD = CONFIG  # falls back to HOME where ~/.claude does not exist (fresh machine, CI)
CHECK = re.compile(r"^\s*(?:[-*]\s*)?check:\s*`([^`]+)`\s*(?:[—–-]+\s*(.*))?$")
INDEX_LINK = re.compile(r"\]\(([^)#]+\.md)\)")
SKIP_RC = 77
TIMEOUT_S = 20
INDEX_MAX_BYTES = 10_000   # T1: MEMORY.md gets truncated when too large (see MEMORY-PROTOCOL.md)
INDEX_MAX_LINES = 200      # Claude Code loads only the first 200 lines (or 25 KB) of MEMORY.md into each session
T2_SOFT_BYTES = 6_500      # T2: soft cap ~6 KB/file, only mentioned with -v
NO_CHECK_NEEDED = ("feedback", "user")  # memory types that are rules/preferences: nothing to measure

Result = tuple[str, str, int, str, str, str]  # status, file, line_no, cmd, claim, note


def default_dirs() -> list[Path]:
    home_slug = re.sub(r"[^A-Za-z0-9]", "-", str(HOME))
    return sorted(d for d in (CONFIG / "projects").glob("*/memory")
                  if d.parent.name == home_slug or d.parent.name.startswith(home_slug + "-"))


def find_bash() -> str:
    if sys.platform != "win32":
        return "bash"
    # `bash` on the Windows PATH may be WSL (System32\bash.exe) -> use the one that ships with Git.
    # git.exe lives in <Git>\cmd or <Git>\mingw64\bin -> walk up looking for <Git>\bin\bash.exe
    git = shutil.which("git")
    for up in (Path(git).resolve().parents if git else ()):
        if (up / "bin" / "bash.exe").exists():
            return str(up / "bin" / "bash.exe")
    sys.exit("memcheck: Git Bash not found (git must be on PATH)")


def collect(mem_dir: Path) -> tuple[list[tuple], list[str], list[str]]:
    """-> (checks [(file, line_no, cmd, claim)], files_without_check, files_over_soft_cap)"""
    checks, bare, fat = [], [], []
    for f in sorted(mem_dir.glob("*.md")):
        if f.name == "MEMORY.md":
            continue
        text = f.read_text(encoding="utf-8", errors="replace")
        found = [(f.name, i, m.group(1).strip(), (m.group(2) or "").strip())
                 for i, line in enumerate(text.splitlines(), 1) if (m := CHECK.match(line))]
        checks += found
        mtype = re.search(r"^\s*type:\s*(\w+)", text, re.M)
        if not found and not (mtype and mtype.group(1) in NO_CHECK_NEEDED):
            bare.append(f.name)
        if f.stat().st_size > T2_SOFT_BYTES:
            fat.append(f"{f.name} ({f.stat().st_size / 1000:.1f} KB)")
    return checks, bare, fat


def structure(mem_dir: Path) -> list[Result]:
    """Audit MEMORY.md: size cap, dead links, orphan files. Returns only FAIL rows."""
    index = mem_dir / "MEMORY.md"
    if not index.exists():
        return []
    bad = []
    size = index.stat().st_size
    if size >= INDEX_MAX_BYTES:
        bad.append(("MEMORY.md", 0, f"MEMORY.md under {INDEX_MAX_BYTES} bytes", f"is {size} bytes"))
    n_lines = len(index.read_text(encoding="utf-8", errors="replace").splitlines())
    if n_lines > INDEX_MAX_LINES:
        bad.append(("MEMORY.md", 0, f"MEMORY.md at most {INDEX_MAX_LINES} lines", f"is {n_lines} lines"))
    files = {f.name for f in mem_dir.glob("*.md")} - {"MEMORY.md"}
    linked = set()
    for i, line in enumerate(index.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
        for target in INDEX_LINK.findall(line):
            linked.add(target)
            if target not in files:
                bad.append(("MEMORY.md", i, "index link points at a live file", f"{target} does not exist"))
    bad += [(name, 0, "memory file has a line in MEMORY.md", "orphan: no session knows to read it")
            for name in sorted(files - linked)]
    return [("FAIL", name, line_no, "", claim, note) for name, line_no, claim, note in bad]


def run_one(bash: str, check: tuple) -> Result:
    name, line_no, cmd, claim = check
    try:
        r = subprocess.run([bash, "-c", cmd], cwd=CHECK_CWD if CHECK_CWD.is_dir() else HOME, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=TIMEOUT_S,
                           stdin=subprocess.DEVNULL)
        out = (r.stdout + r.stderr).strip().splitlines()
        status = "OK" if r.returncode == 0 else "SKIP" if r.returncode == SKIP_RC else "FAIL"
        note = out[-1][:200] if out else f"exit code {r.returncode}"
    except subprocess.TimeoutExpired:
        status, note = "SKIP", f"over {TIMEOUT_S}s"
    return status, name, line_no, cmd, claim, note


def check_dir(mem_dir: Path, bash: str, verbose: bool, label: str) -> bool:
    """Print results for one memory directory. -> True if any row FAILed."""
    checks, bare, fat = collect(mem_dir)
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda c: run_one(bash, c), checks)) + structure(mem_dir)
    for status, name, line_no, cmd, claim, note in results:
        if status == "FAIL" or verbose:
            print(f"{status:6} {label}{name}:{line_no}  {claim or cmd}")
            if status != "OK":
                print("".join(f"       $ {cmd}\n" if cmd else "") + f"       -> {note}")
    count = {s: sum(r[0] == s for r in results) for s in ("OK", "FAIL", "SKIP")}
    if verbose:
        print(f"\n{label or mem_dir.parent.name + '/'}: {count['OK']} ok · {count['FAIL']} FAIL"
              f" · {count['SKIP']} skipped · {len(bare)} files without a check")
        for name in bare:
            print(f"       no check: {name}")
        for name in fat:
            print(f"       T2 too big (~6 KB; copy to T3, then trim): {name}")
    return count["FAIL"] > 0


def dry_run(dirs: list[Path]) -> list[str]:
    """Every check command as `file:line  command`, one per line. Runs nothing."""
    multi = len(dirs) > 1
    return [f"{d.parent.name + '/' if multi else ''}{name}:{line_no}  {cmd}"
            for d in dirs for name, line_no, cmd, _ in collect(d)[0]]


def main(dirs: list[Path], verbose: bool, dry: bool = False) -> int:
    if not dirs:
        sys.exit("memcheck: no memory directory found for this machine")
    if dry:
        print("\n".join(dry_run(dirs)))
        return 0
    bash = find_bash()
    failed = [check_dir(d, bash, verbose, f"{d.parent.name}/" if len(dirs) > 1 else "") for d in dirs]
    return 1 if any(failed) else 0


def selftest() -> None:
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        head = "---\nmetadata:\n  type: project\n---\n"
        (d / "a.md").write_text(
            head + "some text\n"
            "- check: `true` — holds\n"
            "check: `echo broken; false` — wrong\n"
            "* check: `exit 77` — skipped\n"
            "a line mentioning check: `false` mid-sentence does not count\n", encoding="utf-8")
        (d / "b.md").write_text(head + "nothing here\n", encoding="utf-8")
        (d / "c.md").write_text("---\nmetadata:\n  type: feedback\n---\na rule\n", encoding="utf-8")
        (d / "MEMORY.md").write_text(
            "- check: `false` — the index is never scanned for commands\n"
            "- [A](a.md) — yes\n- [B](b.md) — yes\n- [Gone](gone.md) — dead link\n", encoding="utf-8")
        checks, bare, fat = collect(d)
        assert [c[2] for c in checks] == ["true", "echo broken; false", "exit 77"], checks
        assert bare == ["b.md"] and fat == [], (bare, fat)
        bash = find_bash()
        got = [run_one(bash, c) for c in checks]
        assert [g[0] for g in got] == ["OK", "FAIL", "SKIP"], got
        assert got[1][5] == "broken", got[1]
        # structure: gone.md is a dead link, c.md is an orphan
        assert [(r[1], r[5]) for r in structure(d)] == [
            ("MEMORY.md", "gone.md does not exist"), ("c.md", "orphan: no session knows to read it")], structure(d)
        (d / "MEMORY.md").write_text("- [A](a.md)\n- [B](b.md)\n- [C](c.md)\n" + "x" * INDEX_MAX_BYTES, encoding="utf-8")
        assert [r[4] for r in structure(d)] == [f"MEMORY.md under {INDEX_MAX_BYTES} bytes"], structure(d)
        assert main([d], False) == 1
        # line cap: 200 short lines pass, 201 fail with exactly one row
        links = "- [A](a.md)\n- [B](b.md)\n- [C](c.md)\n"
        (d / "MEMORY.md").write_text(links + "x\n" * (INDEX_MAX_LINES - 3), encoding="utf-8")
        assert structure(d) == [], structure(d)
        (d / "MEMORY.md").write_text(links + "x\n" * (INDEX_MAX_LINES - 2), encoding="utf-8")
        assert [r[4] for r in structure(d)] == [f"MEMORY.md at most {INDEX_MAX_LINES} lines"], structure(d)
        assert structure(d)[0][5] == f"is {INDEX_MAX_LINES + 1} lines", structure(d)
        # --dry-run lists file:line + command and runs nothing
        (d / "a.md").write_text(head + "- check: `touch ran.marker` — would leave a file\n", encoding="utf-8")
        assert dry_run([d]) == ["a.md:5  touch ran.marker"], dry_run([d])
        assert main([d], False, True) == 0 and not (CHECK_CWD / "ran.marker").exists()
    print("selftest OK")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if "--selftest" in sys.argv:
        selftest()
    else:
        sys.exit(main([Path(a) for a in args] or default_dirs(), "-v" in sys.argv, "--dry-run" in sys.argv))
