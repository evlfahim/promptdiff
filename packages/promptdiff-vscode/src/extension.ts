import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext): void {
  const disposable = vscode.commands.registerCommand('promptdiff.showVersions', () => {
    vscode.window.showInformationMessage('PromptDiff: version tree coming soon');
  });
  context.subscriptions.push(disposable);
}

export function deactivate(): void {}
