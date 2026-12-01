---
name: wiring-board
description: Map one capability surface across every layer that restates it (docs, CLI commands, MCP/agent tools, HTTP/RPC/wire methods, SDK clients, tests, env vars, files and import trees), join the layers by exact names, call sites and imports with file:line anchors, and render an interactive wiring board with a file-system tree, glue matrix and verified findings. Use when asked to audit API/CLI/SDK/docs drift, map how a system is wired, find what is documented but missing or built but undocumented, trace one name through every layer, build a dependency or file-to-interface map, or give humans and agents a shared systems view of a repository.
license: MIT
compatibility: Any agent that can read files and run a shell. Scripts need Node.js 18+ and no packages; without Node, follow references/09-portability.md (manual mode).
metadata:
  version: "1.1.0"
  homepage: https://github.com/manutej/wiring-board
---

# Wiring board

One capability is usually restated in many places: a docs table, a CLI, agent tools, a wire router, three
client SDKs, tests, config. Each restatement drifts on its own. A wiring board puts every restatement
on one page: one box of dots per layer, a line for every join that has a file and line behind it, a
tree of where each name lives on disk, a matrix of what keeps each pair in sync, and findings a second
reviewer has re-checked. Humans read the page; agents read `report.md` and query the graph.

Everything here is literal-first: names come from regex or table extraction, joins are exact matches
after a declared normalisation, and every count is computed from the data, never typed in.

## Files in this skill

- `scripts/wiring-board.mjs`: the zero-dependency CLI (`init`, `presets`, `extract`, `build`, `validate`, `report`, `query`, `diff`, `render`, `serve`, `all`).
- `schemas/board.schema.json`, `schemas/overlay.schema.json`, `schemas/config.schema.json`: the typed contract (JSON Schema 2020-12).
- `assets/presets/*.json`: tested extractors (cobra, commander, click/typer/argparse, MCP tools, OpenAPI, gRPC, router switch, HTTP routes, env vars, Make targets, JS/Python/Go dependency trees).
- `assets/board-template.html`: the renderer. `assets/overlay.template.json`: the findings/glue skeleton.
- `assets/github/wiring-board.yml`: GitHub Actions workflow (job summary, sticky PR comment, code scanning, Pages). `assets/vscode/`: tasks and extension recommendations.
- `references/`: read the one a step names; do not load them all up front.

Run the CLI as `node <skill-dir>/scripts/wiring-board.mjs <command>` (below: `wb <command>`).

## Procedure

