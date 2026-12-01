import { UsageError } from './errors.js';
import type { PromptStore, Run } from './store.js';
import { diffTexts, type DiffResult } from './diff.js';

export type SimilarityMethod = 'embeddings' | 'heuristic';

export interface OutputComparison {
  testCaseId: string;
  testCaseName: string;
  fromOutput: string;
  toOutput: string;
  lexical: DiffResult;
  similarity: number; // 0..1
  method: SimilarityMethod;
  changed: boolean;
}

export interface OutputComparisonResult {
  prompt: string;
  fromVersion: number;
  toVersion: number;
  comparisons: OutputComparison[];
  avgSimilarity: number;
  regressions: OutputComparison[];
  threshold: number;
  method: SimilarityMethod;
  hasRuns: boolean;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function wordVector(text: string): Map<string, number> {
  const v = new Map<string, number>();
  for (const tok of tokenize(text)) v.set(tok, (v.get(tok) ?? 0) + 1);
  return v;
}

// Cosine similarity over word-frequency vectors (heuristic semantic proxy)
export function heuristicSimilarity(a: string, b: string): number {
  const va = wordVector(a), vb = wordVector(b);
  if (va.size === 0 && vb.size === 0) return 1;
  let dot = 0, na = 0, nb = 0;
  for (const [k, x] of va) {
    na += x * x;
    const y = vb.get(k);
    if (y) dot += x * y;
  }
  for (const y of vb.values()) nb += y * y;
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function latestRunsByTestCase(runs: Run[]): Map<string, Run> {
  const byTc = new Map<string, Run>();
  for (const r of runs) {
    const key = r.testCaseId ?? r.id;
    const prev = byTc.get(key);
    if (!prev || r.createdAt > prev.createdAt) byTc.set(key, r);
  }
  return byTc;
}

export interface CompareOutputsOptions {
  fromVersion?: number;
  toVersion?: number;
  threshold?: number; // regression threshold, default 0.5
  embed?: (texts: string[]) => Promise<number[][]>; // optional embeddings provider
}

export async function compareOutputs(
  store: PromptStore,
  promptName: string,
  opts: CompareOutputsOptions = {}
): Promise<OutputComparisonResult> {
  const threshold = opts.threshold ?? 0.5;
  const versions = store.listVersions(promptName);
  if (versions.length < 2) throw new UsageError('Need at least 2 versions to compare outputs');
  const from = store.getVersion(promptName, opts.fromVersion ?? versions[versions.length - 2].version);
  const to = store.getVersion(promptName, opts.toVersion ?? versions[versions.length - 1].version);
  if (!from || !to) throw new Error('Version not found');

  const fromRuns = latestRunsByTestCase(store.listRuns(from.id));
  const toRuns = latestRunsByTestCase(store.listRuns(to.id));
  const tcNameById = new Map(store.listTestCases(promptName).map(t => [t.id, t.name]));

  const testCaseIds = [...new Set([...fromRuns.keys(), ...toRuns.keys()])];
  const comparisons: OutputComparison[] = [];

  // gather texts for optional embedding
  const pairs: Array<{ from: string; to: string }> = [];
  for (const tcId of testCaseIds) {
    const fr = fromRuns.get(tcId);
    const tr = toRuns.get(tcId);
    pairs.push({ from: fr?.output ?? '', to: tr?.output ?? '' });
  }

  let method: SimilarityMethod = 'heuristic';
  let embeddings: number[][] | null = null;
  if (opts.embed) {
    try {
      embeddings = await opts.embed(pairs.flatMap(p => [p.from, p.to]));
      method = 'embeddings';
    } catch {
      embeddings = null;
      method = 'heuristic';
    }
  }

  for (let i = 0; i < pairs.length; i++) {
    const { from: fo, to: to_ } = pairs[i];
    let similarity: number;
    if (embeddings) {
      similarity = cosineSimilarity(embeddings[i * 2], embeddings[i * 2 + 1]);
    } else {
      similarity = heuristicSimilarity(fo, to_);
    }
    const tcName = tcNameById.get(testCaseIds[i]) ?? testCaseIds[i];
    comparisons.push({
      testCaseId: testCaseIds[i],
      testCaseName: tcName,
      fromOutput: fo,
      toOutput: to_,
      lexical: diffTexts(fo, to_, `v${from.version}`, `v${to.version}`),
      similarity,
      method,
      changed: similarity < 1
    });
  }

  const avgSimilarity = comparisons.length ? comparisons.reduce((s, c) => s + c.similarity, 0) / comparisons.length : 1;
  const regressions = comparisons.filter(c => c.similarity < threshold);
  const hasRuns = fromRuns.size > 0 || toRuns.size > 0;

  return {
    prompt: promptName,
    fromVersion: from.version,
    toVersion: to.version,
    comparisons,
    avgSimilarity,
    regressions,
    threshold,
    method,
    hasRuns
  };
}
