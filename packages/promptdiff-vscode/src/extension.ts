import * as vscode from 'vscode';
import * as path from 'node:path';
import { PromptStore, replayVersion, MockProvider } from 'promptdiff-core';
import { listPromptSummaries, summarizePrompt, renderDiffHtml, renderSummaryHtml, type PromptSummary } from './model.js';

function dbPath(): string {
  const cfg = vscode.workspace.getConfiguration('promptdiff');
  const configured = cfg.get<string>('dbPath');
  if (configured) return path.resolve(configured);
  const folder = vscode.workspace.workspaceFolders?.[0];
  return path.join(folder ? folder.uri.fsPath : process.cwd(), '.promptdiff.db');
}

class PromptTreeItem extends vscode.TreeItem {
  constructor(public readonly summary: PromptSummary) {
    super(summary.name, vscode.TreeItemCollapsibleState.None);
    this.description = summary.latestVersion ? `v${summary.latestVersion}` : 'no versions';
    this.tooltip = summary.latestText ?? 'No versions yet';
    this.contextValue = 'prompt';
    this.iconPath = new vscode.ThemeIcon('symbol-namespace');
  }
}

class PromptTreeProvider implements vscode.TreeDataProvider<PromptTreeItem> {
  private _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChange.event;
  constructor(private readonly getStore: () => PromptStore) {}
  refresh(): void { this._onDidChange.fire(); }
  async getChildren(): Promise<PromptTreeItem[]> {
    const store = this.getStore();
    try {
      const summaries = await listPromptSummaries(store);
      return summaries.map(s => new PromptTreeItem(s));
    } finally { store.close(); }
  }
  async getTreeItem(item: PromptTreeItem): Promise<vscode.TreeItem> { return item; }
}

class DiffWebviewPanel {
  public static current: DiffWebviewPanel | undefined;
  private constructor(private readonly panel: vscode.WebviewPanel, private readonly store: PromptStore) {}
  static async show(store: PromptStore, name: string): Promise<void> {
    if (DiffWebviewPanel.current) {
      DiffWebviewPanel.current.panel.reveal(vscode.ViewColumn.One);
      await DiffWebviewPanel.current.update(name);
      return;
    }
    const panel = vscode.window.createWebviewPanel('promptdiff.diff', 'PromptDiff', vscode.ViewColumn.One, { enableScripts: true });
    DiffWebviewPanel.current = new DiffWebviewPanel(panel, store);
    panel.onDidDispose(() => { DiffWebviewPanel.current = undefined; });
    await DiffWebviewPanel.current.update(name);
  }
  private async update(name: string): Promise<void> {
    const summary = await summarizePrompt(this.store, name);
    this.panel.title = `PromptDiff: ${name}`;
    this.panel.webview.html = renderHtml(summary);
  }
}

function renderHtml(s: PromptSummary): string {
  const nonce = Math.random().toString(36).slice(2);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 16px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--vscode-descriptionForeground); margin: 20px 0 6px; }
  .badges { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
  .badge { padding: 2px 8px; border-radius: 10px; font-size: 12px; font-weight: 600; }
  .badge.tok { background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .badge.cost { background: #2e7d32; color: #fff; }
  .badge.sim { background: #1565c0; color: #fff; }
  .diff { font-family: var(--vscode-editor-font-family); font-size: 12px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; overflow: hidden; }
  .line { display: flex; padding: 1px 6px; white-space: pre-wrap; }
  .line.add { background: rgba(46,125,50,0.25); }
  .line.del { background: rgba(198,40,40,0.25); }
  .sign { width: 16px; flex: 0 0 16px; opacity: 0.8; }
  .why { white-space: pre-wrap; background: var(--vscode-textCodeBlock-background); padding: 10px; border-radius: 6px; font-size: 13px; }
  .muted { color: var(--vscode-descriptionForeground); }
</style></head><body>
  <h1>${escapeHtml(s.name)}</h1>
  <div class="muted">${s.versionCount} version(s) · latest v${s.latestVersion ?? '—'}</div>
  ${renderSummaryHtml(s)}
  <h3>Diff</h3>
  ${renderDiffHtml(s.diff)}
</body></html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function activate(context: vscode.ExtensionContext): void {
  const store = () => new PromptStore(dbPath());
  const treeProvider = new PromptTreeProvider(store);
  const tree = vscode.window.createTreeView('promptdiff.prompts', { treeDataProvider: treeProvider });
  context.subscriptions.push(tree);

  const refresh = () => treeProvider.refresh();

  context.subscriptions.push(
    vscode.commands.registerCommand('promptdiff.refresh', refresh),
    vscode.commands.registerCommand('promptdiff.showDiff', async (item?: PromptTreeItem) => {
      const name = item?.summary.name ?? await pickPrompt(store);
      if (!name) return;
      const s = store();
      try { await DiffWebviewPanel.show(s, name); } finally { s.close(); }
    }),
    vscode.commands.registerCommand('promptdiff.replay', async (item?: PromptTreeItem) => {
      const name = item?.summary.name ?? await pickPrompt(store);
      if (!name) return;
      const s = store();
      try {
        const result = await replayVersion(s, name, { provider: new MockProvider(), model: 'mock' });
        vscode.window.showInformationMessage(`PromptDiff: replayed ${name} v${result.version.version} — ${result.runs.length} run(s), ${result.errors.length} error(s)`);
        refresh();
      } catch (err: any) {
        vscode.window.showErrorMessage(`PromptDiff replay failed: ${err.message}`);
      } finally { s.close(); }
    }),
    vscode.commands.registerCommand('promptdiff.showVersions', () => {
      vscode.commands.executeCommand('promptdiff.prompts.focus');
    })
  );
}

async function pickPrompt(store: () => PromptStore): Promise<string | undefined> {
  const s = store();
  try {
    const prompts = s.listPrompts();
    if (!prompts.length) { vscode.window.showInformationMessage('PromptDiff: no prompts yet. Save one via the CLI first.'); return undefined; }
    const picked = await vscode.window.showQuickPick(prompts.map(p => ({ label: p.name, description: `${p.versionCount} version(s)` })), { placeHolder: 'Select a prompt' });
    return picked?.label;
  } finally { s.close(); }
}

export function deactivate(): void {}
