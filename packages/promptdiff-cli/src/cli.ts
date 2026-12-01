#!/usr/bin/env node
class UsageError extends Error {}

import { PromptStore, coreInfo, diffTexts, createProvider, replayVersion, compareVersions, compareOutputs, explainVersions, UsageError as CoreUsageError } from 'promptdiff-core';
import { readFileSync } from 'node:fs';
import { serveWeb } from './web.js';
import { resolve } from 'node:path';

const rawArgs = process.argv.slice(2);
const args: string[] = [];
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--db') { i++; continue; }
  args.push(rawArgs[i]);
}
const cmd = args[0];

function dbPath(): string {
  const i = rawArgs.indexOf('--db');
  if (i !== -1 && rawArgs[i + 1]) return rawArgs[i + 1];
  return process.env.PROMPT_DIFF_DB || resolve(process.cwd(), '.promptdiff.db');
}

function flag(name: string): string | undefined {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
}

function hasFlag(name: string): boolean {
  return args.includes(name);
}

function readText(opts: { file?: string; text?: string }): string {
  if (opts.text !== undefined) return opts.text;
  if (opts.file) return readFileSync(opts.file, 'utf8');
  if (!process.stdin.isTTY) return readFileSync(0, 'utf8');
  return '';
}

function printJson(v: unknown): void {
  console.log(JSON.stringify(v, null, 2));
}

function usage(): void {
  console.log(`Usage: promptdiff <command> [options]

Commands:
  save <name> [--text <t>|--file <f>] [--tag <t>]...   Save a new prompt version
  list [--prompt <name>]                              List prompts or versions
  load <name> [--version N]                           Load a prompt version
  diff <name> [--from N] [--to N]                     Diff two versions (default: latest two)
  compare <name> [--from N] [--to N]                   Token/cost deltas vs previous version
  compare-outputs <name> [--from N] [--to N] [--threshold T] [--ci]  Output similarity + regressions
  check <name> [--from N] [--to N] [--threshold T] [--json]  CI check: exit 1 on regression
  explain <name> [--from N] [--to N] [--provider ...]        Why: what changed and why it matters
  testcase add <prompt> <name> [--input <i>|--file <f>]  Add a test case
  replay <name> [--version N] [--provider mock|ollama|openai] [--model M] [--base-url U]  Replay a version against test cases
  testcase list <prompt>                              List test cases
  serve [--port N]                                   Start local web UI

Options:
  --db <path>   SQLite database path (default ./.promptdiff.db or PROMPT_DIFF_DB)
  --json        Output JSON
  --help        Show this help`);
}

