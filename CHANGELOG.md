# Changelog

## 0.5.0 (2026-12-03)

### Fixed
- Handoff hook: a per-model weekly limit no longer stops sessions that run on another model. The statusline records each session's model (`state/session-model-<id>.json`); a Sonnet session is left alone when the Fable weekly limit reaches 99%. A session whose model is unknown still gets the note.
- Statusline: the context percentage on line 1 is rounded too (`41%`, not `41.37%`).
- State: temporary files left by an interrupted atomic write are removed after an hour.

### Added
- `hooks/git-pre-commit.js`: a git pre-commit hook for a config dir kept under git. It refuses a commit that contains the login token, `session-data/`, transcripts or Claude Code runtime files, whatever command staged them. `node install.js --git-guard` prints the hook file; `tools/config-dir.gitignore` is the matching ignore list.
- `scenario.test.js`: runs the statusline and the hooks as real processes against one config dir (per-model limit across sessions, a model switch, two sessions and one handoff file, the merged PostToolUse hook).

### Changed
- The full snippet runs session-size-monitor and the handoff heads-up in one PostToolUse process (`hooks/post-tool-use.js`): one Node startup per tool call instead of two. Settings that still list the two hooks separately keep working. `--minimal` is unchanged.

## 0.4.0 (2026-12-03)

### Fixed
- Handoff hook: with several sessions open, one session's note no longer silences another session's Stop. Each note now starts with a line naming its session, and Stop checks for its own.
- Statusline: a fractional percentage shows rounded (`41%`, not `41.37%`), and a missing reset time no longer prints `NaNm`.
- Guard: catches `VAR=1 git add -A`, `git add \` split over two lines, `if …; then git add -A; fi`, `/usr/bin/pkill -f`, `timeout`/`nohup`/`xargs` wrappers. No longer blocks `grep "git add -A"`, `git commit -m "-a"`, `git commit -uall`, heredoc text, or a `git add -A` after a `( cd ~/.claude … )` subshell.

### Added
- Handoff hook also fires when a per-model weekly limit (for example Fable) reaches the 7-day threshold.
- `USAGE_LIMIT_SAVE_5H` and `USAGE_LIMIT_SAVE_7D` set the handoff thresholds (defaults 97 and 99).
- memcheck flags a `MEMORY.md` longer than 200 lines, the part Claude Code loads.

### Changed
- Handoff hook fires at 97% of the 5-hour limit instead of 90%: the last 3% is enough to save and close, and 90% left a tenth of every window unused.
- Guard looks inside quoted arguments only when a shell runs them (`bash -c`, `ssh host '…'`, `pct exec … -- bash -c`), not inside `grep` patterns.
- Session-size monitor repeats less often at the same level: after 10 tool calls, then 20, 40 and so on.
- State files are written to a temporary file and renamed, so a crash mid-write cannot leave half a file.
- README: the handoff hook needs the kit's statusline; a note on the terms of use of the usage endpoint; what the handoff note is for (the transcript itself is never lost).

## 0.3.2 (2026-12-02)
- Stop stays silent when the handoff note was already written after the heads-up, so one note instead of two.

## 0.3.1 (2026-12-02)
- Stop still blocks when the mid-turn heads-up is ignored, so the note gets written.
- Handoff hook stays silent inside subagents.
- Statusline waits out `Retry-After` when the usage endpoint answers 429; the macOS Keychain lookup tries your username, at most once per cache TTL.

## 0.3.0 (2026-12-02)
- `install.js --minimal` prints only the statusline and the handoff hook.
- Statusline reads the macOS Keychain login when `.credentials.json` is missing.
- Guard blocks `git commit -a` in the config dir; handoff heads-up on PostToolUse.

## 0.2.0 (2026-12-02)
- First public release: statusline with per-model weekly limits, handoff hook, session-size monitor, compact-save, guard, memcheck.
