import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PromptStore } from '../src/index.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let store: PromptStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'promptdiff-'));
  store = new PromptStore(join(dir, 'test.db'));
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('PromptStore', () => {
  it('saves prompt versions with incrementing numbers', () => {
    const v1 = store.savePrompt('greet', 'hello v1', ['a']);
    const v2 = store.savePrompt('greet', 'hello v2');
    expect(v1.version).toBe(1);
    expect(v2.version).toBe(2);
    expect(v1.tags).toEqual(['a']);
    expect(store.listVersions('greet')).toHaveLength(2);
  });

  it('loads latest and specific versions', () => {
    store.savePrompt('p', 'one');
    store.savePrompt('p', 'two');
    expect(store.getVersion('p')!.text).toBe('two');
    expect(store.getVersion('p', 1)!.text).toBe('one');
  });

  it('lists prompts with version counts', () => {
    store.savePrompt('a', 'x');
    store.savePrompt('a', 'y');
    store.savePrompt('b', 'z');
    const list = store.listPrompts();
    expect(list.map(p => p.name).sort()).toEqual(['a', 'b']);
    expect(list.find(p => p.name === 'a')!.versionCount).toBe(2);
  });

  it('adds and lists test cases, upserting by name', () => {
    store.savePrompt('p', 'text');
    store.addTestCase('p', 'case1', 'input1');
    store.addTestCase('p', 'case1', 'input1-updated');
    const tcs = store.listTestCases('p');
    expect(tcs).toHaveLength(1);
    expect(tcs[0].input).toBe('input1-updated');
  });

  it('records runs and lists them', () => {
    const v = store.savePrompt('p', 'text');
    const run = store.addRun({ versionId: v.id, testCaseId: null, output: 'out', latencyMs: 42, tokensIn: 10, tokensOut: 5, cost: 0.001 });
    const runs = store.listRuns(v.id);
    expect(runs).toHaveLength(1);
    expect(runs[0].id).toBe(run.id);
    expect(runs[0].tokensIn).toBe(10);
  });

  it('throws when adding test case for missing prompt', () => {
    expect(() => store.addTestCase('nope', 'c', 'i')).toThrow('Prompt not found');
  });
});
