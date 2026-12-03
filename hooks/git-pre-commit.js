#!/usr/bin/env node
/**
 * git-pre-commit - a git pre-commit hook for people who keep their Claude config dir under git.
 *
 * guard-commands.js reads the command Claude is about to run and guesses what it will stage; a shell has endless
 * ways to spell that, so it stays a best-effort reminder. This hook looks at what IS staged, whatever command
 * staged it (Claude, you, an editor), and refuses the commit when a file that must not leave the machine is in it.
 *
 * Refused, inside the config dir only:
 *   .credentials.json          the login token
 *   session-data/              this kit's logs, handoff notes, compaction summaries, state
 *   projects/                  session transcripts and tool results (only projects/<slug>/memory/ stays allowed)
 *   .claude.json, .claude.json.backup*, settings.local.json    account data and local secrets
 *   history.jsonl, shell-snapshots/, todos/, statsig/, file-history/, paste-cache/, sessions/, session-env/,
 *   backups/, ide/             Claude Code runtime files
 *
 * Install: `node install.js --git-guard` prints the two-line .git/hooks/pre-commit to save. Nothing is installed for you.
 * Unlike the other hooks this one fails CLOSED: if it cannot list the staged files it refuses, because the one thing
 * it protects is a credential. `git commit --no-verify` skips it when you mean to.
 */
'use strict';

const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const DENY = [
  [/^\.credentials\.json$/, 'login token'],
  [/^session-data\//, 'claude-starter runtime data'],
  [/^projects\/(?![^/]+\/memory\/)/, 'session transcript or tool result'],
  [/^\.claude\.json(?:\.backup.*)?$/, 'account data'],
  [/^settings\.local\.json$/, 'local settings, may hold secrets'],
  [/^history\.jsonl$/, 'prompt history'],
  [/^(?:shell-snapshots|todos|statsig|file-history|paste-cache|sessions|session-env|backups|ide)\//, 'Claude Code runtime files'],
];

/** Why `rel` (a '/'-separated path relative to the config dir) must not be committed, or null. */
function denied(rel) {
  const hit = DENY.find(([re]) => re.test(rel));
  return hit ? hit[1] : null;
}

// git hands a hook GIT_DIR / GIT_WORK_TREE / GIT_INDEX_FILE, often as paths relative to the hook's directory
// (`git --git-dir=.cfg --work-tree=.`, the bare-repo dotfiles setup, gives GIT_WORK_TREE=.). Run from another
// directory they would point somewhere else, so make them absolute once and use that for every call.
const GIT_PATH_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY'];
function gitEnv(cwd, base = process.env) {
  const env = { ...base };
  for (const k of GIT_PATH_VARS) if (env[k] && !path.isAbsolute(env[k])) env[k] = path.resolve(cwd, env[k]);
  return env;
}
const git = (args, cwd, env) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const fold = (s) => (process.platform === 'win32' || process.platform === 'darwin' ? s.toLowerCase() : s);

/** Staged files of the repo at `cwd` that sit in the config dir and are denied: [{ file, why }]. Throws when git fails. */
function offenders(cwd, configDir) {
  const env = gitEnv(cwd);
  const top = git(['rev-parse', '--show-toplevel'], cwd, env).trim();
  // Ask git where the config dir sits instead of comparing paths ourselves: git prints both sides in the same form,
  // while a path we resolve can differ in spelling (Windows 8.3 short names, symlinks) and wrongly look "outside".
  let cfgTop, prefix;
  try {
    cfgTop = git(['rev-parse', '--show-toplevel'], configDir, env).trim();
    prefix = git(['rev-parse', '--show-prefix'], configDir, env).trim();
  } catch { return []; } // config dir missing or in no repo: nothing to guard here
  if (fold(cfgTop) !== fold(top)) return []; // the config dir is in another repo
  const out = [];
  for (const file of git(['diff', '--cached', '--name-only', '-z', '--diff-filter=d'], cwd, env).split('\0')) {
    if (!file || !fold(file).startsWith(fold(prefix))) continue;
    const why = denied(fold(file.slice(prefix.length))); // DENY is lowercase; fold applies the platform's case rule
    if (why) out.push({ file, why });
  }
  return out;
}

module.exports = { denied, offenders, gitEnv };

if (require.main === module) {
  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  let bad;
  try {
    bad = offenders(process.cwd(), configDir);
  } catch (e) {
    process.stderr.write(`claude-starter pre-commit: could not list the staged files (${e.message.split('\n')[0]}). Commit refused; "git commit --no-verify" skips this check.\n`);
    process.exit(1);
  }
  if (!bad.length) process.exit(0);
  const lines = bad.slice(0, 20).map((b) => `  ${b.file}  (${b.why})`);
  if (bad.length > 20) lines.push(`  ... and ${bad.length - 20} more`);
  process.stderr.write(
    `claude-starter pre-commit: ${bad.length} staged file(s) must not be committed from the Claude config dir:\n${lines.join('\n')}\n` +
    'Take them out of the commit with "git rm --cached <file>" (-r for a folder; the file stays on disk), add them to .gitignore, then commit again.\n');
  process.exit(1);
}
