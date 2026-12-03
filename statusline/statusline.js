// Statusline for Claude Code (settings.json -> statusLine). Reads session JSON from stdin.
// Three short lines (each < 46 cols so a phone terminal does not cut them):
// 1: model/effort, context, cost. 2: cache read/hit, model badges. 3: plan limits 5h / 7d / per-model weekly (percent USED).
// Env: STATUSLINE_MODEL_LIMITS=0 disables the per-model weekly limit fetch (the only network call).
const fs = require("fs");
const os = require("os");
const path = require("path");

const ESC = "\x1b[";
const color = (code, s) => `${ESC}${code}m${s}${ESC}0m`;
const GREEN = "32", YELLOW = "33", RED = "31", DIM = "90", MAGENTA = "35";

const k = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`);
const usedColor = (p) => (p >= 90 ? RED : p >= 70 ? YELLOW : GREEN);
const until = (epochSec) => {
  const m = Math.max(0, Math.round((epochSec * 1000 - Date.now()) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}d${h}h` : h ? `${h}h${m % 60}m` : `${m}m`;
};
const { configDir, statePath, writeAtomic, scanIncremental, cacheKey } = require("../lib/state.js");

function limit(name, l) {
  if (!l || typeof l.used_percentage !== "number") return `${name} ?`;
  const p = Math.round(l.used_percentage);
  const reset = Number.isFinite(l.resets_at) ? ` ${color(DIM, `↻ ${until(l.resets_at)}`)}` : "";
  return `${name} ${color(usedColor(p), `${p}%`)}${reset}`;
}
const round = (p) => (typeof p === "number" ? Math.round(p) : p);

// Per-model weekly limits (e.g. Fable) are not in the statusline input (it carries only
// five_hour / seven_day), so read them from the endpoint /usage itself uses. Undocumented: any failure -> show nothing.
const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const USAGE_TTL_MS = 5 * 60 * 1000;      // refetch at most every 5 minutes
const USAGE_MAX_AGE_MS = 30 * 60 * 1000; // older than this is not shown: a stale % is worse than none
const USAGE_TIMEOUT_MS = 2500;
const RETRY_AFTER_MAX_MS = 60 * 60 * 1000; // a 429 asking for longer than this waits only this long

/** Retry-After header (seconds or HTTP date) -> ms to wait, clamped to [0, RETRY_AFTER_MAX_MS]; missing or bad -> 0. */
function retryAfterMs(h, now = Date.now()) {
  if (!h) return 0;
  const ms = /^\d+$/.test(h.trim()) ? Number(h) * 1000 : Date.parse(h) - now;
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), RETRY_AFTER_MAX_MS) : 0;
}
const usageCachePath = () => statePath("claude-usage-api.json");

/** API response -> [{ name: "Fa", percent: 78, model: "Fable", resets_at: <epoch sec> }] for every model-scoped weekly limit. */
function scopedLimits(api) {
  if (!Array.isArray(api?.limits)) return [];
  return api.limits
    .filter((l) => l?.kind === "weekly_scoped" && typeof l.percent === "number" && l.scope?.model?.display_name)
    .map((l) => {
      const out = { name: l.scope.model.display_name.slice(0, 2), percent: l.percent, model: l.scope.model.display_name };
      const at = Date.parse(l.resets_at) / 1000; // the endpoint gives an ISO string
      if (Number.isFinite(at)) out.resets_at = Math.round(at / 60) * 60; // the endpoint jitters in the fraction; round to the minute so the once-per-window key is stable
      return out;
    });
}

const KEYCHAIN_TIMEOUT_MS = 1000;

// Login from <config dir>/.credentials.json. Never throws.
function readCredentialsFile() {
  try { return JSON.parse(fs.readFileSync(path.join(configDir(), ".credentials.json"), "utf8")).claudeAiOauth ?? null; } catch { return null; }
}

// macOS: login from the Keychain item Claude Code uses; its account is the macOS username, "claude-code-user" is the fallback. Never throws.
function readKeychainOauth() {
  const dir = process.env.CLAUDE_CONFIG_DIR;
  const service = "Claude Code-credentials" + (dir ? "-" + require("crypto").createHash("sha256").update(dir.normalize("NFC")).digest("hex").slice(0, 8) : "");
  let user = process.env.USER;
  if (!user) try { user = os.userInfo().username; } catch { /* no user info */ }
  for (const account of new Set([user, "claude-code-user"].filter(Boolean))) {
    try {
      const out = require("child_process").execFileSync("security", ["find-generic-password", "-a", account, "-w", "-s", service],
        { encoding: "utf8", timeout: KEYCHAIN_TIMEOUT_MS, stdio: ["ignore", "pipe", "ignore"] });
      const oauth = JSON.parse(out.trim()).claudeAiOauth;
      if (oauth) return oauth;
    } catch { /* no item, not JSON (chunked/sealed), timeout: next account */ }
  }
  return null;
}

