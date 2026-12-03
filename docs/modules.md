# Modules

[English](modules.md) · [Tiếng Việt](modules.vi.md)

Stock Claude Code already has auto-memory, a statusline that receives your 5-hour and 7-day limits, `/usage`, plugins and hooks. This kit adds the following on top.

Around the two main features (per-model weekly limits and the handoff note): a 3-line statusline (context, cost, cache hits), a hook that warns when a session gets expensive, a guard against two commands that broke real setups, and an optional checker that flags stale facts in Claude's memory files. Everything is plain Node.js with zero npm dependencies, and nothing is installed automatically: you read a settings snippet and paste it yourself.

## Core (what `node install.js --minimal` prints)

### `statusline/statusline.js`

Event: statusline.

Shows model and effort, context %, session cost, cache read and hit ratio, the models used in this session (subagents included), and 5h / 7d / per-model weekly limits. The per-model weekly limit is not part of the statusline input, so the script reads it from the endpoint described in [Security and privacy](security.md). It logs a line each time one of those percentages changes.

### `hooks/usage-limit-save.js`

Event: Stop, PostToolUse.

When the 5-hour limit reaches 97% used, or the 7-day limit or a per-model weekly limit reaches 99% (both adjustable, see [Configuration](../README.md#configuration)), asks Claude to write `~/.claude/session-data/handoff-<date>.md` (done, pending, next step) and stop. On PostToolUse it adds the same instruction as a heads-up, once; models sometimes ignore it, so the Stop block, also once, is what makes sure the note gets written. Each note starts with a line naming its session; if this session's note was already written after the heads-up, Stop stays silent, even when other sessions write to the same file. Subagent tool calls are skipped. Needs the kit's statusline, which supplies the limit numbers. A per-model weekly limit fires only in sessions that run on that model (the statusline records each session's model); a session whose model is unknown gets it too.

It does this when Claude tries to stop, which a model cannot skip. It also gives a heads-up after a tool call, which models sometimes ignore; if Claude already saved the note after the heads-up, the stop goes through. When a limit hits, the transcript stays on disk and `claude --resume` reopens it; the handoff note is a short, current summary, so a fresh session (cheaper than resuming a long one) or a different model can pick up the work without re-reading everything.

## Also in the full snippet (`node install.js`)

### `hooks/session-size-monitor.js`

Event: PostToolUse, all tools.

Warns at 45 human messages or 150K context tokens, and warns harder at 70 messages or 180K tokens. It repeats when the level rises; at the same level it repeats after 10 tool calls, then 20, 40 and so on. Silent below the thresholds. In the full snippet this hook and the limit handoff run in one process, `hooks/post-tool-use.js`, so a tool call starts Node once instead of twice.

### `hooks/compact-save.js`

Event: PostCompact.

Saves each compaction summary to `~/.claude/session-data/compact/` and deletes its own summaries older than `COMPACT_SAVE_KEEP_DAYS` days (default 30, `0` keeps them forever). Summaries can contain sensitive content from your session, so treat that folder like your transcripts.

## Tools (run by hand)

### `tools/usage-report.js`

Event: run by hand.

Reads the statusline log and shows how much of each limit every session used.

The statusline logs your limit percentages, and this script turns that log into a per-session table:

```bash
node tools/usage-report.js
```

For each session it prints how many points of the 7-day, 5-hour and each per-model weekly limit the session used, plus weekly totals. Limits belong to the account, so usage from claude.ai or from a session without this statusline counts against the next session that logs. Percentages are whole numbers, so a short session can show 0.

### `node install.js --doctor`

Event: run by hand.

Read-only health check: do the paths in `settings.json` exist, can the hooks find node, is the limit snapshot fresh and well-formed. Prints `OK`/`WARN`/`FAIL` lines, exits 1 on a FAIL, writes no file.

### `install.js`

Event: run by hand.

Prints the settings snippet for your clone, with the path in single quotes so `$` and backticks in it are safe. It writes no file. `--minimal` prints only the statusline and the limit handoff hook (Stop and PostToolUse). `--json` prints only the JSON. `--git-guard` prints a git pre-commit hook for a config dir kept under git (see [Advanced](#advanced-optional) below).

### `run-tests.js`

Event: run by hand.

Runs every module's test.

Why these thresholds? Cost per turn grows with context, because each turn re-reads the cached context. On the author's sessions, a fresh session paid off only when more than about 12 turns of work were left. See [measurements.md](measurements.md) for the numbers, which come from one user's sessions.

## Advanced (optional)

These parts are not needed for limit tracking. The full snippet from `node install.js` includes the guard's PreToolUse entry; leave it out if you do not want it. `--minimal` never includes it.

### `hooks/guard-commands.js`

Event: PreToolUse, `Bash|PowerShell`.

Blocks bulk `git add` forms (`-A`, `--all`, `-u`, `.`, `*`, `:/`) and `git commit -a` when the target directory is the Claude config dir or inside it (taken from `git -C`, else the last `cd`, else the session directory; a `cd` inside `( … )` ends at the closing parenthesis), because they stage runtime files and credentials by accident. Blocks `pkill -f` and `pkill --full` anywhere, because the pattern also matches the shell that runs it. Quoted text is checked as a command only when a shell runs it (`bash -c '…'`, `ssh host '…'`), so a `grep "git add -A"` is not blocked; heredoc bodies are not checked. This guard is a safety net against common accidents, not a security boundary: a determined command can bypass it.

### `hooks/git-pre-commit.js`

Event: git pre-commit, installed by hand.

For a Claude config dir kept under git. Refuses a commit that contains `.credentials.json`, `session-data/`, session transcripts and tool results (`projects/`, except `projects/<slug>/memory/`), `.claude.json`, `settings.local.json` or Claude Code runtime files, however they were staged. The guard above guesses from the command text; this one checks what is actually staged, so use it when the files matter. `node install.js --git-guard` prints the two-line hook file to save; `tools/config-dir.gitignore` is the matching ignore list. It fails closed (a commit is refused if the check cannot run); `git commit --no-verify` skips it.

### `memory/memcheck.py`

Event: run by hand.

Runs the `check:` commands in memory files and audits `MEMORY.md`: size under 10 KB and at most 200 lines (Claude Code loads only the first 200 lines), no dead links, no orphan files.

### `memory/templates/`

Event: none.

Short `CLAUDE.md`, `STATUS.md` and `QUIRKS.md` templates for a project.

### Memory convention

[memory/MEMORY-PROTOCOL.md](../memory/MEMORY-PROTOCOL.md) describes the per-project files (`CLAUDE.md`, `memory/STATUS.md`, `memory/QUIRKS.md`), a 3-tier layout that keeps `MEMORY.md` small, and the `check:` line that lets a fact prove itself:

```markdown
- check: `test -f scripts/deploy.sh` - the deploy script still exists
```

Run the checker by hand. Before the first real run, list the commands it would execute (this runs nothing):

```bash
python memory/memcheck.py --dry-run
```

Then run it. It prints nothing when every fact still holds:

```bash
python memory/memcheck.py
```

## Reading the statusline

```text
Fable 5.2•medium 41%/1M $12.345
R412k CH98.5% [Fa Op Ha]
5h 62% ↻ 2h14m · 7d 35% ↻ 4d6h · Fa 78%
```

Line by line:

- **Line 1**: model and effort level, context used out of the context window, and the session cost in USD.
- **Line 2**: `R412k` is the cache read in the last turn, `CH98.5%` is the cache hit ratio, and `[Fa Op Ha]` lists the models used in this session (Fable, Opus, Sonnet, Haiku), subagents included.
- **Line 3**: percent used of the 5-hour and 7-day limits, time until each resets (`↻`), then each per-model weekly limit (`Fa 78%` means 78% of the weekly Fable limit). This line appears only in subscription sessions.

Colours: green below 70%, yellow from 70%, red from 90%. In the sample each line is 46 columns or fewer, so it fits a phone terminal. Longer model names make line 1 wider.
