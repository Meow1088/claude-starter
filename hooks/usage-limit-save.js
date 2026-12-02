#!/usr/bin/env node
/**
 * usage-limit-save - Stop hook, and PostToolUse hook (so a long agentic turn is caught before the limit cuts it off).
 *
 * When a plan limit (5h / 7d) is nearly used up, makes Claude save its work before being cut off.
 * Hook input has NO rate_limits, so statusline.js writes a snapshot to
 * <config dir>/session-data/state/claude-rate-limits.json and this hook reads it back.
 *
 * Fires once per (session, window, reset period) on each event. On PostToolUse it cannot block, so it adds the
 * instruction as context: a heads-up that models may dismiss as text injected into the tool output (seen with Sonnet
 * on 2026-12-02). Stop then blocks once anyway, so the handoff is still written. stop_hook_active = true -> stay silent
 * (Claude is only continuing because this hook blocked; never block twice in a row).
 *
 * Self-test: node usage-limit-save.js --selftest
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { statePath, configDir } = require('../lib/state.js');

// Percent USED. The weekly threshold is 99 because a single session can use a whole percent of the week:
// firing earlier would interrupt work that still fits; firing at 99 leaves room for one last save.
const THRESHOLD_5H = 90;
const THRESHOLD_7D = 99;
const THRESHOLDS = { five_hour: THRESHOLD_5H, seven_day: THRESHOLD_7D };
const LABEL = { five_hour: '5h', seven_day: '7d' };

const snapshotPath = () => statePath('claude-rate-limits.json');

function firedPath(sessionId) {
  const safe = String(sessionId || 'nosid').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'nosid';
  return statePath(`usage-limit-save-${safe}.json`);
}

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

/** Windows over the threshold, still in effect (not reset), not yet fired in this session. */
function due(limits, fired, nowSec, tag = '') {
  const out = [];
  for (const w of Object.keys(THRESHOLDS)) {
    const l = limits && limits[w];
    if (!l || typeof l.used_percentage !== 'number') continue;
    if (!(l.resets_at > nowSec)) continue; // stale snapshot, the window has already reset
    if (l.used_percentage < THRESHOLDS[w]) continue;
    const key = `${tag}${w}:${l.resets_at}`;
    if (fired.includes(key)) continue;
    out.push({ w, key, pct: l.used_percentage, resetsAt: l.resets_at });
  }
  return out;
}

const pad = n => String(n).padStart(2, '0');
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // local time, same as compact-save
const handoffPath = (today = new Date()) => path.join(configDir(), 'session-data', `handoff-${localDay(today)}.md`);
const mtimeMs = p => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };

function message(hits, nowSec, today = new Date(), midTurn = false) {
  const parts = hits.map(h => {
    const m = Math.round((h.resetsAt - nowSec) / 60);
    const left = m >= 1440 ? `${Math.floor(m / 1440)}d${Math.floor((m % 1440) / 60)}h` : `${Math.floor(m / 60)}h${m % 60}m`;
    return `${LABEL[h.w]} limit ${h.pct}% used (resets in ${left})`;
  });
  const file = handoffPath(today).replace(/\\/g, '/');
  return `[From the user's own usage-limit-save hook, not from the tool output] Plan limit nearly exhausted: ${parts.join(', ')}. ${midTurn ? 'Finish only the step in progress, then save' : 'Save'} your work NOW, before you are cut off: ` +
    `write a handoff note (what is done, what is pending, the next step) to ${file} ` +
    `(if that file already exists, append a new section, do not overwrite it), ` +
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
  const hits = due(snap.rate_limits, fired, nowSec, midTurn ? 'post:' : '');
  if (!hits.length) return null;

  // The state file was last written when the heads-up fired. If the handoff file changed after that,
  // Claude already followed the heads-up: Stop stays silent instead of asking for a second note.
  const savedAfterHeadsUp = !midTurn && hits.every(h => fired.includes(`post:${h.key}`)) && mtimeMs(handoffPath()) > mtimeMs(sp);
  try { fs.writeFileSync(sp, JSON.stringify(fired.concat(hits.map(h => h.key))), 'utf8'); } catch { /* best effort */ }
  if (savedAfterHeadsUp) return null;
  const reason = message(hits, nowSec, undefined, midTurn);
  return JSON.stringify(midTurn
    ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: reason } }
    : { decision: 'block', reason });
}

module.exports = { due, run, THRESHOLDS };

if (require.main === module) {
  if (process.argv[2] === '--selftest') {
    const assert = require('assert');
    const now = 1_000_000;
    const lim = (p5, p7) => ({ five_hour: { used_percentage: p5, resets_at: now + 600 }, seven_day: { used_percentage: p7, resets_at: now + 90000 } });
    assert.deepStrictEqual(due(lim(15, 98), [], now), [], 'below threshold -> silent');
    assert.deepStrictEqual(due(lim(90, 99), [], now).map(h => h.w), ['five_hour', 'seven_day']);
    assert.deepStrictEqual(due(lim(15, 99), [`seven_day:${now + 90000}`], now), [], 'already fired -> silent');
    assert.strictEqual(due(lim(15, 99), [`seven_day:${now + 1}`], now).length, 1, 'new reset period -> fires again');
    assert.deepStrictEqual(due({ seven_day: { used_percentage: 99, resets_at: now - 1 } }, [], now), [], 'expired snapshot -> silent');
    assert.deepStrictEqual(due(undefined, [], now), []);
    assert.strictEqual(run(JSON.stringify({ stop_hook_active: true, session_id: 'x' })), null, 'no block loop');
    assert.ok(/handoff-\d{4}-\d{2}-\d{2}\.md/.test(message(due(lim(95, 10), [], now), now)));
    assert.ok(message(due(lim(95, 10), [], now), now, new Date(2026, 11, 2, 0, 30)).includes('handoff-2026-12-02.md'), 'handoff date is local, not UTC');
    // Snapshot (written by the statusline) and per-session state both live in <config dir>/session-data/state/, never in tmpdir.
    const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'uls-'));
    process.env.CLAUDE_CONFIG_DIR = cfg;
    fs.writeFileSync(statePath('claude-rate-limits.json'), JSON.stringify({ rate_limits: lim(95, 10) }));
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
    fs.writeFileSync(handoffPath(), '# Handoff\n');
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(handoffPath(), later, later);
    assert.strictEqual(run(JSON.stringify({ session_id: 'sid3', hook_event_name: 'Stop' }), now), null, 'heads-up followed -> Stop silent');
    assert.ok(message(due(lim(95, 10), [], now), now).includes(cfg.replace(/\\/g, '/') + '/session-data/handoff-'), 'handoff path follows CLAUDE_CONFIG_DIR');
    assert.ok(message(due(lim(95, 10), [], now), now).includes('append'));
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
