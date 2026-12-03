// Self-check for statusline.js. Run: node statusline/statusline.test.js
const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const line = (model) => JSON.stringify({ type: "assistant", message: { model, content: [{ type: "text", text: "x" }] } });

function badge(main, subs = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
  try {
    const transcript = path.join(dir, "sid.jsonl");
    fs.writeFileSync(transcript, main.join("\n") + "\n");
    if (subs.length) {
      fs.mkdirSync(path.join(dir, "sid", "subagents"), { recursive: true });
      subs.forEach((s, i) => fs.writeFileSync(path.join(dir, "sid", "subagents", `agent-${i}.jsonl`), s.join("\n") + "\n"));
    }
    const r = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")],
      { input: JSON.stringify({ transcript_path: transcript }), encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: dir } });
    assert.strictEqual(r.status, 0, r.stderr);
    const m = r.stdout.replace(/\x1b\[[0-9;]*m/g, "").match(/\[((?:[A-Z][a-z]+ ?)+)\]/);
    return m ? m[1] : "";
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const OP = "claude-opus-5-5", SO = "claude-sonnet-5-5", HA = "claude-haiku-5-5";

// Main + subagents, fixed order regardless of who ran first.
assert.strictEqual(badge([line(OP)], [[line(HA)], [line(SO)]]), "Op So Ha");
// Internal entries are not models that worked: synthetic errors, the advisor tool's request shape.
const shape = JSON.stringify({ type: "api-request-shape", shape: { tools: [{ name: "advisor", model: OP }] } });
assert.strictEqual(badge([line(HA), line("<synthetic>"), shape]), "Ha");
// Broken lines or a missing transcript must not take the statusline down.
assert.strictEqual(badge(['{"type":"assistant",broken', line(OP)]), "Op");
const cfg0 = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
const r = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")],
  { input: JSON.stringify({ transcript_path: path.join(os.tmpdir(), "no-such-sl.jsonl") }), encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: cfg0 } });
