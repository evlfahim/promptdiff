import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { PromptStore, diffTexts, compareVersions, compareOutputs, explainVersions, replayVersion, createProvider } from 'promptdiff-core';

const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PromptDiff</title><link rel="stylesheet" href="/style.css"></head>
<body>
<header><h1>PromptDiff</h1><span class="tag">local-first prompt diff/replay</span></header>
<div id="app"><aside id="sidebar"><h2>Prompts</h2><div id="prompt-list"></div></aside>
<main id="main"><div id="empty">Select a prompt to view history, diffs and replay results.</div></main></div>
<script src="/app.js"></script></body></html>`;

const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#0f1115;color:#e6e8ee}
header{display:flex;align-items:baseline;gap:12px;padding:14px 20px;border-bottom:1px solid #23262e;background:#14161c}
h1{font-size:20px;margin:0}.tag{color:#8b93a7;font-size:12px}
#app{display:flex;min-height:calc(100vh - 57px)}
#sidebar{width:260px;border-right:1px solid #23262e;padding:16px;background:#12141a;overflow-y:auto}
#sidebar h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#8b93a7;margin:0 0 10px}
.prompt-item{padding:10px;border-radius:8px;cursor:pointer;margin-bottom:6px;background:#1a1d25;border:1px solid transparent}
.prompt-item:hover{border-color:#3a4152}.prompt-item.active{border-color:#5b8cff;background:#1d2433}
.prompt-item .n{font-weight:600}.prompt-item .v{font-size:11px;color:#8b93a7}
main{flex:1;padding:24px;overflow-y:auto}
#empty{color:#8b93a7;margin-top:60px;text-align:center}
.card{background:#161922;border:1px solid #23262e;border-radius:10px;padding:16px;margin-bottom:16px}
.card h3{margin:0 0 10px;font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:#8b93a7}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;background:#23262e;margin-right:6px}
.badge.add{background:#12351f;color:#4ade80}.badge.del{background:#3a1a1a;color:#f87171}
.badge.ok{background:#12351f;color:#4ade80}.badge.bad{background:#3a1a1a;color:#f87171}
.badge.warn{background:#3a2f12;color:#fbbf24}
pre.diff{background:#0c0e12;border-radius:8px;padding:12px;overflow-x:auto;font-size:12px;line-height:1.5}
pre.diff .add{color:#4ade80}pre.diff .del{color:#f87171}pre.diff .ctx{color:#9aa3b5}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid #23262e}
button{background:#5b8cff;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;font-size:13px}
button.secondary{background:#23262e;color:#e6e8ee}
button:hover{filter:brightness(1.15)}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.metric{display:flex;gap:24px;flex-wrap:wrap}.metric div{font-size:12px;color:#8b93a7}.metric b{display:block;font-size:20px;color:#e6e8ee}
.pos{color:#4ade80}.neg{color:#f87171}
input,textarea,select{background:#0c0e12;color:#e6e8ee;border:1px solid #2a2e38;border-radius:8px;padding:8px;font-size:13px}
textarea{width:100%;min-height:70px;font-family:inherit}
.small{font-size:12px;color:#8b93a7}
`;

