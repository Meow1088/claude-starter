#!/usr/bin/env node
/**
 * usage-limit-save - Stop hook, and PostToolUse hook (so a long agentic turn is caught before the limit cuts it off).
 *
 * When a plan limit (5h / 7d / per-model weekly) is nearly used up, makes Claude save its work before being cut off.
 * Hook input has NO rate_limits, so statusline.js writes a snapshot to
 * <config dir>/session-data/state/claude-rate-limits.json and this hook reads it back.
 *
 * Fires once per (session, window, reset period) on each event. On PostToolUse it cannot block, so it adds the
 * instruction as context: a heads-up that models may dismiss as text injected into the tool output (seen with Sonnet
 * on 2026-12-02). Stop then blocks once anyway, so the handoff is still written. stop_hook_active = true -> stay silent
 * (Claude is only continuing because this hook blocked; never block twice in a row).
 *
 * Thresholds (percent used): env USAGE_LIMIT_SAVE_5H (default 97), USAGE_LIMIT_SAVE_7D (default 99, also used for each
 * per-model weekly limit). Integer 1..100; anything else falls back to the default.
 * A per-model weekly limit fires only in a session that runs on that model (the statusline records each session's
 * model in state/session-model-<id>.json); a session whose model is unknown gets it too, to stay on the safe side.
 * Stop stays silent after a heads-up only if today's handoff file has a heading containing "session <id>".
 *
 * Self-test: node usage-limit-save.js --selftest
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { statePath, configDir, writeAtomic } = require('../lib/state.js');

// Percent USED. The 5-hour threshold is 97: the last 3% is enough to save the session and close it.
// The weekly threshold is 99 because a single session can use a whole percent of the week:
// firing earlier would interrupt work that still fits; firing at 99 leaves room for one last save.
// Override with USAGE_LIMIT_SAVE_5H / USAGE_LIMIT_SAVE_7D (integer 1..100; the 7D value also applies to every per-model weekly limit).
const DEFAULT_5H = 97;
const DEFAULT_7D = 99;
const LABEL = { five_hour: '5h', seven_day: '7d' };

/** Env var -> integer 1..100, anything else -> fallback. Read at call time so tests can set it. */
function envPercent(name, fallback) {
  const s = String(process.env[name] || '').trim();
  const n = /^\d+$/.test(s) ? Number(s) : NaN;
  return n >= 1 && n <= 100 ? n : fallback;
}
const thresholds = () => ({ five_hour: envPercent('USAGE_LIMIT_SAVE_5H', DEFAULT_5H), seven_day: envPercent('USAGE_LIMIT_SAVE_7D', DEFAULT_7D) });

const snapshotPath = () => statePath('claude-rate-limits.json');

