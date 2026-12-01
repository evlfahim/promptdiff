import { describe, it, expect } from 'vitest';
import { coreInfo } from '../src/index.js';

describe('promptdiff-cli', () => {
  it('re-exports core info', () => {
    expect(coreInfo().name).toBe('promptdiff-core');
  });
});