// note: when the cache is stale this blocks one render for up to USAGE_TIMEOUT_MS; refresh in a detached child if that is felt.
async function modelLimits() {
  const file = usageCachePath();
  let oauth = readCredentialsFile();
  let cache = null;
  try { cache = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* no cache yet */ }
  const fresh = cache && Date.now() - cache.at <= USAGE_TTL_MS;
  // Keychain lookup spawns `security`: do it at most once per TTL. Trade-off: after an account switch the old numbers can show for up to USAGE_TTL_MS (5 min).
  let skipped = false;
  if (!oauth && process.platform === "darwin") {
    if (fresh) skipped = true;
    else oauth = readKeychainOauth();
  }
  // The cache belongs to one token: after an account switch, another account's percentage must not show.
  const key = oauth?.accessToken ? require("crypto").createHash("sha256").update(oauth.accessToken).digest("hex").slice(0, 12) : skipped ? cache.key : "";
  if (cache && cache.key !== key) cache = null;
  if (!cache || Date.now() - cache.at > USAGE_TTL_MS) {
    const next = { key, at: Date.now(), okAt: cache?.okAt ?? 0, limits: cache?.limits ?? [] };
    // Claude Code can cancel a render mid-fetch: record the attempt first, or every render would retry a slow endpoint.
    try { writeAtomic(file, JSON.stringify(next)); } catch { /* best effort */ }
    try {
      if (oauth?.accessToken && oauth.expiresAt > Date.now()) {
        const r = await fetch(USAGE_URL, {
          headers: { Authorization: `Bearer ${oauth.accessToken}`, "anthropic-beta": "oauth-2025-04-20" },
          signal: AbortSignal.timeout(USAGE_TIMEOUT_MS),
        });
        if (r.ok) { next.limits = scopedLimits(await r.json()); next.okAt = Date.now(); }
        // 429: push the next attempt out to what the server asked for (idea from ccstatusline), never sooner than the TTL.
        else if (r.status === 429) next.at += Math.max(0, retryAfterMs(r.headers.get("retry-after")) - USAGE_TTL_MS);
      }
    } catch { /* offline, timeout, shape changed: keep the last good value until it ages out */ }
    try { writeAtomic(file, JSON.stringify(next)); } catch { /* best effort */ }
    cache = next; // `at` is written on failure too, so a dead endpoint costs one timeout per TTL, not per render
  }
  return Date.now() - (cache.okAt || 0) <= USAGE_MAX_AGE_MS && Array.isArray(cache.limits) ? cache.limits : [];
}

// Short names for the badge: Fable, Opus, Sonnet, Haiku -> Fa Op So Ha.
const BADGE_ORDER = ["Fa", "Op", "So", "Ha"];

// Adds to `seen` the short name of every model that ran in one transcript file.
// Incremental: only bytes appended since the last render are read (per-file offset cache in <config dir>/session-data/state/).
function collectModels(file, seen) {
  const st = scanIncremental(file, cacheKey("scan-models", file), () => ({ m: [] }), (state, l) => {
    if (!l.includes('"type":"assistant"')) return; // other entries can quote model ids (api-request-shape)
    let msg;
    try { msg = JSON.parse(l).message; } catch { return; }
    const name = msg?.model?.replace("claude-", "");
    if (name && name !== "<synthetic>") { const s = name[0].toUpperCase() + name[1]; if (!state.m.includes(s)) state.m.push(s); }
  });
  for (const s of st?.m ?? []) seen.add(s);
}

function modelBadge(transcript) {
  if (typeof transcript !== "string") return "";
  const seen = new Set();
  collectModels(transcript, seen);
  const subDir = path.join(transcript.replace(/\.jsonl$/, ""), "subagents");
  let subs = [];
  try { subs = fs.readdirSync(subDir).filter((f) => f.endsWith(".jsonl")); } catch { /* no subagents yet */ }
  for (const f of subs) collectModels(path.join(subDir, f), seen);
  if (!seen.size) return "";
  const rank = (s) => BADGE_ORDER.indexOf(s);
  return color(DIM, `[${[...seen].sort((a, b) => rank(a) - rank(b)).join(" ")}]`);
}

