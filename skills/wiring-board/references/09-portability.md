# 09 · Portability: any agent, any vendor, with or without Node

The skill is a plain [Agent Skills](https://agentskills.io/specification) folder: `SKILL.md` with `name`
and `description` frontmatter, plus `scripts/`, `references/`, `assets/` and `schemas/`. Nothing in it
calls a vendor API.

## Install locations (copy or symlink the `wiring-board/` folder)

| agent | project scope | user scope |
|---|---|---|
| Any Agent Skills client (portable default) | `.agents/skills/wiring-board/` | `~/.agents/skills/wiring-board/` |
| GitHub Copilot (CLI, cloud agent, VS Code / Visual Studio / JetBrains agent mode) | `.github/skills/`, `.claude/skills/` or `.agents/skills/` | `~/.copilot/skills/` or `~/.agents/skills/` |
| OpenAI Codex | `.agents/skills/` (scanned from the working directory up to the repo root) | `~/.agents/skills/` |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |

Locations change between releases; check your agent's docs if the skill does not appear. The repository's
`tools/install.mjs` copies the folder for you:

```bash
node tools/install.mjs --target agents --scope project          # .agents/skills/wiring-board
node tools/install.mjs --target copilot --scope project         # .github/skills/wiring-board
node tools/install.mjs --target claude --scope user             # ~/.claude/skills/wiring-board
node tools/install.mjs --target all --scope project --dest ../my-repo
```

Skill installers that scan a repository's `skills/` folder (for example `gh skill install <owner>/<repo> wiring-board`,
`npx skills add`, `gemini skills install <git-url>`) should find it at `skills/wiring-board/`; flags and
support vary by tool and version.

## Agents that read AGENTS.md but not skills

Add a short block to the target repository's `AGENTS.md` (or `.github/copilot-instructions.md`,
`GEMINI.md`, `.cursor/rules/*.mdc`):

```markdown
## Wiring board
When asked how this system is wired, whether docs/CLI/tools/clients agree, or for a dependency or
file-to-interface map: follow `.agents/skills/wiring-board/SKILL.md`. Config lives in
`wiring.config.json`, review notes in `.wiring/overlay.json`; regenerate with
`node .agents/skills/wiring-board/scripts/wiring-board.mjs all --config wiring.config.json`.
```

The repository also ships Copilot files you can copy: a custom agent (`.github/agents/wiring-board.agent.md`)
and a prompt file (`.github/prompts/wiring-board.prompt.md`, run as `/wiring-board` in VS Code chat).
For views inside Copilot and on GitHub (chat Markdown, Simple Browser, PR comments, code scanning, Pages),
see `11-views.md`.

## CI (any runner with Node 18+)

```yaml
- run: node .agents/skills/wiring-board/scripts/wiring-board.mjs extract --config wiring.config.json --out .wiring/graph.new.json
- run: node .agents/skills/wiring-board/scripts/wiring-board.mjs diff .wiring/graph.json .wiring/graph.new.json --fail
```

The diff fails on drift: a name disappears, an edge is lost, a name becomes newly orphaned, or a new
unresolved reference appears. Added names and edges are reported but do not fail. Commit the new graph
when the change is intended. Set `SOURCE_DATE_EPOCH` to make committed outputs byte-identical.

## Manual mode (no Node, or scripts blocked)

1. For each layer, run its pattern with `grep -rnE` (or `rg -n`) and record `name`, `path:line`.
2. For each join, compare the lists (sort + `comm`, or by eye for small layers); record edges and misses.
3. Write `board.json` by hand against `schemas/board.schema.json`: `version: "1.0"`, `layers`, `nodes`
   (`id = layer:name`), `edges`, `joins` (type `manual` with stats you counted), `unresolved`,
   `extraction` (files and lines you read), then `meta`, `findings`, `glue`.
4. Render: open `assets/board-template.html`, replace `__TITLE__` with the title and `__BOARD_JSON__` with
   the JSON, having replaced every `<` with the six characters `\u003c` (otherwise a `</script>` inside any string ends the data block). Open it in a browser.
5. Check the laws in `02-board-contract.md` by hand: ids unique, references closed, anchors relative, P1s
   two-sided and confirmed.

## Platform notes

- Paths: always forward slashes in anchors, on every OS. The CLI converts Windows separators.
- Encoding: UTF-8 files are read as text; binary and >2 MB files are skipped (`maxFileBytes`).
- Large monorepos: one config per product surface beats one giant board; boards above ~3,000 names are
  still usable but the map gets dense. Split by `root`.
- Privacy: the board embeds paths and short quotes. Treat it like the code.
