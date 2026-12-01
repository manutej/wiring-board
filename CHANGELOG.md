# Changelog

## 1.1.0 (2026-12-01)

Views for GitHub, Copilot and editors.

- `render --format md`: GitHub-flavoured Markdown with a Mermaid layer diagram, P1 evidence, findings, join gaps, unresolved references, glue and a file tree; line links via `--link-base` (inferred from a GitHub `subject`), `--path-prefix`, `--max-chars` trimming for PR comments.
- `render --format mermaid` and `query <name> --format mermaid`.
- `render --format sarif`: SARIF 2.1.0 for GitHub code scanning and SARIF viewers, with stable fingerprints, related locations and suppressions for intentional findings; `--orphans` adds orphan names as notes.
- `serve`: read-only local server for VS Code / Cursor Simple Browser, Codespaces and dev-container ports.
- `all` now writes `board.md`, `board.mmd` and `board.sarif` beside the HTML; `--out -` prints to stdout.
- `assets/github/wiring-board.yml`: job summary, sticky PR comment, code scanning, artifact, drift gate, optional Pages. `assets/vscode/`: tasks and extension recommendations.
- Copilot: prompt file `/wiring-board`, custom agent updated with per-surface delivery; `references/11-views.md`.
- This repository's `example-board` workflow publishes the toy board to the job summary and, when enabled, to GitHub Pages.
- Fix: Markdown escaping escapes backslashes before pipes, so cells cannot split.

## 1.0.0 (2026-12-01)

First open-source release, generalised from a seven-layer wiring board built for a browser-automation project.

- Agent Skill `wiring-board` (Agent Skills format) with SKILL.md and 11 references.
- Zero-dependency CLI: `init`, `presets`, `extract`, `build`, `validate`, `report`, `query`, `diff`, `render`, `all`.
- Extractors: `regex`, `markdown-table`, `files`. Joins: `exact`, `call-site` (nearest-preceding or file scope), `cells`, `import`; hand-verified overlay edges.
- 13 tested presets: cobra, commander/yargs, click/typer/argparse, MCP tools, OpenAPI, gRPC, router switch, HTTP routes, env vars, Make targets, JS/Python/Go dependency trees.
- Board contract as JSON Schema 2020-12 and a two-level law ontology (5 global laws, 12 local laws).
- Self-contained HTML board: wiring map, file-system tree, spotlights, per-layer bars with join gaps, glue matrix, heatmap, findings explorer, method box; light/dark; keyboard; mobile.
- Hardened after an independent review (20 findings): anchors on the name's line for `^\s*` patterns, doc-table names keep inner underscores, Python `from pkg import mod` and `src/` layouts, TS ESM `.js`→`.ts`, nested `go.mod`, overlay schema, more laws (G6, distinct P1 anchors, duplicate joins/dimensions), drift-only `diff --fail`, gitignore-style globs, renderer enum sanitising and hub-node caps, reproducible `SOURCE_DATE_EPOCH` output.
- Installer for Agents/Copilot/Codex/Claude/Cursor/Gemini locations; `.skill` packer; Copilot custom agent; CI on Linux, macOS and Windows with Node 18/20/22.
