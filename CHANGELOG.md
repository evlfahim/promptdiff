# Changelog

## 0.1.0

Initial release.

- Local-first SQLite storage (prompts, versions, test cases, runs)
- Prompt versioning: save, tag, list, load
- Git-style unified diff of prompt text with line-level change markers
- Replay engine: run a prompt version against saved test cases via mock / Ollama / OpenAI-compatible providers, capturing output, latency and tokens
- Token & cost accounting: per-model pricing table, deltas vs previous version
- Output comparison: lexical diff + similarity score, regression flags
- Heuristic "why" explanation of what changed and why it matters
- CLI: save, list, load, diff, testcase add/list, replay, compare, compare-outputs, explain, check, serve — with JSON and human-readable output
- CI mode: exit code 1 on regression, 2 on usage error, JSON output for automation
- Local web UI: version history, diff view, replay results, token/cost deltas, JSON API
- VS Code extension: sidebar tree of prompt versions, diff webview, replay command, token/cost badges
- Dual ESM/CJS build of promptdiff-core for both ESM and CommonJS consumers
