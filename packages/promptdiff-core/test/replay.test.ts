import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PromptStore } from '../src/store.js';
import { MockProvider, replayVersion, createProvider } from '../src/replay.js';

let dir: string;
let store: PromptStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pd-replay-'));
  store = new PromptStore(join(dir, 't.db'));
});
afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

describe('replay', () => {
  it('replays a version against all test cases and stores runs', async () => {
    store.savePrompt('p', 'You are helpful.');
    store.addTestCase('p', 'tc1', 'hello');
    store.addTestCase('p', 'tc2', 'world');
    const r = await replayVersion(store, 'p', { provider: new MockProvider() });
    expect(r.runs).toHaveLength(2);
    expect(r.errors).toHaveLength(0);
    expect(r.runs[0].output).toContain('hello');
    expect(r.runs[0].tokensIn).toBeGreaterThan(0);
    expect(r.runs[0].latencyMs).toBeGreaterThanOrEqual(0);
    const stored = store.listRuns(r.version.id);
    expect(stored).toHaveLength(2);
  });

  it('is deterministic with mock provider', async () => {
    store.savePrompt('p', 'sys');
    store.addTestCase('p', 'tc', 'in');
    const r1 = await replayVersion(store, 'p', { provider: new MockProvider() });
    const r2 = await replayVersion(store, 'p', { provider: new MockProvider() });
    expect(r1.runs[0].output).toBe(r2.runs[0].output);
  });

  it('records errors per test case without aborting', async () => {
    store.savePrompt('p', 'sys');
    store.addTestCase('p', 'ok', 'a');
    store.addTestCase('p', 'bad', 'b');
    const failing = { name: 'fail', async complete(req: any) { if (req.input === 'b') throw new Error('boom'); return { output: 'ok', latencyMs: 1, tokensIn: 1, tokensOut: 1 }; } };
    const r = await replayVersion(store, 'p', { provider: failing });
    expect(r.runs).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].testCase).toBe('bad');
  });

  it('createProvider returns mock by default', () => {
    expect(createProvider({}).name).toBe('mock');
    expect(createProvider({ provider: 'ollama' }).name).toBe('ollama');
    expect(createProvider({ provider: 'openai' }).name).toBe('openai');
  });
});
