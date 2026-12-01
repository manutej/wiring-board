# wiring-board

**See how one capability is wired through every layer of a system, and where the wiring breaks.**

Most systems restate the same capability many times: a docs table, a CLI, agent/MCP tools, an RPC or
HTTP router, client SDKs in several languages, tests and config. Each copy drifts on its own.
`wiring-board` extracts the names on every layer, joins the layers by exact names, call sites, doc cells
and imports (each join backed by a `file:line`), and renders one interactive page that humans and AI
agents can both reason from:

- a **wiring map**: one box per layer, one dot per name; click a dot to see every place it is restated;
- a **file-system tree**: which files hold which names, plus imports and imported-by for dependency trees;
- **what falls off** at each join, and every reference that resolves to nothing;
- a **glue matrix**: what keeps each pair of layers in sync today (nothing, names, a hand-kept list, construction);
- **verified findings**, with P1 breaks shown as "what one side sends" next to "what the other side reads".

Besides the interactive page, the same board renders as **GitHub Markdown with Mermaid** (PRs, issues,
Actions job summaries, Copilot Chat), **SARIF** (code-scanning alerts and PR annotations) and plain
**Mermaid**, and `serve` opens the map in VS Code's Simple Browser or a Codespaces port.

It ships as a vendor-neutral [Agent Skill](https://agentskills.io/specification) (works with GitHub
Copilot, OpenAI Codex, Claude Code, Cursor, Gemini CLI, and anything that reads `AGENTS.md`) plus a
zero-dependency Node CLI you can run by hand or in CI.

![A wiring board: stat strip, then the wiring map with one selected wire method and its restatements in docs, CLI, MCP tools and two clients](docs/board.png)

## Quick start (humans)

```bash
git clone https://github.com/manutej/wiring-board && cd wiring-board
cd examples/toy-notes
node ../../skills/wiring-board/scripts/wiring-board.mjs all --config wiring.config.json
open .wiring/wiring-board.html          # or xdg-open / start
```

On your own repository:

```bash
WB=path/to/wiring-board/skills/wiring-board/scripts/wiring-board.mjs
cd your-repo
node $WB init                 # detects CLIs, MCP tools, routers, OpenAPI, gRPC, env vars, import trees
node $WB extract              # → .wiring/graph.json
node $WB report .wiring/graph.json      # what falls off at each join, what resolves to nothing
# add findings and glue to .wiring/overlay.json (see the skill's references), then:
node $WB all                  # → graph.json, board.json, report.md, wiring-board.html
```

Requires Node.js 18 or newer. No packages are installed at run time.

## Quick start (agents)

Install the skill where your agent looks for skills, then ask it something like *"build a wiring board
for this repo: docs vs CLI vs MCP tools vs clients"*.

```bash
node tools/install.mjs --target agents  --dest ../your-repo   # .agents/skills  (Codex, Copilot, Gemini, others)
node tools/install.mjs --target copilot --dest ../your-repo   # .github/skills
node tools/install.mjs --target claude  --scope user          # ~/.claude/skills
node tools/install.mjs --target all     --dest ../your-repo   # every location
npm run pack:skill                                            # dist/wiring-board.skill for single-file uploaders
```

| agent | project | user |
|---|---|---|
| portable default | `.agents/skills/` | `~/.agents/skills/` |
| GitHub Copilot | `.github/skills/`, `.claude/skills/`, `.agents/skills/` | `~/.copilot/skills/` |
| OpenAI Codex | `.agents/skills/` | `~/.agents/skills/` |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |

For agents that only read `AGENTS.md` / `copilot-instructions.md`, paste the snippet from
[`references/09-portability.md`](skills/wiring-board/references/09-portability.md). For GitHub Copilot the repo
also ships a custom agent ([`.github/agents/wiring-board.agent.md`](.github/agents/wiring-board.agent.md)) and a
prompt file ([`.github/prompts/wiring-board.prompt.md`](.github/prompts/wiring-board.prompt.md), `/wiring-board` in VS Code chat).

## Views: one board, wherever people look

| view | how | shows up in |
|---|---|---|
| interactive map | `wiring-board.html`, or `serve .wiring` | browsers, VS Code / Cursor Simple Browser, Codespaces ports, GitHub Pages, CI artifacts |
| GitHub Markdown + Mermaid | `board.md` (`render --format md`) | PRs, issues, wikis, Actions job summaries, Copilot Chat, Markdown previews |
| Mermaid | `board.mmd`, `query <name> --format mermaid` | GitHub, VS Code chat, Visual Studio, GitLab, Notion, Obsidian |
| SARIF 2.1.0 | `board.sarif` (`render --format sarif`) | GitHub code scanning and PR annotations, VS Code SARIF Viewer |
| text | `report.md` | terminals, logs, agents |

