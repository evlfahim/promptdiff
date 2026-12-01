import { PromptStore, compareVersions, compareOutputs, explainVersions, diffTexts, type CompareResult, type OutputComparisonResult, type Explanation, type DiffResult } from 'promptdiff-core';

export interface PromptSummary {
  name: string;
  versionCount: number;
  latestVersion: number | null;
  latestText: string | null;
  delta: CompareResult['delta'] | null;
  avgSimilarity: number | null;
  regressionCount: number;
  explanation: Explanation | null;
  diff: DiffResult | null;
}

export async function listPromptSummaries(store: PromptStore): Promise<PromptSummary[]> {
  const prompts = store.listPrompts();
  return Promise.all(prompts.map(p => summarizePrompt(store, p.name)));
}

export async function summarizePrompt(store: PromptStore, name: string): Promise<PromptSummary> {
  const versions = store.listVersions(name);
  const latest = versions[versions.length - 1] ?? null;
  const summary: PromptSummary = {
    name,
    versionCount: versions.length,
    latestVersion: latest?.version ?? null,
    latestText: latest?.text ?? null,
    delta: null,
    avgSimilarity: null,
    regressionCount: 0,
    explanation: null,
    diff: null
  };
  if (versions.length >= 2) {
    const from = versions[versions.length - 2];
    const to = versions[versions.length - 1];
    summary.diff = diffTexts(from.text, to.text, `v${from.version}`, `v${to.version}`);
    try {
      summary.delta = compareVersions(store, name).delta;
    } catch { /* no runs yet */ }
    try {
      const out = await compareOutputs(store, name);
      summary.avgSimilarity = out.avgSimilarity;
      summary.regressionCount = out.regressions.length;
    } catch { /* no runs yet */ }
    try {
      summary.explanation = await explainVersions(store, name);
    } catch { /* no runs yet */ }
  }
  return summary;
}

export function formatCostBadge(delta: CompareResult['delta'] | null): string {
  if (!delta) return '';
  const sign = delta.deltaCost >= 0 ? '+' : '';
  const pct = delta.costPct === null ? '' : ` (${sign}${delta.costPct.toFixed(1)}%)`;
  return `$${delta.deltaCost.toFixed(4)}${pct}`;
}

export function formatTokenBadge(delta: CompareResult['delta'] | null): string {
  if (!delta) return '';
  const sign = delta.deltaTotalTokens >= 0 ? '+' : '';
  return `${sign}${delta.deltaTotalTokens} tok`;
}

export function formatSimilarityBadge(avg: number | null, regressions: number): string {
  if (avg === null) return '';
  const pct = `${(avg * 100).toFixed(0)}%`;
  return regressions > 0 ? `${pct} ⚠ ${regressions}` : pct;
}

export function renderDiffHtml(diff: DiffResult | null): string {
  if (!diff) return '<p class="muted">No diff available (need at least 2 versions).</p>';
  const rows = diff.lines.map(l => {
    const cls = l.op === 'add' ? 'add' : l.op === 'del' ? 'del' : 'eq';
    const sign = l.op === 'add' ? '+' : l.op === 'del' ? '-' : ' ';
    return `<div class="line ${cls}"><span class="sign">${sign}</span><span class="txt">${escapeHtml(l.text)}</span></div>`;
  }).join('');
  return `<div class="diff">${rows}</div>`;
}

export function renderSummaryHtml(s: PromptSummary): string {
  const badges: string[] = [];
  const cost = formatCostBadge(s.delta);
  const tok = formatTokenBadge(s.delta);
  const sim = formatSimilarityBadge(s.avgSimilarity, s.regressionCount);
  if (tok) badges.push(`<span class="badge tok">${tok}</span>`);
  if (cost) badges.push(`<span class="badge cost">${cost}</span>`);
  if (sim) badges.push(`<span class="badge sim">${sim}</span>`);
  const why = s.explanation ? escapeHtml(s.explanation.heuristic).replace(/\n/g, '<br>') : '<span class="muted">No explanation available.</span>';
  return `
    <div class="badges">${badges.join(' ')}</div>
    <h3>Why</h3>
    <div class="why">${why}</div>`;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