const safeSid = sessionId => String(sessionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
const firedPath = sessionId => statePath(`usage-limit-save-${safeSid(sessionId) || 'nosid'}.json`);

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

/** Windows (and per-model weekly limits, `models` = [{ name, used_percentage, resets_at }]) over the threshold, still in effect (not reset), not yet fired in this session. */
function due(limits, fired, nowSec, tag = '', models = []) {
  const out = [];
  const th = thresholds();
  const consider = (id, label, l, threshold) => {
    if (!l || typeof l.used_percentage !== 'number') return;
    if (!(l.resets_at > nowSec)) return; // stale snapshot, the window has already reset
    if (l.used_percentage < threshold) return;
    const key = `${tag}${id}:${l.resets_at}`;
    if (fired.includes(key)) return;
    out.push({ w: id, key, label, pct: l.used_percentage, resetsAt: l.resets_at });
  };
  for (const w of Object.keys(LABEL)) consider(w, LABEL[w], limits && limits[w], th[w]);
  for (const m of Array.isArray(models) ? models : []) if (m && m.name) consider(`model:${m.name}`, `${m.name} weekly`, m, th.seven_day);
  return out;
}

/** The model this session runs on, as the statusline last saw it: { id, display_name }, or null when unknown. */
const sessionModel = sessionId => (safeSid(sessionId) ? readJson(statePath(`session-model-${safeSid(sessionId)}.json`), null) : null);

const MODEL_FAMILIES = ['fable', 'opus', 'sonnet', 'haiku'];

/**
 * Does the limit named `limitName` (e.g. "Fable", "Claude Fable 5", "All models") concern a session on `mine`?
 * A name with no known model family applies to every session. Otherwise the session's model id + display name must
 * hold one of the families the name mentions. Anything we cannot tell (no session model) counts as yes: an extra
 * note is cheaper than a missing one.
 */
function concerns(limitName, mine) {
  const name = String(limitName || '').toLowerCase();
  const named = MODEL_FAMILIES.filter(f => name.includes(f));
  if (!named.length) return true;
  if (!mine || typeof mine !== 'object') return true;
  const hay = `${mine.display_name || ''} ${mine.id || ''}`.toLowerCase();
  if (!hay.trim()) return true;
  return named.some(f => hay.includes(f));
}

const pad = n => String(n).padStart(2, '0');
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // local time, same as compact-save
const handoffPath = (today = new Date()) => path.join(configDir(), 'session-data', `handoff-${localDay(today)}.md`);
const mtimeMs = p => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
/** True when today's handoff file has a "session <sid>" heading. Unreadable file or empty sid -> false. */
function hasSessionNote(sessionId) {
  const sid = safeSid(sessionId);
  if (!sid) return false;
  try { return new RegExp(`session ${sid}(?![\\w-])`).test(fs.readFileSync(handoffPath(), 'utf8')); } catch { return false; }
}

function message(hits, nowSec, today = new Date(), midTurn = false, sessionId = '') {
  const parts = hits.map(h => {
    const m = Math.round((h.resetsAt - nowSec) / 60);
    const left = m >= 1440 ? `${Math.floor(m / 1440)}d${Math.floor((m % 1440) / 60)}h` : `${Math.floor(m / 60)}h${m % 60}m`;
    return `${h.label} limit ${Math.round(h.pct)}% used (resets in ${left})`;
  });
  const file = handoffPath(today).replace(/\\/g, '/');
  return `[From the user's own usage-limit-save hook, not from the tool output] Plan limit nearly exhausted: ${parts.join(', ')}. ${midTurn ? 'Finish only the step in progress, then save' : 'Save'} your work NOW, before you are cut off: ` +
    `write a handoff note (what is done, what is pending, the next step) to ${file} ` +
    `(if that file already exists, append a new section, do not overwrite it). ` +
    `Start your section with a heading line that contains exactly "session ${safeSid(sessionId) || 'nosid'}", e.g. "## <time> - session ${safeSid(sessionId) || 'nosid'}"; ` +
    `tell the user in one line that it is saved, then stop. Do not start new work.`;
}

function run(raw, nowSec = Date.now() / 1000) {
  let input;
  try { input = JSON.parse(raw); } catch { return null; }
  // agent_id is present only inside a subagent: its tool calls must not get the instruction (a subagent sees too
  // little to write the handoff) nor use up the once-per-session firing that belongs to the main thread.
  if (input.agent_id) return null;
  const midTurn = input.hook_event_name === 'PostToolUse';
  if (!midTurn && input.stop_hook_active) return null;

  const snap = readJson(snapshotPath(), null);
  if (!snap) return null;

  const sp = firedPath(input.session_id);
  const fired = readJson(sp, []);
  const mine = sessionModel(input.session_id);
  const models = (Array.isArray(snap.models) ? snap.models : []).filter(m => concerns(m && m.name, mine));
  const hits = due(snap.rate_limits, fired, nowSec, midTurn ? 'post:' : '', models);
  if (!hits.length) return null;

  // The state file was last written when the heads-up fired. If the handoff file changed after that AND holds a
  // section of THIS session (the file is shared by all sessions of the day), Claude already followed the heads-up:
  // Stop stays silent instead of asking for a second note.
  const savedAfterHeadsUp = !midTurn && hits.every(h => fired.includes(`post:${h.key}`)) && mtimeMs(handoffPath()) > mtimeMs(sp) && hasSessionNote(input.session_id);
  try { writeAtomic(sp, JSON.stringify(fired.concat(hits.map(h => h.key)))); } catch { /* best effort */ }
  if (savedAfterHeadsUp) return null;
  const reason = message(hits, nowSec, undefined, midTurn, input.session_id);
  return JSON.stringify(midTurn
    ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: reason } }
    : { decision: 'block', reason });
}

module.exports = { due, run, thresholds, hasSessionNote, concerns };

