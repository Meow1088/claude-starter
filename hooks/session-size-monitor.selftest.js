'use strict';
/**
 * Self-check for session-size-monitor. Run: node hooks/session-size-monitor.selftest.js
 *
 * Runs the REAL hook through stdin, the way Claude Code does, instead of require()-ing run().
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const HOOK = path.join(__dirname, 'session-size-monitor.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sesssize-'));
// The hook keeps its debounce state and scan cache under the config dir -> point it (and tmpdir) at `tmp`
// so every run starts clean and the previous run's level cannot silence it.
const HERMETIC = { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp, CLAUDE_CONFIG_DIR: tmp };
// This test asserts the DEFAULT thresholds -> drop any override from the runner's shell,
// otherwise someone who set SESSION_SIZE_* would see a bogus failure.
for (const k of Object.keys(HERMETIC)) if (k.startsWith('SESSION_SIZE')) delete HERMETIC[k];

let n = 0;
const eq = (a, b, m) => { assert.strictEqual(a, b, m); n += 1; };
const ok = (c, m) => { assert.ok(c, m); n += 1; };

/** Fake transcript JSONL: `msgs` real human messages + a final usage of `tokens`. */
function transcript(name, msgs, tokens) {
  const lines = [];
  for (let i = 0; i < msgs; i += 1) {
    lines.push(JSON.stringify({ type: 'user', message: { content: 'question ' + i } }));
  }
  // a tool_result also carries role 'user' -> must NOT count as a human message
  lines.push(JSON.stringify({
    type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] },
  }));
  lines.push(JSON.stringify({
    type: 'assistant',
    message: { usage: { input_tokens: 10, cache_read_input_tokens: Math.max(0, tokens - 10) } },
  }));
  const p = path.join(tmp, name + '.jsonl');
  fs.writeFileSync(p, lines.join('\n') + '\n');
  return p;
}

function run(sid, file, env, extra) {
  return execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ session_id: sid, transcript_path: file, ...(extra || {}) }),
    encoding: 'utf8',
    env: { ...HERMETIC, ...(env || {}) },
  }).trim();
}
const ctx = (out) => (out ? JSON.parse(out).hookSpecificOutput.additionalContext : '');
const isCrit = (out) => ctx(out).includes('VERY LONG');
const isWarn = (out) => ctx(out).length > 0 && !isCrit(out);

// --- Below the thresholds: completely silent (pass-through) ---
eq(run('quiet', transcript('q', 10, 50000)), '', 'below both thresholds -> prints nothing');

// --- Token thresholds 150K / 180K ---
eq(run('t149', transcript('t149', 10, 149999)), '', '149,999 tokens -> no warning yet');
ok(isWarn(run('t150', transcript('t150', 10, 150000))), '150,000 tokens -> WARN');
ok(isCrit(run('t180', transcript('t180', 10, 180000))), '180,000 tokens -> CRIT');

// --- Message thresholds 45 / 70 (low tokens so only the message count triggers) ---
eq(run('m44', transcript('m44', 44, 1000)), '', '44 messages -> no warning yet');
ok(isWarn(run('m45', transcript('m45', 45, 1000))), '45 messages -> WARN');
ok(isCrit(run('m70', transcript('m70', 70, 1000))), '70 messages -> CRIT');

// --- Message count shown only when that level's message threshold is met; never a token count ---
ok(!ctx(run('tokcrit', transcript('tokcrit', 5, 180000))).includes('messages'), 'token-triggered CRIT with few messages -> no message count');
ok(!ctx(run('tokwarn', transcript('tokwarn', 5, 150000))).includes('messages'), 'token-triggered WARN with few messages -> no message count');
ok(ctx(run('msgwarn', transcript('msgwarn', 45, 1000))).includes('(45 messages)'), 'message-triggered WARN -> shows the count');
ok(ctx(run('msgcrit', transcript('msgcrit', 70, 1000))).includes('(70 messages)'), 'message-triggered CRIT -> shows the count');

// --- A subagent call (agent_id) prints nothing and leaves the debounce state alone ---
{
  const f = transcript('sub150', 10, 150000);
  eq(run('subsid', f, null, { agent_id: 'a1' }), '', 'subagent call -> silent');
  ok(isWarn(run('subsid', f)), 'next main-thread call at the same level still warns');
}

// --- tool_result must not count as a human message ---
// transcript() always adds one tool_result line; if it were counted, 44 would become 45.
eq(run('m44b', transcript('m44b', 44, 1000)), '', 'tool_result does not count as a human message');

