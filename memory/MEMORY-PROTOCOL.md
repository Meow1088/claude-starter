# Memory protocol

[Tiếng Việt](MEMORY-PROTOCOL.vi.md)

Every Claude session is a fresh instance with no memory of the last one. Files in the project are the source of truth about its state: read them before working.

## 1. Per-project layout

```
<project-root>/
  CLAUDE.md        required. Quick start + 3-5 project-only rules + CRITICAL quirks
  memory/
    STATUS.md      required. Where things stand, entry points, main files
    QUIRKS.md      required. Non-obvious things; read before editing code (may be empty)
    CHANGELOG.md   when there are notable changes
    ROADMAP.md     when there is a multi-step plan
```

Templates are in [templates/](templates/). Already have other file names? Keep them; just make the project's `CLAUDE.md` point at the right names.

## 2. Session protocol

Start of session:
1. Read the project's `CLAUDE.md`, then `memory/STATUS.md`.
2. About to edit code? Read `memory/QUIRKS.md`.
3. Memory may be stale: verify against reality (`git log`, key files) before relying on it.

End of session - update only what actually changed:

| What happened | Update |
|---|---|
| State / version / entry point / main file changed | `STATUS.md` |
| Found non-obvious behaviour | `QUIRKS.md` |
| Fixed a bug or changed logic notably | `CHANGELOG.md` |
| Plan changed / a big step finished | `ROADMAP.md` |
| Only read, Q&A, throwaway experiments | nothing |

Wrong docs are more dangerous than missing docs. Not sure? Write "unverified".

## 3. Writing rules

| Rule | Good | Bad |
|---|---|---|
| Name the file and line | `scorer.py: MIN_SCORE hardcoded = 0.80` | "score threshold is hardcoded" |
| Give the reason | "heapq because insert is O(log n)" | "uses heapq" |
| Root cause | "stop-loss fired at -15% but filled at -68%: liquidity drained before the tx" | "slippage bug" |
| Evidence for "broken / missing" | "... (measured with `pdftotext -v`)" | "scanned file, unreadable" |
| Short | 2-3 lines per item | a novel |

Do not store in memory: code patterns (read the code), git history (`git log`), temporary session info, long file lists, anything already in the project's `CLAUDE.md`.

## 4. The 3-tier pyramid (auto-memory)

`MEMORY.md` is loaded into EVERY session and truncated when large, so keep it small.

| Tier | Where | Holds | Cap |
|---|---|---|---|
| T1 | `MEMORY.md` | rules + pointers, one line per entry, no numbers | < 10 KB and ≤ 200 lines (Claude Code loads only the first 200) |
| T2 | `memory/<file>.md` | current state, quirks, settled decisions, one line pointing at T3 | ~6 KB per file |
| T3 | an append-only archive folder of your choice | logs, measurements, history | none |

When a T2 file passes its cap: copy it VERBATIM to T3 first, then trim T2. If an index line is longer than one sentence, move the detail into a child file before cutting. Never keep secrets in T3.

## 5. Self-verifying memory (the check line)

A fact in a memory file can carry a command that proves it:

```
- check: `test -f src/main.py` - main.py is still the entry point
```

`memory/memcheck.py` runs every such line (bash, 20 s limit; write read-only commands, memcheck does not enforce it): exit 0 = still true, 77 = cannot be checked right now, anything else = FAIL. It also audits structure: `MEMORY.md` under 10 KB and at most 200 lines, index links pointing at live files, every memory file listed in the index. Silent when all is well. The kit does not install it as a hook: run it by hand, and run `--dry-run` before the first real run to read every command it would execute, and again after new `check:` lines appear.

```
python memory/memcheck.py              # FAIL lines only; exit 1 if any
python memory/memcheck.py -v           # everything + coverage
python memory/memcheck.py <memory-dir> # another directory
python memory/memcheck.py --dry-run    # list every check command, run nothing
```

Memory files whose front matter says `type: feedback` or `type: user` are rules/preferences and need no check.
