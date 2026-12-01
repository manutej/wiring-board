# 10 · Worked examples

## A. The bundled toy repository (`examples/toy-notes/` in the source repository)

Ten layers over 13 files: a docs API table, a Node CLI, an MCP server, a Go wire router, JS and Python
clients, tests, env vars read, env vars documented, and a JS/TS module tree. Breaks are planted.

```bash
cd examples/toy-notes
node ../../skills/wiring-board/scripts/wiring-board.mjs all --config wiring.config.json
```

What the scripts find with no model reading anything:

- 46 names, 39 edges, 3 unresolved: the docs row "Tag a note" names CLI `notes tag` and wire `notes.tag`,
  neither exists; CLI `archive` calls tool `notes_archive`, which nobody registers.
- Names with no partner: router case `notes.compact` (dead), JS client sends `notes.archive` (no handler)
  and `mcp.tool`, env var `NOTES_TOKEN` (read, undocumented).
- Dependency tree: `cli/index.js → cli/program.js, cli/daemon.js → clients/js/client.js`, `mcp/server.ts → mcp/rpc.ts`.

What only reading finds (and is in `.wiring/overlay.json`): the P1. Both clients call `notes.add`, so the
name join holds, but Python sends `{"title": …}` and the router reads `params["name"]`. The spotlight
card shows both quotes. This is the general lesson: **name joins find missing things; shape drift needs
a reader or a parameter-key layer.**

## B. A seven-layer browser-automation project (case study, anonymised)

The board this skill was generalised from audited an open-source browser-automation tool at one commit:
about 141k lines (Go server and CLI, JS/TS, Python and Java clients, docs).

Layers and sizes: ~200 documented rows in an API reference table, 114 CLI commands (cobra `Use:`),
87 MCP tools (schema `Name:` plus dispatch cases), 124 wire methods (`case "ns:method":` in the router),
and about 123 wire literals in each of three clients.

Joins: docs cells → CLI/MCP/wire; CLI → MCP by call-site (`daemonCall("tool")`); MCP → wire via a
tool-to-method label table; each client → wire by exact literal.

What the board showed:

- One capability restated seven ways; most wire methods reachable only from the clients, not from the CLI.
- Hollow dots: documented rows naming nothing real, router cases with no caller, tools dispatched but
  never declared (so an MCP client cannot discover them).
- Two P1 breaks, both **parameter-key** drift invisible to name joins: an option every client sends that
  the router never reads (silent wrong element), and one client sending `status` where the router reads
  `statusCode` (mocked status silently dropped in that client only, with errors swallowed).
- Glue matrix: docs vs CLI arity had nothing; names had a drift script; client parameter keys vs router
  reads had nothing and explained most of the breaks. The recommendation: one typed cover per capability
  (command, tool, dispatch case, router case, client literal, docs row, parameter schema) checked in CI.

Method honesty, as stated on that board: models read about 4,600 lines (3.3%), every count was computed
from embedded data, 11 candidate findings were refuted and dropped, three workers exceeded a 400-line cap,
and one worker's output was cut off.

## C. Smaller recipes

- **Is every env var documented?** `env-vars` preset + a docs layer of the config table + `exact` join
  docs → code and code → docs. Hollow dots on each side are the answer.
- **Which modules does the CLI pull in?** `deps-js` preset; click the CLI entry file in the tree, then
  follow `wb query board.json cli/index.js`.
- **Do the SDKs cover the HTTP API?** `openapi` preset (operationIds) + one client layer per SDK
  (`\.request\(\s*['"](\w+)`), `exact` joins with `camel` normalisation.
- **Are all Make targets used in CI?** `make-targets` + a layer of `run: make (\S+)` in workflows.
