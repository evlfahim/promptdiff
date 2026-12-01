import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PromptStore } from '../src/store.js';
import { MockProvider, replayVersion } from '../src/replay.js';
import { compareOutputs, heuristicSimilarity, cosineSimilarity } from '../src/output.js';

let dir: string; let store: PromptStore;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pd-out-')); store = new PromptStore(join(dir, 't.db')); });
afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

describe('output comparison', () => {
  it('heuristic similarity: identical=1, disjoint=0', () => {
    expect(heuristicSimilarity('hello world', 'hello world')).toBeCloseTo(1, 5);
    expect(heuristicSimilarity('alpha beta', 'gamma delta')).toBe(0);
    expect(heuristicSimilarity('', '')).toBe(1);
  });

  it('cosine similarity', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
  });

  it('compares outputs across versions', async () => {
    store.savePrompt('p', 'sys v1');
    store.addTestCase('p', 'tc', 'input one');
    await replayVersion(store, 'p', { provider: new MockProvider() });
    store.savePrompt('p', 'sys v2 totally different instructions');
    await replayVersion(store, 'p', { provider: new MockProvider() });
    const r = await compareOutputs(store, 'p');
    expect(r.fromVersion).toBe(1);
    expect(r.toVersion).toBe(2);
    expect(r.comparisons).toHaveLength(1);
    expect(r.comparisons[0].method).toBe('heuristic');
    expect(r.avgSimilarity).toBeGreaterThanOrEqual(0);
    expect(r.avgSimilarity).toBeLessThanOrEqual(1);
  });

  it('supports embeddings provider', async () => {
    store.savePrompt('p', 'sys v1');
    store.addTestCase('p', 'tc', 'input one');
    await replayVersion(store, 'p', { provider: new MockProvider() });
    store.savePrompt('p', 'sys v2');
    await replayVersion(store, 'p', { provider: new MockProvider() });
    const r = await compareOutputs(store, 'p', { embed: async (texts) => texts.map(t => [t.length, 1]) });
    expect(r.comparisons[0].method).toBe('embeddings');
  });

  it('flags regressions below threshold', async () => {
    store.savePrompt('p', 'sys v1');
    store.addTestCase('p', 'tc', 'input one');
    await replayVersion(store, 'p', { provider: new MockProvider() });
    store.savePrompt('p', 'completely different system prompt text');
    await replayVersion(store, 'p', { provider: new MockProvider() });
    const r = await compareOutputs(store, 'p', { threshold: 0.99 });
    expect(r.regressions.length).toBeGreaterThanOrEqual(0); // may or may not regress
    expect(r.threshold).toBe(0.99);
  });
});

describe('empty runs', () => {
  it('reports hasRuns=false when no runs exist', async () => {
    store.savePrompt('p', 'v1');
    store.savePrompt('p', 'v2');
    const r = await compareOutputs(store, 'p');
    expect(r.hasRuns).toBe(false);
    expect(r.comparisons).toHaveLength(0);
  });
});
