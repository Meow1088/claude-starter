'use strict';
// `node install.js --doctor`: is the kit wired up, and is the limit snapshot the handoff hook reads fresh and well-formed?
// Strictly read-only: paths are built from configDir by hand because lib/state.js statePath()/stateDir() create and prune files.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const STALE_MS = 30 * 60e3;          // a snapshot / usage cache older than this means no session is feeding it
const EPOCH_MIN = 1e9, EPOCH_MAX = 1e11; // resets_at is epoch SECONDS: an ISO string or milliseconds is the bug we hunt
const CASE_FREE = process.platform === 'win32' || process.platform === 'darwin';

const slash = (p) => String(p).replace(/\\/g, '/');
const same = (a, b) => (CASE_FREE ? slash(a).toLowerCase() === slash(b).toLowerCase() : slash(a) === slash(b));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** .js paths named in a shell command: quoted ones first (they may contain spaces), else bare words. */
function scriptPaths(cmd) {
  const quoted = [...cmd.matchAll(/'([^']*\.js)'|"([^"]*\.js)"/g)].map((m) => m[1] || m[2]);
  // a hand-written command may say ~/... or $HOME/...: the shell expands those, fs does not
  return (quoted.length ? quoted : cmd.match(/[^\s'"]+\.js/g) || []).map((p) => p.replace(/^(?:~|\$HOME|\$\{HOME\})(?=[\\/])/, os.homedir()));
}

function checkSettings(configDir, root, out) {
  const file = path.join(configDir, 'settings.json');
  let s;
  try { s = readJson(file); } catch (e) {
    out.push(e.code === 'ENOENT'
      ? { level: 'FAIL', text: `${file} is missing: follow README Quick start, or run "node install.js" and paste its snippet there` }
      : { level: 'FAIL', text: `${file} is not valid JSON (${e.message})` });
    return;
  }
  const ours = `${slash(root)}/statusline/statusline.js`;
  let kit = 0;

  const sl = scriptPaths(String(s?.statusLine?.command || '')).find((p) => /(^|\/)statusline\/statusline\.js$/.test(slash(p)));
  if (sl) {
    kit += 1;
    if (!fs.existsSync(sl)) out.push({ level: 'FAIL', text: `statusLine points at ${sl}, which does not exist (clone moved or deleted): run "node install.js" and fix the paths in settings.json` });
    else if (!same(sl, ours)) out.push({ level: 'WARN', text: `statusLine runs ${sl}, not this clone's ${ours}` });
    else out.push({ level: 'OK', text: 'statusLine runs this clone\'s statusline.js' });
  }

  let hookDir = [];
  try { hookDir = fs.readdirSync(path.join(root, 'hooks')); } catch { /* clone without hooks/: nothing to match */ }
  let hooks = 0, missing = 0;
  for (const groups of Object.values(s?.hooks || {})) {
    for (const g of Array.isArray(groups) ? groups : []) {
      for (const h of Array.isArray(g?.hooks) ? g.hooks : []) {
        for (const p of scriptPaths(String(h?.command || ''))) {
          const base = slash(p).split('/').slice(-2).join('/');
          const isKit = /claude-starter/i.test(p) || (/^hooks\//.test(base) && hookDir.includes(base.slice(6)));
          if (!isKit) continue;
          hooks += 1;
          if (!fs.existsSync(p)) { missing += 1; out.push({ level: 'FAIL', text: `hook script ${p} does not exist (clone moved or deleted): run "node install.js" and fix the paths in settings.json` }); }
        }
      }
    }
  }
  kit += hooks;
  if (hooks && !missing) out.push({ level: 'OK', text: `${hooks} kit hook script${hooks === 1 ? '' : 's'} found` });
  if (!kit) out.push({ level: 'WARN', text: `${file} has no statusLine or hook of this kit: paste the snippet from "node install.js"` });
}

/** Pushes a FAIL per wrong field of one limit window; `label` is e.g. rate_limits.five_hour. */
function checkWindow(label, w, out) {
  const bad = (field, v, want) => out.push({ level: 'FAIL', text: `snapshot ${label}.${field} = ${JSON.stringify(v)} (expected ${want})` });
  const pct = w?.used_percentage, at = w?.resets_at;
  if (typeof pct !== 'number' || !(pct >= 0 && pct <= 100)) bad('used_percentage', pct, 'a number 0..100');
  if (typeof at !== 'number' || !Number.isFinite(at) || at < EPOCH_MIN || at > EPOCH_MAX) bad('resets_at', at, 'epoch seconds');
}

function checkSnapshot(stateDir, now, out) {
  const file = path.join(stateDir, 'claude-rate-limits.json');
  let snap;
  try { snap = readJson(file); } catch (e) {
    out.push(e.code === 'ENOENT'
      ? { level: 'WARN', text: 'no limit snapshot yet: open a session on a Pro/Max subscription with the kit\'s statusline' }
      : { level: 'FAIL', text: `${file} is not valid JSON (${e.message})` });
    return;
  }
  const before = out.length;
  if (typeof snap?.at !== 'number' || !Number.isFinite(snap.at)) out.push({ level: 'WARN', text: `snapshot has no valid "at" timestamp (at = ${JSON.stringify(snap?.at)})` });
  else {
    const min = Math.round((now - snap.at) / 60e3);
    out.push(now - snap.at > STALE_MS
      ? { level: 'WARN', text: `snapshot is ${min} min old: no session has refreshed it (is the statusline running?)` }
      : { level: 'OK', text: `snapshot written ${min} min ago` });
  }
  for (const w of ['five_hour', 'seven_day']) {
    const v = snap?.rate_limits?.[w];
    if (v == null) out.push({ level: 'WARN', text: `snapshot has no rate_limits.${w}` });
    else checkWindow(`rate_limits.${w}`, v, out);
  }
  (Array.isArray(snap?.models) ? snap.models : []).forEach((m, i) => checkWindow(`models[${i}]${m?.name ? ` (${m.name})` : ''}`, m, out));
  if (!out.slice(before).some((r) => r.level === 'FAIL')) out.push({ level: 'OK', text: 'snapshot fields are well-formed' });
}

function checkUsageApi(stateDir, now, env, out) {
  if (env.STATUSLINE_MODEL_LIMITS === '0') return out.push({ level: 'OK', text: 'per-model limit fetch is off (STATUSLINE_MODEL_LIMITS=0)' });
  let okAt;
  try { okAt = readJson(path.join(stateDir, 'claude-usage-api.json')).okAt; } catch { /* missing or unreadable = never fetched */ }
  if (typeof okAt !== 'number' || !(okAt > 0)) return out.push({ level: 'WARN', text: 'per-model limits were never fetched successfully (claude-usage-api.json missing or without okAt)' });
  const min = Math.round((now - okAt) / 60e3);
  out.push(now - okAt > STALE_MS
    ? { level: 'WARN', text: `per-model limits last fetched ${min} min ago` }
    : { level: 'OK', text: `per-model limits fetched ${min} min ago` });
}

function doctor({ configDir, root, now = Date.now(), env = process.env }) {
  const out = [];
  const major = Number(process.versions.node.split('.')[0]);
  out.push({ level: major >= 18 ? 'OK' : 'FAIL', text: `node ${process.versions.node}${major >= 18 ? '' : ' is too old: need >= 18'}` });

  const sh = spawnSync('sh', ['-c', 'command -v node'], { env, encoding: 'utf8' });
  // No `sh` on this PATH is only a warning: on Windows Claude Code finds Git Bash by itself, PowerShell's PATH need not have it.
  out.push(sh.status === 0
    ? { level: 'OK', text: 'sh finds node (hooks can run)' }
    : sh.error
      ? { level: 'WARN', text: 'no sh on this PATH, so the hook shell was not checked: run this from Git Bash (Windows) or install a POSIX shell' }
      : { level: 'FAIL', text: 'sh does not find node: hooks need node on the PATH of the POSIX shell (on Windows: Git Bash)' });

  checkSettings(configDir, root, out);
  const stateDir = path.join(configDir, 'session-data', 'state');
  checkSnapshot(stateDir, now, out);
  checkUsageApi(stateDir, now, env, out);
  return out;
}

module.exports = { doctor };