const JS = `
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let current = null;

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) { const t = await r.text(); throw new Error(t || r.statusText); }
  return r.json();
}

async function loadPrompts() {
  const prompts = await api('/api/prompts');
  $('#prompt-list').innerHTML = prompts.map(p => \`<div class="prompt-item" data-name="\${esc(p.name)}"><div class="n">\${esc(p.name)}</div><div class="v">\${p.versionCount} version(s)</div></div>\`).join('') || '<div class="small">No prompts yet.</div>';
  document.querySelectorAll('.prompt-item').forEach(el => el.onclick = () => selectPrompt(el.dataset.name));
}

async function selectPrompt(name) {
  current = name;
  document.querySelectorAll('.prompt-item').forEach(el => el.classList.toggle('active', el.dataset.name === name));
  const main = $('#main');
  main.innerHTML = '<div class="small">Loading…</div>';
  try {
    const d = await api('/api/prompts/' + encodeURIComponent(name));
    render(d);
  } catch (e) { main.innerHTML = '<div class="card">Error: ' + esc(e.message) + '</div>'; }
}

function fmtCost(n){ return '$' + (n ?? 0).toFixed(6); }
function fmtDelta(n, fmt){ const s = n >= 0 ? '+' : ''; return s + fmt(n); }

function render(d) {
  const main = $('#main');
  const versions = d.versions;
  const latest = versions[versions.length - 1];
  const prev = versions.length >= 2 ? versions[versions.length - 2] : null;
  let html = \`<div class="card"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">\${esc(d.prompt.name)}</h2><div class="small">\${versions.length} version(s), \${d.testCases.length} test case(s)</div></div>
  <div class="row"><button class="secondary" onclick="replay()">Replay latest</button><button class="secondary" onclick="showSave()">New version</button></div></div></div>\`;

  // version history
  html += '<div class="card"><h3>Version history</h3><table><thead><tr><th>#</th><th>Created</th><th>Tags</th><th>Lines</th></tr></thead><tbody>';
  for (const v of [...versions].reverse()) {
    html += \`<tr><td>v\${v.version}</td><td class="small">\${esc(v.createdAt)}</td><td>\${v.tags.map(t => '<span class="badge">' + esc(t) + '</span>').join('')}</td><td>\${v.text.split('\\n').length}</td></tr>\`;
  }
  html += '</tbody></table></div>';

  if (prev && latest) {
    html += \`<div class="card"><h3>Diff v\${prev.version} → v\${latest.version}</h3><pre class="diff" id="diff">loading…</pre></div>\`;
    html += \`<div class="card"><h3>Token / cost delta</h3><div id="compare" class="small">loading…</div></div>\`;
    html += \`<div class="card"><h3>Output comparison</h3><div id="outputs" class="small">loading…</div></div>\`;
    html += \`<div class="card"><h3>Why it changed</h3><div id="explain" class="small">loading…</div></div>\`;
  }

  // test cases
  html += '<div class="card"><h3>Test cases</h3>';
  if (!d.testCases.length) html += '<div class="small">No test cases yet.</div>';
  for (const tc of d.testCases) html += \`<div class="small" style="margin-bottom:6px"><b>\${esc(tc.name)}</b> — \${esc(tc.input.slice(0, 120))}</div>\`;
  html += '</div>';

  // runs for latest
  const runs = d.runs.filter(r => r.versionId === latest?.id);
  html += \`<div class="card"><h3>Latest runs (v\${latest?.version ?? '-'})</h3>\`;
  if (!runs.length) html += '<div class="small">No runs yet. Click "Replay latest".</div>';
  else {
    html += '<table><thead><tr><th>Test case</th><th>Latency</th><th>Tokens in/out</th><th>Cost</th></tr></thead><tbody>';
    for (const r of runs) {
      const tc = d.testCases.find(t => t.id === r.testCaseId);
      html += \`<tr><td>\${esc(tc?.name ?? r.testCaseId ?? '?')}</td><td>\${r.latencyMs ?? '-'}ms</td><td>\${r.tokensIn ?? '-'}/\${r.tokensOut ?? '-'}</td><td>\${fmtCost(r.cost)}</td></tr>\`;
    }
    html += '</tbody></table>';
  }
  html += '</div>';

  main.innerHTML = html;

  if (prev && latest) {
    api('/api/prompts/' + encodeURIComponent(d.prompt.name) + '/diff?from=' + prev.version + '&to=' + latest.version)
      .then(diff => {
        $('#diff').innerHTML = diff.lines.map(l => \`<span class="\${l.op === 'add' ? 'add' : l.op === 'del' ? 'del' : 'ctx'}">\${l.op === 'add' ? '+' : l.op === 'del' ? '-' : ' '}\${esc(l.text)}</span>\`).join('\\n');
      }).catch(e => { $('#diff').textContent = 'Error: ' + e.message; });
    api('/api/prompts/' + encodeURIComponent(d.prompt.name) + '/compare?from=' + prev.version + '&to=' + latest.version)
      .then(c => {
        const dd = c.delta;
        $('#compare').innerHTML = \`<div class="metric">
          <div>Tokens<b>\${dd.from.totalTokens} → \${dd.to.totalTokens}</b><span class="\${dd.deltaTotalTokens >= 0 ? 'neg' : 'pos'}">\${fmtDelta(dd.deltaTotalTokens, n => n)}\${dd.tokensPct !== null ? ' (' + dd.tokensPct.toFixed(1) + '%)' : ''}</span></div>
          <div>Cost<b>\${fmtCost(dd.from.cost)} → \${fmtCost(dd.to.cost)}</b><span class="\${dd.deltaCost >= 0 ? 'neg' : 'pos'}">\${fmtDelta(dd.deltaCost, n => '$' + n.toFixed(6))}\${dd.costPct !== null ? ' (' + dd.costPct.toFixed(1) + '%)' : ''}</span></div>
          <div>Latency<b>\${dd.from.latencyMs}ms → \${dd.to.latencyMs}ms</b><span class="\${dd.deltaLatencyMs >= 0 ? 'neg' : 'pos'}">\${fmtDelta(dd.deltaLatencyMs, n => n + 'ms')}</span></div>
          <div>Runs<b>\${dd.from.runs} → \${dd.to.runs}</b></div></div>\`;
      }).catch(e => { $('#compare').textContent = 'Error: ' + e.message; });
    api('/api/prompts/' + encodeURIComponent(d.prompt.name) + '/outputs?from=' + prev.version + '&to=' + latest.version)
      .then(o => {
        const rows = o.comparisons.map(c => \`<tr><td>\${esc(c.testCaseName)}</td><td>\${c.similarity.toFixed(3)}</td><td><span class="badge \${c.similarity >= o.threshold ? 'ok' : 'bad'}">\${c.similarity >= o.threshold ? 'ok' : 'regression'}</span></td></tr>\`).join('');
        $('#outputs').innerHTML = \`<div class="small">avg similarity \${o.avgSimilarity.toFixed(3)} (\${esc(o.method)}), threshold \${o.threshold}</div><table><thead><tr><th>Test case</th><th>Similarity</th><th>Status</th></tr></thead><tbody>\${rows}</tbody></table>\`;
      }).catch(e => { $('#outputs').textContent = 'Error: ' + e.message; });
    api('/api/prompts/' + encodeURIComponent(d.prompt.name) + '/explain?from=' + prev.version + '&to=' + latest.version)
      .then(x => { $('#explain').innerHTML = '<pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;margin:0">' + esc(x.heuristic) + '</pre>'; })
      .catch(e => { $('#explain').textContent = 'Error: ' + e.message; });
  }
}

async function replay() {
  if (!current) return;
  const btn = document.querySelector('main button');
  try {
    await api('/api/prompts/' + encodeURIComponent(current) + '/replay', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
    await selectPrompt(current);
  } catch (e) { alert('Replay failed: ' + e.message); }
}

function showSave() {
  const text = prompt('New version text:');
  if (!text) return;
  api('/api/prompts/' + encodeURIComponent(current) + '/save', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ text }) })
    .then(() => selectPrompt(current)).catch(e => alert('Save failed: ' + e.message));
}

loadPrompts();
`;

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return {}; }
}

