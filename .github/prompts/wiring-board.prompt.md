---
agent: 'agent'
description: 'Build or update a wiring board: map one capability across docs, CLI, agent tools, wire methods, clients, tests, config and files, and show where the joins break'
---

Build a wiring board for this workspace by following the wiring-board skill
(`.github/skills/wiring-board/SKILL.md`, `.agents/skills/wiring-board/SKILL.md`, or `skills/wiring-board/SKILL.md`
in the wiring-board repository). Use `node <skill-dir>/scripts/wiring-board.mjs`.

1. If `wiring.config.json` is missing, run `init` and show me the layers it detected before extracting.
2. Run `all`, then read `.wiring/report.md` (not the raw graph).
3. Turn unresolved references and names with no partner into candidate findings with repro commands
   and anchors you have read. Verify each in a fresh pass before marking it CONFIRMED.
4. Write `.wiring/overlay.json`, run `all` again, and fix every law error.
5. Reply in chat with the contents of `.wiring/board.md` (it is GitHub Markdown with a Mermaid diagram),
   lead with P1 findings, and tell me how to open the interactive board:
   `node <skill-dir>/scripts/wiring-board.mjs serve .wiring`, then **Simple Browser: Show** with the printed URL.

Focus: ${input:focus:which surfaces matter most (e.g. docs vs CLI vs MCP tools vs clients)}