function render(j, perModel = []) {
  const ctx = j.context_window || {};
  const pc = j.prompt_cache || {};
  const model = `${j.model?.display_name ?? "?"}${j.effort?.level ? `•${j.effort.level}` : ""}`;
  const usedPct = Math.round(ctx.used_percentage ?? 0);
  const line1 = [
    color(MAGENTA, model),
    `${color(usedColor(usedPct), `${usedPct}%`)}/${k(ctx.context_window_size ?? 0)}`,
    `$${(j.cost?.total_cost_usd ?? 0).toFixed(3)}`,
  ].join(" ");
  const line2 = [
    `R${k(ctx.current_usage?.cache_read_input_tokens ?? 0)}`,
    typeof pc.hit_ratio === "number" ? `CH${(pc.hit_ratio * 100).toFixed(1)}%` : "",
    modelBadge(j.transcript_path),
  ].filter(Boolean).join(" ");
  const rl = j.rate_limits;
  const line3 = rl ? [
    limit("5h", rl.five_hour),
    limit("7d", rl.seven_day),
    ...perModel.map((m) => `${m.name} ${color(usedColor(Math.round(m.percent)), `${Math.round(m.percent)}%`)}`),
  ].join(` ${color(DIM, "·")} `) : "";
  return [line1, line2, line3].filter(Boolean).join("\n");
}

// Hook input has no rate_limits: hand them to hooks/usage-limit-save.js via a snapshot file,
// and log each change (5h, 7d or any per-model %) per machine so you can measure how much weekly quota a session burns.
function saveRateLimits(j, perModel = []) {
  const rl = j.rate_limits;
  if (!rl) return;
  const snap = statePath("claude-rate-limits.json");
  const models = Object.fromEntries(perModel.map((m) => [m.name, m.percent]));
  try {
    let prev = null;
    try { prev = JSON.parse(fs.readFileSync(snap, "utf8")); } catch {}
    // An empty model list (fetch failed / stale) must not look like "model % changed": reuse the previous one for comparison.
    const modelsKey = perModel.length ? JSON.stringify(models) : prev?.modelsKey ?? "";
    // An idle session re-rendering must not overwrite a newer, higher number: merge per window with the previous snapshot.
    const nowSec = Date.now() / 1000;
    const merged = { ...rl };
    for (const w of ["five_hour", "seven_day"]) {
      const cur = rl[w], old = prev?.rate_limits?.[w];
      if (!cur || !old) continue;
      const sameWindowHigher = old.resets_at === cur.resets_at && old.used_percentage > cur.used_percentage;
      const curExpiredOldLive = cur.resets_at <= nowSec && old.resets_at > nowSec;
      if (sameWindowHigher || curExpiredOldLive) merged[w] = old;
    }
    const h5 = round(merged.five_hour?.used_percentage), d7 = round(merged.seven_day?.used_percentage);
    const key = [h5, d7, modelsKey].join("/");
    // models: full names + reset times for hooks/usage-limit-save.js; only this render's numbers (empty = stale, hook stays quiet).
    const snapModels = perModel.map((m) => ({ name: m.model || m.name, used_percentage: m.percent, resets_at: m.resets_at }));
    writeAtomic(snap, JSON.stringify({ at: Date.now(), rate_limits: merged, models: snapModels, key, modelsKey }));
    if (prev?.key === key) return;
    const dir = path.join(configDir(), "session-data");
    fs.mkdirSync(dir, { recursive: true });
    const line = { at: new Date().toISOString(), session: j.session_id, cost: j.cost?.total_cost_usd,
      h5, d7,
      r5: merged.five_hour?.resets_at, r7: merged.seven_day?.resets_at };
    if (perModel.length) line.models = models;
    // One file per host so machines that share the folder (e.g. via a sync tool) never write the same file.
    fs.appendFileSync(path.join(dir, `usage-limits-${os.hostname()}.jsonl`), JSON.stringify(line) + "\n", { mode: 0o600 });
  } catch { /* statusline must never fail on this */ }
}

// Which model this session runs on, for hooks/usage-limit-save.js: a per-model weekly limit concerns only the
// sessions that use that model. Rewritten only when it changes (a /model switch), so most renders just read it.
function saveSessionModel(j) {
  const sid = String(j.session_id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const m = j.model;
  if (!sid || !m || (!m.id && !m.display_name)) return;
  try {
    const file = statePath(`session-model-${sid}.json`);
    const text = JSON.stringify({ id: m.id ?? "", display_name: m.display_name ?? "" });
    let prev = "";
    try { prev = fs.readFileSync(file, "utf8"); } catch { /* first render of this session */ }
    if (prev !== text) writeAtomic(file, text);
  } catch { /* statusline must never fail on this */ }
}

module.exports = { scopedLimits };

if (require.main === module) {
  let raw = "";
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", async () => {
    let j = {};
    try { j = JSON.parse(raw); } catch { /* bad stdin: render placeholders rather than nothing */ }
    let perModel = [];
    // No rate_limits = not a subscription session (API key, tests): nothing to ask the usage endpoint.
    if (j.rate_limits && process.env.STATUSLINE_MODEL_LIMITS !== "0") try { perModel = await modelLimits(); } catch { /* statusline must never fail on this */ }
    saveRateLimits(j, perModel);
    saveSessionModel(j);
    process.stdout.write(render(j, perModel) + "\n");
  });
}
