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
  dir = mkdtempSync(join(tmpdir(), 'promptdiff-e2e-'));
  db = join(dir, 'e2e.db');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(...args: string[]): string {
  return execFileSync('node', [cli, ...args, '--db', db], { encoding: 'utf8' });
}
function runCode(...args: string[]): { code: number; out: string } {
  try {
    const out = execFileSync('node', [cli, ...args, '--db', db], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
    return { code: 0, out };
  } catch (e: any) {
    return { code: e.status ?? 1, out: (e.stdout ?? '') + (e.stderr ?? '') };
  }
}

describe('end-to-end: save, replay, compare, check', () => {
  it('full flow with deltas and exit codes', () => {
    run('save', 'agent', '--text', 'You are a helpful assistant.\nAnswer concisely.');
    run('save', 'agent', '--text', 'You are a helpful assistant.\nAnswer concisely.\nAlways cite sources.');
    run('testcase', 'add', 'agent', 'tc1', '--input', 'What is 2+2?');
    run('testcase', 'add', 'agent', 'tc2', '--input', 'Explain SQLite');

    run('replay', 'agent', '--version', '1', '--provider', 'mock', '--model', 'mock-model');
    run('replay', 'agent', '--version', '2', '--provider', 'mock', '--model', 'mock-model');

    // list shows both versions
    const list = JSON.parse(run('list', '--prompt', 'agent', '--json'));
    expect(list.length).toBe(2);

    // diff shows added line
    const diff = JSON.parse(run('diff', 'agent', '--json'));
    expect(diff.added).toBeGreaterThan(0);

    // compare shows token/cost deltas
    const cmp = JSON.parse(run('compare', 'agent', '--json'));
    expect(cmp.delta.fromVersion).toBe(1);
    expect(cmp.delta.toVersion).toBe(2);
    expect(cmp.delta.to.totalTokens).toBeGreaterThan(0);
    expect(typeof cmp.delta.deltaTotalTokens).toBe('number');
    expect(cmp.delta.deltaTotalTokens).not.toBe(0);

    // compare-outputs shows similarity and structure
    const out = JSON.parse(run('compare-outputs', 'agent', '--json'));
    expect(out.comparisons.length).toBe(2);
    expect(out.avgSimilarity).toBeGreaterThan(0);
    expect(out.avgSimilarity).toBeLessThanOrEqual(1);

    // check exits 0 or 1 with valid JSON
    const chk = runCode('check', 'agent', '--json');
    expect([0, 1]).toContain(chk.code);
    const chkJson = JSON.parse(chk.out);
    expect(typeof chkJson.passed).toBe('boolean');
    expect(chkJson.passed).toBe(chk.code === 0);

    // explain works
    const why = JSON.parse(run('explain', 'agent', '--json'));
    expect(why).toBeTruthy();
  });

  it('check exits 1 with very strict threshold', () => {
    run('save', 'strict', '--text', 'v1');
    run('save', 'strict', '--text', 'v2 totally different text');
    run('testcase', 'add', 'strict', 'tc1', '--input', 'hello');
    run('replay', 'strict', '--version', '1', '--provider', 'mock', '--model', 'mock-model');
    run('replay', 'strict', '--version', '2', '--provider', 'mock', '--model', 'mock-model');
    const res = runCode('check', 'strict', '--threshold', '1.1');
    expect(res.code).toBe(1);
  });

  it('compare exits 2 on usage error', () => {
    const res = runCode('compare');
    expect(res.code).toBe(2);
  });
});
