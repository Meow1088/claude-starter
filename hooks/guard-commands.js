#!/usr/bin/env node
/**
 * guard-commands - PreToolUse hook (matcher Bash|PowerShell).
 * Blocks: `git add -A` / `git add .` / `git add --all` inside the ~/.claude repo; `pkill -f` anywhere.
 * A block = reason on stderr + exit 2 (Claude reads it). Every other case, errors included, exits 0 silently.
 */
'use strict';

const fs = require('fs');

const GIT_ADD = /git\s+(?:-C\s+("[^"]+"|'[^']+'|\S+)\s+)?add\s+(?:-A|--all|\.)(?=\s|$|[;&|])/;
const CD_CMD = /(?:^|[;&|\s])(?:cd|set-location)\s+(?:-path\s+)?("[^"]+"|'[^']+'|[^\s;&|]+)/gi;
const REASON_ADD = 'Inside ~/.claude do not use "git add -A / . / --all": add explicit paths (runtime files such as session data would be staged by accident).';
// pkill at command position (line start, after ; & | ( or the opening quote of an ssh '...'), with -f among its flags
const PKILL_F = /(?:^|[;&|('"]\s*|\bsudo\s+)pkill\b[^;&|\n]*?\s-[a-zA-Z0-9]*f\b/;
const REASON_PKILL = 'Do not use "pkill -f": it matches its own command line (or the SSH session carrying it) and kills itself. Find the PID first, then `kill <PID>` (TERM first, KILL only if needed).';

function norm(s) {
  return String(s || '').trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/').toLowerCase();
}

function isClaudeDir(d) {
  return d.includes('/.claude') || d.endsWith('.claude');
}

/** Returns the block reason, or null when the call is allowed. */
function blockReason(input) {
  const tool = input && input.tool_name;
  const ti = (input && input.tool_input) || {};
  if (tool !== 'Bash' && tool !== 'PowerShell') return null;
  const cmd = String(ti.command || '');
  if (PKILL_F.test(cmd)) return REASON_PKILL;
  const m = GIT_ADD.exec(cmd);
  if (!m) return null;
  // note: the target repo is guessed with a cd/-C regex, not a shell parser; refine here if it misfires.
  let dest = m[1] ? m[1] : null;
  if (dest === null) {
    let last = null;
    for (const c of cmd.slice(0, m.index).matchAll(CD_CMD)) last = c[1];
    dest = last !== null ? last : input.cwd;
  }
  return isClaudeDir(norm(dest)) ? REASON_ADD : null;
}

function main() {
  let input;
  try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { return; }
  const reason = blockReason(input);
  if (reason) {
    process.stderr.write(reason + '\n');
    process.exit(2);
  }
}

if (require.main === module) {
  try { main(); } catch { /* fail open */ }
  process.exit(0);
}

module.exports = { blockReason };