1. **Name the subject.** One repository at one commit, and the capability surface to map (e.g. "everything a user can do to a browser session"). If the request is vague, ask one question: which surfaces matter. Record `subject.repo` and `subject.commit` in the config.
2. **List the layers.** Run `wb init --root <repo>` to detect presets and write `wiring.config.json`. Then edit it: add the docs table or reference page as a `markdown-table` layer, add client SDK layers, delete layers that are noise. Each layer gets one-line `source` text saying how names are found. Concepts: `references/01-concepts.md`. Extractor recipes for ~30 ecosystems: `references/03-extractors.md`.
3. **Declare the joins.** For each pair that should agree, pick a join type: `exact` (same name after normalisation), `call-site` (a literal call inside the owner, e.g. a CLI command calling a tool), `cells` (a docs row names something per column), `import` (dependency tree). Choose the direction from the layer that should point at the other. Guidance and pitfalls: `references/04-joins.md`.
4. **Extract.** `wb extract --config wiring.config.json`. Every layer must find names; a layer with 0 is a broken pattern, not a fact. Spot-check two layers against `grep -c` by hand before trusting the counts.
5. **Read the report, not the graph.** `wb report .wiring/graph.json` gives counts per layer, what falls off at each join, and every unresolved call site, cell or import. `wb query .wiring/graph.json <name>` prints one name's restatement chain (like clicking a dot). This is the cheap view for agents; keep the full graph out of context.
6. **Find, then verify.** Turn unresolved references, names with no partner, and suspicious pairs into candidate findings, each with a repro command and anchors. A different agent or session (not the one that found it) re-runs every repro and marks it CONFIRMED, UNCERTAIN, INTENTIONAL or REFUTED; the lead re-checks every P1 by hand and quotes both sides. Drop refuted ones. Protocol, severities and prompts: `references/05-findings-protocol.md` and `references/08-orchestration.md`.
7. **Classify the glue.** For each layer pair, record what keeps it in sync today: `none`, `names` (a check that compares names only), `hand` (a hand-kept list or test), `construction` (one is generated from the other). Link the findings each gap explains. `references/06-glue-matrix.md`.
8. **Build, validate, render.** Write `.wiring/overlay.json` (start from `assets/overlay.template.json`), then `wb all --config wiring.config.json`. This writes `graph.json`, `board.json`, `report.md` and `wiring-board.html`, and checks the law ontology (unique ids, closed references, repo-relative anchors, P1 has two anchors plus confirmation, every finding reproducible). Unknown overlay keys are rejected, so typos surface. Then `wb validate .wiring/board.json --root <repo>` also checks that every anchored file exists. Fix every error; read every warning. Contract and laws: `references/02-board-contract.md`.
9. **Deliver where the reader is.** `all` also writes `board.md` (GitHub Markdown + Mermaid: PRs, issues, job summaries, Copilot Chat), `board.mmd` (Mermaid) and `board.sarif` (code-scanning alerts and PR annotations). In an editor chat, paste `board.md`; for the map, `wb serve .wiring` and open the URL in Simple Browser or a forwarded port; on GitHub, use `assets/github/wiring-board.yml`. Where each one shows up: `references/11-views.md`. Hand over the HTML board (self-contained, offline, light/dark, keyboard-accessible) and `report.md`. Lead with the P1s, say what the method cannot see (handler bodies, run-time names, parameter shapes unless extracted), and name the single cheapest glue that would have caught most findings. How to read and publish the board: `references/07-reading-the-board.md`.
10. **Keep it alive (optional).** Commit `wiring.config.json` and `.wiring/overlay.json`; in CI, run `wb extract` and `wb diff <baseline> <new> --fail`: it fails on drift (a name removed, an edge lost, a name newly orphaned, or a new unresolved reference), not on additions. Set `SOURCE_DATE_EPOCH` for byte-identical outputs. `references/09-portability.md`.

## Rules

- Never invent an anchor, a count or a quote. Every anchor is `repo-relative/path:line` and was read, not guessed; re-read the line before quoting it.
- Literal names first. If a layer builds names at run time, say so in its `source` and in `meta.method.cannotSee`; do not guess the names.
- The finder never verifies its own finding. With one agent, verify in a fresh context and say so.
- Counts on the page are derived by the renderer. Put in `meta.stats` only facts the graph cannot know (repo size, lines read).
- Keep reading budgets explicit (e.g. "≤400 lines per worker") and report when one was exceeded.
- Quotes are code, not secrets: never paste tokens, keys or personal data into evidence.
- Prefer one precise join over three fuzzy ones. A smeared join (every command in a file linked to every call in it) hides breaks; use `scope: "nearest-preceding"`.

## When the scripts cannot run

No Node.js, or a sandbox that blocks scripts: follow the same procedure by hand with `grep -rn`, write
`board.json` directly against `schemas/board.schema.json`, and render by pasting it into
`assets/board-template.html` in place of `__BOARD_JSON__` (replace every `<` with the six characters `\u003c`). See
`references/09-portability.md`. If the `references/` folder is missing (skill installed as a single
file), the full package lives at the homepage above.

Worked examples, including a seven-layer browser-automation audit and the bundled toy repository:
`references/10-worked-examples.md`. Views for GitHub, Copilot and editors: `references/11-views.md`.
Vocabulary: `references/glossary.md`.
