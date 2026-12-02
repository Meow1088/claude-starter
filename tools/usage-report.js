#!/usr/bin/env node
/**
 * Plan-limit usage report: how many % of the 5h and 7d limits (and of each per-model weekly limit)
 * each session consumed.
 *
 * Source: ~/.claude/session-data/usage-limits-<host>.jsonl, written by statusline/statusline.js
 * (one line per change of 5h / 7d / per-model %). If you share that folder between machines,
 * the files of all hosts are merged here.
 *
 * Method: merge every host's log and sort by time; each % increase (versus the previous row of the
 * same account) is credited to the session of the later row. The limit belongs to the ACCOUNT, so
 * increases caused by claude.ai web or by sessions without a statusline get credited to whichever
 * session logs next, and two sessions running at once split inaccurately.
 * % values are integers, so a small session shows 0.
 * Old log lines without `models` still work: they just add nothing to the per-model columns.
 *
 * Run: node tools/usage-report.js
 * Self-test: node tools/usage-report.js --selftest
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function load(dir) {
  const rows = [];
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^usage-limits-(.+)\.jsonl$/);
    if (!m) continue;
    for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      try { if (line.trim()) rows.push({ host: m[1], ...JSON.parse(line) }); } catch { /* broken line */ }
    }
  }
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

/** Increase between two readings; a drop means the window reset, so count from 0. */
const step = (prev, cur) => (typeof cur !== 'number' ? 0 : typeof prev !== 'number' ? 0 : cur >= prev ? cur - prev : cur);

/**
 * 5h step. With r5 (the reset time): same window -> only the part above the peak counts; older r5 = a stale
 * session writing an old number -> ignored; newer r5 = new window -> count from 0. Rows without r5 -> a drop = reset.
 */
function h5Step(prev, r) {
  if (typeof r.h5 !== 'number') return { add: 0, state: prev ? { h5: prev.h5, h5max: prev.h5max, r5: prev.r5 } : {} };
  if (!prev || !r.r5 || !prev.r5) return { add: step(prev && prev.h5, r.h5), state: { h5: r.h5, h5max: r.h5, r5: r.r5 } };
  if (r.r5 === prev.r5) return { add: Math.max(0, r.h5 - prev.h5max), state: { h5: r.h5, h5max: Math.max(prev.h5max, r.h5), r5: r.r5 } };
  if (r.r5 < prev.r5) return { add: 0, state: { h5: prev.h5, h5max: prev.h5max, r5: prev.r5 } };
  return { add: r.h5, state: { h5: r.h5, h5max: r.h5, r5: r.r5 } };
}

function summarize(rows) {
  const sessions = new Map();
  // Each account has its own weekly reset time (r7): compare only against the previous row with the SAME r7,
  // otherwise switching accounts (4% -> 56%) would be counted as +52%.
  // note: the first row of a new r7 counts +0 (a new week and a new account look alike); loses at most one step per week.
  const prevByAcct = new Map();
  for (const r of rows) {
    const s = sessions.get(r.session) || { session: r.session, host: r.host, start: r.at, end: r.at, d7: 0, h5: 0, cost: 0, r7: r.r7, models: {} };
    const prev = prevByAcct.get(r.r7);
    s.end = r.at;
    // Same r7 means the week did not reset: a drop in 7d = a stale session writing an old number -> only the part above the peak counts.
    const d7max = Math.max(prev ? prev.d7max : -Infinity, r.d7 ?? -Infinity);
    if (prev && typeof r.d7 === 'number' && r.d7 > prev.d7max) s.d7 += r.d7 - prev.d7max;
    // Per-model weekly %: same peak logic as 7d.
    const mmax = { ...(prev && prev.mmax) };
    for (const [name, pct] of Object.entries(r.models || {})) {
      if (typeof pct !== 'number') continue;
      if (prev && typeof mmax[name] === 'number' && pct > mmax[name]) s.models[name] = (s.models[name] || 0) + pct - mmax[name];
      mmax[name] = Math.max(mmax[name] ?? -Infinity, pct);
    }
    const h = h5Step(prev, r);
    s.h5 += h.add;
    if (typeof r.cost === 'number') s.cost = Math.max(s.cost, r.cost);
    if (r.r7) s.r7 = r.r7;
    sessions.set(r.session, s);
    prevByAcct.set(r.r7, { d7max, mmax, ...h.state });
  }
  return [...sessions.values()];
}

