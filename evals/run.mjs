#!/usr/bin/env node
/**
 * evals/run.mjs - compare versions (git refs) of the skill on the same prompts, with the same model.
 *
 * Each trial copies the skill from a git ref into a new, empty project folder, runs `claude -p` there with user
 * settings, auto memory, account-synced plugins and MCP servers switched off, and records cost, turns, time and
 * tokens from Claude Code's JSON output plus the video it produced (ffprobe and a 5-frame contact sheet).
 *
 * Usage
 *   node evals/run.mjs --ref v0.4.0 --ref my-branch --model claude-opus-5-5 [options]
 *   node evals/run.mjs --score evals/results/<run>        merge filled-in blind scores into per-ref averages
 *
 * Options
 *   --ref <git-ref>          version of the skill to test (repeat for each; the first is the baseline)
 *   --model <id>             model for every trial (required; use a full ID such as claude-opus-5-5, not an alias)
 *   --reps 2                 runs per prompt and ref
 *   --prompts id1,id2        prompt ids from evals/prompts.json (default: all)
 *   --dry-run                print the plan, the trial count and a rough cost estimate; runs nothing
 *   --blind                  also copy the videos and sheets under random names to blind/ with key.json and scores.md
 *   --timeout 20             minutes per trial before it is stopped and counted as failed
 *   --max-budget-usd 10      passed to claude: stop a trial that spends more than this (USD)
 *   --effort <level>         passed to claude --effort (default: the model's own default)
 *   --out <dir>              results folder (default evals/results/<YYYY-MM-DD_HHMM>)
 *   --claude <path>          claude executable (default: found on PATH); a .js/.mjs file is run with node
 *   --keep                   keep each trial's project folder (default: deleted after the video is copied)
 *   --score <dir>            read <dir>/blind/scores.md and key.json and print per-ref averages
 *   --help                   this text
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..');
export const SKILL_NAME = 'cinematic-3d-video';
export const SMALL_SAMPLE_WARNING = 'Small sample (fewer than 3 runs per prompt and ref): differences between refs may be noise.';

// Tools a trial may use without asking. Everything else is denied (--permission-mode dontAsk) instead of waiting
// for an answer that never comes in -p mode. The web is off: the skill works offline, and fetches add noise.
export const ALLOWED_TOOLS = ['Bash', 'PowerShell', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'Monitor', 'TodoWrite'];
export const DISALLOWED_TOOLS = ['WebSearch', 'WebFetch'];
// Settings passed with --settings: no account-synced (claude.ai) plugins, no auto memory.
export const ISOLATION_SETTINGS = { syncClaudeAiPlugins: false, autoMemoryEnabled: false };

// List prices in USD per million tokens (cached 2026-11). Only used for the --dry-run estimate; the report uses the
// cost Claude Code itself reports. Claude Code writes its prompt cache with a 1 hour lifetime, billed at 2x input.
export const PRICES = {
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
// A guess at one trial (brief, starter copy, --check, stills, sheet review, render, ffprobe) until a measured run exists.
export const TRIAL_PROFILE = { input: 2_000, output: 30_000, cacheWrite: 150_000, cacheRead: 2_500_000 };

const FLAGS = {
  ref: 'list', model: 'value', reps: 'value', prompts: 'value', 'dry-run': 'bool', blind: 'bool', timeout: 'value',
  'max-budget-usd': 'value', effort: 'value', out: 'value', claude: 'value', keep: 'bool', score: 'value', help: 'bool',
};

// ---------------------------------------------------------------- arguments
export function parseArgs(argv) {
  const raw = { ref: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument "${a}" (options start with --; run --help)`);
    const eq = a.indexOf('=');
    const name = a.slice(2, eq === -1 ? undefined : eq);
    const kind = FLAGS[name];
    if (!kind) throw new Error(`Unknown option --${name}. Run --help for options.`);
    let value = true;
    if (kind !== 'bool') {
      value = eq !== -1 ? a.slice(eq + 1) : argv[++i];
      if (value === undefined || value === '' || (eq === -1 && value.startsWith('--'))) throw new Error(`--${name} needs a value`);
    }
    if (kind === 'list') raw[name].push(value); else raw[name] = value;
  }
  if (raw.help || raw.score) return { help: !!raw.help, score: raw.score === undefined ? null : raw.score };

  // Every numeric option is positive; --reps is also a whole number.
  const num = (name, fallback, integer = false) => {
    if (raw[name] === undefined) return fallback;
    const n = Number(raw[name]);
    if (!Number.isFinite(n) || n <= 0 || (integer && !Number.isInteger(n))) {
      throw new Error(`--${name} must be a ${integer ? 'whole number of at least 1' : 'number greater than 0'} (got "${raw[name]}")`);
    }
    return n;
  };
  if (!raw.ref.length) throw new Error('give at least one --ref <git-ref> (repeat it to compare versions)');
  if (!raw.model) throw new Error('--model is required: every trial must use the same model for a fair comparison');
  return {
    help: false,
    score: null,
    refs: raw.ref,
    model: raw.model,
    reps: num('reps', 2, true),
    prompts: raw.prompts ? raw.prompts.split(',').map((s) => s.trim()).filter(Boolean) : null,
    dryRun: !!raw['dry-run'],
    blind: !!raw.blind,
    timeoutMin: num('timeout', 20),
    maxBudgetUsd: num('max-budget-usd', 10),
    effort: raw.effort || null,
    out: raw.out || null,
    claude: raw.claude || null,
    keep: !!raw.keep,
  };
}

export function loadPrompts(file = path.join(here, 'prompts.json')) {
  const { prompts } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const ids = new Set();
  for (const p of prompts) {
    if (!p.id || !p.prompt) throw new Error(`${file}: every prompt needs an id and a prompt`);
    if (ids.has(p.id)) throw new Error(`${file}: duplicate prompt id ${p.id}`);
    ids.add(p.id);
  }
  return prompts;
}

export function selectPrompts(all, ids) {
  if (!ids) return all;
  return ids.map((id) => {
    const p = all.find((x) => x.id === id);
    if (!p) throw new Error(`unknown prompt id "${id}" (known: ${all.map((x) => x.id).join(', ')})`);
    return p;
  });
}

// ---------------------------------------------------------------- plan and estimate
const slug = (s) => s.replace(/[^\w.-]+/g, '_');

/** Trials in run order. Refs alternate order each rep, so neither always runs first (warm disk cache, time of day). */
export function planTrials(refs, prompts, reps) {
  const trials = [];
  for (let rep = 1; rep <= reps; rep++) {
    const order = rep % 2 ? refs : [...refs].reverse();
    for (const p of prompts) {
      for (const ref of order) {
        trials.push({ id: `${String(trials.length + 1).padStart(3, '0')}-${p.id}-${slug(ref.name)}-rep${rep}`, ref: ref.name, sha: ref.sha, prompt: p.id, rep });
      }
    }
  }
  return trials;
}

