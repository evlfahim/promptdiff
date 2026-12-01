import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
let dir: string;
let db: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'promptdiff-cli-'));
  db = join(dir, 'test.db');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(...args: string[]): string {
  return execFileSync('node', [cli, ...args, '--db', db], { encoding: 'utf8' });
}

describe('promptdiff CLI', () => {
  it('saves, lists and loads versions', () => {
    run('save', 'demo', '--text', 'v1 text');
    run('save', 'demo', '--text', 'v2 text');
    const list = run('list', '--prompt', 'demo');
    expect(list).toContain('v1');
    expect(list).toContain('v2');
    const load = run('load', 'demo', '--version', '1');
    expect(load.trim()).toBe('v1 text');
  });

  it('outputs JSON with --json', () => {
    run('save', 'demo', '--text', 'x');
    const out = run('list', '--json');
    const parsed = JSON.parse(out);
    expect(parsed[0].name).toBe('demo');
  });
});
