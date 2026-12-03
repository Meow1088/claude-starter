'use strict';
// node hooks/guard-commands.test.js
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { blockReason } = require('./guard-commands.js');

const OPTS = { home: 'C:/Users/x', configDir: 'C:/Users/x/.claude' }; // never the real home of whoever runs the test
const bash = (command, cwd, tool_name = 'Bash') => ({ tool_name, tool_input: { command }, cwd });
const reason = (command, cwd, tool) => blockReason(bash(command, cwd, tool), OPTS);
const CLAUDE = 'C:\\Users\\x\\.claude';
const REPO = 'D:\\repo';
const blocked = (command, cwd = REPO, tool) => assert.ok(reason(command, cwd, tool), `should block: ${command} (cwd ${cwd})`);
const allowed = (command, cwd = REPO, tool) => assert.strictEqual(reason(command, cwd, tool), null, `should allow: ${command} (cwd ${cwd})`);

// Plain forms, target from cwd / cd / -C
blocked('git add -A', CLAUDE);
blocked('cd ~/.claude && git add .');
blocked('git -C "C:/Users/x/.claude" add --all');
allowed('git add -A', REPO);
allowed('cd "D:/repo" && git add -A', CLAUDE);
allowed('git add projects/a.md', CLAUDE);
allowed('git add .gitignore', CLAUDE);
blocked('Set-Location $HOME\\.claude; git add -A', REPO, 'PowerShell');

// git commit -a stages every tracked change; the config dir named as a path is a bulk add too
blocked('git commit -am "sync"', CLAUDE);
blocked('git commit -a', CLAUDE);
blocked('cd ~/.claude && git commit --all -m x');
allowed('git commit --amend -m "x"', CLAUDE);
allowed('git commit -m "wip"', CLAUDE);
allowed('git commit -am "x"', REPO);
blocked('git add ~/.claude', REPO);
blocked('git add "C:/Users/x/.claude"', REPO);
blocked('git add ..', CLAUDE + '\\hooks');
blocked('git add .claude', 'C:\\Users\\x');
allowed('git add ~/.claude/settings.json', REPO);
allowed('git add hooks', CLAUDE);

// `git stage` is an alias of `git add`
blocked('git stage -A', CLAUDE);
blocked('git -C ~/.claude stage .');
allowed('git stage settings.json', CLAUDE);
allowed('git stage -A', REPO);

// Every bulk form
for (const form of ['-A', '--all', '.', '-- .', '*', ':/', ':/*', '-u', '--update', './', 'a.md .', '-A -v', '-uv']) {
  blocked(`git add ${form}`, CLAUDE);
}
blocked('cd ~/.claude && git add -- .');
blocked('git -C ~/.claude add *');
allowed('git add settings.json', CLAUDE);
allowed('git add settings.json hooks/x.js', CLAUDE);
allowed('git add --no-all settings.json', CLAUDE);
allowed('git commit -m "do not git add -A here"', CLAUDE);

// Target dir: boundary, not substring; later cd wins; subdir of config dir counts; ../ resolves
allowed('cd ~/myapp/.claude && git add -A');
allowed('cd ~/.claude-starter && git add -A');
allowed('git -C ~/.claude-starter add -A', CLAUDE);
blocked('cd ~/.claude/projects && git add -A');
blocked('cd ~/.claude/projects/../.. && cd .claude && git add -A');
allowed('cd ~/.claude && cd ~/work && git add -A');
if (process.platform === 'win32') blocked('cd /c/Users/X/.CLAUDE && git add -A'); // Git Bash form + case-insensitive: Windows only
blocked('cd C:\\users\\X\\.Claude && git add -A');
blocked('bash -c "cd ~/.claude && git add -A"');
blocked('(cd ~/.claude && git add -A)');
blocked('cd ~/.claude\ngit add -A');
allowed('git add -A', undefined); // unknown dir: fail open

