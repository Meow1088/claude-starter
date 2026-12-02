'use strict';
// node hooks/guard-commands.test.js
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { blockReason } = require('./guard-commands.js');

const bash = (command, cwd, tool_name = 'Bash') => ({ tool_name, tool_input: { command }, cwd });
const CLAUDE = 'C:\\Users\\x\\.claude';
const REPO = 'D:\\repo';

assert.ok(blockReason(bash('git add -A', CLAUDE)));
assert.ok(blockReason(bash('cd ~/.claude && git add .', REPO)));
assert.ok(blockReason(bash('git -C "C:/Users/x/.claude" add --all', REPO)));
assert.strictEqual(blockReason(bash('git add -A', REPO)), null);
assert.strictEqual(blockReason(bash('cd "D:/repo" && git add -A', CLAUDE)), null);
assert.strictEqual(blockReason(bash('git add projects/a.md', CLAUDE)), null);
assert.strictEqual(blockReason(bash('git add .gitignore', CLAUDE)), null);
assert.ok(blockReason(bash('Set-Location $HOME\\.claude; git add -A', REPO, 'PowerShell')));

assert.match(blockReason(bash('pkill -f "python3 -" 2>/dev/null; echo done', REPO)), /pkill/);
assert.ok(blockReason(bash('sleep 1; pkill -9 -f build.sh', REPO)));
assert.ok(blockReason(bash("ssh host 'pkill -f apt-fetch'", REPO)));
assert.ok(blockReason(bash('sudo pkill -f x', REPO)));
assert.strictEqual(blockReason(bash('pkill curl', REPO)), null);
assert.strictEqual(blockReason(bash('pkill -u someuser -x node', REPO)), null);
assert.strictEqual(blockReason(bash('pgrep -f build.sh', REPO)), null);
assert.strictEqual(blockReason(bash('kill -TERM 1234', REPO)), null);

// Other tools are never blocked.
assert.strictEqual(blockReason({ tool_name: 'Glob', tool_input: { path: 'D:/', pattern: '**/x.md' } }), null);

const script = path.join(__dirname, 'guard-commands.js');
const run = (input) => spawnSync(process.execPath, [script], { input });
let r = run(JSON.stringify(bash('git add -A', CLAUDE)));
assert.strictEqual(r.status, 2);
assert.match(r.stderr.toString(), /git add/);
r = run(JSON.stringify(bash('git add -A', REPO)));
assert.strictEqual(r.status, 0);
assert.strictEqual(r.stderr.length, 0);
r = run('not json {{');
assert.strictEqual(r.status, 0);
console.log('OK: all guard-commands tests passed');
