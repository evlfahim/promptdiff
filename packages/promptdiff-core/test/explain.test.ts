import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PromptStore } from '../src/store.js';
import { explainVersions, summarizeChanges } from '../src/explain.js';
import { diffTexts } from '../src/diff.js';
import { MockProvider } from '../src/replay.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string; let store: PromptStore;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pd-explain-')); store = new PromptStore(join(dir, 't.db')); });
afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

describe('explain', () => {
  it('summarizes added/removed instructions and format changes', () => {
    const d = diffTexts('You are helpful.\n- Be concise\n', 'You are helpful.\n- Be concise\n- Always cite sources\n```json\n', 'a', 'b');
    const s = summarizeChanges(d);
    expect(s.added).toBe(2);
    expect(s.addedInstructions.some(i => i.includes('cite sources'))).toBe(true);
    expect(s.addedFormatChanges.length).toBeGreaterThan(0);
  });

  it('explains two versions heuristically', async () => {
    store.savePrompt('p', 'You are helpful.\n- Be concise\n');
    store.savePrompt('p', 'You are helpful.\n- Be concise\n- Always cite sources\n');
    const r = await explainVersions(store, 'p');
    expect(r.method).toBe('heuristic');
    expect(r.summary.added).toBe(1);
    expect(r.heuristic).toContain('cite sources');
  });

  it('uses LLM provider when given', async () => {
    store.savePrompt('p', 'v1 text');
    store.savePrompt('p', 'v2 text with change');
    const r = await explainVersions(store, 'p', undefined, undefined, { provider: new MockProvider() });
    expect(r.method).toBe('llm');
    expect(r.llm).toBeTruthy();
  });
});
