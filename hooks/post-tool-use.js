#!/usr/bin/env node
/**
 * post-tool-use - PostToolUse hook that runs session-size-monitor and usage-limit-save in ONE process.
 *
 * Claude Code starts a shell and a Node process for every hook entry on every tool call. With the two hooks as
 * separate entries that is two startups per tool call; here it is one. Each hook keeps its own file, logic and
 * tests - this file only reads stdin once, calls both `run(raw)` and merges what they want to tell Claude.
 *
 * Output: nothing when both are silent; otherwise one hookSpecificOutput whose additionalContext holds each
 * message on its own paragraph (the limit handoff first: it is the one that asks Claude to stop).
 * A hook that throws is skipped; the other still speaks. Always exits 0.
 */
'use strict';

const fs = require('fs');

const HOOKS = ['./usage-limit-save.js', './session-size-monitor.js'];

/** Raw hook input -> the JSON to print, or null. */
function run(raw) {
  const parts = [];
  for (const file of HOOKS) {
    try {
      const out = require(file).run(raw);
      const text = out && JSON.parse(out).hookSpecificOutput && JSON.parse(out).hookSpecificOutput.additionalContext;
      if (text) parts.push(text);
    } catch (e) {
      process.stderr.write(`[Hook] post-tool-use: ${file}: ${e.message}\n`); // fail-open
    }
  }
  if (!parts.length) return null;
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: parts.join('\n\n') } });
}

module.exports = { run };

if (require.main === module) {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf8'); } catch { /* no stdin */ }
  const out = run(raw);
  if (!out) process.exit(0);
  else process.stdout.write(out, () => process.exit(0));
}
