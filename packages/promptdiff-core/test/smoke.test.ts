import { describe, it, expect } from 'vitest';
import { coreInfo, CORE_VERSION } from '../src/index.js';

describe('promptdiff-core', () => {
  it('reports its version', () => {
    expect(coreInfo().version).toBe(CORE_VERSION);
  });
});