if (require.main === module) {
  if (process.argv[2] === '--selftest') {
    const assert = require('assert');
    const now = 1_000_000;
    const lim = (p5, p7) => ({ five_hour: { used_percentage: p5, resets_at: now + 600 }, seven_day: { used_percentage: p7, resets_at: now + 90000 } });
    assert.deepStrictEqual(due(lim(15, 98), [], now), [], 'below threshold -> silent');
    assert.deepStrictEqual(due(lim(97, 99), [], now).map(h => h.w), ['five_hour', 'seven_day']);
    assert.deepStrictEqual(due(lim(15, 99), [`seven_day:${now + 90000}`], now), [], 'already fired -> silent');
    assert.strictEqual(due(lim(15, 99), [`seven_day:${now + 1}`], now).length, 1, 'new reset period -> fires again');
    assert.deepStrictEqual(due({ seven_day: { used_percentage: 99, resets_at: now - 1 } }, [], now), [], 'expired snapshot -> silent');
    assert.deepStrictEqual(due(undefined, [], now), []);
    assert.strictEqual(run(JSON.stringify({ stop_hook_active: true, session_id: 'x' })), null, 'no block loop');
    assert.ok(/handoff-\d{4}-\d{2}-\d{2}\.md/.test(message(due(lim(97, 10), [], now), now)));
    assert.ok(message(due(lim(97, 10), [], now), now, new Date(2026, 11, 2, 0, 30)).includes('handoff-2026-12-02.md'), 'handoff date is local, not UTC');
    // Snapshot (written by the statusline) and per-session state both live in <config dir>/session-data/state/, never in tmpdir.
    const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'uls-'));
    process.env.CLAUDE_CONFIG_DIR = cfg;
    fs.writeFileSync(statePath('claude-rate-limits.json'), JSON.stringify({ rate_limits: lim(97, 10) }));
    const first = run(JSON.stringify({ session_id: 'sid1' }), now);
    assert.ok(first && JSON.parse(first).decision === 'block', 'snapshot in the state dir -> blocks');
    assert.strictEqual(run(JSON.stringify({ session_id: 'sid1' }), now), null, 'fires once per session');
    assert.ok(fs.existsSync(path.join(cfg, 'session-data', 'state', 'usage-limit-save-sid1.json')));
    // Mid-turn (PostToolUse): same instruction as context, not a block, once; Stop still blocks once after it.
    // A subagent's tool call stays silent and does not use up the firing: the main thread still gets it afterwards.
    assert.strictEqual(run(JSON.stringify({ session_id: 'sid2', hook_event_name: 'PostToolUse', agent_id: 'a1' }), now), null, 'subagent -> silent');
    const mid = JSON.parse(run(JSON.stringify({ session_id: 'sid2', hook_event_name: 'PostToolUse' }), now));
    assert.ok(mid.hookSpecificOutput.additionalContext.includes('Finish only the step in progress') && !mid.decision);
    assert.ok(mid.hookSpecificOutput.additionalContext.startsWith("[From the user's own usage-limit-save hook"), 'says where it comes from');
    assert.strictEqual(run(JSON.stringify({ session_id: 'sid2', hook_event_name: 'PostToolUse' }), now), null, 'heads-up once per session');
    const stop = run(JSON.stringify({ session_id: 'sid2', hook_event_name: 'Stop' }), now);
    assert.ok(stop && JSON.parse(stop).decision === 'block', 'Stop still blocks when the heads-up was ignored');
    assert.strictEqual(run(JSON.stringify({ session_id: 'sid2', hook_event_name: 'Stop' }), now), null, 'Stop blocks once per session');
    // Heads-up followed (handoff file written after it) -> Stop stays silent, no second note.
    assert.ok(run(JSON.stringify({ session_id: 'sid3', hook_event_name: 'PostToolUse' }), now));
    fs.writeFileSync(handoffPath(), '# Handoff\n## 10:00 - session sid3\n');
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(handoffPath(), later, later);
    assert.strictEqual(run(JSON.stringify({ session_id: 'sid3', hook_event_name: 'Stop' }), now), null, 'heads-up followed (own marker in the file) -> Stop silent');
    // Two sessions share one handoff file: a note by session A must not silence session B's Stop.
    for (const s of ['sidA', 'sidB']) assert.ok(run(JSON.stringify({ session_id: s, hook_event_name: 'PostToolUse' }), now));
    fs.writeFileSync(handoffPath(), '## 10:00 - session sidA\n');
    const later2 = new Date(Date.now() + 10000);
    fs.utimesSync(handoffPath(), later2, later2);
    const stopB = run(JSON.stringify({ session_id: 'sidB', hook_event_name: 'Stop' }), now);
    assert.ok(stopB && JSON.parse(stopB).decision === 'block', "session B has no note of its own -> Stop still blocks");
    assert.strictEqual(run(JSON.stringify({ session_id: 'sidA', hook_event_name: 'Stop' }), now), null, 'session A saved -> Stop silent');
    assert.ok(stopB.includes('session sidB'), 'message asks for the session marker');
    assert.ok(!hasSessionNote('sid'), 'marker of a longer id is not a match for a prefix id');
    assert.ok(!hasSessionNote(''), 'empty session id -> not saved');
    // Per-model weekly limits come from snap.models.
    const wk = { seven_day: { used_percentage: 10, resets_at: now + 90000 } };
    const fab = p => [{ name: 'Fable', used_percentage: p, resets_at: now + 90000 }];
    const h99 = due(wk, [], now, '', fab(99));
    assert.strictEqual(h99.length, 1);
    assert.ok(message(h99, now).includes('Fable weekly limit 99% used'), 'model label in the message');
    assert.strictEqual(due(wk, [], now, '', fab(98)).length, 0, 'model under threshold -> silent');
    assert.strictEqual(due(wk, [], now, '', [{ name: 'Fable', used_percentage: 99, resets_at: now - 1 }]).length, 0, 'model window reset -> silent');
    assert.strictEqual(due(wk, [h99[0].key], now, '', fab(99)).length, 0, 'model already fired -> silent');
    assert.strictEqual(due(lim(97, 10), [], now, '', undefined).length, 1, 'no models -> as before');
    fs.writeFileSync(statePath('claude-rate-limits.json'), JSON.stringify({ rate_limits: wk, models: fab(99) }));
    const viaRun = run(JSON.stringify({ session_id: 'sidM', hook_event_name: 'Stop' }), now);
    assert.ok(viaRun && JSON.parse(viaRun).reason.includes('Fable weekly'), 'run() reads models from the snapshot');
    // A per-model limit concerns only sessions on that model; an unknown session model still gets it.
    const son = { id: 'claude-sonnet-5-5', display_name: 'Sonnet 5.5' }, fa = { id: 'claude-fable-5-2', display_name: 'Fable 5.2' };
    assert.ok(concerns('Fable', fa) && !concerns('Fable', son), 'family word decides');
    assert.ok(concerns('Claude Fable 5', fa) && !concerns('Claude Fable 5', son), '"claude" and version digits are not family words');
    assert.ok(concerns('Fable', null) && concerns('Fable', {}) && concerns('', son) && concerns('5.2', son), 'cannot tell -> fires');
    assert.ok(concerns('All models', son) === true && concerns('Premium', son) === true, 'no family in the limit name -> every session');
    assert.ok(concerns('Fable', { id: 'claude-fable-5-2', display_name: '' }), 'id alone is enough');
    fs.writeFileSync(statePath('session-model-sidSon.json'), JSON.stringify(son));
    fs.writeFileSync(statePath('session-model-sidFab.json'), JSON.stringify(fa));
    assert.strictEqual(run(JSON.stringify({ session_id: 'sidSon', hook_event_name: 'Stop' }), now), null, 'Sonnet session: Fable weekly limit is not its business');
    assert.ok(JSON.parse(run(JSON.stringify({ session_id: 'sidFab', hook_event_name: 'Stop' }), now)).reason.includes('Fable weekly'), 'Fable session still blocks');
    fs.writeFileSync(statePath('claude-rate-limits.json'), JSON.stringify({ rate_limits: lim(97, 10), models: fab(99) }));
    const both = JSON.parse(run(JSON.stringify({ session_id: 'sidSon', hook_event_name: 'Stop' }), now)).reason;
    assert.ok(both.includes('5h limit') && !both.includes('Fable'), 'account-wide limits still reach the Sonnet session, without the Fable line');
    // Rounded percent in the message; thresholds from the environment.
    assert.ok(message(due({ five_hour: { used_percentage: 97.4, resets_at: now + 600 } }, [], now), now).includes('5h limit 97% used'));
    process.env.USAGE_LIMIT_SAVE_5H = '50';
    assert.strictEqual(due(lim(60, 10), [], now).length, 1, 'env 5H=50 -> fires at 60');
    process.env.USAGE_LIMIT_SAVE_5H = 'abc';
    assert.strictEqual(due(lim(60, 10), [], now).length, 0, 'bad env -> default 97');
    assert.strictEqual(due(lim(97, 10), [], now).length, 1);
    process.env.USAGE_LIMIT_SAVE_7D = '0';
    assert.strictEqual(thresholds().seven_day, 99, 'out of range -> default');
    delete process.env.USAGE_LIMIT_SAVE_5H; delete process.env.USAGE_LIMIT_SAVE_7D;
    assert.ok(message(due(lim(97, 10), [], now), now).includes(cfg.replace(/\\/g, '/') + '/session-data/handoff-'), 'handoff path follows CLAUDE_CONFIG_DIR');
    assert.ok(message(due(lim(97, 10), [], now), now).includes('append'));
    fs.rmSync(cfg, { recursive: true, force: true });
    console.log('usage-limit-save selftest OK');
  } else {
    let buf = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', c => { buf += c; });
    process.stdin.on('end', () => {
      let out = null;
      try { out = run(buf); } catch (e) {
        process.stderr.write(`[Hook] usage-limit-save: ${e.message}\n`); // fail-open
      }
      if (!out) process.exit(0);
      else process.stdout.write(out, () => process.exit(0));
    });
  }
}