async function main(): Promise<void> {
  if (cmd === '--version' || cmd === '-v') { console.log(coreInfo().version); return; }
  if (cmd === '--help' || cmd === '-h' || !cmd) { usage(); return; }

  const json = hasFlag('--json');
  const store = new PromptStore(dbPath());
  try {
    if (cmd === 'save') {
      const name = args[1];
      if (!name) throw new UsageError('save requires a prompt name');
      const tags: string[] = [];
      for (let i = 0; i < args.length; i++) if (args[i] === '--tag' && args[i + 1]) tags.push(args[i + 1]);
      const text = readText({ file: flag('--file'), text: flag('--text') });
      if (!text) throw new UsageError('save requires --text, --file, or stdin');
      const v = store.savePrompt(name, text, tags);
      if (json) printJson(v);
      else console.log(`Saved ${name} v${v.version} (${v.id})`);
    } else if (cmd === 'list') {
      const promptName = flag('--prompt');
      if (promptName) {
        const versions = store.listVersions(promptName);
        if (json) printJson(versions);
        else for (const v of versions) console.log(`v${v.version}  ${v.createdAt}  ${v.tags.join(',')}  ${v.id}`);
      } else {
        const prompts = store.listPrompts();
        if (json) printJson(prompts);
        else for (const p of prompts) console.log(`${p.name}  (${p.versionCount} versions)`);
      }
    } else if (cmd === 'load') {
      const name = args[1];
      if (!name) throw new UsageError('load requires a prompt name');
      const v = store.getVersion(name, flag('--version') ? Number(flag('--version')) : undefined);
      if (!v) throw new Error(`Prompt not found: ${name}`);
      if (json) printJson(v);
      else console.log(v.text);
    } else if (cmd === 'diff') {
      const name = args[1];
      if (!name) throw new UsageError('diff requires a prompt name');
      const versions = store.listVersions(name);
      if (versions.length < 2) throw new UsageError('Need at least 2 versions to diff');
      const fromN = flag('--from') ? Number(flag('--from')) : versions[versions.length - 2].version;
      const toN = flag('--to') ? Number(flag('--to')) : versions[versions.length - 1].version;
      const from = store.getVersion(name, fromN);
      const to = store.getVersion(name, toN);
      if (!from || !to) throw new Error('Version not found');
      const r = diffTexts(from.text, to.text, `v${from.version}`, `v${to.version}`);
      if (json) printJson({ prompt: name, from: from.version, to: to.version, added: r.added, removed: r.removed, unchanged: r.unchanged, unified: r.unified, lines: r.lines });
      else {
        console.log(`Diff ${name} v${from.version} -> v${to.version} (+${r.added} -${r.removed})`);
        console.log(r.unified);
      }
    } else if (cmd === 'compare') {
      const name = args[1];
      if (!name) throw new UsageError('compare requires a prompt name');
      const r = compareVersions(store, name, flag('--from') ? Number(flag('--from')) : undefined, flag('--to') ? Number(flag('--to')) : undefined);
      if (json) printJson(r);
      else {
        const d = r.delta;
        console.log(`Compare ${name} v${d.fromVersion} -> v${d.toVersion}`);
        console.log(`  tokens: ${d.from.totalTokens} -> ${d.to.totalTokens} (${d.deltaTotalTokens >= 0 ? '+' : ''}${d.deltaTotalTokens}${d.tokensPct !== null ? `, ${d.tokensPct.toFixed(1)}%` : ''})`);
        console.log(`  cost:   $${d.from.cost.toFixed(6)} -> $${d.to.cost.toFixed(6)} (${d.deltaCost >= 0 ? '+' : ''}$${d.deltaCost.toFixed(6)}${d.costPct !== null ? `, ${d.costPct.toFixed(1)}%` : ''})`);
        console.log(`  latency: ${d.from.latencyMs}ms -> ${d.to.latencyMs}ms (${d.deltaLatencyMs >= 0 ? '+' : ''}${d.deltaLatencyMs}ms)`);
        console.log(`  runs: ${d.from.runs} -> ${d.to.runs}`);
      }
    } else if (cmd === 'compare-outputs') {
      const name = args[1];
      if (!name) throw new UsageError('compare-outputs requires a prompt name');
      const r = await compareOutputs(store, name, {
        fromVersion: flag('--from') ? Number(flag('--from')) : undefined,
        toVersion: flag('--to') ? Number(flag('--to')) : undefined,
        threshold: flag('--threshold') ? Number(flag('--threshold')) : undefined
      });
      if (json) printJson(r);
      else {
        console.log(`Outputs ${name} v${r.fromVersion} -> v${r.toVersion} (avg similarity ${r.avgSimilarity.toFixed(3)}, ${r.method})`);
        if (!r.hasRuns) console.error('Warning: no runs found for either version — nothing was compared');
        for (const c of r.comparisons) {
          console.log(`  ${c.testCaseName}: sim=${c.similarity.toFixed(3)} changed=${c.changed}`);
        }
        if (r.regressions.length) console.log(`  regressions (< ${r.threshold}): ${r.regressions.map(c => c.testCaseName).join(', ')}`);
      }
      if (hasFlag('--ci') && (r.regressions.length > 0 || !r.hasRuns)) process.exitCode = 1;
    } else if (cmd === 'check') {
      const name = args[1];
      if (!name) throw new UsageError('check requires a prompt name');
      const r = await compareOutputs(store, name, {
        fromVersion: flag('--from') ? Number(flag('--from')) : undefined,
        toVersion: flag('--to') ? Number(flag('--to')) : undefined,
        threshold: flag('--threshold') ? Number(flag('--threshold')) : undefined
      });
      const passed = r.regressions.length === 0 && r.hasRuns;
      if (json) printJson({ prompt: r.prompt, fromVersion: r.fromVersion, toVersion: r.toVersion, avgSimilarity: r.avgSimilarity, threshold: r.threshold, regressions: r.regressions.map(c => c.testCaseName), hasRuns: r.hasRuns, passed });
      else {
        console.log(`Check ${name} v${r.fromVersion} -> v${r.toVersion}: avg similarity ${r.avgSimilarity.toFixed(3)}`);
        if (!r.hasRuns) console.error('Warning: no runs found for either version — failing check');
        if (!r.hasRuns) console.log('FAIL: no runs to compare');
        else if (r.regressions.length) console.log(`FAIL: regressions: ${r.regressions.map(c => c.testCaseName).join(', ')}`);
        else console.log('PASS');
      }
      if (!passed) process.exitCode = 1;
    } else if (cmd === 'explain') {
      const name = args[1];
      if (!name) throw new UsageError('explain requires a prompt name');
      const provider = hasFlag('--provider') || process.env.PROMPT_DIFF_PROVIDER
        ? createProvider({ provider: flag('--provider') ?? process.env.PROMPT_DIFF_PROVIDER, baseUrl: flag('--base-url'), model: flag('--model'), apiKey: flag('--api-key') })
        : undefined;
      const r = await explainVersions(store, name, flag('--from') ? Number(flag('--from')) : undefined, flag('--to') ? Number(flag('--to')) : undefined, { provider, model: flag('--model') });
      if (json) printJson(r);
      else {
        console.log(`Why ${name} v${r.fromVersion} -> v${r.toVersion} (${r.method})`);
        console.log(r.heuristic);
        if (r.llm) console.log(`\nLLM-as-judge:\n${r.llm}`);
      }
    } else if (cmd === 'replay') {
      const name = args[1];
      if (!name) throw new UsageError('replay requires a prompt name');
      const provider = createProvider({
        provider: flag('--provider') ?? process.env.PROMPT_DIFF_PROVIDER,
        baseUrl: flag('--base-url'),
        model: flag('--model'),
        apiKey: flag('--api-key')
      });
      const result = await replayVersion(store, name, {
        version: flag('--version') ? Number(flag('--version')) : undefined,
        provider,
        model: flag('--model')
      });
      if (json) printJson(result);
      else {
        const tcName = new Map(store.listTestCases(name).map(t => [t.id, t.name]));
        for (const r of result.runs) console.log(`${tcName.get(r.testCaseId ?? '') ?? r.testCaseId}  ${r.latencyMs}ms  in=${r.tokensIn} out=${r.tokensOut} cost=$${(r.cost ?? 0).toFixed(6)}`);
        for (const e of result.errors) console.error(`error: ${e.testCase}: ${e.error}`);
        console.log(`Replayed v${result.version.version}: ${result.runs.length} run(s), ${result.errors.length} error(s)`);
      }
    } else if (cmd === 'serve') {
      const port = flag('--port') ? Number(flag('--port')) : Number(process.env.PORT ?? 4173);
      const handle = await serveWeb(store, port);
      console.log(`PromptDiff web UI running at http://localhost:${handle.port}`);
      await new Promise(() => {}); // keep alive
    } else if (cmd === 'testcase') {
      const sub = args[1];
      if (sub === 'add') {
        const promptName = args[2]; const name = args[3];
        if (!promptName || !name) throw new UsageError('testcase add requires <prompt> <name>');
        const input = readText({ file: flag('--file'), text: flag('--input') });
        if (!input) throw new UsageError('testcase add requires --input, --file, or stdin');
        const tc = store.addTestCase(promptName, name, input);
        if (json) printJson(tc);
        else console.log(`Saved test case ${name} for ${promptName}`);
      } else if (sub === 'list') {
        const promptName = args[2];
        if (!promptName) throw new UsageError('testcase list requires <prompt>');
        const tcs = store.listTestCases(promptName);
        if (json) printJson(tcs);
        else for (const t of tcs) console.log(`${t.name}  ${t.id}`);
      } else throw new UsageError(`Unknown testcase subcommand: ${sub}`);
    } else {
      console.error(`Unknown command: ${cmd}`);
      usage();
      process.exit(2);
    }
  } finally {
    store.close();
  }
}

try {
  await main();
} catch (err: any) {
  console.error(`Error: ${err.message}`);
  process.exit(err instanceof UsageError || err instanceof CoreUsageError ? 2 : 1);
}
