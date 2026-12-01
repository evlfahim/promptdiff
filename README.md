# PromptDiff

Local-first prompt version diff/replay for AI agents — store prompt versions and runs in a local SQLite database, replay versions against test cases, and see token, cost and output deltas with an explanation of what changed and why.

![Desktop web UI](docs/screenshots/desktop.png)
![Mobile web UI](docs/screenshots/mobile.png)

No account, no cloud, no API keys required — the mock provider works out of the box.

## Why PromptDiff?

| Tool | Local-first | Cost tracking | VS Code | Prompt-version focused |
| --- | --- | --- | --- | --- |
| **PromptDiff** | ✅ SQLite, no account | ✅ per-model pricing, deltas | ✅ extension | ✅ |
| Martinsoy/PromptDiff | ❌ | ❌ | ❌ | ✅ |
| diffuse-systems/diffuse | ❌ | ❌ | ❌ | ❌ (inference-focused) |
| ShamanicArts/llm-git-commit | ❌ | ❌ | ❌ | ❌ (commit messages) |
| yuch85/word-ai-redliner | ❌ | ❌ | ❌ | ❌ (document redlining) |

## Features

- **Local-first**: all data in a local SQLite store — no account, no cloud
- **Prompt versioning**: save, tag and diff prompt versions (system prompts, templates, agent instructions)
- **Replay**: re-run a prompt version against saved test cases, capturing output, latency and tokens
- **Token & cost deltas**: per-model pricing table, estimated cost vs previous version
- **Output diff**: lexical diff + similarity score, regression flags
- **"Why" explanation**: heuristic summary of what changed and why it matters (added/removed instructions, format changes)
- **CI-friendly**: exit codes and JSON output for automation
- **VS Code plugin**: sidebar tree of prompt versions, diff webview, replay command, token/cost badges
- **Local models**: works with Ollama and OpenAI-compatible APIs
- **Git-style unified diff** of prompt text

## Install & run

Requires Node.js >= 20 and npm >= 10.

```
npm install
npm run build
npm test
```

The CLI is available via the workspace bin (`promptdiff`) or directly:

```
node packages/promptdiff-cli/dist/cli.js --help
```

### CLI

Data lives in a local SQLite database (default `./.promptdiff.db`, override with `--db <path>` or `PROMPT_DIFF_DB`).

```
promptdiff save <name> --text "..." [--file f] [--tag t]...
promptdiff list [--prompt <name>] [--json]
promptdiff load <name> [--version N] [--json]
promptdiff diff <name> [--from N] [--to N] [--json]
promptdiff testcase add <prompt> <name> --input "..."
promptdiff testcase list <prompt> [--json]
promptdiff replay <name> [--version N] [--provider mock|ollama|openai] [--model M] [--base-url U] [--json]
promptdiff compare <name> [--from N] [--to N] [--json]
promptdiff compare-outputs <name> [--from N] [--to N] [--threshold T] [--ci] [--json]
promptdiff explain <name> [--from N] [--to N] [--provider mock|ollama|openai] [--json]
promptdiff check <name> [--from N] [--to N] [--threshold T] [--json]
promptdiff serve [--port N]
```

Providers: `mock` (default, deterministic, no network), `ollama` (local models), `openai` (OpenAI-compatible API, needs `OPENAI_API_KEY`).

### CI mode

`check` (or `compare-outputs --ci`) exits **1** when any test case regresses below the similarity threshold (default 0.5), **2** on usage error, **0** otherwise. `--json` emits `{ passed, regressions, avgSimilarity }` for automation.

```
promptdiff check my-prompt --json || echo "regression detected"
```

### Web UI

```
promptdiff serve [--port N]   # default port 4173, or PORT env
```

Then open http://localhost:4173. The UI shows prompt list, version history, unified diff, token/cost/latency deltas, output similarity + regression badges, heuristic "why" explanation, test cases and latest runs, with "Replay latest" and "New version" buttons. A JSON API is available under `/api` (see `packages/promptdiff-cli/src/web.ts`).

### VS Code extension

The `promptdiff-vscode` package is a thin UI over `promptdiff-core`.

```
npm run build -w promptdiff-vscode
cd packages/promptdiff-vscode && npx @vscode/vsce package
code --install-extension promptdiff-vscode-0.1.0.vsix
```

Or press **F5** with the `packages/promptdiff-vscode` folder open. Uses the PromptDiff activity bar icon (sidebar tree of prompts), commands `PromptDiff: Show Versions`, `PromptDiff: Refresh`, `PromptDiff: Show Diff` (webview with diff, badges, explanation) and `PromptDiff: Replay Latest Version`. Config: `promptdiff.dbPath`.

## Tests

```
npm test          # vitest
npm run typecheck
```

## Architecture

- `packages/promptdiff-core` — storage, diff, replay, cost calc, output comparison, explain (standalone npm package, dual ESM/CJS build)
- `packages/promptdiff-cli` — `promptdiff` CLI + local web UI
- `packages/promptdiff-vscode` — VS Code extension (thin UI over `promptdiff-core`)

Storage schema: SQLite tables `prompts`, `versions` (auto-incremented per prompt), `test_cases`, `runs`.

## Becoming a plugin

Core logic (storage, diff, replay, cost calc) lives in the standalone `promptdiff-core` npm package. The CLI and the VS Code extension both consume it — the extension is a thin UI shell that imports the same core, so any new UI (web, editor, CI) can be built on the same core without duplicating logic.
