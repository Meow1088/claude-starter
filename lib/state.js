'use strict';
// Shared helpers: where state files live, and incremental (append-only) reading of JSONL transcripts.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const configDir = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

const KEEP_DAYS = 14;                 // our state files untouched this long are deleted
const PRUNE_EVERY_MS = 24 * 3600e3;   // look at most once a day
const OWN_STATE = /^(?:scan-|session-size-|usage-limit-save-|session-model-)[\w.-]*\.json$/;
const OWN_TMP = /\.json\.\d+\.tmp$/;    // left by writeAtomic when a process dies between write and rename
const TMP_KEEP_MS = 3600e3;          // a live write takes milliseconds: an hour-old .tmp is garbage
let pruned = false;

/** Deletes our own state files (OWN_STATE) in `dir` not modified for `days` days, and writeAtomic leftovers (OWN_TMP) older than an hour. At most once a day (marker file .last-prune). Never throws. Returns the count removed. */
function pruneState(dir, now = Date.now(), days = KEEP_DAYS) {
  let removed = 0;
  try {
    const mark = path.join(dir, '.last-prune');
    try { if (now - fs.statSync(mark).mtimeMs < PRUNE_EVERY_MS) return 0; } catch { /* first run */ }
    fs.writeFileSync(mark, '');
    const cutoff = now - days * 864e5;
    for (const f of fs.readdirSync(dir)) {
      const limit = OWN_TMP.test(f) ? now - TMP_KEEP_MS : OWN_STATE.test(f) ? cutoff : null;
      if (limit === null) continue;
      const p = path.join(dir, f);
      try { if (fs.statSync(p).mtimeMs < limit) { fs.unlinkSync(p); removed += 1; } } catch { /* removed meanwhile */ }
    }
  } catch { /* best effort */ }
  return removed;
}

/** <config dir>/session-data/state, created on first use (mode 0o700 where the OS honours it). Never throws. */
function stateDir() {
  const dir = path.join(configDir(), 'session-data', 'state');
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { /* best effort */ }
  if (!pruned) { pruned = true; pruneState(dir); }
  return dir;
}

const statePath = (name) => path.join(stateDir(), name);

/** Writes `text` to `file` via a temp file + rename so a reader never sees a half-written file. Falls back to a direct write if rename fails. */
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch {
    try { fs.unlinkSync(tmp); } catch { /* no tmp left */ }
    fs.writeFileSync(file, text);
  }
}

const HEAD_BYTES = 64; // fingerprint of the file start: a replaced file with a different beginning is rescanned

/**
 * Feeds the complete lines of `file` to onLine(state, line), reading only the bytes appended since the last run.
 * `cacheName` is a file in the state dir holding { offset, head, state }. A partial last line is left for the next run;
 * a file that shrank or whose first bytes changed is rescanned from 0. Returns the final state, or null when the file is unreadable.
 */
function scanIncremental(file, cacheName, fresh, onLine) {
  let fd;
  const headHex = (len) => {
    const hb = Buffer.alloc(len);
    const got = fs.readSync(fd, hb, 0, len, 0);
    return hb.toString('hex', 0, got);
  };
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    let c = null;
    try { c = JSON.parse(fs.readFileSync(statePath(cacheName), 'utf8')); } catch { /* no cache yet */ }
    // the cached head is the start of the bytes already consumed: it must still be the start of the file
    if (!c || size < c.offset || headHex(Math.min(HEAD_BYTES, c.offset)) !== c.head) c = { offset: 0, head: '', state: fresh() };
    if (size === c.offset) return c.state;
    const buf = Buffer.alloc(size - c.offset);
    const n = fs.readSync(fd, buf, 0, buf.length, c.offset);
    const end = buf.lastIndexOf(0x0a, n - 1) + 1; // consume up to and including the last newline
    if (end > 0) {
      for (const line of buf.toString('utf8', 0, end).split('\n')) if (line) onLine(c.state, line);
      c.offset += end;
      c.head = headHex(Math.min(HEAD_BYTES, c.offset));
      try { writeAtomic(statePath(cacheName), JSON.stringify(c)); } catch { /* best effort */ }
    }
    return c.state;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* ignore */ }
  }
}

const cacheKey = (prefix, file) => `${prefix}-${crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 16)}.json`;

module.exports = { configDir, stateDir, statePath, writeAtomic, scanIncremental, cacheKey, pruneState };
