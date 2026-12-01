# 01 · Concepts

A wiring board answers one question for a system: **where is each capability restated, and do the
restatements agree?** It is built from a small ontology. Learn these nouns once; every other reference
uses them.

## The nouns

| Term | Meaning | Example |
|---|---|---|
| **Subject** | One repository at one commit. Anchors are only true at that commit. | `acme/api @ 4e1c9a2` |
| **Capability surface** | The set of things a user can do, independent of how they reach them. | "manage notes" |
| **Layer** (surface) | One place the capability is restated, in one vocabulary. | CLI commands, MCP tools, wire methods, Python client, docs rows, env vars, source files |
| **Name** (node) | One literal string on one layer, with an anchor. `id = layer:name`. | `cli:add`, `wire:notes.add` |
| **Anchor** | `repo-relative/path:line` (or `:start-end`). Where the name or evidence lives. | `server/router.go:8` |
| **Join** | A declared rule that links two layers. Has a type, a direction and a normalisation. | `cli>mcp`, call-site |
| **Edge** | One link produced by a join, optionally with the anchor of the call site that proves it. | `cli:add → mcp:notes_add @ cli/index.js:5` |
| **Unresolved** | A reference that names something the target layer does not have. Each is a candidate break. | CLI calls `notes_archive`; no tool has that name |
| **Restatement chain** | The names reachable from one name within two hops. Clicking a dot shows it. | doc row → wire method → three clients |
| **Glue** | What keeps one pair of layers in sync today: none, names, hand, construction. | "docs vs CLI: nothing" |
| **Finding** | A verified statement about the wiring with severity, kind, verdict, anchors and a repro. | P1 break: client sends `status`, server reads `statusCode` |
| **Spotlight** | A P1 finding shown as two quoted sides: what one side sends, what the other reads. | |
| **Dimension** | A review lens that groups findings (one per worker lane). | "clients vs wire", "docs vs code", "defaults" |

## Layer kinds

`doc` (restates others, drawn dashed), `interface` (what a human or agent invokes: CLI, tools, Make
targets), `transport` (wire/RPC/HTTP methods), `implementation` (handlers, services), `client` (SDK
calls), `test`, `config` (env vars, flags, settings keys), `filesystem` (files or packages, used for
dependency trees), `other`.

## Edge kinds

`restates` (same thing, different layer), `calls` (one invokes the other), `implements`, `documents`,
`tests`, `depends` (import / package dependency), `configures`, `contains`.

## Why literal joins

Fuzzy matching finds plausible pairs and hides real drift. A literal join either holds or it does not,
and anyone can re-run it with `grep`. When names legitimately differ by convention (`browser_find_all`
vs `browser.findAll`), declare the normalisation on the join (`snake`, `camel`, `replace`), so the rule
is visible on the board.

## The file-system view

Every name has an anchor, so every name lives in a file. The board folds anchors into a directory tree:
each file shows how many names it contributes to each layer, its worst finding, unresolved references in
it, and (with an `import` join) how many files it imports and is imported by. This is the mapping between
the file system and the interfaces: click a file to light its names on the map.

## The law ontology (summary)

Laws are structured, not a flat list: **global laws** hold for the whole board, **local laws** hold per
element type. Depth is two. Full text: `02-board-contract.md`.

- Global: G1 unique ids · G2 closed references · G3 derived counts · G4 repo-relative anchors · G5 one subject.
- Layer: used. Node: id shape, anchored. Edge: no loops, known join. Finding: P1 has two anchors, P1 is
  confirmed, reproducible, intentional agrees, refuted is dropped, known dimension. Glue: layers exist.

## What the method can and cannot see

It sees literal strings: command declarations, tool registrations, `case "method":` labels, `send("…")`
literals, documentation cells, env reads, import specifiers. It cannot see behaviour inside function
bodies, names assembled at run time, or parameter shapes unless you add a layer for them (see
`03-extractors.md`, "parameter keys"). Say so on every board.