export function createWebServer(store: PromptStore) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;
      if (req.method === 'GET' && path === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(HTML); return;
      }
      if (req.method === 'GET' && path === '/style.css') {
        res.writeHead(200, { 'Content-Type': 'text/css' }); res.end(CSS); return;
      }
      if (req.method === 'GET' && path === '/app.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(JS); return;
      }
      if (req.method === 'GET' && path === '/api/prompts') {
        sendJson(res, 200, store.listPrompts()); return;
      }
      const m = path.match(/^\/api\/prompts\/([^/]+)(\/.*)?$/);
      if (m) {
        const name = decodeURIComponent(m[1]);
        const sub = m[2] ?? '';
        if (req.method === 'GET' && sub === '') {
          const prompt = store.getPrompt(name);
          if (!prompt) { sendJson(res, 404, { error: 'not found' }); return; }
          const versions = store.listVersions(name);
          const testCases = store.listTestCases(name);
          const runs = versions.flatMap(v => store.listRuns(v.id));
          sendJson(res, 200, { prompt, versions, testCases, runs }); return;
        }
        if (req.method === 'GET' && sub === '/diff') {
          const versions = store.listVersions(name);
          if (versions.length < 2) { sendJson(res, 400, { error: 'need 2 versions' }); return; }
          const fromN = url.searchParams.get('from') ? Number(url.searchParams.get('from')) : versions[versions.length - 2].version;
          const toN = url.searchParams.get('to') ? Number(url.searchParams.get('to')) : versions[versions.length - 1].version;
          const from = store.getVersion(name, fromN)!; const to = store.getVersion(name, toN)!;
          sendJson(res, 200, diffTexts(from.text, to.text, `v${from.version}`, `v${to.version}`)); return;
        }
        if (req.method === 'GET' && sub === '/compare') {
          const r = compareVersions(store, name, url.searchParams.get('from') ? Number(url.searchParams.get('from')) : undefined, url.searchParams.get('to') ? Number(url.searchParams.get('to')) : undefined);
          sendJson(res, 200, r); return;
        }
        if (req.method === 'GET' && sub === '/outputs') {
          const r = await compareOutputs(store, name, { fromVersion: url.searchParams.get('from') ? Number(url.searchParams.get('from')) : undefined, toVersion: url.searchParams.get('to') ? Number(url.searchParams.get('to')) : undefined });
          sendJson(res, 200, r); return;
        }
        if (req.method === 'GET' && sub === '/explain') {
          const r = await explainVersions(store, name, url.searchParams.get('from') ? Number(url.searchParams.get('from')) : undefined, url.searchParams.get('to') ? Number(url.searchParams.get('to')) : undefined);
          sendJson(res, 200, r); return;
        }
        if (req.method === 'POST' && sub === '/replay') {
          const body = await readBody(req);
          const provider = createProvider({ provider: body.provider ?? process.env.PROMPT_DIFF_PROVIDER, baseUrl: body.baseUrl, model: body.model, apiKey: body.apiKey });
          const r = await replayVersion(store, name, { version: body.version, provider, model: body.model });
          sendJson(res, 200, r); return;
        }
        if (req.method === 'POST' && sub === '/save') {
          const body = await readBody(req);
          if (!body.text) { sendJson(res, 400, { error: 'text required' }); return; }
          const v = store.savePrompt(name, body.text, body.tags ?? []);
          sendJson(res, 200, v); return;
        }
        if (req.method === 'POST' && sub === '/testcases') {
          const body = await readBody(req);
          if (!body.name || !body.input) { sendJson(res, 400, { error: 'name and input required' }); return; }
          const tc = store.addTestCase(name, body.name, body.input);
          sendJson(res, 200, tc); return;
        }
      }
      sendJson(res, 404, { error: 'not found' });
    } catch (err: any) {
      sendJson(res, 400, { error: err.message });
    }
  });
}

export function serveWeb(store: PromptStore, port: number): Promise<{ port: number; close: () => void }> {
  return new Promise((resolvePromise) => {
    const server = createWebServer(store);
    server.listen(port, () => {
      const addr = server.address();
      const actual = typeof addr === 'object' && addr ? addr.port : port;
      resolvePromise({ port: actual, close: () => server.close() });
    });
  });
}
