# PromptDiff

Local-first prompt version diff/replay for AI agents. Store prompt versions and runs in a local SQLite database, replay versions against test cases, and see token, cost and output deltas — plus an explanation of what changed and why. CLI, local web UI, and a VS Code extension.

No account, no cloud, no API keys required (mock provider works out of the box).

## Layout

- `packages/promptdiff-core` — storage, diff, replay, cost calc, output comparison, explain (standalone npm package)
- `packages/promptdiff-cli` — `promptdiff` CLI + local web UI
- `packages/promptdiff-vscode` — VS Code extension (thin UI over `promptdiff-core`)

## Requirements

- Node.js >= 20
- npm >= 10

## Install & build

```
npm install
npm run build
npm test
```

The CLI is available via the workspace bin (`promptdiff`) or directly:

```
node packages/promptdiff-cli/dist/cli.js --help
```

## CLI

Data lives in a local SQLite database (default `./.promptdiff.db`, override with `--db <path>` or `PROMPT_DIFF_DB`).

```
promptdiff save <name> --text "..." [--file f] [--tag t]...   # save a new version
promptdiff list [--prompt <name>] [--json]                   # list prompts / versions
promptdiff load <name> [--version N] [--json]                 # load a version (latest by default)
promptdiff diff <name> [--from N] [--to N] [--json]           # unified diff of two versions
promptdiff testcase add <prompt> <name> --input "..."         # add/update a test case
promptdiff testcase list <prompt> [--json]                    # list test cases
promptdiff replay <name> [--version N] [--provider mock|ollama|openai] [--model M] [--base-url U] [--json]
promptdiff compare <name> [--from N] [--to N] [--json]        # token/cost/latency deltas vs previous version
promptdiff compare-outputs <name> [--from N] [--to N] [--threshold T] [--ci] [--json]
promptdiff explain <name> [--from N] [--to N] [--provider mock|ollama|openai] [--json]
promptdiff check <name> [--from N] [--to N] [--threshold T] [--json]   # CI check
promptdiff serve [--port N]                                   # local web UI
```

Providers: `mock` (default, deterministic, no network), `ollama` (local models), `openai` (OpenAI-compatible API, needs `OPENAI_API_KEY`).

### CI mode

`check` (or `compare-outputs --ci`) exits **1** when any test case regresses below the similarity threshold (default 0.5), **2** on usage error, **0** otherwise. `--json` emits `{ passed, regressions, avgSimilarity }` for automation.

```
promptdiff check my-prompt --json || echo "regression detected"
```

## Web UI

```
promptdiff serve [--port N]   # default port 4173, or PORT env
```

Then open http://localhost:4173. The UI shows:

- Prompt list (sidebar) with version counts
- Version history table
- Unified diff of the latest two versions
- Token/cost/latency deltas (compare)
- Output similarity + regression badges (compare-outputs)
- Heuristic "why" explanation
- Test cases and latest runs (latency, tokens, cost)
- Buttons: "Replay latest" and "New version"

JSON API (all under `/api`):

- `GET /api/prompts` — list prompts
- `GET /api/prompts/<name>` — prompt + versions + test cases + runs
- `GET /api/prompts/<name>/diff?from=N&to=N`
- `GET /api/prompts/<name>/compare?from=N&to=N`
- `GET /api/prompts/<name>/outputs?from=N&to=N`
- `GET /api/prompts/<name>/explain?from=N&to=N`
- `POST /api/prompts/<name>/replay` — body `{ version?, provider?, model? }`
- `POST /api/prompts/<name>/save` — body `{ text, tags? }`
- `POST /api/prompts/<name>/testcases` — body `{ name, input }`

## VS Code extension

The `promptdiff-vscode` package is a thin UI over `promptdiff-core`.

**Install (local):**

```
npm run build -w promptdiff-vscode
```

Then either press **F5** in VS Code with the `packages/promptdiff-vscode` folder open (Extension Development Host), or package and install:

```
cd packages/promptdiff-vscode
npx @vscode/vsce package
code --install-extension promptdiff-vscode-0.1.0.vsix
```

**Use:**

- The PromptDiff activity bar icon shows a sidebar tree of prompts with their latest version.
- Commands (Command Palette): `PromptDiff: Show Versions`, `PromptDiff: Refresh`, `PromptDiff: Show Diff` (webview with unified diff, token/cost/similarity badges and heuristic "why" explanation), `PromptDiff: Replay Latest Version` (replays via MockProvider and refreshes the tree).
- Config: `promptdiff.dbPath` (defaults to `./.promptdiff.db` in the workspace).

## Storage schema

SQLite tables: `prompts`, `versions` (auto-incremented per prompt), `test_cases`, `runs`.

## Development

```
npm test          # vitest
npm run typecheck
npm run build
```
