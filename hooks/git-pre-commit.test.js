'use strict';
// node hooks/git-pre-commit.test.js - the pre-commit hook against real git repos in a temp dir. Skipped without git.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { denied } = require('./git-pre-commit.js');

// The deny list itself.
for (const p of ['.credentials.json', 'session-data/handoff-2026-12-03.md', 'session-data/state/x.json',
  'projects/-home-u-app/abc.jsonl', 'projects/-home-u-app/abc/subagents/agent-1.jsonl', 'history.jsonl',
  'shell-snapshots/s.sh', 'todos/a.json', 'statsig/x', 'file-history/a/b']) assert.ok(denied(p), `must be refused: ${p}`);
for (const p of ['settings.json', 'CLAUDE.md', 'agents/reviewer.md', 'commands/ship.md', 'skills/x/SKILL.md',
  'projects/-home-u-app/memory/MEMORY.md', 'hooks/my-hook.js', 'notes/.credentials.json.md', 'my-session-data/x',
  'docs/history.jsonl']) assert.strictEqual(denied(p), null, `must be allowed: ${p}`);

if (spawnSync('git', ['--version']).error) { console.log('git-pre-commit test: deny list ok, repo part skipped (no git on PATH)'); process.exit(0); }

const HOOK = path.join(__dirname, 'git-pre-commit.js');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'precommit-'));
const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
};
const write = (dir, rel, text = 'x\n') => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
/** Runs the hook as git would (cwd = repo root). */
const hook = (repo, configDir) => spawnSync(process.execPath, [HOOK], { cwd: repo, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: configDir } });

try {
  // 1) The config dir IS the repo.
  const cfg = path.join(base, 'cfg');
  fs.mkdirSync(cfg);
  git(cfg, 'init', '-q');
  write(cfg, 'settings.json', '{}\n');
  write(cfg, 'projects/-home-u-app/memory/MEMORY.md');
  git(cfg, 'add', '-A');
  assert.strictEqual(hook(cfg, cfg).status, 0, 'settings and memory files commit fine');

  write(cfg, '.credentials.json', '{"claudeAiOauth":{}}\n');
  write(cfg, 'session-data/state/claude-rate-limits.json', '{}\n');
  write(cfg, 'projects/-home-u-app/abc.jsonl', '{}\n');
  git(cfg, 'add', '-A'); // exactly the accident guard-commands tries to stop; here it does not matter how it was staged
  const blocked = hook(cfg, cfg);
  assert.strictEqual(blocked.status, 1, 'credentials staged -> commit refused');
  for (const f of ['.credentials.json', 'session-data/state/claude-rate-limits.json', 'projects/-home-u-app/abc.jsonl']) {
    assert.ok(blocked.stderr.includes(f), `names ${f}`);
  }
  assert.ok(!blocked.stderr.includes('MEMORY.md') && !blocked.stderr.includes('settings.json'), 'allowed files are not listed');
  git(cfg, 'rm', '-r', '-q', '--cached', '.credentials.json', 'session-data', 'projects/-home-u-app/abc.jsonl'); // the command the message suggests; works before the first commit too
  assert.ok(blocked.stderr.includes('git rm --cached'));
  assert.strictEqual(hook(cfg, cfg).status, 0, 'unstaged again -> commit goes through');
  assert.ok(fs.existsSync(path.join(cfg, '.credentials.json')), 'the file itself stays on disk');

  // 2) The config dir is a subfolder of the repo (a dotfiles repo at $HOME): only paths inside it are judged.
  const home = path.join(base, 'home');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  git(home, 'init', '-q');
  write(home, 'work/history.jsonl'); // same name, outside the config dir: not ours to judge
  write(home, '.claude/settings.json', '{}\n');
  git(home, 'add', '-A');
  assert.strictEqual(hook(home, path.join(home, '.claude')).status, 0, 'files outside the config dir are left alone');
  write(home, '.claude/.credentials.json', '{}\n');
  git(home, 'add', '-A');
  const sub = hook(home, path.join(home, '.claude'));
  assert.strictEqual(sub.status, 1);
  assert.ok(sub.stderr.includes('.claude/.credentials.json') && !sub.stderr.includes('work/history.jsonl'));

  // 3) A repo that does not contain the config dir at all: the hook has nothing to say.
  const other = path.join(base, 'other');
  fs.mkdirSync(other);
  git(other, 'init', '-q');
  write(other, '.credentials.json', '{}\n');
  git(other, 'add', '-A');
  assert.strictEqual(hook(other, cfg).status, 0, 'unrelated repo -> allowed');

  // 4) Not a git repo: fails closed, with a message.
  const plain = path.join(base, 'plain');
  fs.mkdirSync(plain);
  const closed = hook(plain, plain);
  assert.strictEqual(closed.status, 1);
  assert.ok(closed.stderr.includes('--no-verify'));

  console.log('git-pre-commit test ok');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
