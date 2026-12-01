import { UsageError } from './errors.js';
import type { PromptStore, PromptVersion, Run } from './store.js';
import { summarizeRuns, computeDelta, type CostDelta } from './cost.js';

function latestRunsForVersion(store: PromptStore, versionId: string): Run[] {
  const runs = store.listRuns(versionId);
  // group by test_case_id, keep latest
  const byTc = new Map<string, Run>();
  for (const r of runs) {
    const key = r.testCaseId ?? r.id;
    const prev = byTc.get(key);
    if (!prev || r.createdAt > prev.createdAt) byTc.set(key, r);
  }
  return [...byTc.values()];
}

export interface CompareResult {
  prompt: string;
  from: PromptVersion;
  to: PromptVersion;
  fromRuns: Run[];
  toRuns: Run[];
  delta: CostDelta;
}

export function compareVersions(store: PromptStore, promptName: string, fromVersion?: number, toVersion?: number): CompareResult {
  const versions = store.listVersions(promptName);
  if (versions.length < 2) throw new UsageError('Need at least 2 versions to compare');
  const from = store.getVersion(promptName, fromVersion ?? versions[versions.length - 2].version);
  const to = store.getVersion(promptName, toVersion ?? versions[versions.length - 1].version);
  if (!from || !to) throw new Error('Version not found');
  const fromRuns = latestRunsForVersion(store, from.id);
  const toRuns = latestRunsForVersion(store, to.id);
  const fromSummary = summarizeRuns(fromRuns);
  const toSummary = summarizeRuns(toRuns);
  const delta = computeDelta(from.version, to.version, fromSummary, toSummary);
  return { prompt: promptName, from, to, fromRuns, toRuns, delta };
}
