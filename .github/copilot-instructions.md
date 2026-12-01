# Copilot instructions for this repository

This repository *is* the wiring-board skill. The skill lives in `skills/wiring-board/` and follows the
Agent Skills format (`SKILL.md` + `scripts/`, `references/`, `schemas/`, `assets/`).

- When asked how a system is wired, whether its docs/CLI/tools/clients agree, or for a dependency or
  file-to-interface map, follow `skills/wiring-board/SKILL.md`.
- When changing the engine (`skills/wiring-board/scripts/`): keep it zero-dependency, keep JSDoc types
  passing `npm run typecheck`, and add a test in `tests/`. Contract changes go in
  `skills/wiring-board/schemas/` and `references/02-board-contract.md` together.
- To show a board in chat, paste `.wiring/board.md` (GitHub Markdown + Mermaid); for the interactive map run
  `node skills/wiring-board/scripts/wiring-board.mjs serve <dir>/.wiring` and open the URL in Simple Browser.
- Run `npm run check` before proposing a change.
