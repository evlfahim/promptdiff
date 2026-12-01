import { UsageError } from './errors.js';
import type { PromptStore, PromptVersion } from './store.js';
import { diffTexts, type DiffResult } from './diff.js';
import type { LLMProvider } from './replay.js';

export interface ChangeSummary {
  addedInstructions: string[];
  removedInstructions: string[];
  addedFormatChanges: string[];
  removedFormatChanges: string[];
  addedOther: string[];
  removedOther: string[];
  netLineChange: number;
  added: number;
  removed: number;
}

export interface Explanation {
  prompt: string;
  fromVersion: number;
  toVersion: number;
  summary: ChangeSummary;
  heuristic: string;
  llm: string | null;
  method: 'llm' | 'heuristic';
  diff: DiffResult;
}

const INSTRUCTION_RE = /^(?:[-*•]|\d+[.)])\s*|^(?:you|always|never|do not|don't|must|should|ensure|make sure|use|avoid|only|never|format|output|respond|reply|answer|keep|be|do not|don't|do not)\b/i;
const FORMAT_RE = /^(```|#{1,6}\s|\{|\[|<[a-z]+>|\|.*\|)/i;

function classify(line: string): 'instruction' | 'format' | 'other' {
  const t = line.trim();
  if (!t) return 'other';
  if (FORMAT_RE.test(t)) return 'format';
  if (INSTRUCTION_RE.test(t)) return 'instruction';
  return 'other';
}

function formatChangeLabel(line: string): string {
  const t = line.trim();
  if (t.startsWith('```')) return 'code fence';
  if (/^#{1,6}\s/.test(t)) return 'heading';
  if (/^\{|^\[/.test(t)) return 'structured block';
  if (/^<[a-z]+>/i.test(t)) return 'XML/tag block';
  if (/^\|/.test(t)) return 'table row';
  return 'format';
}

export function summarizeChanges(diff: DiffResult): ChangeSummary {
  const addedInstructions: string[] = [], removedInstructions: string[] = [];
  const addedFormatChanges: string[] = [], removedFormatChanges: string[] = [];
  const addedOther: string[] = [], removedOther: string[] = [];
  for (const l of diff.lines) {
    if (l.op === 'add') {
      const c = classify(l.text);
      if (c === 'instruction') addedInstructions.push(l.text.trim());
      else if (c === 'format') addedFormatChanges.push(`+ ${formatChangeLabel(l.text)}: ${l.text.trim().slice(0, 120)}`);
      else addedOther.push(l.text.trim());
    } else if (l.op === 'del') {
      const c = classify(l.text);
      if (c === 'instruction') removedInstructions.push(l.text.trim());
      else if (c === 'format') removedFormatChanges.push(`- ${formatChangeLabel(l.text)}: ${l.text.trim().slice(0, 120)}`);
      else removedOther.push(l.text.trim());
    }
  }
  return {
    addedInstructions, removedInstructions,
    addedFormatChanges, removedFormatChanges,
    addedOther, removedOther,
    netLineChange: diff.added - diff.removed,
    added: diff.added,
    removed: diff.removed
  };
}

function heuristicText(prompt: string, fromV: number, toV: number, s: ChangeSummary): string {
  const parts: string[] = [];
  parts.push(`${prompt} v${fromV} -> v${toV}: ${s.added} line(s) added, ${s.removed} removed (net ${s.netLineChange >= 0 ? '+' : ''}${s.netLineChange}).`);
  if (s.addedInstructions.length) parts.push(`Added instructions: ${s.addedInstructions.map(i => `"${i.slice(0, 100)}"`).join('; ')}`);
  if (s.removedInstructions.length) parts.push(`Removed instructions: ${s.removedInstructions.map(i => `"${i.slice(0, 100)}"`).join('; ')}`);
  if (s.addedFormatChanges.length) parts.push(`Format changes added: ${s.addedFormatChanges.join('; ')}`);
  if (s.removedFormatChanges.length) parts.push(`Format changes removed: ${s.removedFormatChanges.join('; ')}`);
  if (!s.added && !s.removed) parts.push('No textual changes detected.');
  return parts.join('\n');
}

export interface ExplainOptions {
  provider?: LLMProvider;
  model?: string;
}

export async function explainVersions(store: PromptStore, promptName: string, fromVersion?: number, toVersion?: number, opts: ExplainOptions = {}): Promise<Explanation> {
  const versions = store.listVersions(promptName);
  if (versions.length < 2) throw new UsageError('Need at least 2 versions to explain');
  const from = store.getVersion(promptName, fromVersion ?? versions[versions.length - 2].version);
  const to = store.getVersion(promptName, toVersion ?? versions[versions.length - 1].version);
  if (!from || !to) throw new Error('Version not found');
  const diff = diffTexts(from.text, to.text, `v${from.version}`, `v${to.version}`);
  const summary = summarizeChanges(diff);
  const heuristic = heuristicText(promptName, from.version, to.version, summary);

  let llm: string | null = null;
  let method: 'llm' | 'heuristic' = 'heuristic';
  if (opts.provider) {
    try {
      const res = await opts.provider.complete({
        system: 'You are a prompt-engineering reviewer. Explain in 3-5 sentences what changed between two prompt versions and why it matters. Be concrete and cite specific instructions.',
        input: `Prompt: ${promptName}\n\nOld (v${from.version}):\n${from.text}\n\nNew (v${to.version}):\n${to.text}\n\nDiff:\n${diff.unified}`,
        model: opts.model ?? 'default'
      });
      llm = res.output.trim();
      method = 'llm';
    } catch {
      llm = null;
      method = 'heuristic';
    }
  }

  return { prompt: promptName, fromVersion: from.version, toVersion: to.version, summary, heuristic, llm, method, diff };
}
