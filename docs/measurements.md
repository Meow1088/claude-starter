# Measurements

[Tiếng Việt](measurements.vi.md)

Caveat: every number here was measured on one user's own sessions (the author's). They show the shape of the effect, not a guarantee for your workload. Re-measure before relying on them.

## Cost per turn grows with context (2026-09-25)

Measured over 4,695 turns on 2026-09-25. $/turn rose monotonically with context size, because the cache read re-reads the whole context every turn:

| Context size | $/turn |
|---|---|
| 50-100K | $0.106 |
| 150-200K | $0.137 |
| 350-400K | $0.216 |

Other observations from the same data:
- A 1M-token window was measured working at 412K in one session without errors, so the session-size thresholds are a cost brake, not a context-window limit.
- No evidence that long sessions make the model repeat itself: 0.0% duplicate tool calls above 150K.

## Break-even for opening a fresh session: about 12 turns

Starting a new session pays a cache warm-up (cache_creation median $0.67) and then saves about $0.056 per turn. With fewer than about 12 turns of work left, continuing the current session is CHEAPER. That is why `hooks/session-size-monitor.js` only suggests switching once the task is done, and why it does not show token counts to the model.

Default thresholds derived from this: warn at 45 human messages or 150K context tokens; critical at 70 messages or 180K tokens. All overridable, see the README.

## Transcript scan: before and after the offset cache (2026-12-02)

`hooks/session-size-monitor.js` and the model badge in `statusline/statusline.js` used to re-read the whole transcript on every run. They now keep an offset cache and read only the appended bytes (a partial last line waits for its newline; a shrunk or replaced file is rescanned).

Measured on 2026-12-02 on Windows with Node 24.18, on a 37.05 MB transcript (the largest on the author's machine). Wall time of one whole `node` process, including about 49 ms of Node startup, median of 10 runs after the first:

| Script | Before (full scan every run) | After, first run (cold cache) | After, later runs |
|---|---|---|---|
| `session-size-monitor.js` | 261 ms | 200 ms | 57 ms |
| `statusline.js` (model badge) | 222 ms | 167 ms | 61 ms |

The earlier note, "78 ms on an 18 MB transcript", was a different transcript and machine, so it is not comparable.