export function profileCost(model, profile = TRIAL_PROFILE) {
  const p = PRICES[model];
  if (!p) return null;
  return (profile.input * p.input + profile.output * p.output + profile.cacheWrite * p.input * 2 + profile.cacheRead * p.cacheRead) / 1e6;
}

/** Mean cost per trial for this model from earlier results.json files, if there are any. */
export function measuredCost(model, resultsDir = path.join(here, 'results')) {
  if (!fs.existsSync(resultsDir)) return null;
  const costs = [];
  for (const d of fs.readdirSync(resultsDir)) {
    const f = path.join(resultsDir, d, 'results.json');
    if (!fs.existsSync(f)) continue;
    try {
      const r = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (r.model !== model) continue;
      for (const t of r.trials) if (Number.isFinite(t.costUsd)) costs.push(t.costUsd);
    } catch { /* ignore a broken file */ }
  }
  return costs.length ? { perTrial: costs.reduce((a, b) => a + b, 0) / costs.length, n: costs.length } : null;
}

export function estimate(model, nTrials, resultsDir) {
  const measured = measuredCost(model, resultsDir);
  if (measured) return { perTrial: measured.perTrial, low: measured.perTrial * nTrials * 0.6, high: measured.perTrial * nTrials * 1.6, basis: `mean of ${measured.n} earlier trial(s) with this model` };
  const per = profileCost(model);
  if (per === null) return null;
  return { perTrial: per, low: per * nTrials * 0.5, high: per * nTrials * 2, basis: 'list prices and a guessed trial profile (no earlier run with this model)' };
}

export function claudeArgs({ prompt, model, settingsFile, maxBudgetUsd, effort }) {
  return [
    '-p', prompt, '--model', model,
    '--output-format', 'stream-json', '--verbose', // stream-json: the init line shows which skills, plugins and MCP servers loaded
    '--setting-sources', 'project,local', '--settings', settingsFile, '--strict-mcp-config', '--no-session-persistence',
    '--permission-mode', 'dontAsk', '--allowedTools', ALLOWED_TOOLS.join(','), '--disallowedTools', DISALLOWED_TOOLS.join(','),
    '--max-budget-usd', String(maxBudgetUsd),
    ...(effort ? ['--effort', effort] : []),
  ];
}

const money = (x) => `$${x.toFixed(x < 1 ? 3 : 2)}`;

