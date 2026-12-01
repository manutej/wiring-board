# 02 · The board contract

Three JSON documents, one schema family (`schemas/config.schema.json`, `schemas/overlay.schema.json`, `schemas/board.schema.json`).

```
wiring.config.json ──extract──▶ .wiring/graph.json ─┐
                                                     ├─build──▶ .wiring/board.json ──render──▶ wiring-board.html
              (people + agents) .wiring/overlay.json ┘                     └──report──▶ report.md
```

- **config**: layers, extractors and joins. Written by hand or by `init`. Versioned with the repo.
- **graph**: what the extractors found. Machine-written, reproducible (identical apart from `generatedAt`).
- **overlay**: what people and agents add: `meta`, `dimensions`, `findings`, `glue`, `spotlights`, and
  optional hand-verified `edges` (each with an anchor). The only file reviewers edit. Validated against
  `overlay.schema.json` before every build; unknown keys are errors.
- **board**: graph + overlay, with findings attached to nodes. What the renderer and validators read.

## graph.json

```jsonc
{
  "version": "1.0",
  "generatedAt": "2026-12-01T16:55:00.000Z",
  "title": "toy-notes wiring board",
  "subject": { "name": "toy-notes", "repo": "github.com/acme/toy-notes", "commit": "4e1c9a2" },
  "layers": [ { "id": "cli", "label": "CLI commands", "kind": "interface", "source": "program.command(...) literals" } ],
  "nodes":  [ { "id": "cli:add", "layer": "cli", "name": "add", "anchor": "cli/index.js:5", "alsoAt": [], "attrs": {} } ],
  "edges":  [ { "from": "cli:add", "to": "mcp:notes_add", "kind": "calls", "anchor": "cli/index.js:5", "join": "cli>mcp" } ],
  "joins":  [ { "id": "cli>mcp", "from": "cli", "to": "mcp", "kind": "calls", "type": "call-site",
               "stats": { "edges": 4, "fromLinked": 4, "toLinked": 4, "unresolved": 1 } } ],
  "unresolved": [ { "join": "cli>mcp", "anchor": "cli/index.js:13", "target": "notes_archive", "reason": "no mcp node named \"notes_archive\"" } ],
  "extraction": { "filesScanned": 13, "linesScanned": 133, "filesMatched": 12, "perLayer": { "cli": 5 } }
}
```

Documentation rows (`markdown-table` extractor) carry their cells as `attrs["cell:<layerId>"]`.
Duplicate names on one layer collapse into one node; the extra places go to `alsoAt`.

## overlay.json

```jsonc
{
  "meta": {
    "title": "Acme wiring board",
    "lede": "One sentence on what this board shows.",
    "stats": [ { "value": "140,916", "label": "lines of source in the repo" } ],
    "method": { "sees": ["…"], "cannotSee": ["…"], "confirmation": ["…"] },
    "theme": { "accent": "#b5612a" },
    "layerOrder": ["doc", "cli", "mcp", "wire", "js", "py"]
  },
  "dimensions": [ { "id": "clients-vs-wire", "label": "clients vs wire router" } ],
  "findings": [ {
    "id": "CW-01", "dimension": "clients-vs-wire", "kind": "break", "severity": "P1", "verdict": "CONFIRMED",
    "title": "Java sends `status`; the router reads `statusCode`; mocked status is dropped",
    "anchors": ["clients/java/.../FulfillOptions.java:22", "server/handlers_network.go:152"],
    "repro": "grep -rn '\"status\"' clients/java; grep -n statusCode server/handlers_network.go",
    "nodes": ["java:network.fulfill"],
    "evidence": {
      "left":  { "label": "client sends",  "items": [ { "anchor": "…:22",  "quote": "params.put(\"status\", status);", "highlight": ["\"status\""] } ] },
      "right": { "label": "router reads",  "items": [ { "anchor": "…:152", "quote": "cmd.Params[\"statusCode\"]", "highlight": ["statusCode"] } ] },
      "verdict": "One sentence: who is affected and how it fails."
    }
  } ],
  "glue": [ { "pair": "Client param keys vs router reads", "layers": ["java", "wire"], "level": "none",
              "check": "nothing; handlers read untyped params", "sees": "4 breaks", "findings": ["CW-01"] } ],
  "spotlights": ["CW-01"],
  "edges": [ { "from": "doc:Bring page to front", "to": "cli:page switch", "kind": "documents", "anchor": "docs/api.md:62" } ]
}
```

