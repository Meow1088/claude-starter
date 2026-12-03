'use strict';
// node install.test.js - the generated hook commands must survive a path with $, backtick and single quote.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const sh = ['sh', 'bash'].find((s) => !spawnSync(s, ['-c', 'exit 0']).error);
if (!sh) { console.log('install test: skipped (no sh on PATH)'); process.exit(0); }

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-'));
try {
  // A copy of the repo layout with a nasty directory name; the "scripts" just print a marker.
  const nasty = path.join(base, "we$x`ird'dir");
  for (const rel of ['hooks', 'statusline']) fs.mkdirSync(path.join(nasty, rel), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'install.js'), path.join(nasty, 'install.js'));
  const marker = 'MARK:' + process.pid;
  for (const rel of ['statusline/statusline.js', 'hooks/guard-commands.js', 'hooks/session-size-monitor.js',
    'hooks/compact-save.js', 'hooks/usage-limit-save.js', 'hooks/post-tool-use.js']) {
    fs.writeFileSync(path.join(nasty, rel), `console.log(${JSON.stringify(marker + ':' + rel)});`);
  }
  const r = spawnSync(process.execPath, [path.join(nasty, 'install.js'), '--json'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const snippet = JSON.parse(r.stdout);
  const commands = [snippet.statusLine.command, ...Object.values(snippet.hooks).flat().flatMap((e) => e.hooks.map((h) => h.command))];
  assert.strictEqual(commands.length, 5);
  for (const c of commands) {
    const out = spawnSync(sh, ['-c', c], { encoding: 'utf8' });
    assert.strictEqual(out.status, 0, `${c}\n${out.stderr}`);
    assert.ok(out.stdout.startsWith(marker), `command did not reach its script: ${c}\n${out.stdout}${out.stderr}`);
  }
  const m = spawnSync(process.execPath, [path.join(nasty, 'install.js'), '--minimal', '--json'], { encoding: 'utf8' });
  assert.strictEqual(m.status, 0, m.stderr);
  const min = JSON.parse(m.stdout);
  assert.deepStrictEqual(Object.keys(min.hooks), ['PostToolUse', 'Stop']);
  const minCommands = [min.statusLine.command, ...Object.values(min.hooks).flat().flatMap((e) => e.hooks.map((h) => h.command))];
  assert.strictEqual(minCommands.length, 3);
  const minRel = ['statusline/statusline.js', 'hooks/usage-limit-save.js', 'hooks/usage-limit-save.js'];
  minCommands.forEach((c, i) => {
    const out = spawnSync(sh, ['-c', c], { encoding: 'utf8' });
    assert.ok(out.stdout.startsWith(marker + ':' + minRel[i]), `minimal command wrong: ${c}
${out.stdout}${out.stderr}`);
  });
  console.log('install test ok');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
