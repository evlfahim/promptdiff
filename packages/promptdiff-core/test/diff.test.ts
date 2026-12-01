import { describe, it, expect } from 'vitest';
import { diffTexts, diffLines } from '../src/diff.js';

describe('diffTexts', () => {
  it('reports identical text', () => {
    const r = diffTexts('a\nb\nc', 'a\nb\nc');
    expect(r.added).toBe(0); expect(r.removed).toBe(0); expect(r.unchanged).toBe(3);
  });
  it('detects added and removed lines', () => {
    const r = diffTexts('a\nb\nc', 'a\nx\nc');
    expect(r.added).toBe(1); expect(r.removed).toBe(1);
    expect(r.unified).toContain('-b'); expect(r.unified).toContain('+x');
  });
  it('handles empty old text', () => {
    const r = diffTexts('', 'a\nb');
    expect(r.added).toBe(2); expect(r.removed).toBe(0);
  });
  it('handles empty new text', () => {
    const r = diffTexts('a\nb', '');
    expect(r.removed).toBe(2); expect(r.added).toBe(0);
  });
  it('line numbers are correct', () => {
    const lines = diffLines('one\ntwo\nthree', 'one\nTWO\nthree');
    const del = lines.find(l => l.op === 'del');
    const add = lines.find(l => l.op === 'add');
    expect(del?.lineNoOld).toBe(2); expect(add?.lineNoNew).toBe(2);
  });
});
