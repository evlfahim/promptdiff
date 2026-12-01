# PromptDiff

> Local-first prompt version diff/replay for AI agents: store prompt versions and runs in a local SQLite/JSON store, replay against test cases, and show token, cost and output deltas with an explanation of what changed and why — CLI plus a VS Code plugin.

Task: PromptDiff: local-first prompt version diff/replay for AI agents showing token, cost and output deltas, better than prompt logs by showing what changed and why, later a VS Code plugin #productivity #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- Martinsoy/PromptDiff: no local-first storage, no cost tracking, no VS Code integration, requires API keys and network
- diffuse-systems/diffuse: inference-focused, not prompt-version-focused
- ShamanicArts/llm-git-commit: commit-message tool, not prompt diffing
- yuch85/word-ai-redliner: document redlining, not prompts

## Features
- Local-first: all data in a local SQLite/JSON store, no account, no cloud
- Prompt versioning: save, tag and diff prompt versions (system prompts, templates, agent instructions)
- Replay: re-run a prompt version against saved test cases and capture outputs
- Token and cost deltas: per-run token counts and estimated cost vs previous version
- Output diff: semantic similarity + lexical diff of outputs, flag regressions
- 'Why' explanation: LLM-assisted (or heuristic) summary of what changed and why it matters
- CI-friendly: exit codes and JSON output for automation
- VS Code plugin: sidebar showing prompt diffs, replay button, token/cost badges
- Works with local models (Ollama) and OpenAI-compatible APIs
- Git-style unified diff of prompt text

## Stack
TypeScript/Node (CLI + local web UI), SQLite (better-sqlite3) for local storage, VS Code extension (TypeScript) wrapping the same core logic

## Becoming a plugin
Core logic (storage, diff, replay, cost calc) lives in a standalone npm package (promptdiff-core) with a CLI; the VS Code plugin imports the same core and calls the CLI/library, so the plugin is a thin UI shell over the core

## Steps
- [x] 1. Set up npm workspace with promptdiff-core, promptdiff-cli and promptdiff-vscode packages plus a test runner (vitest)
- [x] 2. Implement local storage layer: SQLite schema for prompts, versions, runs, test cases; add save/load/list commands
- [x] 3. Implement prompt text diff: unified diff of two versions with line-level change markers
- [x] 4. Implement replay engine: run a prompt version against test cases via Ollama/OpenAI-compatible API, capture output, latency, tokens
- [x] 5. Implement token/cost accounting: per-model pricing table, compute deltas vs previous version
- [x] 6. Implement output comparison: lexical diff + optional semantic similarity (embeddings or heuristic fallback)
- [x] 7. Implement 'why' explanation: heuristic change summary (added/removed instructions, format changes) plus optional LLM-as-judge
- [x] 8. Build CLI commands: save, list, diff, replay, compare, explain with JSON and human-readable output
- [x] 9. Add CI mode: exit code 1 on regression, JSON output for automation
- [x] 10. Build local web UI (plain web/React or vanilla) showing version history, diff view, replay results, token/cost deltas
- [x] 11. Write VS Code extension: sidebar tree view of prompt versions, diff webview, replay command, token/cost badges
- [x] 12. Add end-to-end tests: save two versions, replay, compare, verify deltas and exit codes
- [x] 13. Write README: how to run CLI, how to run web UI, how to install/use the VS Code plugin
- [x] 14. Add a "require" export (or dual ESM/CJS build) to promptdiff-core so the CommonJS VS Code extension can load it
- [ ] 15. Make replay human output print test case names instead of raw UUIDs
- [ ] 16. Fail or warn in compare-outputs/check when there are no runs to compare
- [ ] 17. Make <2-version errors exit 2 (usage) consistently across compare/diff/explain/compare-outputs
