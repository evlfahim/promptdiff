import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PromptStore } from 'promptdiff-core';
import { serveWeb } from '../src/web.js';

let dir: string; let db: string; let handle: any;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'promptdiff-web-')); db = join(dir, 't.db'); });
afterEach(() => { handle?.close(); rmSync(dir, { recursive: true, force: true }); });

async function get(path: string) { const r = await fetch(`http://127.0.0.1:${handle.port}${path}`); return { status: r.status, body: await r.json() }; }

describe('web UI server', () => {
  it('serves HTML and API endpoints', async () => {
    const store = new PromptStore(db);
    store.savePrompt('demo', 'v1 text');
    store.savePrompt('demo', 'v2 text');
    store.addTestCase('demo', 'tc1', 'hello');
    handle = await serveWeb(store, 0);

    const html = await fetch(`http://127.0.0.1:${handle.port}/`);
    expect(html.status).toBe(200);
    expect(await html.text()).toContain('PromptDiff');

    const prompts = await get('/api/prompts');
    expect(prompts.body[0].name).toBe('demo');

    const detail = await get('/api/prompts/demo');
    expect(detail.body.versions).toHaveLength(2);

    const diff = await get('/api/prompts/demo/diff');
    expect(diff.body.lines.length).toBeGreaterThan(0);

    const compare = await get('/api/prompts/demo/compare');
    expect(compare.body.delta).toBeDefined();

    const explain = await get('/api/prompts/demo/explain');
    expect(explain.body.heuristic).toBeTruthy();

    store.close();
  });

  it('saves a new version via POST', async () => {
    const store = new PromptStore(db);
    store.savePrompt('demo', 'v1');
    handle = await serveWeb(store, 0);
    const r = await fetch(`http://127.0.0.1:${handle.port}/api/prompts/demo/save`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'v2' })
    });
    expect(r.status).toBe(200);
    const v = await r.json();
    expect(v.version).toBe(2);
    store.close();
  });
});
