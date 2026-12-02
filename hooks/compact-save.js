#!/usr/bin/env node
/**
 * compact-save - PostCompact hook.
 *
 * After every compaction (auto or /compact), copies the summary to
 * ~/.claude/session-data/compact/<yy-mm-dd>_<HHMMSS>_<sid8>.md.
 * Only writes a file and prints nothing, so it adds no text to the context.
 *
 * Hook input fields used: trigger, compact_summary, session_id, cwd, transcript_path.
 *
 * Self-test: node compact-save.js --selftest
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const outDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'session-data', 'compact');
const pad = n => String(n).padStart(2, '0');

function fileName(sessionId, d) {
  const sid = String(sessionId || 'nosid').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || 'nosid';
  const day = `${pad(d.getFullYear() % 100)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${day}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}_${sid}.md`;
}

/** Returns the path written, or null when there is no summary. */
function run(raw, dir = outDir(), now = new Date()) {
  const input = JSON.parse(raw);
  const summary = typeof input.compact_summary === 'string' ? input.compact_summary.trim() : '';
  if (!summary) return null;

  const head = [
    `# Compaction summary - ${now.toISOString()}`,
    '',
    `- trigger: ${input.trigger || '?'}`,
    `- session_id: ${input.session_id || '?'}`,
    `- cwd: ${input.cwd || '?'}`,
    `- transcript: ${input.transcript_path || '?'}`,
    '',
    '---',
    '',
  ].join('\n');

  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, fileName(input.session_id, now));
  fs.writeFileSync(p, head + summary + '\n', { encoding: 'utf8', flag: 'wx' }); // wx: never overwrite
  return p;
}

module.exports = { run, fileName };

if (require.main === module) {
  if (process.argv[2] === '--selftest') {
    const assert = require('assert');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'compact-save-'));
    const now = new Date(2026, 10, 16, 9, 5, 7);
    assert.strictEqual(fileName('abc-12345-xyz', now), '26-11-16_090507_abc-1234.md');
    const p = run(JSON.stringify({ trigger: 'auto', session_id: 'abc-12345', cwd: 'C:/x', compact_summary: 'Summary with accents: caf\u00e9' }), tmp, now);
    const text = fs.readFileSync(p, 'utf8');
    assert.ok(text.includes('trigger: auto') && text.endsWith('caf\u00e9\n'));
    assert.throws(() => run(JSON.stringify({ session_id: 'abc-12345', compact_summary: 'x' }), tmp, now), /EEXIST/, 'must not overwrite');
    assert.strictEqual(run(JSON.stringify({ trigger: 'auto', compact_summary: '  ' }), tmp, now), null, 'no summary -> no file');
    assert.strictEqual(fs.readdirSync(tmp).length, 1);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log('compact-save selftest OK');
  } else {
    let buf = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', c => { buf += c; });
    process.stdin.on('end', () => {
      try { run(buf); } catch (e) {
        process.stderr.write(`[Hook] compact-save: ${e.message}\n`); // fail-open
      }
      process.exit(0);
    });
  }
}
