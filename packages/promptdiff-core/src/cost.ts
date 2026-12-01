// Token/cost accounting: per-model pricing table and deltas vs previous version

export interface ModelPricing {
  // USD per 1M tokens
  inputPerM: number;
  outputPerM: number;
}

// Pricing table (USD per 1M tokens). Update as models change.
export const PRICING: Record<string, ModelPricing> = {
  'mock': { inputPerM: 0, outputPerM: 0 },
  'gpt-4o-mini': { inputPerM: 0.15, outputPerM: 0.60 },
  'gpt-4o': { inputPerM: 2.50, outputPerM: 10.00 },
  'gpt-4.1-mini': { inputPerM: 0.40, outputPerM: 1.60 },
  'gpt-4.1': { inputPerM: 2.00, outputPerM: 8.00 },
  'gpt-3.5-turbo': { inputPerM: 0.50, outputPerM: 1.50 },
  'llama3': { inputPerM: 0, outputPerM: 0 },
  'llama3.1': { inputPerM: 0, outputPerM: 0 },
  'qwen2.5': { inputPerM: 0, outputPerM: 0 },
  'default': { inputPerM: 0, outputPerM: 0 }
};

export function pricingFor(model: string): ModelPricing {
  if (PRICING[model]) return PRICING[model];
  // prefix match (e.g. gpt-4o-2024-08-06 -> gpt-4o)
  for (const key of Object.keys(PRICING)) {
    if (model.startsWith(key)) return PRICING[key];
  }
  return PRICING['default'];
}

export function costFor(model: string, tokensIn: number, tokensOut: number): number {
  const p = pricingFor(model);
  return (tokensIn / 1e6) * p.inputPerM + (tokensOut / 1e6) * p.outputPerM;
}

export interface RunCostSummary {
  runs: number;
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  cost: number;
  latencyMs: number;
}

export function summarizeRuns(runs: Array<{ tokensIn: number | null; tokensOut: number | null; cost: number | null; latencyMs: number | null }>): RunCostSummary {
  let tokensIn = 0, tokensOut = 0, cost = 0, latencyMs = 0;
  for (const r of runs) {
    tokensIn += r.tokensIn ?? 0;
    tokensOut += r.tokensOut ?? 0;
    cost += r.cost ?? 0;
    latencyMs += r.latencyMs ?? 0;
  }
  return { runs: runs.length, tokensIn, tokensOut, totalTokens: tokensIn + tokensOut, cost, latencyMs };
}

export interface CostDelta {
  fromVersion: number;
  toVersion: number;
  from: RunCostSummary;
  to: RunCostSummary;
  deltaTokensIn: number;
  deltaTokensOut: number;
  deltaTotalTokens: number;
  deltaCost: number;
  deltaLatencyMs: number;
  costPct: number | null;
  tokensPct: number | null;
}

export function computeDelta(fromVersion: number, toVersion: number, from: RunCostSummary, to: RunCostSummary): CostDelta {
  const deltaTotalTokens = to.totalTokens - from.totalTokens;
  const deltaCost = to.cost - from.cost;
  return {
    fromVersion, toVersion, from, to,
    deltaTokensIn: to.tokensIn - from.tokensIn,
    deltaTokensOut: to.tokensOut - from.tokensOut,
    deltaTotalTokens,
    deltaCost,
    deltaLatencyMs: to.latencyMs - from.latencyMs,
    costPct: from.cost > 0 ? (deltaCost / from.cost) * 100 : null,
    tokensPct: from.totalTokens > 0 ? (deltaTotalTokens / from.totalTokens) * 100 : null
  };
}
