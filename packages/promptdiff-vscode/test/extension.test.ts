import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PromptStore, MockProvider, replayVersion } from 'promptdiff-core';
import { listPromptSummaries, summarizePrompt, formatCostBadge, formatTokenBadge, formatSimilarityBadge, renderDiffHtml, renderSummaryHtml, escapeHtml } from '../src/model.js';

let dir: string;
let store: PromptStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'promptdiff-vscode-'));
  store = new PromptStore(join(dir, 'test.db'));
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('promptdiff-vscode model', () => {
  it('summarizes prompts with versions, diff, delta, similarity', async () => {
    store.savePrompt('greet', 'You are a helpful assistant.\nBe concise.');
    store.savePrompt('greet', 'You are a helpful assistant.\nBe concise.\nAlways cite sources.');
    store.addTestCase('greet', 'case1', 'hello');
    await replayVersion(store, 'greet', { version: 1, provider: new MockProvider(), model: 'mock' });
    await replayVersion(store, 'greet', { version: 2, provider: new MockProvider(), model: 'mock' });

    const summaries = await listPromptSummaries(store);
    expect(summaries).toHaveLength(1);
    const s = summaries[0];
    expect(s.name).toBe('greet');
    expect(s.versionCount).toBe(2);
    expect(s.latestVersion).toBe(2);
    expect(s.diff).not.toBeNull();
    expect(s.diff!.added).toBe(1);
    expect(s.delta).not.toBeNull();
    expect(s.avgSimilarity).not.toBeNull();
    expect(s.explanation).not.toBeNull();
    expect(s.explanation!.heuristic).toContain('v1 -> v2');
  });

  it('handles prompt with a single version', async () => {
    store.savePrompt('solo', 'only one');
    const s = await summarizePrompt(store, 'solo');
    expect(s.versionCount).toBe(1);
    expect(s.diff).toBeNull();
    expect(s.delta).toBeNull();
    expect(s.avgSimilarity).toBeNull();
  });

  it('formats badges', async () => {
    store.savePrompt('p', 'a');
    store.savePrompt('p', 'b');
    store.addTestCase('p', 'c', 'x');
    await replayVersion(store, 'p', { version: 1, provider: new MockProvider(), model: 'mock' });
    await replayVersion(store, 'p', { version: 2, provider: new MockProvider(), model: 'mock' });
    const s = await summarizePrompt(store, 'p');
    expect(formatTokenBadge(s.delta)).toMatch(/tok/);
    expect(formatCostBadge(s.delta)).toMatch(/\$/);
    expect(formatSimilarityBadge(s.avgSimilarity, s.regressionCount)).toMatch(/%/);
  });

  it('renders diff html with escaping', async () => {
    store.savePrompt('p', 'line <one>');
    store.savePrompt('p', 'line <two>');
    const s = await summarizePrompt(store, 'p');
    const html = renderDiffHtml(s.diff);
    expect(html).toContain('&lt;one&gt;');
    expect(html).toContain('&lt;two&gt;');
    expect(html).toContain('line del');
  });

  it('renders summary html with badges and why', async () => {
    store.savePrompt('p', 'a');
    store.savePrompt('p', 'b');
    const s = await summarizePrompt(store, 'p');
    const html = renderSummaryHtml(s);
    expect(html).toContain('Why');
    expect(html).toContain('badges');
  });

  it('escapeHtml escapes entities', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });
});
