#!/usr/bin/env node
// Renders the REAL statusline/statusline.js output (sample data, temp config dir, no network) into docs/statusline.svg.
//   node tools/statusline-svg.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const FG = '#e6edf3';
const COLORS = { 32: '#3fb950', 33: '#d29922', 31: '#f85149', 90: '#8b949e', 35: '#bc8cff' };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-svg-'));
let out;
try {
  const now = Date.now();
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, ['claude-fable-5-2', 'claude-opus-5-5', 'claude-haiku-5-5']
    .map((model) => JSON.stringify({ type: 'assistant', message: { model } })).join('\n') + '\n');
  // Fresh cache with an empty key (no credentials in the temp dir): the statusline uses it and makes no network call.
  fs.mkdirSync(path.join(tmp, 'session-data', 'state'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'session-data', 'state', 'claude-usage-api.json'),
    JSON.stringify({ key: '', at: now, okAt: now, limits: [{ name: 'Fa', percent: 78 }] }));
  const resets = (ms) => Math.floor((now + ms) / 1000);
  const input = {
    model: { display_name: 'Fable 5.2' }, effort: { level: 'medium' },
    context_window: { used_percentage: 41, context_window_size: 1e6, current_usage: { cache_read_input_tokens: 412000 } },
    cost: { total_cost_usd: 12.345 }, prompt_cache: { hit_ratio: 0.985 }, transcript_path: transcript,
    rate_limits: {
      five_hour: { used_percentage: 62, resets_at: resets((2 * 60 + 14) * 60000 + 30000) },
      seven_day: { used_percentage: 35, resets_at: resets(((4 * 24 + 6) * 60 + 0.5) * 60000) },
    },
  };
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'statusline', 'statusline.js')],
    { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: tmp } });
  if (r.status !== 0) throw new Error(r.stderr);
  out = r.stdout.replace(/\n$/, '');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

const lines = out.split('\n');
if (lines.length !== 3) throw new Error(`expected 3 lines, got ${lines.length}:\n${out}`);

const SIZE = 14, CW = SIZE * 0.6, LH = 22, PAD = 16;
const cols = Math.max(...lines.map((l) => [...l.replace(/\x1b\[[\d;]*m/g, '')].length));
const width = Math.ceil(cols * CW + PAD * 2), height = LH * 3 + PAD * 2 - 6;
const text = lines.map((line, i) => {
  let fill = FG;
  const spans = line.split(/\x1b\[([\d;]*)m/).map((part, j) => {
    if (j % 2) { fill = part === '0' || part === '' ? FG : COLORS[part] ?? FG; return ''; }
    return part ? `<tspan fill="${fill}">${esc(part)}</tspan>` : '';
  }).join('');
  return `<text x="${PAD}" y="${PAD + 14 + i * LH}" xml:space="preserve">${spans}</text>`;
}).join('\n  ');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${SIZE}">
  <title>claude-starter statusline, sample data</title>
  <rect width="${width}" height="${height}" rx="8" fill="#0d1117"/>
  ${text}
</svg>
`;
const file = path.join(__dirname, '..', 'docs', 'statusline.svg');
fs.writeFileSync(file, svg);
console.log(`wrote ${file}`);