// pkill: -f / --full in any spelling
blocked('pkill --full node');
blocked('pkill -9f node');
blocked('pkill -fi NODE');
assert.match(reason('pkill -f "python3 -" 2>/dev/null; echo done', REPO), /pkill/);
blocked('sleep 1; pkill -9 -f build.sh');
blocked("ssh host 'pkill -f apt-fetch'");
blocked('sudo pkill -f x');
allowed('pkill curl');
allowed('pkill -u someuser -x node');
allowed('pgrep -f build.sh');
allowed('kill -TERM 1234');

// Prefixes that hide the real command: NAME=value, shell keywords, wrappers, paths, line continuation
blocked('GIT_TRACE=1 git add -A', CLAUDE);
blocked('git add \\\n-A', CLAUDE);
blocked('if true; then git add -A; fi', CLAUDE);
blocked('/usr/bin/pkill -f foo');
blocked('timeout 5 pkill -f foo');
blocked('echo x | xargs pkill -f foo');
blocked('sudo git add -A', CLAUDE);
blocked('env FOO=1 git add -A', CLAUDE);
blocked('nohup pkill -f x');
allowed('grep -r "git add -A" .', CLAUDE);
allowed('grep -r "pkill -f" .');

// Flag values are not flags; short clusters end at a flag that takes a value
allowed('git commit -m "-a"', CLAUDE);
allowed('git commit -m "fix -a bug"', CLAUDE);
allowed('git commit -uall', CLAUDE);
allowed('git commit -uno -m x', CLAUDE);
blocked('git commit -va', CLAUDE);

// Heredoc bodies are data; ( ) scope a cd
allowed('cat <<X\ngit add -A\nX', CLAUDE);
allowed('(cd ~/.claude && ls); git add -A');
blocked('(cd ~/.claude && git add -A)');
blocked('bash -c "cd ~/.claude && git add -A"', REPO);

// Other tools are never blocked.
assert.strictEqual(blockReason({ tool_name: 'Glob', tool_input: { path: 'D:/', pattern: '**/x.md' } }, OPTS), null);

// End to end through stdin/exit code, with a throwaway HOME so `~/.claude` is not the runner's real one.
const home = path.join(os.tmpdir(), 'guard-home');
const env = { ...process.env, HOME: home, USERPROFILE: home };
delete env.CLAUDE_CONFIG_DIR;
const script = path.join(__dirname, 'guard-commands.js');
const run = (input) => spawnSync(process.execPath, [script], { input, env });
const code = (command, cwd) => run(JSON.stringify(bash(command, cwd))).status;
for (const c of ['cd ~/.claude && git add -- .', 'cd ~/.claude && git add *', 'cd ~/.claude && git add :/', 'pkill --full node']) {
  assert.strictEqual(code(c, REPO), 2, c);
}
for (const c of ['cd ~/myapp/.claude && git add -A', 'cd ~/.claude-starter && git add -A', 'git add settings.json']) {
  assert.strictEqual(code(c, REPO), 0, c);
}
assert.strictEqual(code('git add settings.json', path.join(home, '.claude')), 0);
let r = run(JSON.stringify(bash('git add -A', path.join(home, '.claude'))));
assert.strictEqual(r.status, 2);
assert.match(r.stderr.toString(), /git add/);
r = run(JSON.stringify(bash('git add -A', REPO)));
assert.strictEqual(r.status, 0);
assert.strictEqual(r.stderr.length, 0);
// a shell further down the line still runs its quoted args
assert.ok(reason("pct exec 100 -- bash -c 'pkill -f worker'"), 'pct exec ... bash -c is inspected');
assert.ok(reason('docker exec box sh -c "cd ~/.claude && git add -A"'), 'docker exec ... sh -c is inspected');
assert.strictEqual(reason('grep -rn "pkill -f worker" scripts'), null, 'grep pattern is not a command');
r = run('not json {{');
assert.strictEqual(r.status, 0);
console.log('OK: all guard-commands tests passed');
