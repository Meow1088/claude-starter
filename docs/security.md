# Security and privacy

[English](security.md) · [Tiếng Việt](security.vi.md)

Read this section before you install. The kit makes one network call, runs shell commands from your memory files when you ask it to, and writes a few local files.

- **Undocumented endpoint**: the per-model weekly limit comes from `https://api.anthropic.com/api/oauth/usage`, the endpoint `/usage` reads. Anthropic does not document it, so it can change or disappear. When it fails, the statusline hides that part.
- **Your OAuth token**: the request sends the token from `<config dir>/.credentials.json` (on macOS, from the Keychain when that file is missing) to `api.anthropic.com` only. The script writes no token anywhere. The cache stores the result and a 12-character hash of the token, so another account's numbers are never shown.
- **macOS credentials**: on macOS, Claude Code keeps credentials in the Keychain. When `<config dir>/.credentials.json` is missing, the statusline reads the Keychain item Claude Code uses (`Claude Code-credentials`) with `security find-generic-password`, trying your macOS username, then `claude-code-user`, at most once per 5 minutes. macOS may ask you to allow that. If the item is not plain JSON, the per-model limit stays hidden. CI tests this path with a test Keychain item; a real macOS login is not tested yet, reports welcome.
- **Terms of use**: the call reuses your subscription's OAuth token on an endpoint Anthropic has not published for other programs. This kit does not judge whether that fits the terms of your plan; read them yourself, and turn the call off (next line) if you are unsure.
- **On by default**: set `STATUSLINE_MODEL_LIMITS=0` to turn the call off. The statusline then makes no network call and shows only 5h and 7d.
- **memcheck runs commands**: `memory/memcheck.py` runs each `check:` line from your memory files with bash. The convention says those commands are read-only, but memcheck does not enforce it. Claude can edit memory files, so read new `check:` lines before you run memcheck.

## Files written

- **Files written**: `~/.claude/session-data/usage-limits-<host>.jsonl` (limit log), `~/.claude/session-data/compact/` (compaction summaries), handoff notes `~/.claude/session-data/handoff-<date>.md`, and in `~/.claude/session-data/state/` (created with mode 0700 where the OS honours it; nothing goes to the shared temp folder): `claude-usage-api.json`, `claude-rate-limits.json`, `session-size-<session id>.json`, `usage-limit-save-<session id>.json`, `session-model-<session id>.json` (the model each session runs on) and `scan-monitor-*.json` / `scan-models-*.json` (read offsets of transcripts, so each run reads only new lines). All of these live under `$CLAUDE_CONFIG_DIR` when it is set. Our own state files not touched for 14 days are removed automatically (checked at most once a day); you can also delete the `state/` folder any time.

Found a security problem? Report it privately through the repo's **Security** tab (Report a vulnerability), not in a public issue.
