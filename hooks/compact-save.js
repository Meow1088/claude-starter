#!/usr/bin/env node
/**
 * compact-save - PostCompact hook.
 *
 * After every compaction (auto or /compact), copies the summary to
 * ~/.claude/session-data/compact/<yy-mm-dd>_<HHMMSS>_<sid8>.md.
 * Only writes a file and prints nothing, so it adds no text to the context.
 * Summaries older than COMPACT_SAVE_KEEP_DAYS (default 30, 0 = keep forever) are deleted after each save.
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

const OWN_FILE = /^(\d{2})-(\d{2})-(\d{2})_\d{6}_[a-zA-Z0-9_-]{1,8}\.md$/;
const DEFAULT_KEEP_DAYS = 30;

/** COMPACT_SAVE_KEEP_DAYS: days to keep summaries (default 30, 0 = keep forever). */
function keepDays() {
  const v = String(process.env.COMPACT_SAVE_KEEP_DAYS ?? '').trim();
  const n = /^\d+$/.test(v) ? parseInt(v, 10) : DEFAULT_KEEP_DAYS;
  return n;
}

/** Deletes summaries older than `days` days, judged by the date in their own file name. Only files matching our name pattern, only in `dir`. */
function prune(dir, now, days = keepDays()) {
  if (days <= 0) return 0;
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();
  let removed = 0;
  for (const f of fs.readdirSync(dir)) {
    const m = OWN_FILE.exec(f);
    if (!m) continue;
    if (new Date(2000 + +m[1], +m[2] - 1, +m[3]).getTime() >= cutoff) continue;
    try { fs.unlinkSync(path.join(dir, f)); removed += 1; } catch { /* best effort */ }
  }
  return removed;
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
  fs.writeFileSync(p, head + summary + '\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 }); // wx: never overwrite; owner-only where the OS honours it
  try { prune(dir, now); } catch { /* retention must never fail the save */ }
  return p;
}

module.exports = { run, fileName, prune };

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
    // Retention: old own-pattern files go, recent ones and foreign files stay; 0 = keep forever.
    delete process.env.COMPACT_SAVE_KEEP_DAYS;
    const old = '26-10-01_000000_oldsid00.md', recent = '26-11-10_000000_recsid00.md', foreign = 'notes.md';
    for (const f of [old, recent, foreign]) fs.writeFileSync(path.join(tmp, f), 'x');
    const later = new Date(2026, 10, 17, 9, 0, 0);
    const p2 = run(JSON.stringify({ trigger: 'auto', session_id: 'next-sid', compact_summary: 's' }), tmp, later);
    assert.deepStrictEqual(fs.readdirSync(tmp).sort(), [path.basename(p), path.basename(p2), recent, foreign].sort(), 'default 30 days: only the old file is deleted');
    process.env.COMPACT_SAVE_KEEP_DAYS = '5';
    assert.strictEqual(prune(tmp, later), 1, '5 days: the 26-11-10 summary goes, 26-11-16 and 26-11-17 stay');
    process.env.COMPACT_SAVE_KEEP_DAYS = '0';
    assert.strictEqual(prune(tmp, new Date(2030, 0, 1)), 0, '0 = keep forever');
    assert.ok(fs.existsSync(path.join(tmp, foreign)), 'foreign file untouched');
    delete process.env.COMPACT_SAVE_KEEP_DAYS;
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
