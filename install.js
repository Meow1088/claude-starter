#!/usr/bin/env node
// Prints the settings.json snippet for this clone. NEVER writes settings.json or anything else.
//   node install.js          checks node/python, prints the snippet and what to do with it
//   node install.js --json   prints only the JSON (pipe-friendly)
//   node install.js --git-guard prints a git pre-commit hook for a config dir kept under git (see README, Advanced)
//   node install.js --doctor  read-only check: settings.json paths, hook shell, limit snapshot freshness and shape (exit 1 on FAIL)
//   node install.js --minimal  the short snippet: statusLine + usage-limit-save (Stop and PostToolUse). Works with --json
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');

const root = __dirname.replace(/\\/g, '/'); // forward slashes work in Git Bash and in Node on Windows
// Single quotes: sh does not expand $ or backticks inside them; an embedded ' becomes '\''.
const shq = (s) => `'${s.replace(/'/g, "'\\''")}'`;
const run = (rel) => `command -v node >/dev/null 2>&1 || exit 0; node ${shq(`${root}/${rel}`)}`;
const hook = (file) => run(`hooks/${file}`);
const entry = (command) => ({ hooks: [{ type: 'command', command }] });

const full = {
  statusLine: { type: 'command', command: run('statusline/statusline.js') },
  hooks: {
    PreToolUse: [{ matcher: 'Bash|PowerShell', ...entry(hook('guard-commands.js')) }],
    // one process for both PostToolUse hooks (session-size-monitor + usage-limit-save): half the per-tool-call startup cost
    PostToolUse: [{ matcher: '*', ...entry(hook('post-tool-use.js')) }],
    PostCompact: [entry(hook('compact-save.js'))],
    Stop: [entry(hook('usage-limit-save.js'))],
  },
};

const minimal = { statusLine: full.statusLine, hooks: { PostToolUse: [{ matcher: '*', ...entry(hook('usage-limit-save.js')) }], Stop: full.hooks.Stop } };
const isMinimal = process.argv.includes('--minimal');
const snippet = isMinimal ? minimal : full;

if (process.argv.includes('--git-guard')) {
  // For people who keep their Claude config dir under git. Prints the hook file; writes nothing.
  console.log('Save these two lines as .git/hooks/pre-commit in the repo that holds your Claude config dir, then make the file executable (chmod +x):\n');
  console.log(`#!/bin/sh\nexec node ${shq(`${root}/hooks/git-pre-commit.js`)}`);
  console.log(`\nOptional: append ${root}/tools/config-dir.gitignore to that repo's .gitignore so the same files never show up as untracked.`);
  process.exit(0);
}

if (process.argv.includes('--doctor')) {
  // Read-only health check of settings.json + the limit snapshot; exit 1 on any FAIL.
  const results = require('./tools/doctor.js').doctor({ configDir: require('./lib/state.js').configDir(), root: __dirname });
  for (const r of results) console.log(`${r.level.padEnd(4)}  ${r.text}`);
  process.exit(results.some((r) => r.level === 'FAIL') ? 1 : 0);
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(snippet, null, 2));
  process.exit(0);
}

const has = (cmd) => spawnSync(cmd, ['--version']).status === 0;
const python = ['python3', 'python'].find(has);
console.log(`Repo path : ${root}`);
console.log(`node      : ${has('node') ? 'found' : 'NOT FOUND - the statusline and hooks need it'}`);
console.log(`python    : ${python ? `found (${python})` : 'not found - only memory/memcheck.py needs it'}`);
if (isMinimal) console.log('\nThis is the minimal snippet (statusline + usage-limit handoff). Run "node install.js" for the full one.');
console.log('\nPaste this into ~/.claude/settings.json (merge with existing "hooks" entries, do not replace them):\n');
console.log(JSON.stringify(snippet, null, 2));
console.log('\nThis script did not modify any file. Restart Claude Code after editing settings.json.');
console.log(`Uninstall: remove the snippet from settings.json (delete ${path.basename(root)} afterwards if you like).`);
