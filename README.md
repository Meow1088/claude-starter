# claude-starter

> **New to Claude Code and never used it in a terminal? [Start here](#new-to-claude-code).**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE) ![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen) ![Node 18+](https://img.shields.io/badge/node-18%2B-green) [![Tests](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml/badge.svg)](https://github.com/Meow1088/claude-starter/actions/workflows/test.yml)

[English](README.md) · [Tiếng Việt](README.vi.md)

## Stop losing work when Claude Code hits its limit.

Many statuslines already show your 5-hour and weekly usage. This kit is for Pro and Max subscribers and adds two things:

- **Per-model weekly limits.** The plan also caps some models by the week, and Claude Code does not pass that number to the statusline. Here it sits beside your 5-hour and weekly limits, so you see which model runs out first.
- **A handoff note before the cut-off.** When the 5-hour limit reaches 97%, or the weekly or a per-model weekly limit reaches 99%, a hook has Claude write what is done, what is pending and the next step to `session-data/handoff-<date>.md`, then stop. Details: [docs/modules.md](docs/modules.md).

Hitting the limit does not delete anything: the transcript stays on disk and `claude --resume` reopens it. The note is a short summary that a fresh session (cheaper than resuming a long one) or a different model can continue from. Nothing is installed automatically: you read a settings snippet and paste it yourself.

![A real Claude Code session: after the first tool call the hook warns that the 5-hour limit is at 95%, Claude stops, writes the handoff note and says why](docs/handoff-demo.gif)

*A real Claude Code session (Sonnet, Linux), recorded with asciinema. The limit snapshot was set to 95% by hand for the recording.*

![Statusline: model, context, cost, cache hits, and 5-hour, weekly and per-model weekly limits](docs/statusline.svg)

*Sample data.*

## Contents

- [Requirements](#requirements)
- [Quick start](#quick-start)
- [What you get](#what-you-get)
- [Advanced (optional)](#advanced-optional)
- [Reading the statusline](#reading-the-statusline)
- [Security and privacy](#security-and-privacy)
- [Configuration](#configuration)
- [Usage report](#usage-report)
- [Troubleshooting](#troubleshooting)
- [Update and uninstall](#update-and-uninstall)
- [Contributing](#contributing)
- [New to Claude Code](#new-to-claude-code)

## Requirements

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

| Module | Event | What it does |
|---|---|---|
| `statusline/statusline.js` (core) | statusline | Context, cost, cache hits, 5h, 7d and per-model weekly limits. |
| `hooks/usage-limit-save.js` (core) | Stop, PostToolUse | Has Claude write a handoff note, then stop, when a limit is nearly used up. |
| `hooks/session-size-monitor.js` (full) | PostToolUse | Warns when a session gets long or expensive. |
| `hooks/compact-save.js` (full) | PostCompact | Saves compaction summaries. |
| `tools/usage-report.js` | by hand | Shows how much of each limit every session used. |
| `install.js` (`--doctor`) | by hand | Prints the settings snippet; `--doctor` checks health. |
| `run-tests.js` | by hand | Runs every module's test. |
| `hooks/guard-commands.js` (optional, full) | PreToolUse | Blocks bulk `git add` in the config dir and `pkill -f`. |
| `hooks/git-pre-commit.js` (optional) | git pre-commit | Refuses commits of credentials and session data. |
| `memory/memcheck.py` (optional) | by hand | Checks that memory facts still hold. |
| `memory/templates/` (optional) | none | Memory file templates. |

Details: [docs/modules.md](docs/modules.md).

## Advanced (optional)

Not needed for limit tracking. The full snippet includes the guard's PreToolUse entry; leave it out if unwanted. `--minimal` never includes it. Guard, git pre-commit hook, memcheck and memory convention: [docs/modules.md](docs/modules.md#advanced-optional).

## Reading the statusline

```text
Fable 5.2•medium 41%/1M $12.345
R412k CH98.5% [Fa Op Ha]
5h 62% ↻ 2h14m · 7d 35% ↻ 4d6h · Fa 78%
```

- **Line 1**: model, effort, context, cost.
- **Line 2**: cache read and hit ratio, models used.
- **Line 3**: 5h and 7d limits with reset times, then per-model weekly limits (subscriptions only).

Colours and details: [docs/modules.md](docs/modules.md#reading-the-statusline).

## Security and privacy

- **One network call**: to the undocumented endpoint `https://api.anthropic.com/api/oauth/usage` (the per-model weekly limit).
- **Your OAuth token**: that call sends it to api.anthropic.com and nowhere else. The kit never writes the token to a file or a log.
- **Terms of use**: read your plan's terms; turn the call off if unsure.
- **Turn it off**: `STATUSLINE_MODEL_LIMITS=0`.
- **memcheck runs commands**: it runs shell commands from your memory files; read new `check:` lines first.

Full details and the list of files written: [docs/security.md](docs/security.md). Found a security problem? Report it privately through the repo's **Security** tab, not in a public issue.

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

This script turns the statusline's limit log into a per-session table:

```bash
node tools/usage-report.js
```

It prints a per-session table of limit points used, plus weekly totals. Details: [docs/modules.md](docs/modules.md#toolsusage-reportjs).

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

To uninstall, remove the `statusLine` entry and the kit's hook entries from `settings.json`, restart Claude Code, and delete the clone. To remove the data too, delete the files listed under [Files written](docs/security.md#files-written).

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
