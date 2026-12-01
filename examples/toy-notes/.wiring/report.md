# toy-notes wiring board: wiring report

Subject: examples/toy-notes @ example

Scanned 13 files (133 lines); 12 files contributed names. 46 names, 39 joins.

## Layers

| layer | names | with a partner on another layer | no partner at all |
|---|---:|---:|---:|
| Documented rows (`doc`) | 7 | 5 | 2 |
| CLI commands (`cli`) | 5 | 4 | 1 |
| MCP tools (`mcp`) | 5 | 5 | 0 |
| Wire methods (`wire`) | 6 | 5 | 1 |
| JS client sends (`js`) | 5 | 3 | 2 |
| Python client sends (`py`) | 3 | 3 | 0 |
| Test invocations (`tests`) | 2 | 2 | 0 |
| Env vars read (`env`) | 3 | 2 | 1 |
| Env vars documented (`envdoc`) | 2 | 2 | 0 |
| JS/TS modules (`files`) | 8 | 0 | 0 |

## Joins

| join | from → to | type | edges | from linked | to linked | unresolved |
|---|---|---|---:|---:|---:|---:|
| `doc>cli` | doc → cli | cells | 4 | 4 | 4 | 1 |
| `doc>mcp` | doc → mcp | cells | 5 | 5 | 5 | 0 |
| `doc>wire` | doc → wire | cells | 5 | 5 | 5 | 1 |
| `cli>mcp` | cli → mcp | call-site | 4 | 4 | 4 | 1 |
| `mcp>wire` | mcp → wire | call-site | 5 | 5 | 5 | 0 |
| `js>wire` | js → wire | exact | 3 | 3 | 3 | 0 |
| `py>wire` | py → wire | exact | 3 | 3 | 3 | 0 |
| `tests>cli` | tests → cli | call-site | 3 | 2 | 3 | 0 |
| `envdoc>env` | envdoc → env | exact | 2 | 2 | 2 | 0 |
| `imports` | files → files | import | 5 | 4 | 5 | 0 |

## What falls off at each join

- **doc>cli**: 4 of 7 Documented rows match CLI commands; 1 name something CLI commands lacks: `Tag a note`; 2 leave the cell empty or prose: `Export all notes`, `Watch for changes`
- **doc>mcp**: 5 of 7 Documented rows match MCP tools; 0 name something MCP tools lacks; 2 leave the cell empty or prose: `Tag a note`, `Watch for changes`
- **doc>wire**: 5 of 7 Documented rows match Wire methods; 1 name something Wire methods lacks: `Tag a note`; 1 leave the cell empty or prose: `Watch for changes`
- **cli>mcp**: 1 of 5 CLI commands have no partner in MCP tools: `archive`
- **mcp>wire**: 0 of 5 MCP tools have no partner in Wire methods.
- **js>wire**: 2 of 5 JS client sends have no partner in Wire methods: `mcp.tool`, `notes.archive`
- **py>wire**: 0 of 3 Python client sends have no partner in Wire methods.
- **tests>cli**: 0 of 2 Test invocations have no partner in CLI commands.
- **envdoc>env**: 0 of 2 Env vars documented have no partner in Env vars read.
- **imports**: 4 of 8 JS/TS modules import nothing inside the repository: `cli/program.js`, `clients/js/client.js`, `mcp/rpc.ts`, `tests/harness.js`

## Unresolved (3)

A call site, documentation cell or import that names something the target layer does not have. Each is a candidate break.

- `docs/api.md:8` · doc>cli · ``notes tag <id> <tag>``: cli cell names no cli node
- `docs/api.md:8` · doc>wire · ``notes.tag``: wire cell names no wire node
- `cli/index.js:13` · cli>mcp · `notes_archive`: no mcp node named "notes_archive"

## Findings (7)

- **CW-01** P1 break · confirmed · Python client sends `title` for notes.add; the router reads `name`, so every Python-created note has an empty name — `clients/python/notes/client.py:10`, `server/router.go:9`
- **CW-02** P2 break · confirmed · JS client sends notes.archive; the router has no case for it and returns nil, nil — `clients/js/client.js:9`, `server/router.go:6-21`
- **DC-01** P2 inconsistency · confirmed · docs/api.md documents `notes tag` and wire `notes.tag`; neither exists in code — `docs/api.md:8`
- **JC-01** P2 break · confirmed · CLI `archive` calls MCP tool notes_archive, which no server registers — `cli/index.js:13`, `mcp/server.ts:4-14`
- **CF-01** P3 unglued · uncertain · NOTES_TOKEN is read by the server but documented nowhere — `server/router.go:27`
- **DC-02** P3 inconsistency · intentional · Export is documented as MCP-only; the CLI deliberately has no export command — `docs/api.md:10`
- **JC-02** P3 dead · confirmed · Router case notes.compact has no caller on any surface — `server/router.go:19`