An evidence item has an `anchor` (a line in a file) or a `command` (for evidence that is a command's output,
such as a grep that finds nothing), plus the verbatim `quote`.

`spotlights` defaults to every P1 finding with `evidence`. Findings attach to nodes by explicit `nodes`
ids and by any anchor equal to a node's anchor.

### Enumerations

- finding.kind: `break` (a user hits it), `inconsistency` (two places disagree), `risk` (latent), `unglued`
  (nothing checks the pair), `dead` (declared, never reached), `opportunity` (a typed check that would catch a class).
- finding.severity: `P1` user-visible wrong behaviour today; `P2` wrong for some users or documented wrongly;
  `P3` hygiene, latent, or intentional.
- finding.verdict: `CONFIRMED`, `UNCERTAIN`, `UNVERIFIED`, `INTENTIONAL`, `REFUTED` (never published).
- glue.level: `none`, `names`, `hand`, `construction`.

## The law ontology

Checked by `wb validate` and by `wb build`/`wb all`. Errors fail; warnings are read and either fixed or
explained in `meta.method`.

### Global laws (the whole board)

| Law | Statement |
|---|---|
| G1 unique ids | Every node id, layer id and finding id is unique. |
| G2 closed references | Every edge endpoint, node layer, spotlight, glue finding and node finding refers to something that exists. |
| G3 derived counts | No count is stored that the renderer can derive; `meta.stats` only carries counts the graph cannot know. (Review law.) |
| G4 repo-relative anchors | Every anchor is repo-relative: no absolute path, no `..`. (Schema pattern.) |
| G5 one subject | One repository at one commit; `subject.commit` is set whenever `subject.repo` is. (Warning.) |
| G6 anchors exist | With `validate --root <repo>` (and always in `all`), every anchored file exists. (Warning.) |

### Local laws (per element)

| Element | Law | Statement |
|---|---|---|
| layer | L-layer-1 used | A layer with no names is reported (usually a broken pattern). |
| node | L-node-1 id shape | `id == layer + ":" + name`. |
| node | L-node-2 anchored | Anchors carry a line, except file/directory nodes. |
| edge | L-edge-1 no loops | No edge joins a node to itself. |
| edge | L-edge-2 known join | `edge.join` names a join in `joins[]`. |
| finding | L-find-1 P1 has two anchors | Two distinct anchors, one per side of the break. |
| finding | L-find-2 P1 is confirmed | CONFIRMED by a second agent, or quotes for both sides. |
| finding | L-find-3 reproducible | Every non-intentional finding has a repro command. |
| finding | L-find-4 intentional agrees | INTENTIONAL requires `intentional: true`. |
| finding | L-find-5 refuted is dropped | REFUTED findings never reach a published board. |
| finding | L-find-6 known dimension | The dimension is declared when `dimensions[]` is non-empty. |
| glue | L-glue-1 layers exist | Glue rows name real layers. |

G1 covers layers, nodes, joins, dimensions, findings and `meta.layerOrder`; G2 covers edges, node layers,
join endpoints, unresolved entries, layerOrder, spotlights, glue rows and finding node ids.
Schema conformance (S0) and regex compilation (S1) are checked first.

`generatedAt` honours `SOURCE_DATE_EPOCH`, so a pinned run is byte-identical.

## Versioning

`version` is `1.x`. Additive fields bump the minor version; renames or removals would be `2.0` with a
migration note in `CHANGELOG.md`. Unknown properties are rejected so typos surface immediately.