export function formatPlan(opts, refs, prompts, trials, est, claude) {
  const lines = [
    'Eval plan (dry run: nothing is executed)',
    `  model    ${opts.model}${/^(opus|sonnet|haiku|fable)$/i.test(opts.model) ? '  (an alias: pin a full model ID so later runs compare the same model)' : ''}`,
    `  refs     ${refs.map((r, i) => `${r.name} (${r.sha.slice(0, 7)})${i === 0 ? ' = baseline' : ''}`).join(', ')}`,
    `  prompts  ${prompts.map((p) => p.id).join(', ')}`,
    `  reps     ${opts.reps}`,
    `  trials   ${trials.length} (${refs.length} ref x ${prompts.length} prompt x ${opts.reps} rep), one at a time, up to ${opts.timeoutMin} min each`,
    est
      ? `  cost     about ${money(est.low)}-${money(est.high)} in total (~${money(est.perTrial)} per trial; ${est.basis})`
      : `  cost     unknown: no list price for ${opts.model} in evals/run.mjs`,
    `  budget   each trial stops at ${money(opts.maxBudgetUsd)} (--max-budget-usd)`,
    `  claude   ${claude ? [claude.cmd, ...claude.pre].join(' ') : 'NOT FOUND on PATH (pass --claude <path>)'}`,
    '  isolation: new empty project folder per trial; skill copied to .claude/skills/' + SKILL_NAME,
    '             CLAUDE_CODE_DISABLE_AUTO_MEMORY=1, --setting-sources project,local, --settings ' + JSON.stringify(ISOLATION_SETTINGS),
    '             --strict-mcp-config, --no-session-persistence, --permission-mode dontAsk',
  ];
  if (opts.reps < 3) lines.push(`  note     ${SMALL_SAMPLE_WARNING}`);
  lines.push('', 'Run order:', ...trials.map((t) => `  ${t.id}`));
  return lines.join('\n');
}

// ---------------------------------------------------------------- claude output
/** Reads `--output-format json` (one object) or `stream-json` (one object per line) from claude -p. */
export function parseClaudeOutput(text) {
  let messages;
  const trimmed = text.trim();
  try {
    const one = JSON.parse(trimmed);
    messages = Array.isArray(one) ? one : [one];
  } catch {
    messages = trimmed.split(/\r?\n/).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
  const init = messages.find((m) => m.type === 'system' && m.subtype === 'init') || null;
  const result = [...messages].reverse().find((m) => m.type === 'result') || null;
  const toolCalls = {};
  let imageReads = 0, skillInvoked = false;
  for (const m of messages) {
    if (m.type !== 'assistant' || !Array.isArray(m.message?.content)) continue;
    for (const b of m.message.content) {
      if (b.type !== 'tool_use') continue;
      toolCalls[b.name] = (toolCalls[b.name] || 0) + 1;
      const input = b.input || {};
      if (b.name === 'Read' && /\.(png|jpe?g|webp|gif)$/i.test(input.file_path || '')) imageReads++;
      if (b.name === 'Skill' && String(input.skill || input.command || input.name || '').includes(SKILL_NAME)) skillInvoked = true;
      if (b.name === 'Read' && /[\\/]SKILL\.md$/i.test(input.file_path || '') && String(input.file_path).includes(SKILL_NAME)) skillInvoked = true;
    }
  }
  let tokens = null;
  if (result?.modelUsage && Object.keys(result.modelUsage).length) {
    tokens = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
    for (const u of Object.values(result.modelUsage)) {
      tokens.input += u.inputTokens || 0; tokens.output += u.outputTokens || 0;
      tokens.cacheWrite += u.cacheCreationInputTokens || 0; tokens.cacheRead += u.cacheReadInputTokens || 0;
    }
  } else if (result?.usage) {
    const u = result.usage;
    tokens = { input: u.input_tokens || 0, output: u.output_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, cacheRead: u.cache_read_input_tokens || 0 };
  }
  return {
    hasResult: !!result,
    ok: !!result && !result.is_error && result.subtype === 'success',
    subtype: result?.subtype ?? null,
    costUsd: Number.isFinite(result?.total_cost_usd) ? result.total_cost_usd : null,
    turns: result?.num_turns ?? null,
    durationMs: result?.duration_ms ?? null,
    tokens,
    models: result?.modelUsage ? Object.keys(result.modelUsage) : [],
    permissionDenials: Array.isArray(result?.permission_denials) ? result.permission_denials.length : 0,
    subagents: result?.subagent_stats?.spawned ?? 0,
    toolCalls,
    imageReads,
    skillInvoked,
    skillLoaded: init ? (init.skills || []).includes(SKILL_NAME) : null,
    extraPlugins: init ? (init.plugins || []).filter((p) => p.path !== 'builtin').map((p) => p.name) : [],
    mcpServers: init ? (init.mcp_servers || []).map((s) => s.name) : [],
  };
}

// ---------------------------------------------------------------- report
const stats = (xs) => {
  const v = xs.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  return { mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v), n: v.length };
};
export const METRICS = [
  ['Cost (USD)', (t) => t.costUsd, (x) => x.toFixed(3)],
  ['Duration (s)', (t) => (t.wallMs == null ? null : t.wallMs / 1000), (x) => x.toFixed(0)],
  ['Turns', (t) => t.turns, (x) => x.toFixed(1)],
  ['Input tokens', (t) => t.tokens?.input, (x) => Math.round(x).toLocaleString('en-US')],
  ['Output tokens', (t) => t.tokens?.output, (x) => Math.round(x).toLocaleString('en-US')],
  ['Cache write tokens', (t) => t.tokens?.cacheWrite, (x) => Math.round(x).toLocaleString('en-US')],
  ['Cache read tokens', (t) => t.tokens?.cacheRead, (x) => Math.round(x).toLocaleString('en-US')],
  ['Images read', (t) => t.imageReads, (x) => x.toFixed(1)],
];