fs.rmSync(cfg0, { recursive: true, force: true });
assert.strictEqual(r.status, 0);
assert.ok(!/\[[A-Z][a-z]/.test(r.stdout.replace(/\x1b\[[0-9;]*m/g, "")));

// Incremental scan: the badge follows appended lines, ignores a partial last line, and rescans a replaced/shrunk file.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
  const t = path.join(dir, "sid.jsonl");
  const show = () => {
    const o = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")],
      { input: JSON.stringify({ transcript_path: t }), encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: dir } });
    assert.strictEqual(o.status, 0, o.stderr);
    const m = o.stdout.replace(/\x1b\[[0-9;]*m/g, "").match(/\[((?:[A-Z][a-z]+ ?)+)\]/);
    return m ? m[1] : "";
  };
  try {
    fs.writeFileSync(t, line(HA) + "\n");
    assert.strictEqual(show(), "Ha");
    fs.appendFileSync(t, line(OP)); // no newline yet: not consumed
    assert.strictEqual(show(), "Ha");
    fs.appendFileSync(t, "\n");
    assert.strictEqual(show(), "Op Ha");
    fs.writeFileSync(t, line(SO) + "\n"); // replaced by a different, smaller file
    assert.strictEqual(show(), "So");
    fs.writeFileSync(t, line(HA) + "\n" + line(HA) + "\n" + line(HA) + "\n"); // replaced by a larger one
    assert.strictEqual(show(), "Ha");
    assert.ok(fs.readdirSync(path.join(dir, "session-data", "state")).some((f) => f.startsWith("scan-models-")), "cache lives under the config dir");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Limits line: per-model weekly limit comes from the usage cache; every line fits a 46-col phone terminal.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
  // The config dir points at `dir`: rate_limits input makes statusline.js write a snapshot and a usage log under it,
  // and those must never land in the real ones (usage-limit-save.js acts on the snapshot).
  const env = { ...process.env, CLAUDE_CONFIG_DIR: dir };
  delete env.STATUSLINE_MODEL_LIMITS;
  fs.mkdirSync(path.join(dir, "session-data", "state"), { recursive: true });
  const run = (cache, extraEnv = {}) => {
    fs.writeFileSync(path.join(dir, "session-data", "state", "claude-usage-api.json"), JSON.stringify(cache));
    const now = Math.floor(Date.now() / 1000);
    const input = { model: { display_name: "Fable 5.2" }, effort: { level: "medium" },
      context_window: { used_percentage: 100, context_window_size: 1e6, current_usage: { cache_read_input_tokens: 987654 } },
      prompt_cache: { hit_ratio: 0.985 }, cost: { total_cost_usd: 123.456 },
      rate_limits: { five_hour: { used_percentage: 100, resets_at: now + 4 * 3600 + 39 * 60 },
        seven_day: { used_percentage: 100, resets_at: now + 6 * 86400 + 23 * 3600 } } };
    const out = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")],
      { input: JSON.stringify(input), encoding: "utf8", env: { ...env, ...extraEnv } });
    assert.strictEqual(out.status, 0, out.stderr);
    return out.stdout.replace(/\x1b\[[0-9;]*m/g, "").trimEnd().split("\n");
  };
  const logFile = path.join(dir, "session-data", `usage-limits-${os.hostname()}.jsonl`);
  const logLines = () => fs.readFileSync(logFile, "utf8").trim().split("\n");
  try {
    // Expired token: statusline never fetches in the test, only reads the cache tied to this token.
    fs.writeFileSync(path.join(dir, ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: "tokA", expiresAt: 1 } }));
    const key = require("crypto").createHash("sha256").update("tokA").digest("hex").slice(0, 12);
    const fresh = { key, at: Date.now(), okAt: Date.now(), limits: [{ name: "Fa", percent: 100 }] };
    const lines = run(fresh);
    assert.strictEqual(lines.length, 3);
    assert.strictEqual(lines[0], "Fable 5.2•medium 100%/1M $123.456");
    assert.strictEqual(lines[1], "R988k CH98.5%");
    assert.match(lines[2], /^5h 100% ↻ 4h3[89]m · 7d 100% ↻ 6d2[23]h · Fa 100%$/);
    assert.ok(fs.existsSync(path.join(dir, "session-data", "state", "claude-rate-limits.json")), "snapshot must go to the config dir state folder");
    for (const l of lines) assert.ok(l.length <= 44, `too wide for a phone: ${l.length} "${l}"`);
    // The first render logs one line that carries the per-model value; the same numbers again log nothing.
    assert.strictEqual(logLines().length, 1);
    assert.deepStrictEqual(JSON.parse(logLines()[0]).models, { Fa: 100 });
    run(fresh);
    assert.strictEqual(logLines().length, 1, "unchanged -> no new log line");
    // Only the per-model % changed -> a new log line.
    run({ ...fresh, limits: [{ name: "Fa", percent: 99 }] });
    assert.strictEqual(logLines().length, 2);
    assert.deepStrictEqual(JSON.parse(logLines()[1]).models, { Fa: 99 });
    // STATUSLINE_MODEL_LIMITS=0 -> no per-model column at all.
    assert.ok(!run(fresh, { STATUSLINE_MODEL_LIMITS: "0" })[2].includes("Fa"));
    // A last good value older than 30 minutes is hidden, not shown as if current (`at` fresh = no refetch).
    assert.ok(!run({ ...fresh, okAt: Date.now() - 31 * 60 * 1000 })[2].includes("Fa"));
    // Cache written under another account is not shown as this account's percentage.
    assert.ok(!run({ ...fresh, key: "otheraccount" })[2].includes("Fa"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// scopedLimits: ISO reset time -> epoch seconds, full model name kept, short name unchanged; bad date -> no resets_at.
{
  const { scopedLimits } = require("./statusline.js");
  const api = { limits: [
    { kind: "weekly_scoped", percent: 79, resets_at: "2026-12-05T08:59:59.500+00:00", scope: { model: { display_name: "Fable" } } },
    { kind: "weekly_scoped", percent: 5, resets_at: "garbage", scope: { model: { display_name: "Opus" } } },
  ] };
  const [fa, op] = scopedLimits(api);
  assert.deepStrictEqual(fa, { name: "Fa", percent: 79, model: "Fable", resets_at: Math.round(Date.parse("2026-12-05T08:59:59.500+00:00") / 60000) * 60 });
  assert.ok(!("resets_at" in op), "unparsable reset time is dropped");
  // The endpoint jitters in the fraction: two readings 0.3 s apart around a half-second mark give the same minute-rounded time.
  const at = (iso) => scopedLimits({ limits: [{ kind: "weekly_scoped", percent: 1, resets_at: iso, scope: { model: { display_name: "Fable" } } }] })[0].resets_at;
  assert.strictEqual(at("2026-12-05T08:59:59.350Z"), at("2026-12-05T08:59:59.650Z"));
  assert.strictEqual(at("2026-12-05T09:00:00.350Z"), at("2026-12-05T09:00:00.650Z"));
  assert.strictEqual(at("2026-12-05T09:00:00.350Z") % 60, 0);
}

// Snapshot merge: an idle session's older, lower numbers must not overwrite the running session's snapshot.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: dir, STATUSLINE_MODEL_LIMITS: "0" };
  const snapFile = path.join(dir, "session-data", "state", "claude-rate-limits.json");
  const now = Math.floor(Date.now() / 1000);
  const win = (p, r) => ({ used_percentage: p, resets_at: r });
  const render = (five, seven = win(10, now + 86400)) => {
    const o = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")], { input: JSON.stringify({ rate_limits: { five_hour: five, seven_day: seven } }), encoding: "utf8", env });
    assert.strictEqual(o.status, 0, o.stderr);
    return { out: o.stdout.replace(/\x1b\[[0-9;]*m/g, ""), snap: JSON.parse(fs.readFileSync(snapFile, "utf8")) };
  };
  try {
    const r5 = now + 3600;
    render(win(97, r5));
    // same resets_at, lower number -> snapshot keeps 97, the displayed line is this session's own 50
    let r = render(win(50, r5));
    assert.strictEqual(r.snap.rate_limits.five_hour.used_percentage, 97);
    assert.ok(r.snap.key.startsWith("97/"), r.snap.key);
    assert.ok(r.out.includes("5h 50%"), r.out);
    // same resets_at, higher number -> new number
    assert.strictEqual(render(win(98, r5)).snap.rate_limits.five_hour.used_percentage, 98);
    // this render's window already past while the snapshot's is live -> keep the live window
    r = render(win(3, now - 60));
    assert.deepStrictEqual(r.snap.rate_limits.five_hour, win(98, r5));
    // a different, still-future resets_at (account switch) -> new numbers
    r = render(win(20, now + 7200));
    assert.deepStrictEqual(r.snap.rate_limits.five_hour, win(20, now + 7200));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Fractional percent shows rounded, a missing reset time prints no NaN, the snapshot carries per-model data.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: dir };
  delete env.STATUSLINE_MODEL_LIMITS;
  const stateDir = path.join(dir, "session-data", "state");
  fs.mkdirSync(stateDir, { recursive: true });
  try {
    fs.writeFileSync(path.join(dir, ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: "tokB", expiresAt: 1 } }));
    const key = require("crypto").createHash("sha256").update("tokB").digest("hex").slice(0, 12);
    const resets = Math.floor(Date.now() / 1000) + 86400;
    fs.writeFileSync(path.join(stateDir, "claude-usage-api.json"), JSON.stringify({ key, at: Date.now(), okAt: Date.now(), limits: [{ name: "Fa", percent: 78.4, model: "Fable", resets_at: resets }] }));
    const input = { rate_limits: { five_hour: { used_percentage: 41.37 }, seven_day: { used_percentage: 7.5, resets_at: resets } } };
    const out = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")], { input: JSON.stringify(input), encoding: "utf8", env });
    assert.strictEqual(out.status, 0, out.stderr);
    const l3 = out.stdout.replace(/\x1b\[[0-9;]*m/g, "").trimEnd().split("\n").pop();
    assert.ok(l3.includes("5h 41%") && !l3.includes("41.37"), `percent rounded: ${l3}`);
    assert.ok(!l3.includes("NaN"), `no NaN without resets_at: ${l3}`);
    assert.ok(l3.includes("Fa 78%"), `model badge rounded: ${l3}`);
    const snap = JSON.parse(fs.readFileSync(path.join(stateDir, "claude-rate-limits.json"), "utf8"));
    assert.deepStrictEqual(snap.models, [{ name: "Fable", used_percentage: 78.4, resets_at: resets }]);
    assert.ok(snap.key.startsWith("41/8/"), `snapshot key uses rounded values: ${snap.key}`);
    assert.ok(!fs.readdirSync(stateDir).some((f) => f.endsWith(".tmp")), "no temp file left");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// macOS only in CI (never touch a developer's own keychain): no .credentials.json -> login comes from the Keychain item.
if (process.platform === "darwin" && process.env.CI) {
  const { execFileSync } = require("child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-"));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: dir };
  delete env.STATUSLINE_MODEL_LIMITS;
  const sha = (s) => require("crypto").createHash("sha256").update(s).digest("hex");
  const service = "Claude Code-credentials-" + sha(dir.normalize("NFC")).slice(0, 8); // unique per run
  const user = process.env.USER || os.userInfo().username;
  const accounts = [user, "claude-code-user"];
  const setItem = (account, v) => execFileSync("security", ["add-generic-password", "-U", "-a", account, "-s", service, "-w", v]);
  const delItem = (account) => { try { execFileSync("security", ["delete-generic-password", "-a", account, "-s", service], { stdio: "ignore" }); } catch { /* already gone */ } };
  fs.mkdirSync(path.join(dir, "session-data", "state"), { recursive: true });
  const cacheAt = (ageMs) => ({ key: sha("tokK").slice(0, 12), at: Date.now() - ageMs, okAt: Date.now(), limits: [{ name: "Fa", percent: 100 }] });
  const line3 = (cache) => {
    fs.writeFileSync(path.join(dir, "session-data", "state", "claude-usage-api.json"), JSON.stringify(cache));
    const now = Math.floor(Date.now() / 1000);
    const input = { model: { display_name: "Fable 5.2" }, rate_limits: { five_hour: { used_percentage: 1, resets_at: now + 3600 }, seven_day: { used_percentage: 1, resets_at: now + 86400 } } };
    const out = spawnSync(process.execPath, [path.join(__dirname, "statusline.js")], { input: JSON.stringify(input), encoding: "utf8", env });
    assert.strictEqual(out.status, 0, out.stderr);
    return out.stdout.replace(/\x1b\[[0-9;]*m/g, "").trimEnd().split("\n")[2];
  };
  try {
    const login = JSON.stringify({ claudeAiOauth: { accessToken: "tokK", expiresAt: 1 } });
    const STALE = 6 * 60 * 1000; // expiresAt 1 = no network call, okAt now keeps the limits shown
    setItem(user, login);
    assert.match(line3(cacheAt(STALE)), /Fa 100%/); // stale cache: lookup ran and found the token
    setItem(user, "sealed:abc"); // not JSON -> no login
    assert.match(line3(cacheAt(0)), /Fa/); // fresh cache: lookup skipped
    assert.ok(!line3(cacheAt(STALE)).includes("Fa")); // stale cache: lookup ran, no login -> no per-model column
    delItem(user);
    setItem("claude-code-user", login); // fallback account
    assert.match(line3(cacheAt(STALE)), /Fa 100%/);
  } finally {
    accounts.forEach(delItem);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

process.stdout.write("statusline ok\n");
