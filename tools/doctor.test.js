'use strict';
// Runs doctor() against temp config dirs. Every case also proves the check is read-only (no file created or touched).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { doctor } = require('./doctor.js');

const root = path.resolve(__dirname, '..');
const NOW = Date.now();
const tmps = [];
const settingsOf = (dir) => JSON.parse(spawnSync(process.execPath, [path.join(root, 'install.js'), '--json'], { encoding: 'utf8', cwd: dir }).stdout);

/** Temp config dir with settings.json and, when `snap` is given, the snapshot file. */
function mk({ settings = settingsOf(root), snap, usage } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doctor-'));
  tmps.push(dir);
  const state = path.join(dir, 'session-data', 'state');
  fs.mkdirSync(state, { recursive: true });
  if (settings) fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(settings));
  if (snap) fs.writeFileSync(path.join(state, 'claude-rate-limits.json'), JSON.stringify(snap));
  if (usage) fs.writeFileSync(path.join(state, 'claude-usage-api.json'), JSON.stringify(usage));
  return dir;
}

// names + sizes + mtimes of everything under dir
function listing(dir) {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d).sort()) {
      const p = path.join(d, f), st = fs.statSync(p);
      out.push(`${path.relative(dir, p)}|${st.size}|${st.mtimeMs}`);
      if (st.isDirectory()) walk(p);
    }
  };
  walk(dir);
  return out;
}

const sec = (offMin = 0) => Math.floor(NOW / 1000) + 3600 - offMin * 60; // a reset an hour from now
const win = (pct = 40, resets_at = sec()) => ({ used_percentage: pct, resets_at });
const good = (extra = {}) => ({ at: NOW - 60e3, rate_limits: { five_hour: win(), seven_day: win(10) }, models: [{ name: 'Fable', ...win(50) }], ...extra });

function run(dir, env = { ...process.env, STATUSLINE_MODEL_LIMITS: '1' }) {
  const before = listing(dir);
  const res = doctor({ configDir: dir, root, now: NOW, env });
  assert.deepStrictEqual(listing(dir), before, 'doctor must not create or change any file');
  return res;
}
const find = (res, level, re) => res.find((r) => r.level === level && re.test(r.text));
// the sh check depends on the machine running the test, not on the config dir under test
const fails = (res) => res.filter((r) => r.level === 'FAIL' && !/^sh /.test(r.text) && !/cannot run or does not find node/.test(r.text));

// good snapshot + settings from this clone's own install.js output
{
  const res = run(mk({ snap: good() }));
  assert.deepStrictEqual(fails(res), [], JSON.stringify(res));
  assert.ok(find(res, 'OK', /statusLine runs this clone/), JSON.stringify(res));
  assert.ok(find(res, 'OK', /kit hook scripts? found/), JSON.stringify(res));
  assert.ok(find(res, 'OK', /snapshot fields are well-formed/), JSON.stringify(res));
}

// resets_at as an ISO string
{
  const snap = good(); snap.rate_limits.five_hour.resets_at = '2026-12-05T09:00:00Z';
  const f = find(run(mk({ snap })), 'FAIL', /five_hour\.resets_at/);
  assert.ok(f && f.text.includes('"2026-12-05T09:00:00Z"'), 'ISO string must FAIL naming the field and value');
}

// resets_at in milliseconds (in the models list)
{
  const snap = good(); snap.models[0].resets_at = (NOW + 3600e3);
  const f = find(run(mk({ snap })), 'FAIL', /models\[0\] \(Fable\)\.resets_at/);
  assert.ok(f && f.text.includes(String(NOW + 3600e3)), 'milliseconds must FAIL naming the model field');
}

// used_percentage out of range
{
  const snap = good(); snap.rate_limits.seven_day.used_percentage = 140;
  assert.ok(find(run(mk({ snap })), 'FAIL', /seven_day\.used_percentage = 140/));
}

// snapshot older than 30 minutes
{
  const res = run(mk({ snap: good({ at: NOW - 2 * 3600e3 }) }));
  assert.ok(find(res, 'WARN', /120 min old/), JSON.stringify(res));
}

// a window that is absent is a WARN, not a FAIL
{
  const snap = good(); delete snap.rate_limits.seven_day;
  const res = run(mk({ snap }));
  assert.ok(find(res, 'WARN', /no rate_limits\.seven_day/));
  assert.deepStrictEqual(fails(res), []);
}

// settings pointing at a clone that no longer exists
{
  const gone = path.join(os.tmpdir(), 'no-such-clone-xyz').replace(/\\/g, '/');
  const settings = JSON.parse(JSON.stringify(settingsOf(root)).split(root.replace(/\\/g, '/')).join(gone));
  const res = run(mk({ settings, snap: good() }));
  assert.ok(find(res, 'FAIL', /statusLine points at .*no-such-clone-xyz.*does not exist/), JSON.stringify(res));
  assert.ok(find(res, 'FAIL', /hook script .*no-such-clone-xyz/), JSON.stringify(res));
}

// settings.json missing / invalid, no kit entry
{
  assert.ok(find(run(mk({ settings: null })), 'FAIL', /settings\.json is missing/));
  assert.ok(find(run(mk({ settings: {}, snap: good() })), 'WARN', /no statusLine or hook of this kit/));
  const dir = mk({ settings: null });
  fs.writeFileSync(path.join(dir, 'settings.json'), '{ not json');
  assert.ok(find(run(dir), 'FAIL', /not valid JSON/));
}

// missing snapshot; usage cache switches
{
  const res = run(mk());
  assert.ok(find(res, 'WARN', /no limit snapshot yet/), JSON.stringify(res));
  assert.ok(find(res, 'WARN', /never fetched/), JSON.stringify(res));
  const off = run(mk(), { ...process.env, STATUSLINE_MODEL_LIMITS: '0' });
  assert.ok(find(off, 'OK', /fetch is off/), JSON.stringify(off));
  assert.ok(find(run(mk({ usage: { okAt: NOW - 60e3, limits: [] } })), 'OK', /fetched 1 min ago/));
  assert.ok(find(run(mk({ usage: { okAt: NOW - 90 * 60e3, limits: [] } })), 'WARN', /90 min ago/));
}

// end to end through install.js --doctor: FAIL case -> exit 1, every line starts with a level, nothing written
{
  const dir = mk({ snap: good() });
  const settings = settingsOf(root);
  settings.statusLine.command = settings.statusLine.command.replace(root.replace(/\\/g, '/'), '/no/such/clone');
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(settings));
  const before = listing(dir);
  const r = spawnSync(process.execPath, [path.join(root, 'install.js'), '--doctor'], {
    encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: dir, HOME: dir, USERPROFILE: dir },
  });
  assert.strictEqual(r.status, 1, r.stdout + r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.ok(lines.length > 3 && lines.every((l) => /^(OK  |WARN|FAIL)  \S/.test(l)), r.stdout);
  assert.ok(lines.some((l) => l.startsWith('FAIL') && l.includes('/no/such/clone')), r.stdout);
  assert.deepStrictEqual(listing(dir), before, 'install.js --doctor must not write');
}

for (const d of tmps) fs.rmSync(d, { recursive: true, force: true });
console.log('doctor tests passed');