export function summarize(run) {
  const refs = run.refs.map((r) => r.name);
  const byRef = Object.fromEntries(refs.map((name) => {
    const ts = run.trials.filter((t) => t.ref === name);
    return [name, {
      n: ts.length,
      success: ts.filter((t) => t.status === 'ok').length,
      metrics: Object.fromEntries(METRICS.map(([label, get]) => [label, stats(ts.map(get))])),
    }];
  }));
  const counts = {};
  for (const t of run.trials) { const k = `${t.ref}\0${t.prompt}`; counts[k] = (counts[k] || 0) + 1; }
  const smallSample = Object.values(counts).some((c) => c < 3);
  return { refs, byRef, smallSample };
}

const pct = (a, b) => (a && b && a.mean !== 0 ? `${b.mean >= a.mean ? '+' : ''}${(((b.mean - a.mean) / a.mean) * 100).toFixed(1)}%` : '');

export function renderReport(run) {
  const s = summarize(run);
  const [base, ...others] = s.refs;
  const out = [`# Eval report ${run.id}`, ''];
  if (s.smallSample) out.push(`> **Warning:** ${SMALL_SAMPLE_WARNING}`, '');
  out.push(
    `Model: \`${run.model}\` · reps: ${run.reps} · prompts: ${run.prompts.join(', ')} · trials: ${run.trials.length}`,
    '',
    `Refs: ${run.refs.map((r, i) => `\`${r.name}\` (${r.sha.slice(0, 7)})${i === 0 ? ' = baseline' : ''}`).join(', ')}`,
    '',
    '## Summary',
    '',
    'Mean [min-max] over all trials of a ref, failed ones included (they cost money too). A trial succeeds when Claude',
    'finished without an error and left a playable video in the project folder.',
    '',
    `| Metric | ${s.refs.map((r) => `\`${r}\``).join(' | ')} |${others.map((r) => ` Δ \`${r}\` vs \`${base}\` |`).join('')}`,
    `|---|${s.refs.map(() => '---|').join('')}${others.map(() => '---|').join('')}`,
  );
  const rate = (r) => (s.byRef[r].n ? s.byRef[r].success / s.byRef[r].n : 0);
  out.push(`| Success | ${s.refs.map((r) => `${s.byRef[r].success}/${s.byRef[r].n} (${Math.round(rate(r) * 100)}%)`).join(' | ')} |`
    + others.map((r) => ` ${((rate(r) - rate(base)) * 100 >= 0 ? '+' : '')}${Math.round((rate(r) - rate(base)) * 100)} pp |`).join(''));
  for (const [label, , fmt] of METRICS) {
    const cell = (r) => { const m = s.byRef[r].metrics[label]; return m ? `${fmt(m.mean)} [${fmt(m.min)}-${fmt(m.max)}]` : 'n/a'; };
    out.push(`| ${label} | ${s.refs.map(cell).join(' | ')} |${others.map((r) => ` ${pct(s.byRef[base].metrics[label], s.byRef[r].metrics[label])} |`).join('')}`);
  }

  out.push('', '## Cost by prompt (mean USD)', '', `| Prompt | ${s.refs.map((r) => `\`${r}\``).join(' | ')} |${others.map((r) => ` Δ \`${r}\` |`).join('')}`,
    `|---|${s.refs.map(() => '---|').join('')}${others.map(() => '---|').join('')}`);
  for (const p of run.prompts) {
    const st = (r) => stats(run.trials.filter((t) => t.ref === r && t.prompt === p).map((t) => t.costUsd));
    out.push(`| ${p} | ${s.refs.map((r) => (st(r) ? st(r).mean.toFixed(3) : 'n/a')).join(' | ')} |${others.map((r) => ` ${pct(st(base), st(r))} |`).join('')}`);
  }

  out.push('', '## Trials', '', '| Trial | Status | Cost | Turns | Duration (s) | Video |', '|---|---|---|---|---|---|');
  for (const t of run.trials) {
    const v = t.video ? `${t.video.width}x${t.video.height}, ${t.video.duration.toFixed(1)} s, ${+t.video.fps.toFixed(2)} fps` : '';
    out.push(`| ${t.id} | ${t.status}${t.error ? `: ${t.error.replace(/\|/g, '/').slice(0, 120)}` : ''} | ${t.costUsd == null ? 'n/a' : t.costUsd.toFixed(3)} | ${t.turns ?? 'n/a'} | ${t.wallMs == null ? 'n/a' : (t.wallMs / 1000).toFixed(0)} | ${v} |`);
  }

  const loaded = run.trials.filter((t) => t.skillLoaded === true).length, known = run.trials.filter((t) => t.skillLoaded !== null && t.skillLoaded !== undefined).length;
  const invoked = run.trials.filter((t) => t.skillInvoked).length;
  const plugins = [...new Set(run.trials.flatMap((t) => t.extraPlugins || []))];
  const mcp = [...new Set(run.trials.flatMap((t) => t.mcpServers || []))];
  const denials = run.trials.reduce((a, t) => a + (t.permissionDenials || 0), 0);
  const noCost = run.trials.filter((t) => t.costUsd == null).length;
  out.push('', '## Isolation and caveats', '',
    `- The skill was listed as loaded in ${loaded}/${known} trials and used (Skill tool or SKILL.md read) in ${invoked}/${run.trials.length}.`,
    `- Plugins other than Claude Code's built-in ones: ${plugins.length ? plugins.join(', ') : 'none'}. MCP servers: ${mcp.length ? mcp.join(', ') : 'none'}.`,
    `- Tool calls denied by the permission settings: ${denials}.${denials ? ' A denied call can change what a trial does; see transcript.jsonl.' : ''}`,
    '- Cost is Claude Code\'s own estimate at list prices (`total_cost_usd`), not an invoice. Cache writes cost much more',
    '  than cache reads, so compare dollars rather than total tokens.',
    noCost ? `- ${noCost} trial(s) have no cost because they ended without a result (timeout or crash); they are left out of the means.` : '',
  );
  return out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trimEnd() + '\n';
}

