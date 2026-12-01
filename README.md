# PromptDiff

Local-first prompt version diff/replay for AI agents.

## Layout
- `packages/promptdiff-core` — storage, diff, replay, cost calc (standalone npm package)
- `packages/promptdiff-cli` — `promptdiff` CLI
- `packages/promptdiff-vscode` — VS Code extension (thin UI over core)

## Develop
```
npm install
npm run build
npm test
```

## CLI
```
node packages/promptdiff-cli/dist/cli.js --help
```
