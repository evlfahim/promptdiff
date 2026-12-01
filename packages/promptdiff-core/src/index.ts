export { UsageError } from './errors.js';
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

export { MockProvider, OpenAICompatibleProvider, createProvider, replayVersion, type LLMProvider, type CompletionRequest, type CompletionResult, type ReplayResult, type OpenAICompatibleOptions } from './replay.js';

export { diffLines, diffTexts, type DiffLine, type DiffResult, type DiffOp } from './diff.js';

export { compareVersions, type CompareResult } from './compare.js';

export { compareOutputs, heuristicSimilarity, cosineSimilarity, type OutputComparison, type OutputComparisonResult, type SimilarityMethod, type CompareOutputsOptions } from './output.js';

export { explainVersions, summarizeChanges, type Explanation, type ChangeSummary, type ExplainOptions } from './explain.js';

export { PRICING, pricingFor, costFor, summarizeRuns, computeDelta, type ModelPricing, type RunCostSummary, type CostDelta } from './cost.js';
