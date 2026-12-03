# Beginner guide: from a bare machine to a working claude-starter

For people who have never used Claude Code in a terminal. Go through the steps in order; each one ends with a command that tells you whether it worked. It takes about 20–30 minutes.

Word version of this guide: [beginner-guide.docx](beginner-guide.docx). Vietnamese version: [huong-dan-nguoi-moi.md](huong-dan-nguoi-moi.md). Short video of the whole process: [nguoi-moi-demo.gif](nguoi-moi-demo.gif) (on-screen captions are in Vietnamese; the commands are the same as below).

## Overview

| Step | What | Check with |
|---|---|---|
| 0 | Check your account and machine | — |
| 1 | Open a terminal | you see a command prompt |
| 2 | Install Git (on Windows it brings Git Bash) | `git --version` |
| 3 | Install Node.js 18 or newer | `node --version` |
| 4 | Install Claude Code | `claude --version` |
| 5 | Log in for the first time | Claude answers |
| 6 | Clone claude-starter and write the settings | `node run-tests.js` prints `all passed` |
| 7 | Turn on auto mode (fewer approval prompts) | the bottom bar shows `auto mode on` |
| 8 | Reopen Claude Code | a 3-line statusline at the bottom |

## Step 0. What you need first

- **A paid account.** Claude Code needs a Pro, Max, Ultra, Team, Enterprise or Console account. The free claude.ai plan does not include Claude Code. The two main parts of claude-starter (per-model weekly limits, the handoff note) are for Pro and Max plans.
- **A machine:** Windows 10 version 1809 or later, macOS 13 or later, or Ubuntu 20.04 / Debian 10 or later. 4 GB of RAM or more. An internet connection.
- You do not need Administrator rights.

## Step 1. Open a terminal

A terminal is the window where you type commands. Type every command in this guide there and press Enter. (On Windows, from step 6 on you switch to Git Bash; step 6 explains.)

- **Windows:** use **Windows Terminal**. Windows 11 has it built in; on Windows 10 install it from the Microsoft Store (search "Windows Terminal"). Avoid the old cmd window: Claude Code shows broken characters and statusline symbols there. Open Windows Terminal; the default tab is **PowerShell**, and the prompt looks like `PS C:\Users\your-name>`.
- **macOS:** open **Terminal** (Launchpad → Other → Terminal, or Cmd+Space and type "Terminal").
- **Linux:** open your distribution's Terminal app.

Tip: paste into the terminal with Ctrl+V (Windows Terminal), Cmd+V (macOS) or Ctrl+Shift+V (Linux), or right-click.

## Step 2. Install Git

Git downloads claude-starter. On Windows, the Git for Windows package also includes **Git Bash**: Claude Code runs claude-starter's hook commands through Git Bash, so on Windows this package is **required**.

- **Windows:** download it from https://git-scm.com/download/win, run the installer and keep the defaults (click Next). Or type in PowerShell:

  ```powershell
  winget install Git.Git
  ```

- **macOS:** run `xcode-select --install` and click Install in the dialog (the package includes Git).
- **Ubuntu / Debian:** `sudo apt install git`

When it finishes, **close the terminal and open it again**, then check:

```bash
git --version
```

`git version 2.x.x` means it worked.

## Step 3. Install Node.js

claude-starter is a set of Node.js scripts and needs **Node.js 18 or newer**.

- **Windows / macOS:** download the **LTS** version from https://nodejs.org, run the installer and keep the defaults. On Windows you can run `winget install OpenJS.NodeJS.LTS` instead.
- **Linux:** the Node.js in older Ubuntu apt repositories can be older than 18. Install it following https://nodejs.org/en/download, then check the version.

Close the terminal, open it again, and check:

```bash
node --version
```

`v18` or higher (for example `v22.11.0`) means it worked.

## Step 4. Install Claude Code

Use Anthropic's official installer. This install updates itself.

- **Windows (PowerShell in Windows Terminal):**

  ```powershell
  irm https://claude.ai/install.ps1 | iex
  ```

- **macOS / Linux:**

  ```bash
  curl -fsSL https://claude.ai/install.sh | bash
  ```

Close the terminal, open it again, and check:

```bash
claude --version
```

A version number followed by `(Claude Code)` means it worked. If the `claude` command is not found, read the last lines the installer printed (usually how to add a folder to your PATH), follow them, and reopen the terminal. `claude doctor` prints the state of the install and suggests fixes.

Other install methods exist (Homebrew, WinGet, npm), but they do not update themselves or need extra steps. Beginners should use the commands above.

## Step 5. Log in for the first time

1. Go to any working folder, for example your home folder, and type:

   ```bash
   claude
   ```

2. The first time, Claude Code asks a few questions: light or dark theme, and how to log in. Choose to log in with your Claude account (the paid plan).
3. A browser opens the login page. Log in, allow access, then come back to the terminal.
4. Claude Code asks whether you trust the current folder: choose yes.
5. Type a question, for example `Hello, who are you?`, and press Enter. When Claude answers, you are done.
6. To quit: type `/exit` and press Enter.

To switch accounts later, type `/login` inside Claude Code.

## Step 6. Install claude-starter

From here on, **on Windows use Git Bash** (Start menu → type "Git Bash"), not PowerShell, because the commands use bash syntax. On macOS and Linux keep using the terminal.

