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

describe('CI check command', () => {
  function runOk(...args: string[]): string {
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

  it('exits 0 when no regressions and 1 when regressions', () => {
    runOk('save', 'ci', '--text', 'v1');
    runOk('save', 'ci', '--text', 'v2');
    runOk('testcase', 'add', 'ci', 'tc1', '--input', 'hello');
    runOk('replay', 'ci', '--version', '1', '--provider', 'mock', '--model', 'mock-model');
    runOk('replay', 'ci', '--version', '2', '--provider', 'mock', '--model', 'mock-model');
    const res = runCode('check', 'ci');
    // mock provider outputs are identical, so no regression expected
    expect(res.code).toBe(0);
    const resJson = runCode('check', 'ci', '--json');
    const parsed = JSON.parse(resJson.out);
    expect(parsed.passed).toBe(true);
  });

  it('exits 1 on regression with --threshold 1.1', () => {
    runOk('save', 'ci2', '--text', 'v1');
    runOk('save', 'ci2', '--text', 'v2');
    runOk('testcase', 'add', 'ci2', 'tc1', '--input', 'hello');
    runOk('replay', 'ci2', '--version', '1', '--provider', 'mock', '--model', 'mock-model');
    runOk('replay', 'ci2', '--version', '2', '--provider', 'mock', '--model', 'mock-model');
    const res = runCode('check', 'ci2', '--threshold', '1.1');
    expect(res.code).toBe(1);
  });
});

describe('check with no runs', () => {
  function runCode(...args: string[]): { code: number; out: string } {
    try {
      const out = execFileSync('node', [cli, ...args, '--db', db], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
      return { code: 0, out };
    } catch (e: any) {
      return { code: e.status ?? 1, out: (e.stdout ?? '') + (e.stderr ?? '') };
    }
  }
  it('fails with exit 1 and hasRuns=false', () => {
    run('save', 'noruns', '--text', 'v1');
    run('save', 'noruns', '--text', 'v2');
    const res = runCode('check', 'noruns', '--json');
    expect(res.code).toBe(1);
    const parsed = JSON.parse(res.out);
    expect(parsed.hasRuns).toBe(false);
    expect(parsed.passed).toBe(false);
  });
  it('compare-outputs --ci exits 1 with no runs', () => {
    run('save', 'noruns2', '--text', 'v1');
    run('save', 'noruns2', '--text', 'v2');
    const res = runCode('compare-outputs', 'noruns2', '--ci');
    expect(res.code).toBe(1);
  });
});

describe('<2-version usage errors exit 2', () => {
  function runCode(...args: string[]): number {
    try {
      execFileSync('node', [cli, ...args, '--db', db], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
      return 0;
    } catch (e: any) {
      return e.status ?? 1;
    }
  }
  it('diff/compare/compare-outputs/explain exit 2 with one version', () => {
    execFileSync('node', [cli, 'save', 'one', '--text', 'x', '--db', db], { encoding: 'utf8' });
    for (const cmd of ['diff', 'compare', 'compare-outputs', 'explain']) {
      expect(runCode(cmd, 'one')).toBe(2);
    }
  });
});