Drop [`assets/github/wiring-board.yml`](skills/wiring-board/assets/github/wiring-board.yml) into `.github/workflows/`
to get the job summary, a sticky PR comment, code-scanning alerts and optional Pages on every PR.
Details: [`references/11-views.md`](skills/wiring-board/references/11-views.md).

## How it works

```mermaid
flowchart LR
  C[wiring.config.json<br/>layers · extractors · joins] -->|extract| G[.wiring/graph.json<br/>names · edges · unresolved]
  O[.wiring/overlay.json<br/>findings · glue · meta] --> B
  G -->|build| B[.wiring/board.json]
  B -->|validate| L{law ontology}
  B -->|render| H[wiring-board.html]
  B -->|report / query| R[report.md · CLI]
```

- **Extractors** (`regex`, `markdown-table`, `files`) turn files into names, each with an anchor.
- **Joins** (`exact`, `call-site`, `cells`, `import`) link layers. Every edge is an exact match after a
  declared normalisation, or a literal reference with a file and line. Misses become `unresolved`.
- **The overlay** is where people and agents add findings, glue rows and hand-verified edges.
- **Laws** (global + per-element) are checked on every build: unique ids, closed references,
  repo-relative anchors, P1 findings have two anchors and a confirmation, every finding is reproducible.
- **The renderer** recomputes every count in the browser. Nothing on the page is typed in by hand.

## CLI

| command | does |
|---|---|
| `init [--root .] [--only a,b]` | detect presets and write `wiring.config.json` |
| `presets` | list the tested extractor presets |
| `extract --config <file> [--out]` | run extractors and joins → `graph.json` |
| `build --graph <g> [--overlay <o>] [--out]` | merge graph + overlay → `board.json`, then validate |
| `validate <board> [--config <c>] [--overlay <o>] [--root <repo>] [--strict]` | schema + law ontology; `--root` checks anchored files exist |
| `report <board> [--limit 25]` | markdown summary for people and agents |
| `query <board> <name> [--format mermaid]` | one name's restatement chain with anchors, as text or Mermaid |
| `diff <before> <after> [--fail]` | drift gate for CI: fails on removed names, lost edges, new orphans, new unresolved |
| `render <board> [--format html\|md\|mermaid\|sarif] [--out <file>\|-] [--link-base] [--path-prefix]` | HTML board, GitHub Markdown + Mermaid, Mermaid, or SARIF |
| `serve [.wiring] [--port] [--host]` | serve the board for Simple Browser, forwarded ports or any browser |
| `all --config <file> [--overlay] [--out-dir]` | everything above in one go |

## The skill

[`skills/wiring-board/SKILL.md`](skills/wiring-board/SKILL.md) is the procedure. References, loaded on demand:

1. [Concepts](skills/wiring-board/references/01-concepts.md): layers, names, anchors, joins, glue, findings
2. [Board contract](skills/wiring-board/references/02-board-contract.md): JSON shapes and the law ontology
3. [Extractors](skills/wiring-board/references/03-extractors.md): tested presets and ~30 ecosystem recipes
4. [Joins](skills/wiring-board/references/04-joins.md): types, normalisation, scope, dependency trees
5. [Findings protocol](skills/wiring-board/references/05-findings-protocol.md): worker, verifier, lead; severities and verdicts
6. [Glue matrix](skills/wiring-board/references/06-glue-matrix.md): none → names → construction
7. [Reading the board](skills/wiring-board/references/07-reading-the-board.md): sections, customising, sharing
8. [Orchestration](skills/wiring-board/references/08-orchestration.md): one agent or many, with prompts
9. [Portability](skills/wiring-board/references/09-portability.md): install paths, AGENTS.md, CI, manual mode
10. [Worked examples](skills/wiring-board/references/10-worked-examples.md)
11. [Views](skills/wiring-board/references/11-views.md): GitHub, Copilot, VS Code, JetBrains, CI; [glossary](skills/wiring-board/references/glossary.md)

The contract is JSON Schema 2020-12: [`config.schema.json`](skills/wiring-board/schemas/config.schema.json),
[`overlay.schema.json`](skills/wiring-board/schemas/overlay.schema.json), [`board.schema.json`](skills/wiring-board/schemas/board.schema.json).

## Development

```bash
npm install          # dev only: typescript, jsdom, @types/node
npm run check        # strict typecheck (JSDoc), 67 tests incl. real-DOM render, GFM structure and injection tests, example build
```

The engine is plain ES modules with JSDoc types checked by `tsc --strict`; no build step, no runtime
dependencies. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. Created by Manu Mulaveesala ([CETI.AI](https://cetiai.co)).
