'use strict';
// node lib/state.test.js
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'state-test-'));
process.env.CLAUDE_CONFIG_DIR = cfg; // before require: never touch the real ~/.claude
const { stateDir, pruneState, scanIncremental, writeAtomic } = require('./state.js');

try {
  const dir = stateDir(); // first call also runs a prune on the empty dir and writes the marker
  assert.ok(dir.startsWith(cfg));
  const put = (name, daysOld) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, '{}');
    const t = new Date(Date.now() - daysOld * 864e5);
    fs.utimesSync(p, t, t);
  };
  const has = (name) => fs.existsSync(path.join(dir, name));
  const seed = () => {
    put('scan-x.json', 20); put('session-size-x.json', 20); put('usage-limit-save-x.json', 20);
    put('scan-y.json', 0); put('claude-rate-limits.json', 20); put('claude-usage-api.json', 20); put('notes.txt', 20);
  };

  fs.unlinkSync(path.join(dir, '.last-prune'));
  seed();
  assert.strictEqual(pruneState(dir), 3);
  for (const f of ['scan-x.json', 'session-size-x.json', 'usage-limit-save-x.json']) assert.ok(!has(f), `${f} should be deleted`);
  for (const f of ['scan-y.json', 'claude-rate-limits.json', 'claude-usage-api.json', 'notes.txt']) assert.ok(has(f), `${f} should stay`);

  put('scan-x.json', 20);
  assert.strictEqual(pruneState(dir), 0, 'second call within a day does nothing');
  assert.ok(has('scan-x.json'));

  fs.unlinkSync(path.join(dir, '.last-prune'));
  assert.strictEqual(pruneState(dir), 1, 'runs again without the marker');
  assert.ok(!has('scan-x.json'));

  // scanIncremental still works
  const f = path.join(cfg, 't.jsonl');
  fs.writeFileSync(f, 'a\n');
  const onLine = (s, line) => s.push(line);
  assert.deepStrictEqual(scanIncremental(f, 'scan-t.json', () => [], onLine), ['a']);
  fs.appendFileSync(f, 'b\n');
  assert.deepStrictEqual(scanIncremental(f, 'scan-t.json', () => [], onLine), ['a', 'b']);
  // writeAtomic: second write wins, no .tmp left behind
  const w = path.join(dir, 'atomic.json');
  writeAtomic(w, 'one');
  writeAtomic(w, 'two');
  assert.strictEqual(fs.readFileSync(w, 'utf8'), 'two', 'second write replaces the first');
  assert.ok(!fs.readdirSync(dir).some((n) => n.endsWith('.tmp')), 'no temp file left in the state dir');
  console.log('OK: all state tests passed');
} finally {
  fs.rmSync(cfg, { recursive: true, force: true });
}
