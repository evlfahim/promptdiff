import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PromptStore } from '../src/store.js';
import { MockProvider, replayVersion } from '../src/replay.js';
import { costFor, pricingFor, summarizeRuns, computeDelta } from '../src/cost.js';
import { compareVersions } from '../src/compare.js';

let dir: string; let store: PromptStore;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pd-cost-')); store = new PromptStore(join(dir, 't.db')); });
afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

describe('cost accounting', () => {
  it('computes cost from pricing table', () => {
    expect(costFor('gpt-4o-mini', 1_000_000, 1_000_000)).toBeCloseTo(0.75, 5);
    expect(costFor('mock', 1000, 1000)).toBe(0);
    expect(pricingFor('gpt-4o-2024-08-06').inputPerM).toBe(2.50);
  });

  it('stores cost on runs', async () => {
    store.savePrompt('p', 'sys');
    store.addTestCase('p', 'tc', 'in');
    const r = await replayVersion(store, 'p', { provider: new MockProvider(), model: 'gpt-4o-mini' });
    expect(r.runs[0].cost).toBeGreaterThan(0);
  });

  it('compares two versions with deltas', async () => {
    store.savePrompt('p', 'sys v1');
    store.addTestCase('p', 'tc', 'in');
    await replayVersion(store, 'p', { provider: new MockProvider(), model: 'gpt-4o-mini' });
    store.savePrompt('p', 'sys v2 with more instructions here');
    await replayVersion(store, 'p', { provider: new MockProvider(), model: 'gpt-4o-mini' });
    const r = compareVersions(store, 'p');
    expect(r.delta.fromVersion).toBe(1);
    expect(r.delta.toVersion).toBe(2);
    expect(r.delta.to.runs).toBe(1);
    expect(r.delta.deltaTotalTokens).toBe(r.delta.to.totalTokens - r.delta.from.totalTokens);
  });

  it('summarizeRuns and computeDelta handle zero cost', () => {
    const s = summarizeRuns([{ tokensIn: 10, tokensOut: 5, cost: 0, latencyMs: 1 }]);
    expect(s.totalTokens).toBe(15);
    const d = computeDelta(1, 2, s, s);
    expect(d.costPct).toBeNull();
    expect(d.tokensPct).toBe(0);
  });
});
