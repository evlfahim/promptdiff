export type DiffOp = 'equal' | 'add' | 'del';

export interface DiffLine {
  op: DiffOp;
  lineNoOld: number | null;
  lineNoNew: number | null;
  text: string;
}

export interface DiffResult {
  oldText: string;
  newText: string;
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
  unified: string;
}

function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

// LCS-based line diff
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  const n = a.length, m = b.length;
  // dp table
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: 'equal', lineNoOld: i + 1, lineNoNew: j + 1, text: a[i] });
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ op: 'del', lineNoOld: i + 1, lineNoNew: null, text: a[i] });
      i++;
    } else {
      out.push({ op: 'add', lineNoOld: null, lineNoNew: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < n) { out.push({ op: 'del', lineNoOld: i + 1, lineNoNew: null, text: a[i] }); i++; }
  while (j < m) { out.push({ op: 'add', lineNoOld: null, lineNoNew: j + 1, text: b[j] }); j++; }
  return out;
}

function toUnified(lines: DiffLine[], oldLabel: string, newLabel: string): string {
  const header = `--- ${oldLabel}\n+++ ${newLabel}`;
  const body = lines.map(l => {
    if (l.op === 'equal') return ` ${l.text}`;
    if (l.op === 'del') return `-${l.text}`;
    return `+${l.text}`;
  });
  return [header, ...body].join('\n');
}

export function diffTexts(oldText: string, newText: string, oldLabel = 'old', newLabel = 'new'): DiffResult {
  const lines = diffLines(oldText, newText);
  const added = lines.filter(l => l.op === 'add').length;
  const removed = lines.filter(l => l.op === 'del').length;
  const unchanged = lines.filter(l => l.op === 'equal').length;
  return {
    oldText, newText, lines, added, removed, unchanged,
    unified: toUnified(lines, oldLabel, newLabel)
  };
}
