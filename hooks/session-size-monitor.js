#!/usr/bin/env node
/**
 * Session Size Monitor - PostToolUse hook
 *
 * A cost brake. It only speaks up when a session is long/heavy by two absolute measures:
 *   1. Number of human messages (human turns).
 *   2. Context tokens loaded on the latest turn
 *      = input_tokens + cache_read_input_tokens + cache_creation_input_tokens.
 *
 * Default thresholds (overridable via env):
 *   - Messages:  WARN >= 45   | CRIT >= 70
 *   - Tokens:    WARN >= 150K | CRIT >= 180K
 *
 * Where these two numbers come from: NOT the context window (a 1M window was measured
 * working fine at 412K in one session). It is a COST brake: measured on the author's sessions,
 * 25/09/2026, over 4,695 turns, $/turn rises monotonically with context - $0.106 at 50-100K,
 * $0.137 at 150-200K, $0.216 at 350-400K (cache_read re-reads the whole context every turn).
 * There was NO evidence that long sessions make the model repeat itself (0.0% duplicate tool
 * calls above 150K).
 *
 * Break-even for opening a fresh session is about 12 turns (measured on the author's sessions):
 * cache_creation warm-up median $0.67, saving ~$0.056/turn. Under ~12 turns left, continuing is
 * CHEAPER - so the message only suggests switching when the work is done, and deliberately does
 * NOT show the token count to the model (seeing the remaining budget makes a model wrap up early).
 *
 * Not the same thing as the rolling 5h plan limit - the statusline covers that.
 *
 * Env override:
 *   SESSION_SIZE_MONITOR=0          -> turn the hook off
 *   SESSION_SIZE_MSG_WARN=45
 *   SESSION_SIZE_MSG_CRIT=70
 *   SESSION_SIZE_TOKEN_WARN=150000
 *   SESSION_SIZE_TOKEN_CRIT=180000
 *
 * Debounced: repeats when the level rises; at the same level it repeats after 10 tool calls, then 20, 40, 80...
 * (the gap doubles each time; a higher level or dropping back below the thresholds resets it to 10).
 * Below the thresholds it prints nothing (pass-through).
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { statePath, scanIncremental, cacheKey } = require('../lib/state.js');

const DEFAULTS = {
  msgWarn: 45,
  msgCrit: 70,
  tokenWarn: 150_000,
  tokenCrit: 180_000,
};
const DEBOUNCE_CALLS = 10; // first repeat gap; doubles at each repeat at the same level

function envInt(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === null || String(v).trim() === '') return fallback;
  const n = parseInt(String(v).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function isDisabled() {
  const v = String(process.env.SESSION_SIZE_MONITOR || '').trim().toLowerCase();
  return ['0', 'false', 'no', 'off', 'disabled'].includes(v);
}

function sanitizeSessionId(id) {
  if (!id || typeof id !== 'string') return null;
  const clean = id.replace(/[^a-zA-Z0-9_-]/g, '');
  return clean.length ? clean.slice(0, 64) : null;
}

/** Read all of stdin (JSON from Claude Code). */
function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

/**
 * Scan the transcript JSONL -> { humanMessages, contextTokens }, counted after the last compact_boundary.
 * contextTokens comes from the usage of the last assistant message. Incremental: only bytes appended since the
 * previous run are read (cache in <config dir>/session-data/state/, see lib/state.js).
 */
function scanTranscript(transcriptPath) {
  const st = scanIncremental(transcriptPath, cacheKey('scan-monitor', transcriptPath), () => ({ h: 0, t: 0 }), (state, line) => {
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      return;
    }
    // After /compact the same file continues: counts restart at the boundary.
    if (o.type === 'system' && o.subtype === 'compact_boundary') {
      state.h = 0;
      state.t = 0;
      return;
    }
    if (o.type === 'user' && isHumanMessage(o)) state.h += 1;

    const usage = o && o.message && o.message.usage;
    if (usage) {
      const t =
        (usage.input_tokens || 0) +
        (usage.cache_read_input_tokens || 0) +
        (usage.cache_creation_input_tokens || 0);
      if (t > 0) state.t = t; // keep the latest usage
    }
  });
  return st ? { humanMessages: st.h, contextTokens: st.t } : { humanMessages: 0, contextTokens: 0 };
}

