# toy-notes wiring board

> How the notes capability is wired from the documented API down to two clients, what glues each pair of surfaces, and where the joins break. Built from a deliberately small example with planted breaks.

**Subject:** `examples/toy-notes` at `example` · extracted 2026-12-01

| names | layers | joins | no partner | unresolved | findings | confirmed | P1 |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 46 | 10 | 39 | 7 | 3 | 7 | 5 | 1 |

## How the layers are wired

Each box is a layer (names it carries, names with no partner anywhere, names in P1/P2 findings); each arrow is a join (from-names matched / total, unresolved references). Red boxes have unresolved references.

```mermaid
flowchart TB
  L0[/"Documented rows<br/>7 names · 2 no partner · 1 in P1/P2"/]
  L1["CLI commands<br/>5 names · 1 no partner · 1 in P1/P2"]
  L2["MCP tools<br/>5 names · 0 no partner"]
  L3["Wire methods<br/>6 names · 1 no partner · 1 in P1/P2"]
  L4["JS client sends<br/>5 names · 2 no partner · 1 in P1/P2"]
  L5["Python client sends<br/>3 names · 0 no partner · 1 in P1/P2"]
  L6["Test invocations<br/>2 names · 0 no partner"]
  L7["Env vars read<br/>3 names · 1 no partner"]
  L8[/"Env vars documented<br/>2 names · 0 no partner"/]
  L9[("JS/TS modules<br/>8 names · 0 no partner")]
  L0 -->|"doc#62;cli: 4/7 · 1 unresolved"| L1
  L0 -->|"doc#62;mcp: 5/7"| L2
  L0 -->|"doc#62;wire: 5/7 · 1 unresolved"| L3
  L1 -->|"cli#62;mcp: 4/5 · 1 unresolved"| L2
  L2 -->|"mcp#62;wire: 5/5"| L3
  L4 -->|"js#62;wire: 3/5"| L3
  L5 -->|"py#62;wire: 3/3"| L3
  L6 -->|"tests#62;cli: 2/2"| L1
  L8 -->|"envdoc#62;env: 2/2"| L7
  L9 -->|"imports: 4/8"| L9
  classDef gap stroke:#b3261e,stroke-width:2px
  class L0,L1 gap
```

## Breaks a user hits today

### CW-01 · Python client sends `title` for notes.add; the router reads `name`, so every Python-created note has an empty name

**client sends**

`clients/python/notes/client.py:10`

```text
return self._send("notes.add", {"title": title})
```

`clients/js/client.js:6`

```text
add(title) { return this.send("notes.add", { name: title }); }
```

**router reads**

`server/router.go:9`

```text
name, _ := params["name"].(string)
```

> JS translates the key; Python does not, and the router ignores the type assertion failure, so the note is silently created with an empty name.

## Findings

| id | sev | kind | verdict | finding | where |
|---|---|---|---|---|---|
| CW-01 | P1 | break | confirmed | Python client sends `title` for notes.add; the router reads `name`, so every Python-created note has an empty name | `clients/python/notes/client.py:10`<br>`server/router.go:9` |
| CW-02 | P2 | break | confirmed | JS client sends notes.archive; the router has no case for it and returns nil, nil | `clients/js/client.js:9`<br>`server/router.go:6-21` |
| DC-01 | P2 | inconsistency | confirmed | docs/api.md documents `notes tag` and wire `notes.tag`; neither exists in code | `docs/api.md:8` |
| JC-01 | P2 | break | confirmed | CLI `archive` calls MCP tool notes\_archive, which no server registers | `cli/index.js:13`<br>`mcp/server.ts:4-14` |
| CF-01 | P3 | unglued | uncertain | NOTES\_TOKEN is read by the server but documented nowhere | `server/router.go:27` |
| DC-02 | P3 | inconsistency | intentional | Export is documented as MCP-only; the CLI deliberately has no export command | `docs/api.md:10` |
| JC-02 | P3 | dead | confirmed | Router case notes.compact has no caller on any surface | `server/router.go:19` |