// ---------------------------------------------------------------- blind review
export function writeBlind(runDir, trials, rand = crypto.randomBytes) {
  const dir = path.join(runDir, 'blind');
  fs.mkdirSync(dir, { recursive: true });
  const withVideo = trials.filter((t) => t.videoFile);
  // Shuffle (Fisher-Yates) so the order in scores.md says nothing about the ref.
  const order = [...withVideo];
  for (let i = order.length - 1; i > 0; i--) { const j = rand(4).readUInt32BE(0) % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  order.sort((a, b) => a.prompt.localeCompare(b.prompt)); // stable: shuffled within each prompt
  const key = {};
  const rows = [];
  const used = new Set();
  for (const t of order) {
    let name;
    do name = `v-${rand(3).toString('hex')}`; while (used.has(name));
    used.add(name);
    fs.copyFileSync(path.join(runDir, t.videoFile), path.join(dir, name + path.extname(t.videoFile)));
    if (t.sheetFile) fs.copyFileSync(path.join(runDir, t.sheetFile), path.join(dir, `${name}.sheet.png`));
    key[name] = { trial: t.id, ref: t.ref, sha: t.sha, prompt: t.prompt, rep: t.rep };
    rows.push(`| ${name} | ${t.prompt} |  |  |  |  |`);
  }
  fs.writeFileSync(path.join(dir, 'key.json'), JSON.stringify(key, null, 2) + '\n');
  const prompts = loadPrompts();
  const briefs = [...new Set(order.map((t) => t.prompt))].map((id) => `- **${id}**: ${prompts.find((p) => p.id === id)?.prompt ?? ''}`);
  fs.writeFileSync(path.join(dir, 'scores.md'), [
    '# Blind scores', '',
    'Watch each video (or look at its `.sheet.png`) and fill in the table. Do not open `key.json` until you are done.',
    'Scores are whole numbers from 1 (bad) to 5 (excellent); "Client" is yes or no: would you show it to a client as is?',
    'Then run `node evals/run.mjs --score <this run\'s folder>` for the averages per ref.', '',
    '## Briefs', '', ...briefs, '',
    '## Scores', '',
    '| Video | Prompt | Visual quality (1-5) | Fits the brief (1-5) | Client (yes/no) | Notes |',
    '|---|---|---|---|---|---|',
    ...rows, '',
  ].join('\n'));
  return { dir, count: order.length };
}

export function scoreBlind(runDir) {
  const dir = path.join(runDir, 'blind');
  const key = JSON.parse(fs.readFileSync(path.join(dir, 'key.json'), 'utf8'));
  const md = fs.readFileSync(path.join(dir, 'scores.md'), 'utf8');
  const per = {};
  let filled = 0, missing = 0;
  for (const line of md.split(/\r?\n/)) {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 5 || !key[cells[0]]) continue;
    const [name, , q, b, c] = cells;
    const quality = Number(q), brief = Number(b), client = /^y/i.test(c) ? 1 : /^n/i.test(c) ? 0 : NaN;
    if (![quality, brief].every((x) => Number.isInteger(x) && x >= 1 && x <= 5) || Number.isNaN(client)) { missing++; continue; }
    filled++;
    const r = (per[key[name].ref] ||= { quality: [], brief: [], client: [] });
    r.quality.push(quality); r.brief.push(brief); r.client.push(client);
  }
  const lines = ['| Ref | Videos | Visual quality | Fits the brief | Client yes |', '|---|---|---|---|---|'];
  for (const [ref, r] of Object.entries(per)) {
    const m = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
    lines.push(`| \`${ref}\` | ${r.quality.length} | ${m(r.quality).toFixed(2)} | ${m(r.brief).toFixed(2)} | ${Math.round(m(r.client) * 100)}% |`);
  }
  if (missing) lines.push('', `${missing} row(s) were not filled in completely and are left out.`);
  return { per, filled, missing, table: lines.join('\n') };
}

