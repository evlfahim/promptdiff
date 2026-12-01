import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Prompt {
  id: string;
  name: string;
  createdAt: string;
}

export interface PromptVersion {
  id: string;
  promptId: string;
  version: number;
  text: string;
  tags: string[];
  createdAt: string;
}

export interface TestCase {
  id: string;
  promptId: string;
  name: string;
  input: string;
  createdAt: string;
}

export interface Run {
  id: string;
  versionId: string;
  testCaseId: string | null;
  output: string;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  cost: number | null;
  createdAt: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS prompts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS versions (
  id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  text TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  UNIQUE(prompt_id, version)
);
CREATE TABLE IF NOT EXISTS test_cases (
  id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  input TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(prompt_id, name)
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  test_case_id TEXT REFERENCES test_cases(id) ON DELETE SET NULL,
  output TEXT NOT NULL,
  latency_ms INTEGER,
  tokens_in INTEGER,
  tokens_out INTEGER,
  cost REAL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_prompt ON versions(prompt_id);
CREATE INDEX IF NOT EXISTS idx_test_cases_prompt ON test_cases(prompt_id);
CREATE INDEX IF NOT EXISTS idx_runs_version ON runs(version_id);
`;

function rowToVersion(r: any): PromptVersion {
  return {
    id: r.id,
    promptId: r.prompt_id,
    version: r.version,
    text: r.text,
    tags: JSON.parse(r.tags || '[]'),
    createdAt: r.created_at
  };
}

export class PromptStore {
  private db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  // --- prompts ---
  savePrompt(name: string, text: string, tags: string[] = []): PromptVersion {
    const now = new Date().toISOString();
    let prompt = this.db.prepare('SELECT * FROM prompts WHERE name = ?').get(name) as any;
    if (!prompt) {
      const id = randomUUID();
      this.db.prepare('INSERT INTO prompts (id, name, created_at) VALUES (?, ?, ?)').run(id, name, now);
      prompt = { id, name, created_at: now };
    }
    const row = this.db.prepare('SELECT MAX(version) AS m FROM versions WHERE prompt_id = ?').get(prompt.id) as any;
    const version = (row?.m ?? 0) + 1;
    const id = randomUUID();
    this.db.prepare('INSERT INTO versions (id, prompt_id, version, text, tags, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, prompt.id, version, text, JSON.stringify(tags), now);
    return this.getVersionById(id)!;
  }

  getPrompt(name: string): Prompt | null {
    const r = this.db.prepare('SELECT * FROM prompts WHERE name = ?').get(name) as any;
    return r ? { id: r.id, name: r.name, createdAt: r.created_at } : null;
  }

  listPrompts(): Array<Prompt & { versionCount: number }> {
    const rows = this.db.prepare(`
      SELECT p.*, COUNT(v.id) AS version_count FROM prompts p
      LEFT JOIN versions v ON v.prompt_id = p.id
      GROUP BY p.id ORDER BY p.name
    `).all() as any[];
    return rows.map(r => ({ id: r.id, name: r.name, createdAt: r.created_at, versionCount: r.version_count }));
  }

  // --- versions ---
  getVersionById(id: string): PromptVersion | null {
    const r = this.db.prepare('SELECT * FROM versions WHERE id = ?').get(id) as any;
    return r ? rowToVersion(r) : null;
  }

  getVersion(promptName: string, version?: number): PromptVersion | null {
    const prompt = this.getPrompt(promptName);
    if (!prompt) return null;
    if (version === undefined) {
      const r = this.db.prepare('SELECT * FROM versions WHERE prompt_id = ? ORDER BY version DESC LIMIT 1').get(prompt.id) as any;
      return r ? rowToVersion(r) : null;
    }
    const r = this.db.prepare('SELECT * FROM versions WHERE prompt_id = ? AND version = ?').get(prompt.id, version) as any;
    return r ? rowToVersion(r) : null;
  }

  listVersions(promptName: string): PromptVersion[] {
    const prompt = this.getPrompt(promptName);
    if (!prompt) return [];
    const rows = this.db.prepare('SELECT * FROM versions WHERE prompt_id = ? ORDER BY version ASC').all(prompt.id) as any[];
    return rows.map(rowToVersion);
  }

  // --- test cases ---
  addTestCase(promptName: string, name: string, input: string): TestCase {
    const prompt = this.getPrompt(promptName);
    if (!prompt) throw new Error(`Prompt not found: ${promptName}`);
    const now = new Date().toISOString();
    const existing = this.db.prepare('SELECT * FROM test_cases WHERE prompt_id = ? AND name = ?').get(prompt.id, name) as any;
    if (existing) {
      this.db.prepare('UPDATE test_cases SET input = ?, created_at = ? WHERE id = ?').run(input, now, existing.id);
      return { id: existing.id, promptId: prompt.id, name, input, createdAt: now };
    }
    const id = randomUUID();
    this.db.prepare('INSERT INTO test_cases (id, prompt_id, name, input, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, prompt.id, name, input, now);
    return { id, promptId: prompt.id, name, input, createdAt: now };
  }

  listTestCases(promptName: string): TestCase[] {
    const prompt = this.getPrompt(promptName);
    if (!prompt) return [];
    const rows = this.db.prepare('SELECT * FROM test_cases WHERE prompt_id = ? ORDER BY name').all(prompt.id) as any[];
    return rows.map(r => ({ id: r.id, promptId: r.prompt_id, name: r.name, input: r.input, createdAt: r.created_at }));
  }

  // --- runs ---
  addRun(run: Omit<Run, 'id' | 'createdAt'>): Run {
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    this.db.prepare('INSERT INTO runs (id, version_id, test_case_id, output, latency_ms, tokens_in, tokens_out, cost, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, run.versionId, run.testCaseId, run.output, run.latencyMs, run.tokensIn, run.tokensOut, run.cost, createdAt);
    return { id, ...run, createdAt };
  }

  listRuns(versionId: string): Run[] {
    const rows = this.db.prepare('SELECT * FROM runs WHERE version_id = ? ORDER BY created_at ASC').all(versionId) as any[];
    return rows.map(r => ({
      id: r.id, versionId: r.version_id, testCaseId: r.test_case_id, output: r.output,
      latencyMs: r.latency_ms, tokensIn: r.tokens_in, tokensOut: r.tokens_out, cost: r.cost, createdAt: r.created_at
    }));
  }
}
