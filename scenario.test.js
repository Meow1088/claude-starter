'use strict';
/**
 * node scenario.test.js - the statusline and the hooks run as real processes against one temp config dir,
 * in the order Claude Code runs them. The unit tests cover each function; this covers the files they hand each
 * other (limit snapshot, per-session model, handoff note), which is where the multi-session bugs lived.
 * No network: the usage-endpoint cache is seeded fresh, so the statusline never fetches.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'scenario-'));
const env = { ...process.env, CLAUDE_CONFIG_DIR: cfg, HOME: cfg, USERPROFILE: cfg, STATUSLINE_MODEL_LIMITS: '1' };
for (const k of Object.keys(env)) if (/^(?:SESSION_SIZE|USAGE_LIMIT_SAVE)/.test(k)) delete env[k]; // defaults under test
const state = path.join(cfg, 'session-data', 'state');
const nowSec = Math.floor(Date.now() / 1000);

const node = (rel, input) => {
  const r = spawnSync(process.execPath, [path.join(__dirname, rel)], { input: JSON.stringify(input), encoding: 'utf8', env });
  assert.strictEqual(r.status, 0, `${rel}\n${r.stderr}`);
  return r.stdout;
};
const plain = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const SONNET = { id: 'claude-sonnet-5-5', display_name: 'Sonnet 5.5' };
const FABLE = { id: 'claude-fable-5-2', display_name: 'Fable 5.2' };

/** One statusline render for `sid` on `model`, with the account at `h5`% of the 5-hour limit. */
const render = (sid, model, h5 = 10, extra = {}) => plain(node('statusline/statusline.js', {
  session_id: sid, model, context_window: { used_percentage: 41.37, context_window_size: 1000000 },
  rate_limits: { five_hour: { used_percentage: h5, resets_at: nowSec + 3600 }, seven_day: { used_percentage: 20, resets_at: nowSec + 90000 } },
  ...extra,
}));
const stop = (sid) => node('hooks/usage-limit-save.js', { session_id: sid, hook_event_name: 'Stop' });
const postTool = (sid, extra = {}) => node('hooks/post-tool-use.js', { session_id: sid, hook_event_name: 'PostToolUse', tool_name: 'Bash', ...extra });
const context = (out) => JSON.parse(out).hookSpecificOutput.additionalContext;

/** What the usage endpoint last answered, as statusline.js caches it (key '' = no login found, which is the case here). */
const seedUsage = (limits) => {
  fs.mkdirSync(state, { recursive: true });
  fs.writeFileSync(path.join(state, 'claude-usage-api.json'), JSON.stringify({ key: '', at: Date.now(), okAt: Date.now(), limits }));
};

try {
  // --- 1. Fable's weekly limit is at 99%; the account-wide limits are fine.
  seedUsage([{ name: 'Fa', percent: 99, model: 'Fable', resets_at: nowSec + 90000 }]);
  const out = render('son1', SONNET);
  assert.ok(out.includes('41%/1M') && !out.includes('41.37'), `context % is rounded:\n${out}`);
  assert.ok(out.includes('Fa 99%'), `per-model limit on line 3:\n${out}`);
  render('fab1', FABLE);
  const snap = JSON.parse(fs.readFileSync(path.join(state, 'claude-rate-limits.json'), 'utf8'));
  assert.deepStrictEqual(snap.models.map((m) => [m.name, m.used_percentage]), [['Fable', 99]]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(state, 'session-model-son1.json'), 'utf8')), SONNET);

  assert.strictEqual(stop('son1'), '', 'a Sonnet session is not stopped for the Fable weekly limit');
  assert.strictEqual(postTool('son1'), '', '...and gets no heads-up either');
  const fab = JSON.parse(stop('fab1'));
  assert.ok(fab.decision === 'block' && fab.reason.includes('Fable weekly limit 99%'), 'the Fable session is');
  assert.ok(JSON.parse(stop('unk1')).decision === 'block', 'a session the statusline never rendered (model unknown) still gets it');

  // --- 2. The Sonnet session switches to Fable (/model): the next render records it, and now the limit is its business.
  render('son1', FABLE);
  assert.ok(JSON.parse(stop('son1')).reason.includes('Fable weekly'), 'after a model switch the limit applies');

  // --- 3. The 5-hour limit reaches 98%: every open session gets the heads-up; only the one that wrote its note is let go.
  seedUsage([]);
  render('sesA', SONNET, 98);
  render('sesB', SONNET, 98);
  for (const s of ['sesA', 'sesB']) assert.ok(context(postTool(s)).includes('5h limit 98% used'), `${s} gets the heads-up`);
  assert.strictEqual(postTool('sesA'), '', 'heads-up once per session');
  const handoff = fs.readdirSync(path.join(cfg, 'session-data')).find((f) => f.startsWith('handoff-'));
  assert.strictEqual(handoff, undefined, 'the hook itself writes no note');
  const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const note = path.join(cfg, 'session-data', `handoff-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.md`);
  fs.writeFileSync(note, '## 10:00 - session sesA\n- done: x\n');
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(note, later, later);
  assert.strictEqual(stop('sesA'), '', 'session A saved its note -> Stop goes through');
  assert.ok(JSON.parse(stop('sesB')).reason.includes('session sesB'), 'session B did not -> Stop blocks and asks for its own section');

  // --- 4. One PostToolUse process carries both hooks: a long session near the limit hears both messages, once.
  const transcript = path.join(cfg, 'long.jsonl');
  const lines = [];
  for (let i = 0; i < 50; i += 1) lines.push(JSON.stringify({ type: 'user', message: { content: `q${i}` } }));
  lines.push(JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 10, cache_read_input_tokens: 1000 } } }));
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  render('sesC', SONNET, 98);
  const merged = JSON.parse(postTool('sesC', { transcript_path: transcript }));
  assert.strictEqual(merged.hookSpecificOutput.hookEventName, 'PostToolUse');
  const text = merged.hookSpecificOutput.additionalContext;
  assert.ok(text.includes('5h limit 98% used') && text.includes('Long session (50 messages)'), `both messages in one output:\n${text}`);
  assert.ok(text.indexOf('5h limit') < text.indexOf('Long session'), 'the handoff request comes first');
  assert.strictEqual(postTool('sesC', { transcript_path: transcript }), '', 'both are debounced: the next tool call is quiet');
  assert.strictEqual(postTool('sesC', { transcript_path: transcript, agent_id: 'a1' }), '', 'quiet inside a subagent too');

  // --- 5. Nothing was left half-written.
  assert.deepStrictEqual(fs.readdirSync(state).filter((f) => f.endsWith('.tmp')), []);
  console.log('scenario test ok');
} finally {
  fs.rmSync(cfg, { recursive: true, force: true });
}
