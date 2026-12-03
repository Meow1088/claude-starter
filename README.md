# claude-starter

> **New to Claude Code and never used it in a terminal? [Start here](#new-to-claude-code).**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) ![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen) ![Node 18+](https://img.shields.io/badge/node-18%2B-green) [![Tests](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml/badge.svg)](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml)

[English](README.md) · [Tiếng Việt](README.vi.md)

## Stop losing work when Claude Code hits its limit.

Many statuslines already show your 5-hour and weekly usage. This kit is for Pro and Max subscribers, and it adds two things most of them leave out:

- **Per-model weekly limits.** The plan also caps some models by the week, and Claude Code does not pass that number to the statusline. Here it sits on the same line as your 5-hour and weekly limits, so you see which model runs out first.
- **A handoff note before the cut-off.** When the 5-hour limit reaches 97%, or the weekly limit or a per-model weekly limit reaches 99%, a hook has Claude write what is done, what is pending and the next step to `session-data/handoff-<date>.md`, then stop. It does this when Claude tries to stop, which a model cannot skip. It also gives a heads-up after a tool call, which models sometimes ignore; if Claude already saved the note after the heads-up, the stop goes through.

Hitting the limit does not delete anything: the transcript stays on disk and `claude --resume` reopens it. What the note buys you is a short, current summary, so a fresh session (cheaper than resuming a long one) or a different model can pick up the work without re-reading everything.

![A real Claude Code session: after the first tool call the hook warns that the 5-hour limit is at 95%, Claude stops, writes the handoff note and says why](docs/handoff-demo.gif)

*A real Claude Code session (Sonnet, Linux), recorded with asciinema. The limit snapshot was set to 95% by hand for the recording.*

Around those two: a 3-line statusline (context, cost, cache hits), a hook that warns when a session gets expensive, a guard against two commands that broke real setups, and an optional checker that flags stale facts in Claude's memory files. Everything is plain Node.js with zero npm dependencies, and nothing is installed automatically: you read a settings snippet and paste it yourself.

![Statusline: model, context, cost, cache hits, and 5-hour, weekly and per-model weekly limits](docs/statusline.svg)

*Sample data.*

## Contents

- [Requirements](#requirements)
- [Quick start](#quick-start)
- [What you get](#what-you-get)
- [Reading the statusline](#reading-the-statusline)
- [Security and privacy](#security-and-privacy)
- [Configuration](#configuration)
- [Usage report](#usage-report)
- [Advanced (optional)](#advanced-optional)
- [Troubleshooting](#troubleshooting)
- [Update and uninstall](#update-and-uninstall)
- [Contributing](#contributing)
- [New to Claude Code](#new-to-claude-code)

## Requirements

You need these before the first step:

- **Claude Code**: tested on 2026-12-02 with 2.1.333 (Windows + Git Bash) and 2.1.332 (Linux), including a real session where the guard hook blocked a command.
- **Node.js 18 or newer**: the statusline uses the built-in `fetch`. Tested on Node 24.18 (Windows) and 22.23 (Linux).
- **A POSIX shell for hooks**: every hook command is written for `sh`/`bash`. On Windows, install [Git for Windows](https://git-scm.com/download/win), which ships Git Bash. On the test machine, Claude Code runs hook commands through Git Bash.
- **Python 3 (optional)**: only `memory/memcheck.py` needs it (run as `python` or `python3`), and it also needs bash.
- **Windows Terminal (Windows only)**: in the old console window (cmd, or the default window of Windows PowerShell), Claude Code shows broken characters, such as Vietnamese diacritics and the statusline symbols `↻` and `·`. Install [Windows Terminal](https://aka.ms/terminal) from the Microsoft Store or with `winget install Microsoft.WindowsTerminal`, and run Claude Code inside it.

## Quick start

The kit stays in the folder you clone it to, and your settings point at that folder. If you move the folder later, run `install.js` again.

Run these commands in Git Bash (Windows) or your terminal (macOS, Linux), from the folder where you want the kit to live.

1. Clone the repo:

   ```bash
   git clone https://github.com/Meow1088/claude-starter.git
   cd claude-starter
   ```

2. Print the settings snippet for your clone. It shows the absolute paths for your machine and changes no file. Start with the minimal one (statusline + limit handoff):

   ```bash
   node install.js --minimal
   ```

   Want everything? `node install.js` prints the full snippet.

3. Open `~/.claude/settings.json` (on Windows: `C:\Users\your_user_name\.claude\settings.json`) and add the snippet, see [Merge the snippet](#merge-the-snippet).
4. Restart Claude Code.
5. Check that it works: the 3-line statusline appears at the bottom of Claude Code. Then run the test suite, which prints `PASS` for each module and ends with `all passed`:

   ```bash
   node run-tests.js
   ```

### Merge the snippet

If `settings.json` does not exist yet, or has no `statusLine` and no `hooks` keys, paste the whole snippet as the file content (keep the outer `{ }`).

If the file already has a `hooks` block, add each event entry to the matching array instead of replacing the array. For example, if you already have a `Stop` hook:

```json
"Stop": [
  { "hooks": [{ "type": "command", "command": "your_existing_stop_hook" }] },
  { "hooks": [{ "type": "command", "command": "command -v node >/dev/null 2>&1 || exit 0; node '/path/to/claude-starter/hooks/usage-limit-save.js'" }] }
]
```

Copy the commands from your own `install.js` output: they carry the real path of your clone instead of `/path/to/claude-starter`.

Claude Code accepts one `statusLine`. If you already have one, the kit's statusline replaces it.

Want only some modules? Add only those entries. Each module works on its own, except the handoff hook: it reads the limit snapshot that the kit's statusline writes, so without that statusline it never fires.

## What you get

Stock Claude Code already has auto-memory, a statusline that receives your 5-hour and 7-day limits, `/usage`, plugins and hooks. This kit adds the following on top:

**Core** (this is what `node install.js --minimal` prints):

| Module | Event | What it does |
|---|---|---|
| `statusline/statusline.js` | statusline | Shows model and effort, context %, session cost, cache read and hit ratio, the models used in this session (subagents included), and 5h / 7d / per-model weekly limits. The per-model weekly limit is not part of the statusline input, so the script reads it from the endpoint described in [Security and privacy](#security-and-privacy). It logs a line each time one of those percentages changes. |
| `hooks/usage-limit-save.js` | Stop, PostToolUse | When the 5-hour limit reaches 97% used, or the 7-day limit or a per-model weekly limit reaches 99% (both adjustable, see [Configuration](#configuration)), asks Claude to write `~/.claude/session-data/handoff-<date>.md` (done, pending, next step) and stop. On PostToolUse it adds the same instruction as a heads-up, once; models sometimes ignore it, so the Stop block, also once, is what makes sure the note gets written. Each note starts with a line naming its session; if this session's note was already written after the heads-up, Stop stays silent, even when other sessions write to the same file. Subagent tool calls are skipped. Needs the kit's statusline, which supplies the limit numbers. A per-model weekly limit fires only in sessions that run on that model (the statusline records each session's model); a session whose model is unknown gets it too. |

**Also in the full snippet** (`node install.js`):

| Module | Event | What it does |
|---|---|---|
| `hooks/session-size-monitor.js` | PostToolUse, all tools | Warns at 45 human messages or 150K context tokens, and warns harder at 70 messages or 180K tokens. It repeats when the level rises; at the same level it repeats after 10 tool calls, then 20, 40 and so on. Silent below the thresholds. In the full snippet this hook and the limit handoff run in one process, `hooks/post-tool-use.js`, so a tool call starts Node once instead of twice. |
| `hooks/compact-save.js` | PostCompact | Saves each compaction summary to `~/.claude/session-data/compact/` and deletes its own summaries older than `COMPACT_SAVE_KEEP_DAYS` days (default 30, `0` keeps them forever). Summaries can contain sensitive content from your session, so treat that folder like your transcripts. |

**Tools**:

| Module | Event | What it does |
|---|---|---|
| `tools/usage-report.js` | run by hand | Reads the statusline log and shows how much of each limit every session used. |
| `node install.js --doctor` | run by hand | Read-only health check: do the paths in `settings.json` exist, can the hooks find node, is the limit snapshot fresh and well-formed. Prints `OK`/`WARN`/`FAIL` lines, exits 1 on a FAIL, writes no file. |
| `install.js` | run by hand | Prints the settings snippet for your clone, with the path in single quotes so `$` and backticks in it are safe. It writes no file. `--minimal` prints only the statusline and the limit handoff hook (Stop and PostToolUse). `--json` prints only the JSON. `--git-guard` prints a git pre-commit hook for a config dir kept under git (see [Advanced](#advanced-optional)). |
| `run-tests.js` | run by hand | Runs every module's test. |

Why these thresholds? Cost per turn grows with context, because each turn re-reads the cached context. On the author's sessions, a fresh session paid off only when more than about 12 turns of work were left. See [docs/measurements.md](docs/measurements.md) for the numbers, which come from one user's sessions.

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

## Security and privacy

Read this section before you install. The kit makes one network call, runs shell commands from your memory files when you ask it to, and writes a few local files.

- **Undocumented endpoint**: the per-model weekly limit comes from `https://api.anthropic.com/api/oauth/usage`, the endpoint `/usage` reads. Anthropic does not document it, so it can change or disappear. When it fails, the statusline hides that part.
- **Your OAuth token**: the request sends the token from `<config dir>/.credentials.json` (on macOS, from the Keychain when that file is missing) to `api.anthropic.com` only. The script writes no token anywhere. The cache stores the result and a 12-character hash of the token, so another account's numbers are never shown.
- **macOS credentials**: on macOS, Claude Code keeps credentials in the Keychain. When `<config dir>/.credentials.json` is missing, the statusline reads the Keychain item Claude Code uses (`Claude Code-credentials`) with `security find-generic-password`, trying your macOS username, then `claude-code-user`, at most once per 5 minutes. macOS may ask you to allow that. If the item is not plain JSON, the per-model limit stays hidden. CI tests this path with a test Keychain item; a real macOS login is not tested yet, reports welcome.
- **Terms of use**: the call reuses your subscription's OAuth token on an endpoint Anthropic has not published for other programs. This kit does not judge whether that fits the terms of your plan; read them yourself, and turn the call off (next line) if you are unsure.
- **On by default**: set `STATUSLINE_MODEL_LIMITS=0` to turn the call off. The statusline then makes no network call and shows only 5h and 7d.
- **memcheck runs commands**: `memory/memcheck.py` runs each `check:` line from your memory files with bash. The convention says those commands are read-only, but memcheck does not enforce it. Claude can edit memory files, so read new `check:` lines before you run memcheck.
- **Files written**: `~/.claude/session-data/usage-limits-<host>.jsonl` (limit log), `~/.claude/session-data/compact/` (compaction summaries), handoff notes `~/.claude/session-data/handoff-<date>.md`, and in `~/.claude/session-data/state/` (created with mode 0700 where the OS honours it; nothing goes to the shared temp folder): `claude-usage-api.json`, `claude-rate-limits.json`, `session-size-<session id>.json`, `usage-limit-save-<session id>.json`, `session-model-<session id>.json` (the model each session runs on) and `scan-monitor-*.json` / `scan-models-*.json` (read offsets of transcripts, so each run reads only new lines). All of these live under `$CLAUDE_CONFIG_DIR` when it is set. Our own state files not touched for 14 days are removed automatically (checked at most once a day); you can also delete the `state/` folder any time.

Found a security problem? Report it privately through the repo's **Security** tab (Report a vulnerability), not in a public issue.

## Configuration

Set these in the `env` block of `settings.json` or in your shell:

| Variable | Default | Effect |
|---|---|---|
| `STATUSLINE_MODEL_LIMITS` | on | `0` turns off the per-model weekly limit and its network call. |
| `USAGE_LIMIT_SAVE_5H` | 97 | Percent of the 5-hour limit used at which the handoff hook fires (whole number 1 to 100). |
| `USAGE_LIMIT_SAVE_7D` | 99 | Same for the 7-day limit and every per-model weekly limit. |
| `SESSION_SIZE_MONITOR` | on | `0`, `false`, `no`, `off` or `disabled` turns off the session-size warnings. |
| `SESSION_SIZE_MSG_WARN` | 45 | Human messages before the first warning. |
| `SESSION_SIZE_MSG_CRIT` | 70 | Human messages before the strong warning. |
| `SESSION_SIZE_TOKEN_WARN` | 150000 | Context tokens before the first warning. |
| `SESSION_SIZE_TOKEN_CRIT` | 180000 | Context tokens before the strong warning. |
| `COMPACT_SAVE_KEEP_DAYS` | 30 | Days to keep compaction summaries in `session-data/compact/`. `0` keeps them forever. |
| `CLAUDE_CONFIG_DIR` | `~/.claude` | Where the logs, summaries and state files go (`session-data/`) and where the credentials file is read. |

For example, to turn the network call off:

```json
"env": { "STATUSLINE_MODEL_LIMITS": "0" }
```

## Usage report

The statusline logs your limit percentages, and this script turns that log into a per-session table:

```bash
node tools/usage-report.js
```

For each session it prints how many points of the 7-day, 5-hour and each per-model weekly limit the session used, plus weekly totals. Limits belong to the account, so usage from claude.ai or from a session without this statusline counts against the next session that logs. Percentages are whole numbers, so a short session can show 0.

## Advanced (optional)

These parts are not needed for limit tracking. The full snippet from `node install.js` includes the guard's PreToolUse entry; leave it out if you do not want it. `--minimal` never includes it.

| Module | Event | What it does |
|---|---|---|
| `hooks/guard-commands.js` | PreToolUse, `Bash\|PowerShell` | Blocks bulk `git add` forms (`-A`, `--all`, `-u`, `.`, `*`, `:/`) and `git commit -a` when the target directory is the Claude config dir or inside it (taken from `git -C`, else the last `cd`, else the session directory; a `cd` inside `( … )` ends at the closing parenthesis), because they stage runtime files and credentials by accident. Blocks `pkill -f` and `pkill --full` anywhere, because the pattern also matches the shell that runs it. Quoted text is checked as a command only when a shell runs it (`bash -c '…'`, `ssh host '…'`), so a `grep "git add -A"` is not blocked; heredoc bodies are not checked. This guard is a safety net against common accidents, not a security boundary: a determined command can bypass it. |
| `hooks/git-pre-commit.js` | git pre-commit, installed by hand | For a Claude config dir kept under git. Refuses a commit that contains `.credentials.json`, `session-data/`, session transcripts and tool results (`projects/`, except `projects/<slug>/memory/`), `.claude.json`, `settings.local.json` or Claude Code runtime files, however they were staged. The guard above guesses from the command text; this one checks what is actually staged, so use it when the files matter. `node install.js --git-guard` prints the two-line hook file to save; `tools/config-dir.gitignore` is the matching ignore list. It fails closed (a commit is refused if the check cannot run); `git commit --no-verify` skips it. |
| `memory/memcheck.py` | run by hand | Runs the `check:` commands in memory files and audits `MEMORY.md`: size under 10 KB and at most 200 lines (Claude Code loads only the first 200 lines), no dead links, no orphan files. |
| `memory/templates/` | none | Short `CLAUDE.md`, `STATUS.md` and `QUIRKS.md` templates for a project. |

### Memory convention

[memory/MEMORY-PROTOCOL.md](memory/MEMORY-PROTOCOL.md) describes the per-project files (`CLAUDE.md`, `memory/STATUS.md`, `memory/QUIRKS.md`), a 3-tier layout that keeps `MEMORY.md` small, and the `check:` line that lets a fact prove itself:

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

## Troubleshooting

- **Anything not working**: run `node install.js --doctor` first. It checks your `settings.json` paths, the hook shell and the limit snapshot, and names what is wrong.
- **No statusline**: run `node install.js --json` and compare the `statusLine.command` path with your `settings.json`, then restart Claude Code.
- **Broken characters**: use Windows Terminal, see [Requirements](#requirements).
- **Hooks do not fire on Windows**: check that Git for Windows is installed and that `bash -c "command -v node"` prints a path.
- **Line 3 is empty**: you use an API key (billed per token), not a Claude Pro or Max subscription, so Claude Code sends no plan limits.
- **No per-model limit on line 3 (macOS)**: the Keychain item is not plain JSON, or the Keychain prompt was denied. To report it, run `security find-generic-password -s "Claude Code-credentials" -w | head -c 12` (default config dir) and say what it starts with. Never paste the whole value.
- **No per-model limit on line 3**: the endpoint failed, the last fetched per-model value is older than 30 minutes, or `STATUSLINE_MODEL_LIMITS=0` is set.

## Update and uninstall

To update, run `git pull` in the clone and restart Claude Code. If you moved the folder, run `node install.js` again and update the paths.

To uninstall, remove the `statusLine` entry and the kit's hook entries from `settings.json`, restart Claude Code, and delete the clone. To remove the data too, delete the files listed under [Security and privacy](#security-and-privacy).

## Contributing

Issues and pull requests are welcome, especially reports from a real macOS login (CI runs the tests on macOS, but without a real Claude Code login). Run `node run-tests.js` before you open a pull request. A multi-machine sync guide (git for config, Syncthing for transcripts) is planned.

## New to Claude Code

Never used Claude Code in a terminal? A step-by-step guide goes from a bare machine to a working claude-starter:

1. Install Git (on Windows it brings Git Bash) and Node.js 18 or newer.
2. Install Claude Code with the official installer and log in for the first time.
3. Clone claude-starter, write the settings (the command writes only when you have no `settings.json` yet), run the tests.
4. Turn on auto mode so you are not asked to approve every command.

Each step ends with a command that tells you whether it worked, and the guide closes with a table of common errors.

- Read on the web: [docs/beginner-guide.md](docs/beginner-guide.md)
- Word version to download or print: [docs/beginner-guide.docx](docs/beginner-guide.docx)
- Vietnamese: [docs/huong-dan-nguoi-moi.md](docs/huong-dan-nguoi-moi.md) · [.docx](docs/huong-dan-nguoi-moi.docx)

![Short video: install Claude Code, clone claude-starter, write the settings, run the tests, open Claude Code with the statusline](docs/nguoi-moi-demo.gif)

*Recorded on Linux with asciinema. On-screen captions are in Vietnamese; the commands match the guide. The browser login step is not shown.*

## License

MIT, see [LICENSE](LICENSE).