// ---------------------------------------------------------------- git, tar, files
function git(args, opts = {}) {
  const r = spawnSync('git', args, { cwd: repoRoot, maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${String(r.stderr).trim()}`);
  return r.stdout;
}

export function resolveRef(ref) {
  try { return String(git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])).trim(); } catch { throw new Error(`git ref not found: ${ref}`); }
}

/** Extracts a tar archive (as written by `git archive`) into dir; no tar binary needed. */
export function untar(buf, dir) {
  let off = 0, longName = null;
  const str = (a, b) => buf.toString('utf8', a, b).replace(/\0.*$/s, '');
  while (off + 512 <= buf.length) {
    if (buf[off] === 0) break; // end of archive
    const size = parseInt(str(off + 124, off + 136).trim() || '0', 8);
    const type = String.fromCharCode(buf[off + 156] || 48);
    let name = str(off, off + 100);
    const prefix = str(off + 345, off + 500);
    if (prefix) name = `${prefix}/${name}`;
    const body = buf.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') { // pax header for the next entry: may carry a long path
      const m = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8'));
      longName = m ? m[1] : null;
      continue;
    }
    if (type === 'g') continue; // global pax header (git archive writes the commit id here)
    if (longName) { name = longName; longName = null; }
    const target = path.resolve(dir, name);
    if (target !== path.resolve(dir) && !target.startsWith(path.resolve(dir) + path.sep)) throw new Error(`unsafe path in archive: ${name}`);
    if (type === '5') fs.mkdirSync(target, { recursive: true });
    else if (type === '0' || type === '\0' || type === '7') { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body); }
    // symlinks and other entry types are skipped: the skill has none
  }
}

export function extractRef(sha, dir) {
  fs.mkdirSync(dir, { recursive: true });
  // Without the README's preview images (several MB), which the skill never uses.
  untar(git(['archive', '--format=tar', sha, '--', '.', ':(exclude,glob)examples/*/preview.webp', ':(exclude,glob)docs/*.webp', ':(exclude)templates/blender/preview.gif']), dir);
  // Only what a user would install: no repository tooling.
  for (const d of ['evals', '.github']) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
  if (!fs.existsSync(path.join(dir, 'SKILL.md'))) throw new Error(`${sha.slice(0, 7)} has no SKILL.md at the top level`);
}

/** The claude executable: an explicit path, or claude(.exe) on PATH; the npm .cmd shim on Windows is read for its .exe. */
export function resolveClaude(explicit, env = process.env) {
  if (explicit) return /\.(m?js|cjs)$/i.test(explicit) ? { cmd: process.execPath, pre: [path.resolve(explicit)] } : { cmd: explicit, pre: [] };
  for (const dir of (env.PATH || env.Path || '').split(path.delimiter)) {
    if (!dir) continue;
    if (process.platform === 'win32') {
      const exe = path.join(dir, 'claude.exe');
      if (fs.existsSync(exe)) return { cmd: exe, pre: [] };
      const shim = path.join(dir, 'claude.cmd');
      if (fs.existsSync(shim)) {
        const m = /"%dp0%\\([^"]+?\.exe)"/i.exec(fs.readFileSync(shim, 'utf8'));
        if (m && fs.existsSync(path.join(dir, m[1]))) return { cmd: path.join(dir, m[1]), pre: [] };
      }
    } else if (fs.existsSync(path.join(dir, 'claude'))) return { cmd: path.join(dir, 'claude'), pre: [] };
  }
  return null;
}

/** Writes a fixture file a prompt refers to. "beat": 8 s at 120 bpm, a decaying 55 Hz kick on the beat and a noise hat
 *  between beats (generated, so nothing copyrighted is in the repository). */
export function makeFixture(kind, file, seconds = 8) {
  if (kind !== 'beat') throw new Error(`unknown fixture kind "${kind}"`);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', `sine=frequency=55:sample_rate=44100:duration=${seconds}`,
    '-f', 'lavfi', '-i', `anoisesrc=color=white:sample_rate=44100:amplitude=0.5:duration=${seconds}`,
    '-filter_complex', "[0]volume='exp(-10*mod(t,0.5))':eval=frame[k];[1]highpass=f=5000,volume='0.7*exp(-40*mod(t+0.25,0.5))':eval=frame[h];[k][h]amix=inputs=2:normalize=0[a]",
    '-map', '[a]', '-ac', '2', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`could not generate ${file}: ${r.stderr || r.error}`);
}

/** Video files a trial left in its project folder, newest first. */
export function findVideos(dir) {
  const found = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!['.claude', 'node_modules', '.git'].includes(e.name) && !e.name.endsWith('.work')) walk(p); }
      else if (/\.(mp4|webm|mov)$/i.test(e.name)) found.push({ file: p, mtime: fs.statSync(p).mtimeMs });
    }
  };
  walk(dir);
  return found.sort((a, b) => b.mtime - a.mtime).map((f) => f.file);
}

export function probeVideo(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout);
  const s = j.streams?.[0];
  const duration = Number(j.format?.duration);
  if (!s || !Number.isFinite(duration)) return null;
  const [a, b] = String(s.r_frame_rate).split('/').map(Number);
  return { width: s.width, height: s.height, fps: b ? a / b : a, duration };
}

/** 5 frames spread over the video in a 3x2 grid, like render.mjs --sheet. */
export function contactSheet(video, info, out, n = 5) {
  const cellW = Math.min(info.width, info.width >= info.height ? 480 : 270) & ~1;
  const cellH = Math.round((cellW * info.height) / info.width / 2) * 2;
  const cols = 3;
  const args = ['-v', 'error', '-y'];
  const times = Array.from({ length: n }, (_, i) => (info.duration * (i + 0.5)) / n);
  for (const t of times) args.push('-ss', t.toFixed(3), '-i', video);
  const layout = times.map((_, i) => `${(i % cols) * cellW}_${Math.floor(i / cols) * cellH}`).join('|');
  args.push('-filter_complex', times.map((_, i) => `[${i}:v]scale=${cellW}:${cellH},setsar=1[v${i}]`).join(';') + ';'
    + times.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${n}:layout=${layout}:fill=black[o]`, '-map', '[o]', '-frames:v', '1', out);
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  return r.status === 0;
}

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    // taskkill stops the whole tree. When it cannot run or fails (not found, blocked), stop at least the child itself.
    const r = spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    if (r.status !== 0) { try { child.kill('SIGKILL'); } catch { /* gone */ } }
  } else { try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } } }
}

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