1. Go to your home folder and clone claude-starter:

   ```bash
   cd ~
   git clone https://github.com/Meow1088/claude-starter.git
   cd claude-starter
   ```

2. Write the settings. The command below **only writes when you have no** `settings.json` yet; if you already have one, it tells you and leaves it alone:

   ```bash
   mkdir -p ~/.claude
   if [ -s ~/.claude/settings.json ]; then echo "settings.json already exists: merge by hand, see README"; else node install.js --minimal --json > ~/.claude/settings.json.new && mv ~/.claude/settings.json.new ~/.claude/settings.json && echo "Wrote ~/.claude/settings.json"; fi
   ```

   - `Wrote ~/.claude/settings.json`: done, go on to item 3 just below.
   - `settings.json already exists`: you (or another tool) already have settings. Run `node install.js --minimal` to print the snippet and merge it by hand as described in [Merge the snippet](../README.md#merge-the-snippet) in the README. Do not overwrite the old file.

   The `--minimal` set is the statusline and the handoff hook. For the full set (a hook that blocks dangerous commands, a warning when a session gets expensive, a save after compaction), see the README.

3. Run the tests:

   ```bash
   node run-tests.js
   ```

   Each part prints `PASS` and the last line is `all passed`.

Note: the settings point straight at the `claude-starter` folder you just cloned. Do not delete or move it; if you move it, run `node install.js --minimal` again and fix the paths in `settings.json`.

## Step 7. Turn on auto mode

In the normal (manual) mode, Claude asks you before almost every command and every file edit. When you are just starting, approving over and over takes a lot of time. **Auto mode** lets Claude do routine work on its own. A separate reviewer model checks each action before it runs and blocks the ones it judges risky.

According to Anthropic's documentation, in auto mode:

- **Done without asking:** reading files, editing files in your working folder, installing dependencies declared in the project's manifest, read-only web requests.
- **Blocked by default:** downloading and running code from the internet (like `curl | bash`), force push, production deploys, mass deletion in cloud storage, granting access permissions.
- When an action is blocked, Claude is told why and tries another way. After 3 blocks in a row or 20 in total, auto mode pauses and Claude goes back to asking you.
- Auto mode **does not guarantee safety**. Use it when you trust the general direction of the work. Review sensitive work (money, real data, real servers) yourself.

Since Claude Code 2.1.283, new sessions already start in auto mode. The command below writes it into `settings.json` so it stays on, and keeps everything else in the file (run it in Git Bash or the terminal, as in step 6):

```bash
node -e "const fs=require('fs'),f=require('os').homedir()+'/.claude/settings.json';const s=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):{};s.permissions={...s.permissions,defaultMode:'auto'};fs.writeFileSync(f,JSON.stringify(s,null,2)+'\n');console.log('Auto mode on')"
```

It adds `"permissions": { "defaultMode": "auto" }` to `~/.claude/settings.json`. It only works in this file; setting it in a project's `.claude/settings.json` has no effect.

To change modes while Claude Code is running, press **Shift+Tab**; the bottom bar shows the mode name (for example `auto mode on`, `manual mode on`). To go back to being asked for every command, change `"auto"` to `"default"` in the file above.

## Step 8. Reopen Claude Code

Open a terminal (on Windows: Windows Terminal), go to your project folder and type `claude`. At the bottom there is a 3-line statusline:

1. Model, context used, session cost.
2. Cache hit ratio.
3. 5-hour limit, weekly limit, and the weekly limit per model.

Line 3 needs a few seconds and a first reply before it shows numbers. When the 5-hour limit reaches 97% (or the weekly limit 99%), the hook makes Claude write a handoff note to `~/.claude/session-data/handoff-<date>.md` before stopping, so the next session can pick up where it left off. To use it, open a new session and ask Claude to read `~/.claude/session-data/handoff-<date>.md` and continue from it.

## Common problems

| Symptom | Fix |
|---|---|
| `claude: command not found` / `not recognized` | Reopen the terminal. Still failing: follow the PATH instructions the installer printed, then run `claude doctor`. |
| `node: command not found` | Reinstall Node.js (step 3) and reopen the terminal. On Windows, reopen Git Bash too. |
| Broken accented characters or symbols | You are in cmd or the old PowerShell window. Use Windows Terminal. |
| No statusline | Restart Claude Code. Still missing: run `node install.js --json` in the `claude-starter` folder and compare the path in `statusLine.command` with `~/.claude/settings.json`. |
| Hooks do not run on Windows | Check that Git for Windows is installed and that `command -v node` (typed in Git Bash) prints a path. |
| Line 3 is empty | You are using an API key (Console, pay per token), not a Pro/Max plan, so Claude Code does not send limit numbers. |
| The `if [ -s ...` command gives a syntax error | You are in PowerShell. Open Git Bash and run it again. |

## Uninstall

- claude-starter: remove its `statusLine` and `hooks` entries from `~/.claude/settings.json` (if the file holds only that snippet, delete the file), restart Claude Code, then delete the `claude-starter` folder.
- Claude Code: see the official instructions at https://code.claude.com/docs/en/setup.

## Sources

- System requirements, install commands and login: https://code.claude.com/docs/en/setup and https://code.claude.com/docs/en/quickstart (read 2026-12-03).
- claude-starter details: [README](../README.md).
