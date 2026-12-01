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
