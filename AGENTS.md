# AGENTS.md

Instructions for any coding agent (Copilot, Codex, Claude, Cursor, Gemini, others) working in this repository.

## What this repository is

The source of the **wiring-board** skill: `skills/wiring-board/` is an Agent Skills folder
(`SKILL.md`, `scripts/`, `references/`, `schemas/`, `assets/`). The rest is tests, an example repository,
install/pack tools and docs.

## Using the skill (in this or another repository)

When asked how a system is wired, whether docs/CLI/agent tools/wire methods/SDK clients agree, to trace a
name through every layer, or for a dependency or file-to-interface map: follow
`skills/wiring-board/SKILL.md`. Run the CLI with `node skills/wiring-board/scripts/wiring-board.mjs`.
Read `report` and `query` output rather than the raw graph.

## Changing the code

- Commands: `npm install` once, then `npm run check` (typecheck + tests + example) before any commit.
- Runtime code in `skills/wiring-board/scripts/` has **no dependencies** and must run on Node 18+.
- Types are JSDoc checked by `tsc --strict`. Shared shapes live in `scripts/lib/types.mjs` and must match
  `schemas/*.schema.json` (config, overlay, board); change both together and update `references/02-board-contract.md`.
- Every preset in `assets/presets/` needs a fixture in `tests/presets.test.mjs` asserting the exact names.
- The renderer (`assets/board-template.html`) must keep: every count derived in the page, all user
  strings escaped, no network requests, keyboard access, light and dark themes. `tests/render.test.mjs`
  runs it in a real DOM, including an injection test.
- Text views (`scripts/lib/views.mjs`: Markdown, Mermaid, SARIF) must escape every data string;
  `tests/views.test.mjs` parses the Markdown as GFM and checks table columns survive hostile text.
- Keep `SKILL.md` under 500 lines; put depth in `references/`.

## Conventions

- Anchors are `repo-relative/path:line`; never absolute; never invented.
- Commit messages: imperative, one line, then a short body if needed.
