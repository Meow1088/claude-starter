#!/usr/bin/env node
/**
 * guard-commands - PreToolUse hook (matcher Bash|PowerShell).
 * Blocks: bulk `git add` / `git stage` (-A, --all, -u, ., *, :/ ...) and `git commit -a` when the target dir is the Claude
 * config dir or inside it; `git add <path>` from anywhere when <path> is the config dir itself;
 * `pkill -f` / `pkill --full` anywhere.
 * A block = reason on stderr + exit 2 (Claude reads it). Every other case, errors included, exits 0 silently.
 * This is a safety net against common accidents, not a security boundary: a determined command can bypass it.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const REASON_ADD = 'Inside the Claude config dir do not use a bulk "git add" / "git stage" (-A, --all, -u, ., *, :/, the dir itself) or "git commit -a": add explicit paths (runtime files such as session data would be staged by accident).';
const REASON_PKILL = 'Do not use "pkill -f": it matches its own command line (or the SSH session carrying it) and kills itself. Find the PID first, then `kill <PID>` (TERM first, KILL only if needed).';
const BULK_ARG = /^(?:--all|--update|\.|\.\/|\*|:\/|:\/\*)$/;
const BULK_SHORT = /^-[a-zA-Z]*[Au][a-zA-Z]*$/; // -A, -u, combined clusters such as -Av
const COMMIT_ARG_LONG = new Set(['--message', '--file', '--reuse-message', '--reedit-message', '--template', '--author', '--date', '--fixup', '--squash']); // value is the next token
const COMMIT_ARG_SHORT = 'umFCctS'; // short flags whose value is glued on (-mfoo, -uall): the cluster ends there
const COMMIT_ARG_NEXT = 'mFCct'; // ...and when nothing is glued on, the value is the next token
const PKILL_FULL = /^(?:--full|-[a-zA-Z0-9]*f[a-zA-Z0-9]*)$/; // -f, --full, -9f, -fi
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'pwsh', 'powershell', 'cmd', 'ssh', 'eval', 'su', 'wsl']); // only these run their quoted args as commands
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{']);
const WRAPPERS = { sudo: ['-u', '-g'], env: ['-u'], command: [], time: [], timeout: ['-s', '-k'], nohup: [], nice: ['-n'], exec: [], xargs: ['-n', '-P', '-I', '-L', '-s', '-d', '-E', '-a'] }; // value = flags that take a separate value
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
const CD_WORDS = new Set(['cd', 'pushd', 'set-location', 'chdir']);

const isWin = process.platform === 'win32';

/** Join backslash-newline continuations and drop heredoc bodies (an unterminated heredoc is left alone). */
// ponytail: a heredoc body is data, so `cat <<X ... git add -A ... X` is not flagged; the same goes for `bash <<EOF ... EOF` (not inspected - this guard is not a security boundary).
function prepare(cmd) {
  const lines = cmd.replace(/\\\r?\n/g, ' ').split('\n');
  const out = [];
  for (let n = 0; n < lines.length; n += 1) {
    out.push(lines[n]);
    for (const m of lines[n].matchAll(/(?<!<)<<(?!<)-?\s*(["']?)([A-Za-z_][\w.-]*)\1/g)) {
      let j = n + 1;
      while (j < lines.length && lines[j].trim() !== m[2]) j += 1;
      if (j < lines.length) n = j;
    }
  }
  return out.join('\n');
}

/** Split on ; & | and newlines that sit outside quotes; an unquoted ( or ) becomes its own '(' / ')' item. */
function segments(cmd) {
  const out = [];
  let cur = '', q = '';
  const flush = (mark) => {
    const s = cur.trim().replace(/^\{\s*/, '');
    if (s) out.push(s);
    cur = '';
    if (mark) out.push(mark);
  };
  for (const ch of cmd) {
    if (q) { if (ch === q) q = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === ')') { flush(ch); continue; }
    if (';&|\n\r'.includes(ch)) { flush(); continue; }
    cur += ch;
  }
  flush();
  return out;
}

/** Command name: basename, lower case, no .exe. */
const cmdName = (v) => v.toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.exe$/, '');

/** Index of the real command word: skips shell keywords, NAME=value prefixes and wrappers (with their flags). */
function skipPrefix(toks) {
  let i = 0;
  while (i < toks.length) {
    const v = toks[i].val;
    const w = cmdName(v);
    if (KEYWORDS.has(w) || ASSIGN.test(v)) { i += 1; continue; }
    if (!Object.prototype.hasOwnProperty.call(WRAPPERS, w)) break;
    i += 1;
    while (i < toks.length && toks[i].val.startsWith('-')) i += WRAPPERS[w].includes(toks[i].val) ? 2 : 1;
    if (w === 'timeout') i += 1; // the duration
  }
  return i;
}

/** True when the `git commit` args stage everything (-a, -am, --all); flag values (-m "-a") are not flags. */
function commitAll(rest) {
  for (let k = 0; k < rest.length; k += 1) {
    const v = rest[k].val;
    if (v === '--') return false;
    if (v === '--all') return true;
    if (v.startsWith('--')) { if (COMMIT_ARG_LONG.has(v)) k += 1; continue; }
    if (!/^-[a-zA-Z]/.test(v)) continue;
    for (let c = 1; c < v.length; c += 1) {
      if (v[c] === 'a') return true;
      if (COMMIT_ARG_SHORT.includes(v[c])) { if (c === v.length - 1 && COMMIT_ARG_NEXT.includes(v[c])) k += 1; break; }
    }
  }
  return false;
}

/** Tokens with balanced quotes kept together. `raw` keeps the quotes so multi-word quoted args can be inspected. */
function tokens(seg) {
  return (seg.match(/(?:[^\s"']|"[^"]*"|'[^']*')+|\S+/g) || []).map((raw) => ({ raw, val: raw.replace(/^["']|["']$/g, '').replace(/\)+$/, '') }));
}

/** Absolute, normalized, '/'-separated path (case-folded where the file system is case-insensitive), or null if unknown. */
function resolveDir(p, base, env) {
  let s = String(p);
  s = s.replace(/^~(?=$|[\\/])/, env.home)
    .replace(/\$\{?(?:env:)?(?:HOME|USERPROFILE)\}?|%USERPROFILE%/gi, env.home)
    .replace(/\$\{?(?:env:)?CLAUDE_CONFIG_DIR\}?/g, env.configDir)
    .replace(/\\/g, '/');
  if (isWin) s = s.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:'); // Git Bash /c/Users/x -> c:/Users/x
  const abs = /^\/|^[a-zA-Z]:(\/|$)/.test(s);
  if (!abs) { if (base === null) return null; s = `${base}/${s}`; }
  const drive = /^[a-zA-Z]:/.test(s) ? s.slice(0, 2) : '';
  const parts = [];
  for (const seg of s.slice(drive.length).split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop(); else parts.push(seg);
  }
  const out = `${drive}/${parts.join('/')}`.replace(/\/$/, '') || '/';
  return isWin || drive ? out.toLowerCase() : out;
}

const isInside = (dir, root) => dir === root || dir.startsWith(root.endsWith('/') ? root : root + '/');

/** Returns the block reason for one command string, starting in directory `dir` (null = unknown). */
function check(cmd, dir, env) {
  let cur = dir;
  const scopes = []; // cwd saved at each ( and restored at its )
  for (const seg of segments(prepare(cmd))) {
    if (seg === '(') { scopes.push(cur); continue; }
    if (seg === ')') { if (scopes.length) cur = scopes.pop(); continue; }
    const toks = tokens(seg);
    const i = skipPrefix(toks);
    const word = toks[i] ? cmdName(toks[i].val) : '';
    const args = toks.slice(i + 1);

    if (CD_WORDS.has(word)) {
      const a = args.find((t) => !t.val.startsWith('-') && t.val !== '/d');
      cur = a ? resolveDir(a.val, cur, env) : resolveDir(env.home, null, env);
      continue;
    }
    if (word === 'pkill' && args.some((t) => PKILL_FULL.test(t.val))) return REASON_PKILL;
    if (word === 'git') {
      let target = cur;
      let k = 0;
      for (; k < args.length; k += 1) { // git [-C dir] [-c k=v] [--opt] <subcommand>
        const v = args[k].val;
        if (v === '-C' && args[k + 1]) { k += 1; target = resolveDir(args[k].val, target, env); } else if (v === '-c') k += 1;
        else if (!v.startsWith('-')) break;
      }
      const sub = args[k] ? args[k].val : '';
      const rest = args.slice(k + 1);
      const inside = target !== null && isInside(target, env.configDir);
      if (sub === 'commit' && inside && commitAll(rest)) return REASON_ADD;
      if (sub !== 'add' && sub !== 'stage') continue;
      // the config dir named as a path (git add ~/.claude, git add .. from a child dir) stages as much as `git add .` inside it
      if (rest.some((t) => !t.val.startsWith('-') && resolveDir(t.val, target, env) === env.configDir)) return REASON_ADD;
      if (inside && rest.some((t) => BULK_ARG.test(t.val) || BULK_SHORT.test(t.val))) return REASON_ADD;
      continue;
    }
    // a shell anywhere in the segment (pct exec 1 -- bash -c '...', docker exec x sh -c '...') runs the quoted args; grep/cat do not
    if (!SHELLS.has(word) && !args.some((t) => SHELLS.has(cmdName(t.val)))) continue;
    for (const t of args) { // bash -c "cd X && git add -A", ssh host '...': look inside quoted multi-word args
      if (/^["'].*\s.*["']$/s.test(t.raw)) {
        const r = check(t.val, cur, env);
        if (r) return r;
      }
    }
  }
  return null;
}

/** Returns the block reason, or null when the call is allowed. `opts` ({ home, configDir }) is for tests. */
function blockReason(input, opts = {}) {
  const tool = input && input.tool_name;
  const ti = (input && input.tool_input) || {};
  if (tool !== 'Bash' && tool !== 'PowerShell') return null;
  const home = opts.home || os.homedir();
  const env = { home, configDir: '' };
  env.configDir = resolveDir(opts.configDir || process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), null, env);
  if (!env.configDir) return null;
  const cwd = input.cwd ? resolveDir(input.cwd, null, env) : null;
  // note: a tokenizer, not a shell parser (no variables other than ~/$HOME; ( ) scope only a cd, nothing else); refine here if it misfires.
  return check(String(ti.command || ''), cwd, env);
}

function main() {
  let input;
  try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { return; }
  const reason = blockReason(input);
  if (reason) {
    process.stderr.write(reason + '\n');
    process.exit(2);
  }
}

if (require.main === module) {
  try { main(); } catch { /* fail open */ }
  process.exit(0);
}

module.exports = { blockReason };
