export const CORE_VERSION = '0.1.0';

export function coreInfo(): { name: string; version: string } {
  return { name: 'promptdiff-core', version: CORE_VERSION };
}

export {
  PromptStore,
  type Prompt,
  type PromptVersion,
  type TestCase,
  type Run
} from './store.js';