## What falls off at each join

| join | from → to | matched | unresolved | from-names with no partner |
|---|---|---:|---:|---|
| `doc>cli` | Documented rows → CLI commands | 4 / 7 | 1 | Export all notes, Tag a note, Watch for changes |
| `doc>mcp` | Documented rows → MCP tools | 5 / 7 | 0 | Tag a note, Watch for changes |
| `doc>wire` | Documented rows → Wire methods | 5 / 7 | 1 | Tag a note, Watch for changes |
| `cli>mcp` | CLI commands → MCP tools | 4 / 5 | 1 | archive |
| `mcp>wire` | MCP tools → Wire methods | 5 / 5 | 0 |  |
| `js>wire` | JS client sends → Wire methods | 3 / 5 | 0 | mcp.tool, notes.archive |
| `py>wire` | Python client sends → Wire methods | 3 / 3 | 0 |  |
| `tests>cli` | Test invocations → CLI commands | 2 / 2 | 0 |  |
| `envdoc>env` | Env vars documented → Env vars read | 2 / 2 | 0 |  |
| `imports` | JS/TS modules → JS/TS modules | 4 / 8 | 0 | cli/program.js, clients/js/client.js, mcp/rpc.ts, tests/harness.js |

## Unresolved references (3)

A call site, documentation cell or import that names something the target layer does not have.

- `docs/api.md:8` · `doc>cli` · `` `notes tag <id> <tag>` ``: cli cell names no cli node
- `docs/api.md:8` · `doc>wire` · `` `notes.tag` ``: wire cell names no wire node
- `cli/index.js:13` · `cli>mcp` · `notes_archive`: no mcp node named "notes\_archive"

## Glue: what keeps each pair in sync

| surface pair | checked by | what the check sees | findings |
|---|---|---|---|
| docs/api.md vs CLI, MCP and wire | **nothing**: nothing; the table is written by hand | one stale row (tag) and one intentional gap (export) | DC-01, DC-02 |
| Clients vs wire router (names) | **nothing**: nothing | JS sends one method the router lacks | CW-02 |
| Clients vs wire router (parameter keys) | **nothing**: nothing; handlers read untyped params | the Python key mismatch on notes.add | CW-01 |
| CLI vs MCP tools | **nothing**: nothing | one command calls a tool nobody registers | JC-01 |
| Env vars vs README | names only: README table, by hand | one variable read but undocumented | CF-01 |
| Tests vs CLI | hand-kept list: two hand-written tests | 3 of 5 commands invoked |  |

<details><summary>Where each name lives (12 files)</summary>

- **(repository root)**
  - `README.md`: Env vars documented 2
- **cli/**
  - `cli/daemon.js`: JS/TS modules 1
  - `cli/index.js`: CLI commands 5 · JS/TS modules 1
  - `cli/program.js`: JS/TS modules 1
- **clients/js/**
  - `clients/js/client.js`: JS client sends 5 · JS/TS modules 1
- **clients/python/notes/**
  - `clients/python/notes/client.py`: Python client sends 3 · Env vars read 1
- **docs/**
  - `docs/api.md`: Documented rows 7
- **mcp/**
  - `mcp/rpc.ts`: JS/TS modules 1
  - `mcp/server.ts`: MCP tools 5 · JS/TS modules 1
- **server/**
  - `server/router.go`: Wire methods 6 · Env vars read 2
- **tests/**
  - `tests/cli.test.js`: Test invocations 2 · JS/TS modules 1
  - `tests/harness.js`: JS/TS modules 1

</details>

<details><summary>Names with no partner on any layer (7)</summary>

- **Documented rows**: Tag a note, Watch for changes
- **CLI commands**: archive
- **Wire methods**: notes.compact
- **JS client sends**: mcp.tool, notes.archive
- **Env vars read**: NOTES\_TOKEN

</details>

---
_Generated by [wiring-board](https://github.com/manutej/wiring-board) from `board.json`; every number is computed from the data. Open wiring-board.html for the interactive map._