// --- Compaction: counts restart at the last compact_boundary; the summary and meta lines are not human messages ---
{
  const L = [];
  for (let i = 0; i < 80; i += 1) L.push(JSON.stringify({ type: 'user', message: { content: 'q' + i } }));
  L.push(JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 10, cache_read_input_tokens: 200000 } } }));
  L.push(JSON.stringify({ type: 'system', subtype: 'compact_boundary' }));
  L.push(JSON.stringify({ type: 'user', isCompactSummary: true, message: { content: 'This session is being continued...' } }));
  L.push(JSON.stringify({ type: 'user', isMeta: true, message: { content: 'meta note' } }));
  L.push(JSON.stringify({ type: 'user', message: { content: 'after 1' } }));
  L.push(JSON.stringify({ type: 'user', message: { content: 'after 2' } }));
  L.push(JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 10, cache_read_input_tokens: 5000 } } }));
  const p = path.join(tmp, 'compacted.jsonl');
  fs.writeFileSync(p, L.join('\n') + '\n');
  eq(run('compacted', p), '', '80 msgs + 200K tokens before a compact boundary -> no warning after it');
}

// --- Incremental reading: only appended bytes are read; a partial last line waits for its newline ---
{
  const p = transcript('inc', 44, 1000);
  eq(run('inc', p), '', '44 messages -> silent');
  const human = (i) => JSON.stringify({ type: 'user', message: { content: 'more ' + i } });
  fs.appendFileSync(p, human(1)); // no trailing newline yet: line is incomplete
  eq(run('inc', p), '', 'partial last line is not counted');
  fs.appendFileSync(p, '\n');
  ok(isWarn(run('inc', p)), 'once the line is complete it counts: 45 -> WARN');
  // file replaced by a smaller one -> full rescan, not a stale count
  fs.writeFileSync(p, transcript('inc-small', 5, 1000) && fs.readFileSync(path.join(tmp, 'inc-small.jsonl')));
  eq(run('inc', p), '', 'shrunk file is rescanned from the start');
  // replaced by a LARGER, different file -> head differs -> full rescan (50 msgs, not 5 + appended)
  fs.writeFileSync(p, fs.readFileSync(transcript('inc-big', 50, 1000)));
  ok(isWarn(run('inc', p)), 'replaced larger file is rescanned: 50 -> WARN');
}

// --- 1M window: 412K was really measured in one session; must run cleanly ---
const big = run('big', transcript('big', 10, 412144));
ok(isCrit(big), '412,144 tokens -> CRIT, no crash');

// --- The message deliberately omits token counts (seeing the remaining budget makes a model wrap up early) ---
ok(!/\d{4,}/.test(ctx(big)), 'message must not leak token counts to the model');

// --- Debounce: same level, second call is silent ---
const sid = 'deb';
const f150 = transcript('deb150', 10, 150000);
ok(isWarn(run(sid, f150)), 'first WARN -> warns');
eq(run(sid, f150), '', 'still WARN -> silent (debounce)');

// --- Backoff: same level repeats after 10 calls, then 20, then 40 ---
{
  const f = transcript('bo150', 10, 150000);
  const emitted = []; // call numbers (1 = first warning) that printed something
  for (let c = 1; c <= 71; c += 1) if (run('backoff', f)) emitted.push(c);
  assert.deepStrictEqual(emitted, [1, 11, 31, 71], 'repeat gaps must be 10, 20, 40');
  n += 1;
  // a higher level warns at once and resets the gap to 10
  ok(isCrit(run('backoff', transcript('bo180', 10, 180000))), 'higher level warns at once');
  const g = transcript('bo180b', 10, 180000);
  const again = [];
  for (let c = 1; c <= 10; c += 1) if (run('backoff', g)) again.push(c);
  assert.deepStrictEqual(again, [10], 'gap reset to 10 after a level rise');
  n += 1;
  // an old state file without a gap field counts as 10
  fs.writeFileSync(path.join(tmp, 'session-data', 'state', 'session-size-oldstate.json'), JSON.stringify({ lastLevel: 1, calls: 9 }));
  ok(isWarn(run('oldstate', f)), 'state without gap -> gap 10');
}

// --- Escalating a level warns immediately, no debounce ---
ok(isCrit(run(sid, transcript('deb180', 10, 180000))), 'WARN -> CRIT warns at once');

// --- Env override of thresholds ---
eq(run('ovr', f150, { SESSION_SIZE_TOKEN_WARN: '500000', SESSION_SIZE_TOKEN_CRIT: '600000' }),
  '', 'raised thresholds via env -> silent at 150K');

// --- Turn the hook off ---
eq(run('off', transcript('off', 99, 999999), { SESSION_SIZE_MONITOR: '0' }), '',
  'SESSION_SIZE_MONITOR=0 -> off');

// --- Bad input must not crash ---
eq(execFileSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8', env: HERMETIC }).trim(),
  '', 'garbage stdin -> no crash');
eq(run('missing', path.join(tmp, 'does-not-exist.jsonl')), '', 'missing transcript -> no crash');
eq(execFileSync(process.execPath, [HOOK], { input: '{}', encoding: 'utf8', env: HERMETIC }).trim(),
  '', 'no transcript_path -> no crash');

// --- State files live in <config dir>/session-data/state/, not loose in tmpdir ---
ok(fs.existsSync(path.join(tmp, 'session-data', 'state', 'session-size-deb.json')), 'debounce state is in the state dir');
ok(!fs.readdirSync(tmp).some((f) => f.startsWith('session-size-')), 'no session-size file in the temp dir');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('session-size-monitor selftest: OK (' + n + ' assertions)');
