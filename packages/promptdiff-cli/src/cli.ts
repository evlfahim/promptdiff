#!/usr/bin/env node
import { PromptStore, coreInfo } from 'promptdiff-core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const cmd = args[0];

function dbPath(): string {
  const i = args.indexOf('--db');
  if (i !== -1 && args[i + 1]) return args[i + 1];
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
  testcase add <prompt> <name> [--input <i>|--file <f>]  Add a test case
  testcase list <prompt>                              List test cases

Options:
  --db <path>   SQLite database path (default ./.promptdiff.db or PROMPT_DIFF_DB)
  --json        Output JSON
  --help        Show this help`);
}

function main(): void {
  if (cmd === '--version' || cmd === '-v') { console.log(coreInfo().version); return; }
  if (cmd === '--help' || cmd === '-h' || !cmd) { usage(); return; }

  const json = hasFlag('--json');
  const store = new PromptStore(dbPath());
  try {
    if (cmd === 'save') {
      const name = args[1];
      if (!name) throw new Error('save requires a prompt name');
      const tags: string[] = [];
      for (let i = 0; i < args.length; i++) if (args[i] === '--tag' && args[i + 1]) tags.push(args[i + 1]);
      const text = readText({ file: flag('--file'), text: flag('--text') });
      if (!text) throw new Error('save requires --text, --file, or stdin');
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
      if (!name) throw new Error('load requires a prompt name');
      const v = store.getVersion(name, flag('--version') ? Number(flag('--version')) : undefined);
      if (!v) throw new Error(`Prompt not found: ${name}`);
      if (json) printJson(v);
      else console.log(v.text);
    } else if (cmd === 'testcase') {
      const sub = args[1];
      if (sub === 'add') {
        const promptName = args[2]; const name = args[3];
        if (!promptName || !name) throw new Error('testcase add requires <prompt> <name>');
        const input = readText({ file: flag('--file'), text: flag('--input') });
        if (!input) throw new Error('testcase add requires --input, --file, or stdin');
        const tc = store.addTestCase(promptName, name, input);
        if (json) printJson(tc);
        else console.log(`Saved test case ${name} for ${promptName}`);
      } else if (sub === 'list') {
        const promptName = args[2];
        if (!promptName) throw new Error('testcase list requires <prompt>');
        const tcs = store.listTestCases(promptName);
        if (json) printJson(tcs);
        else for (const t of tcs) console.log(`${t.name}  ${t.id}`);
      } else throw new Error(`Unknown testcase subcommand: ${sub}`);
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
  main();
} catch (err: any) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
