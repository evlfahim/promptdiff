import { createHash } from 'node:crypto';
import type { PromptStore, PromptVersion, TestCase, Run } from './store.js';
import { costFor } from './cost.js';

export interface CompletionRequest {
  system: string;
  input: string;
  model: string;
}

export interface CompletionResult {
  output: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
}

export interface LLMProvider {
  name: string;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

function estimateTokens(text: string): number {
  // Rough heuristic: ~4 chars per token
  return Math.max(1, Math.ceil(text.length / 4));
}

// Deterministic offline provider for tests and CI
export class MockProvider implements LLMProvider {
  name = 'mock';
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const start = Date.now();
    const hash = createHash('sha256').update(req.system + '\n---\n' + req.input).digest('hex').slice(0, 12);
    const output = `[mock:${hash}] ${req.input.slice(0, 200)}`;
    return {
      output,
      latencyMs: Date.now() - start,
      tokensIn: estimateTokens(req.system + req.input),
      tokensOut: estimateTokens(output)
    };
  }
}

export interface OpenAICompatibleOptions {
  baseUrl: string;
  apiKey?: string;
  model: string;
  timeoutMs?: number;
}

// Works with OpenAI and Ollama's OpenAI-compatible endpoint (/v1/chat/completions)
export class OpenAICompatibleProvider implements LLMProvider {
  name: string;
  private baseUrl: string;
  private apiKey?: string;
  private model: string;
  private timeoutMs: number;

  constructor(opts: OpenAICompatibleOptions & { name?: string }) {
    this.name = opts.name ?? 'openai';
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.timeoutMs = opts.timeoutMs ?? 120000;
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {})
        },
        body: JSON.stringify({
          model: req.model || this.model,
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.input }
          ],
          stream: false
        }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
      const data: any = await res.json();
      const output = data?.choices?.[0]?.message?.content ?? '';
      const tokensIn = data?.usage?.prompt_tokens ?? estimateTokens(req.system + req.input);
      const tokensOut = data?.usage?.completion_tokens ?? estimateTokens(output);
      return { output, latencyMs: Date.now() - start, tokensIn, tokensOut };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createProvider(opts: {
  provider?: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}): LLMProvider {
  const kind = (opts.provider ?? 'mock').toLowerCase();
  if (kind === 'mock') return new MockProvider();
  if (kind === 'ollama') {
    return new OpenAICompatibleProvider({
      name: 'ollama',
      baseUrl: opts.baseUrl ?? process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434/v1',
      model: opts.model ?? process.env.OLLAMA_MODEL ?? 'llama3',
      apiKey: opts.apiKey
    });
  }
  if (kind === 'openai' || kind === 'openai-compatible') {
    return new OpenAICompatibleProvider({
      name: 'openai',
      baseUrl: opts.baseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
      apiKey: opts.apiKey ?? process.env.OPENAI_API_KEY,
      model: opts.model ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini'
    });
  }
  throw new Error(`Unknown provider: ${opts.provider}`);
}

export interface ReplayResult {
  version: PromptVersion;
  runs: Run[];
  errors: Array<{ testCase: string; error: string }>;
}

export async function replayVersion(
  store: PromptStore,
  promptName: string,
  opts: { version?: number; provider?: LLMProvider; model?: string } = {}
): Promise<ReplayResult> {
  const version = store.getVersion(promptName, opts.version);
  if (!version) throw new Error(`Prompt version not found: ${promptName}${opts.version ? ` v${opts.version}` : ''}`);
  const provider = opts.provider ?? new MockProvider();
  const model = opts.model ?? 'mock';
  const testCases = store.listTestCases(promptName);
  const runs: Run[] = [];
  const errors: Array<{ testCase: string; error: string }> = [];
  for (const tc of testCases) {
    try {
      const r = await provider.complete({ system: version.text, input: tc.input, model });
      const run = store.addRun({
        versionId: version.id,
        testCaseId: tc.id,
        output: r.output,
        latencyMs: r.latencyMs,
        tokensIn: r.tokensIn,
        tokensOut: r.tokensOut,
        cost: costFor(model, r.tokensIn, r.tokensOut)
      });
      runs.push(run);
    } catch (err: any) {
      errors.push({ testCase: tc.name, error: err.message });
    }
  }
  return { version, runs, errors };
}
