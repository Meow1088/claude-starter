#!/usr/bin/env node
// Runs every test / selftest in the repo. Exit 1 if any fails. Python is optional: no interpreter -> memcheck is skipped.
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');

const root = __dirname;
const node = (...args) => [process.execPath, args];
const py = ['python3', 'python'].find((p) => !spawnSync(p, ['--version']).error);

const tests = [
  ['statusline', ...node('statusline/statusline.test.js')],
  ['guard-commands', ...node('hooks/guard-commands.test.js')],
  ['state', ...node('lib/state.test.js')],
  ['session-size-monitor', ...node('hooks/session-size-monitor.selftest.js')],
  ['compact-save', ...node('hooks/compact-save.js', '--selftest')],
  ['usage-limit-save', ...node('hooks/usage-limit-save.js', '--selftest')],
  ['install', ...node('install.test.js')],
  ['git-pre-commit', ...node('hooks/git-pre-commit.test.js')],
  ['scenario', ...node('scenario.test.js')],
  ['usage-report', ...node('tools/usage-report.js', '--selftest')],
  ['doctor', ...node('tools/doctor.test.js')],
  ['memcheck', ...(py ? [py, ['memory/memcheck.py', '--selftest']] : [null, null])],
];

let failed = 0;
for (const [name, cmd, args] of tests) {
  if (!cmd) { console.log(`SKIP  ${name} (no python/python3 on PATH)`); continue; }
  const r = spawnSync(cmd, args.map((a) => (a.endsWith('.js') || a.endsWith('.py') ? path.join(root, a) : a)),
    { cwd: root, encoding: 'utf8' });
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n${r.stdout}${r.stderr}`}`);
  if (!ok) failed += 1;
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
