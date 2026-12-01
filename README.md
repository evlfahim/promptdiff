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

## Storage & CLI (step 2)
Data lives in a local SQLite database (default `./.promptdiff.db`, override with `--db <path>` or `PROMPT_DIFF_DB`).

```
promptdiff save <name> --text "..." [--file f] [--tag t]...   # save a new version
promptdiff list [--prompt <name>] [--json]                   # list prompts / versions
promptdiff load <name> [--version N] [--json]                 # load a version (latest by default)
promptdiff testcase add <prompt> <name> --input "..."         # add/update a test case
promptdiff testcase list <prompt> [--json]                    # list test cases
promptdiff replay <name> [--version N] [--provider mock|ollama|openai] [--model M] [--base-url U] [--json]
promptdiff compare <name> [--from N] [--to N] [--json]   # token/cost deltas vs previous version
promptdiff compare-outputs <name> [--from N] [--to N] [--threshold T] [--json]   # output similarity + regressions
promptdiff explain <name> [--from N] [--to N] [--provider mock|ollama|openai] [--json]   # why: what changed and why it matters
promptdiff check <name> [--from N] [--to N] [--threshold T] [--json]   # CI check: exit 1 on regression
promptdiff compare-outputs <name> ... [--ci]   # exit 1 on regression with --ci
```

CI mode: `check` (or `compare-outputs --ci`) exits 1 when any test case regresses below the threshold (default 0.5); `--json` emits a machine-readable result with `passed` and `regressions`. Exit code 2 = usage error, 1 = regression/error.

Schema: `prompts`, `versions` (auto-incremented per prompt), `test_cases`, `runs`.

## Web UI (step 10)
Start a local web UI (vanilla HTML/CSS/JS, no build step):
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
- Buttons: "Replay latest" (POST /api/prompts/<name>/replay) and "New version" (POST /api/prompts/<name>/save)

JSON API (all under /api):
- GET /api/prompts — list prompts
- GET /api/prompts/<name> — prompt + versions + test cases + runs
- GET /api/prompts/<name>/diff?from=N&to=N
- GET /api/prompts/<name>/compare?from=N&to=N
- GET /api/prompts/<name>/outputs?from=N&to=N
- GET /api/prompts/<name>/explain?from=N&to=N
- POST /api/prompts/<name>/replay  { version?, provider?, model? }
- POST /api/prompts/<name>/save    { text, tags? }
- POST /api/prompts/<name>/testcases { name, input }

## VS Code extension
The `promptdiff-vscode` package is a thin UI over `promptdiff-core`.

- Sidebar tree view (PromptDiff activity bar) lists prompts with latest version.
- Commands: `PromptDiff: Show Diff` (webview with unified diff, token/cost/similarity badges, heuristic "why" explanation), `PromptDiff: Replay Latest Version` (runs replay via MockProvider and refreshes the tree), `PromptDiff: Refresh`, `PromptDiff: Show Versions`.
- Config: `promptdiff.dbPath` (defaults to `./.promptdiff.db` in the workspace).

Build: `npm run build -w promptdiff-vscode`. Install locally with `code --install-extension` after packaging, or press F5 in VS Code with the extension folder open.