/** Tell a real human message from a tool_result (which also carries role 'user'). */
function isHumanMessage(o) {
  if (o.isCompactSummary || o.isMeta) return false; // the compaction summary and injected meta lines are not typed by a human
  const content = o.message && o.message.content;
  if (typeof content === 'string') return content.trim().length > 0;
  if (Array.isArray(content)) {
    const hasToolResult = content.some((b) => b && b.type === 'tool_result');
    if (hasToolResult) return false;
    return content.some((b) => b && b.type === 'text' && String(b.text || '').trim().length > 0);
  }
  return false;
}

/** Returns { level: 0|1|2, message } - 0 = below the thresholds. */
function evaluate(stats) {
  const msgWarn = envInt('SESSION_SIZE_MSG_WARN', DEFAULTS.msgWarn);
  const msgCrit = envInt('SESSION_SIZE_MSG_CRIT', DEFAULTS.msgCrit);
  const tokWarn = envInt('SESSION_SIZE_TOKEN_WARN', DEFAULTS.tokenWarn);
  const tokCrit = envInt('SESSION_SIZE_TOKEN_CRIT', DEFAULTS.tokenCrit);

  const { humanMessages: m, contextTokens: t } = stats;

  // The count is shown only when that level's message threshold itself is met (a level reached by tokens alone has no number).
  if (t >= tokCrit || m >= msgCrit) {
    return {
      level: 2,
      message:
        `VERY LONG SESSION${m >= msgCrit ? ` (${m} messages)` : ''}. ` +
        `If the current task is done: write a handoff note and open a new session, or run /compact.`,
    };
  }
  if (t >= tokWarn || m >= msgWarn) {
    return {
      level: 1,
      message:
        `Long session${m >= msgWarn ? ` (${m} messages)` : ''}. ` +
        `If you are about to switch tasks, save notes or compact the context; if you are mid-task, carry on.`,
    };
  }
  return { level: 0, message: '' };
}

function warnStatePath(sid) {
  return statePath(`session-size-${sid}.json`);
}

function readWarnState(sid) {
  try {
    return JSON.parse(fs.readFileSync(warnStatePath(sid), 'utf8'));
  } catch {
    return { lastLevel: 0, calls: 0, gap: DEBOUNCE_CALLS };
  }
}

function writeWarnState(sid, state) {
  try {
    fs.writeFileSync(warnStatePath(sid), JSON.stringify(state), 'utf8');
  } catch {
    /* best-effort */
  }
}

/** Decide whether to emit a warning this time (debounce). */
function shouldEmit(sid, level) {
  const prev = readWarnState(sid);
  if (level === 0) {
    writeWarnState(sid, { lastLevel: 0, calls: 0, gap: DEBOUNCE_CALLS });
    return false;
  }
  if (level > prev.lastLevel) {
    writeWarnState(sid, { lastLevel: level, calls: 0, gap: DEBOUNCE_CALLS });
    return true;
  }
  const gap = prev.gap || DEBOUNCE_CALLS; // old state files have no gap
  const calls = (prev.calls || 0) + 1;
  if (calls >= gap) {
    writeWarnState(sid, { lastLevel: level, calls: 0, gap: gap * 2 });
    return true;
  }
  writeWarnState(sid, { lastLevel: level, calls, gap });
  return false;
}

/** Hook input (raw stdin JSON) -> the JSON to print, or null when there is nothing to say. Never throws on bad input. */
function run(raw) {
  if (isDisabled()) return null;

  let input = {};
  try {
    input = JSON.parse(raw || '{}');
  } catch {
    return null;
  }

  if (input.agent_id) return null; // a subagent's tool call: no say in the main thread, and it must not use up the debounce state
  const transcriptPath = input.transcript_path || process.env.CLAUDE_TRANSCRIPT_PATH;
  if (!transcriptPath) return null;

  const sid =
    sanitizeSessionId(input.session_id) ||
    sanitizeSessionId(process.env.CLAUDE_SESSION_ID) ||
    'default';

  const stats = scanTranscript(transcriptPath);
  const { level, message } = evaluate(stats);

  if (!shouldEmit(sid, level)) return null;

  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: message,
    },
  });
}

module.exports = { run };

if (require.main === module) {
  const out = run(readStdin());
  if (out) process.stdout.write(out);
}