// ---------------------------------------------------------------- one trial
async function runTrial(trial, { promptDef, refDir, runDir, opts, claude, settingsFile }) {
  const trialDir = path.join(runDir, 'trials', trial.id);
  fs.mkdirSync(trialDir, { recursive: true });
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-eval-'));
  const rec = { ...trial, status: 'error', error: null, wallMs: null };
  try {
    fs.cpSync(refDir, path.join(project, '.claude', 'skills', SKILL_NAME), { recursive: true });
    for (const [name, kind] of Object.entries(promptDef.files || {})) makeFixture(kind, path.join(project, name));

    const args = [...claude.pre, ...claudeArgs({ prompt: promptDef.prompt, model: opts.model, settingsFile, maxBudgetUsd: opts.maxBudgetUsd, effort: opts.effort })];
    const transcript = path.join(trialDir, 'transcript.jsonl');
    const out = fs.openSync(transcript, 'w'), err = fs.openSync(path.join(trialDir, 'stderr.txt'), 'w');
    const started = Date.now();
    const child = spawn(claude.cmd, args, {
      cwd: project, stdio: ['ignore', out, err], detached: process.platform !== 'win32', windowsHide: true,
      env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
    });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, opts.timeoutMin * 60_000);
    const code = await new Promise((resolve) => { child.on('error', (e) => resolve(e)); child.on('close', resolve); });
    clearTimeout(timer);
    fs.closeSync(out); fs.closeSync(err);
    rec.wallMs = Date.now() - started;
    if (code instanceof Error) throw new Error(`could not start claude: ${code.message}`);

    Object.assign(rec, parseClaudeOutput(fs.readFileSync(transcript, 'utf8')));
    const videos = findVideos(project);
    rec.videos = videos.map((v) => path.relative(project, v).split(path.sep).join('/'));
    if (videos.length) {
      const info = probeVideo(videos[0]);
      if (info) {
        rec.video = info;
        rec.videoFile = path.relative(runDir, path.join(trialDir, 'video' + path.extname(videos[0]))).split(path.sep).join('/');
        fs.copyFileSync(videos[0], path.join(runDir, rec.videoFile));
        const sheet = path.join(trialDir, 'sheet.png');
        if (contactSheet(videos[0], info, sheet)) rec.sheetFile = path.relative(runDir, sheet).split(path.sep).join('/');
      }
    }
    if (timedOut) { rec.status = 'timeout'; rec.error = `stopped after ${opts.timeoutMin} min`; }
    else if (!rec.hasResult) rec.error = `claude exited with code ${code} without a result (see stderr.txt)`;
    else if (!rec.ok) rec.error = `claude ended with ${rec.subtype}`;
    else if (!rec.video) { rec.status = 'no-video'; rec.error = videos.length ? 'the video could not be read' : 'no video in the project folder'; }
    else rec.status = 'ok';
  } catch (e) {
    rec.error = e.message;
  } finally {
    if (opts.keep) rec.projectDir = project;
    else fs.rmSync(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  delete rec.hasResult; delete rec.ok;
  return rec;
}

// ---------------------------------------------------------------- main
async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim()); return; }
  if (opts.score) {
    const { table, filled } = scoreBlind(opts.score);
    if (!filled) throw new Error(`no filled-in rows in ${path.join(opts.score, 'blind', 'scores.md')}`);
    fs.writeFileSync(path.join(opts.score, 'blind', 'scores-summary.md'), `# Blind scores per ref\n\n${table}\n`);
    console.log(table);
    return;
  }

  const prompts = selectPrompts(loadPrompts(), opts.prompts);
  const refs = opts.refs.map((name) => ({ name, sha: resolveRef(name) }));
  if (new Set(refs.map((r) => slug(r.name))).size !== refs.length) throw new Error('two --ref values have the same name');
  const trials = planTrials(refs, prompts, opts.reps);
  const claude = resolveClaude(opts.claude);
  const est = estimate(opts.model, trials.length);
  if (opts.dryRun) { console.log(formatPlan(opts, refs, prompts, trials, est, claude)); return; }
  if (!claude) throw new Error('claude not found on PATH; pass --claude <path>');

  const id = stamp();
  const runDir = path.resolve(opts.out || path.join(here, 'results', id));
  fs.mkdirSync(runDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'c3v-eval-refs-'));
  const settingsFile = path.join(work, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify(ISOLATION_SETTINGS));
  const run = { id, model: opts.model, reps: opts.reps, prompts: prompts.map((p) => p.id), refs, startedAt: new Date().toISOString(), trials: [] };
  const save = () => {
    fs.writeFileSync(path.join(runDir, 'results.json'), JSON.stringify(run, null, 2) + '\n');
    fs.writeFileSync(path.join(runDir, 'report.md'), renderReport(run));
  };
  try {
    const refDirs = {};
    for (const r of refs) { refDirs[r.name] = path.join(work, slug(r.name)); extractRef(r.sha, refDirs[r.name]); }
    console.error(`${trials.length} trials, results in ${runDir}${est ? ` (estimated ${money(est.low)}-${money(est.high)})` : ''}`);
    for (const [i, t] of trials.entries()) {
      console.error(`[${i + 1}/${trials.length}] ${t.id} ...`);
      const rec = await runTrial(t, { promptDef: prompts.find((p) => p.id === t.prompt), refDir: refDirs[t.ref], runDir, opts, claude, settingsFile });
      run.trials.push(rec);
      save(); // after every trial, so an interrupted run keeps what it has
      console.error(`    ${rec.status}${rec.error ? ` (${rec.error})` : ''}  ${rec.costUsd == null ? '' : money(rec.costUsd) + '  '}${rec.wallMs == null ? '' : Math.round(rec.wallMs / 1000) + ' s'}`);
    }
    run.finishedAt = new Date().toISOString();
    save();
    if (opts.blind) {
      const b = writeBlind(runDir, run.trials);
      console.error(`blind review: ${b.count} videos in ${b.dir} (fill in scores.md, then --score ${runDir})`);
    }
    console.log(path.join(runDir, 'report.md'));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((e) => { console.error(`Error: ${e.message}`); process.exitCode = 1; });
}