function fmtTime(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function render(sessions) {
  const out = [];
  const pad = (s, n) => String(s).padEnd(n);
  const names = [...new Set(sessions.flatMap((s) => Object.keys(s.models || {})))].sort();
  out.push(`${pad('Start', 12)}${pad('End', 12)}${pad('Host', 16)}${pad('Session', 10)}${pad('+7d%', 6)}${pad('+5h%', 6)}` +
    names.map((n) => pad(`+${n}%`, 6)).join('') + '$');
  for (const s of sessions) {
    out.push(`${pad(fmtTime(s.start), 12)}${pad(fmtTime(s.end), 12)}${pad(s.host, 16)}${pad(String(s.session).slice(0, 8), 10)}` +
      `${pad(s.d7, 6)}${pad(s.h5, 6)}${names.map((n) => pad((s.models || {})[n] || 0, 6)).join('')}${s.cost.toFixed(2)}`);
  }
  // Totals per week (7d reset period) x host
  const weeks = new Map();
  for (const s of sessions) {
    const wk = s.r7 ? `week resetting ${fmtTime(new Date(s.r7 * 1000).toISOString())}` : 'week ?';
    const w = weeks.get(wk) || new Map();
    const h = w.get(s.host) || { n: 0, d7: 0, cost: 0 };
    h.n += 1; h.d7 += s.d7; h.cost += s.cost;
    w.set(s.host, h);
    weeks.set(wk, w);
  }
  for (const [wk, w] of weeks) {
    out.push('', wk);
    for (const [host, h] of w) {
      out.push(`  ${pad(host, 16)}${h.n} sessions, +${h.d7}% of the week, $${h.cost.toFixed(2)}, avg ${(h.d7 / h.n).toFixed(1)}%/session`);
    }
  }
  return out.join('\n');
}

module.exports = { step, summarize };

if (require.main === module) {
  if (process.argv[2] === '--selftest') {
    const assert = require('assert');
    assert.strictEqual(step(93, 95), 2);
    assert.strictEqual(step(98, 3), 3, 'reset -> count from 0');
    assert.strictEqual(step(undefined, 50), 0, 'first row does not count');
    const s = summarize([
      { host: 'lap', session: 'a', at: '2026-10-20T01:00:00Z', d7: 90, h5: 10, cost: 1 },
      { host: 'lap', session: 'a', at: '2026-10-20T02:00:00Z', d7: 92, h5: 20, cost: 3 },
      { host: 'cty', session: 'b', at: '2026-10-20T03:00:00Z', d7: 95, h5: 5, cost: 2 },
    ]);
    assert.deepStrictEqual(s.map(x => [x.session, x.d7, x.h5, x.cost]), [['a', 2, 10, 3], ['b', 3, 5, 2]]);
    // Two accounts (r7=1 and r7=2) interleaved: the second account in the middle must not become +52% for the first.
    const mix = summarize([
      { host: 'h', session: 'm', at: '2026-11-16T08:00:00Z', d7: 55, h5: 12, r7: 1 },
      { host: 'h', session: 'm', at: '2026-11-16T08:30:00Z', d7: 56, h5: 15, r7: 1 },
      { host: 'h', session: 'p', at: '2026-11-16T08:48:00Z', d7: 4, h5: 0, r7: 2 },
      { host: 'h', session: 'n', at: '2026-11-16T08:52:00Z', d7: 56, h5: 16, r7: 1 },
    ]);
    assert.deepStrictEqual(mix.map(x => [x.session, x.d7, x.h5]), [['m', 1, 3], ['p', 0, 0], ['n', 0, 1]]);
    // A stale session writing an old 7d (17 -> 16 -> 18): not a reset, the week total is 18-17 = 1.
    const stale = summarize([
      { session: 'a', at: '1', d7: 17, r7: 1 }, { session: 'b', at: '2', d7: 16, r7: 1 }, { session: 'a', at: '3', d7: 18, r7: 1 },
    ]);
    assert.deepStrictEqual(stale.map(x => x.d7), [1, 0]);
    // 5h with r5: stale numbers (40 -> 30 same window, 50 in an old window) are ignored; a new window counts from 0.
    const w5 = summarize([
      { session: 'a', at: '1', h5: 30, r5: 100, r7: 1 }, { session: 'a', at: '2', h5: 40, r5: 100, r7: 1 },
      { session: 'b', at: '3', h5: 30, r5: 100, r7: 1 }, { session: 'b', at: '4', h5: 50, r5: 90, r7: 1 },
      { session: 'a', at: '5', h5: 45, r5: 100, r7: 1 }, { session: 'a', at: '6', h5: 7, r5: 200, r7: 1 },
    ]);
    assert.deepStrictEqual(w5.map(x => x.h5), [10 + 5 + 7, 0]);
    // Per-model weekly delta; rows without `models` (old log lines) are skipped and do not reset the peak.
    const pm = summarize([
      { session: 'a', at: '1', d7: 10, r7: 1, models: { Fa: 50 } },
      { session: 'a', at: '2', d7: 11, r7: 1 },
      { session: 'a', at: '3', d7: 12, r7: 1, models: { Fa: 53 } },
      { session: 'b', at: '4', d7: 12, r7: 1, models: { Fa: 53, So: 5 } },
      { session: 'b', at: '5', d7: 12, r7: 1, models: { Fa: 55, So: 7 } },
    ]);
    assert.deepStrictEqual(pm.map(x => x.models), [{ Fa: 3 }, { Fa: 2, So: 2 }]);
    assert.ok(render(pm).includes('+Fa%'));
    console.log('usage-report selftest OK');
  } else {
    const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'session-data');
    let rows = [];
    try { rows = load(dir); } catch { /* no session-data folder yet */ }
    if (!rows.length) console.log(`No usage log in ${dir} yet. It appears after a subscription session has run with the statusline installed.`);
    else console.log(render(summarize(rows)));
  }
}
