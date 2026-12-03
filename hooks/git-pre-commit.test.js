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
  'projects/s/sid/tool-results/t.txt', 'projects/s/a.jsonl', 'projects/x.json', 'paste-cache/a', 'sessions/1.json', 'session-env/x',
  'backups/.claude.json.backup.1', 'ide/1234.lock', '.claude.json', '.claude.json.backup.1', 'settings.local.json',
  'shell-snapshots/s.sh', 'todos/a.json', 'statsig/x', 'file-history/a/b']) assert.ok(denied(p), `must be refused: ${p}`);
for (const p of ['settings.json', 'CLAUDE.md', 'agents/reviewer.md', 'commands/ship.md', 'skills/x/SKILL.md',
  'projects/-home-u-app/memory/MEMORY.md', 'hooks/my-hook.js', 'notes/.credentials.json.md', 'my-session-data/x',
  'docs/history.jsonl', 'projects/s/memory/MEMORY.md', 'notes/settings.local.json', 'notes/.claude.json']) assert.strictEqual(denied(p), null, `must be allowed: ${p}`);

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

  // 5) Through a real `git commit`, which is how the hook runs: git sets GIT_* variables for it, and calling the
  //    script directly (cases 1-4) never sees those. Identity comes from -c so no global git config is needed.
  const sh = ['sh', 'bash'].find((s) => !spawnSync(s, ['-c', 'exit 0']).error);
  if (!sh) console.log('git-pre-commit: no sh on PATH, the real-commit cases were SKIPPED');
  if (sh) {
    const install = (hooksDir) => {
      const f = path.join(hooksDir, 'pre-commit');
      fs.mkdirSync(hooksDir, { recursive: true });
      fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath.replace(/\\/g, '/')}" "${HOOK.replace(/\\/g, '/')}"\n`);
      fs.chmodSync(f, 0o755);
    };
    // core.hooksPath / commit.gpgsign=false: a global hooksPath or signing setup can neither skip the hook nor break the commit.
    const commit = (cwd, configDir, hooksDir, pre = []) => {
      const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
      for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
      return spawnSync('git', [...pre, '-c', `core.hooksPath=${hooksDir}`, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'x'], { cwd, encoding: 'utf8', env });
    };

    // the config dir is the repo root
    const rootHooks = path.join(cfg, '.git', 'hooks');
    install(rootHooks);
    write(cfg, '.credentials.json', '{}\n');
    git(cfg, 'add', '-f', '.credentials.json');
    const rootBad = commit(cfg, cfg, rootHooks);
    assert.notStrictEqual(rootBad.status, 0, 'real commit, config dir is the repo root: refused');
    assert.ok(rootBad.stderr.includes('.credentials.json'), rootBad.stderr);
    git(cfg, 'rm', '-q', '--cached', '.credentials.json');
    write(cfg, 'projects/s/memory/a.md');
    git(cfg, 'add', '-f', 'projects/s/memory/a.md');
    assert.strictEqual(commit(cfg, cfg, rootHooks).status, 0, 'a memory file under projects/<slug>/memory/ commits');
    write(cfg, 'projects/s/sid/tool-results/t.txt');
    git(cfg, 'add', '-f', 'projects/s/sid/tool-results/t.txt');
    const tr = commit(cfg, cfg, rootHooks);
    assert.notStrictEqual(tr.status, 0, 'tool results under projects/ are refused');
    assert.ok(tr.stderr.includes('tool-results/t.txt'), tr.stderr);

    const homeHooks = path.join(home, '.git', 'hooks');
    install(homeHooks); // the dotfiles repo of case 2, credential still staged
    const viaGit = commit(home, path.join(home, '.claude'), homeHooks);
    assert.notStrictEqual(viaGit.status, 0, 'real commit in a dotfiles repo is refused');
    assert.ok(viaGit.stderr.includes('.claude/.credentials.json'), viaGit.stderr);
    const fromSub = commit(path.join(home, '.claude'), path.join(home, '.claude'), homeHooks);
    assert.notStrictEqual(fromSub.status, 0, 'also when the commit is started inside the config dir');

    // dotfiles kept in a bare repo (`git --git-dir=$HOME/.cfg --work-tree=$HOME`): git exports GIT_WORK_TREE=. to the hook
    for (const gitDir of [path.join(base, 'bare', '.cfg'), '.cfg']) {
      const bare = path.join(base, 'bare');
      fs.rmSync(bare, { recursive: true, force: true });
      fs.mkdirSync(path.join(bare, '.claude'), { recursive: true });
      git(bare, 'init', '-q', '--bare', '.cfg');
      const bareHooks = path.join(bare, '.cfg', 'hooks');
      install(bareHooks);
      const pre = [`--git-dir=${gitDir}`, '--work-tree=.'];
      write(bare, '.claude/settings.json', '{}\n');
      git(bare, ...pre, 'add', '.claude/settings.json');
      assert.strictEqual(commit(bare, path.join(bare, '.claude'), bareHooks, pre).status, 0, `bare repo (${gitDir}): settings commit fine`);
      write(bare, '.claude/.credentials.json', '{}\n');
      git(bare, ...pre, 'add', '.claude/.credentials.json');
      const r = commit(bare, path.join(bare, '.claude'), bareHooks, pre);
      assert.notStrictEqual(r.status, 0, `bare repo (${gitDir}): credential commit is refused`);
      assert.ok(r.stderr.includes('.claude/.credentials.json'), r.stderr);
    }
  }
  const { gitEnv } = require('./git-pre-commit.js');
  const e = gitEnv(base, { GIT_WORK_TREE: '.', GIT_DIR: path.join(base, 'x'), OTHER: '.' });
  assert.deepStrictEqual(e, { GIT_WORK_TREE: path.resolve(base), GIT_DIR: path.join(base, 'x'), OTHER: '.' }, 'only relative GIT_* paths are rewritten');

  console.log('git-pre-commit test ok');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
