# 04 · Joins: linking the layers

A join declares how two layers should agree. Every edge it produces is either an exact name match or a
literal reference with a file and line, so a reader can re-check it with `grep`.

## The four types

| type | edge when | use for | notable fields |
|---|---|---|---|
| `exact` | `normalize(from.name) == normalize(to.name)` | two layers sharing a vocabulary: clients ↔ router, docs env ↔ code env | `normalize`, `normalizeFrom`, `normalizeTo` |
| `call-site` | a `pattern` match in an `include` file names a `to` node; the owner is a `from` node anchored in the same file | CLI command → tool it calls; tool → wire method; test → command | `pattern`, `target`, `scope` |
| `cells` | a docs row's cell for the `to` layer names a `to` node | a reference table against each layer it claims | `match`, `stripPrefix`, `empty` |
| `import` | an import specifier in a file resolves to a file/package node | dependency trees, file ↔ module mapping | `target`, `members`, `extensions`, `indexFiles`, `dotted`, `rootPrefixes`, `sourceRoots` |

Edge kinds default by type (`restates`, `calls`, `documents`, `depends`); override with `kind`.
Hand-verified edges that no rule can find go in `overlay.edges` with an anchor; they are drawn like any other.

## Normalisation

Steps run in order on both sides: `lower`, `upper`, `trim`, `snake`, `kebab`, `camel`, `dot`, `words`,
`alnum`, or `{ "op": "replace", "pattern": "^vibium:", "with": "" }`. Word splitting understands
camelCase, acronyms (`getHTTPResponse` → get http response), snake, kebab and dots.

Keep normalisation minimal and visible. `alnum` makes `set_up` equal `setup`: sometimes right, sometimes
the bug. If two layers need heavy normalisation to match, that is itself a finding (naming drift).

## Call-site scope

- `nearest-preceding` (default): the call belongs to the last `from` node declared above it in the same
  file. Right for files that declare several commands or tools in sequence.
- `file`: every `from` node in the file gets the edge. Use only when a file declares exactly one owner.
  With several owners it smears: every command appears to call every tool in the file, which hides breaks.

A call site with no owner before it, or naming a target that does not exist, becomes an `unresolved`
entry with its anchor. Unresolved entries are the richest source of findings.

## Documentation cells

The `markdown-table` extractor keeps each cell as `attrs["cell:<layer>"]`. A `cells` join for that layer
turns the cell into candidate names:

1. Code spans win: `` `notes add <title>` `` → `notes add <title>`; several spans give several candidates.
2. A cell that is entirely italic (`*client-side*`) is prose, not a name; cells in `empty`
   (default `— – - ⬜ n/a none TBD`) are intentionally blank.
3. `stripPrefix` removes a program name (`"vibium "`); placeholders `<x>`, optionals `[x]`, call
   parentheses `(x)` and `--flags` are dropped.
4. `match: "longest-prefix"` tries `find text`, then `find`, so `vibium find text <val>` matches `find text`.
   Words are dropped before normalisation, so it works with `snake` and friends.

The report splits each docs gap into rows that *name something missing* (unresolved: stale docs or a
missing feature) and rows that *leave the cell empty* (documented absence).

## Imports and the file-system tree

Use a `files` layer as both `from` and `to`, then an `import` join:

- Relative specifiers (`./x`, `../y`) resolve against the importing file, trying `extensions`
  (default: none, `.js .mjs .cjs .ts .tsx .jsx .mts .cts .py .go .rs .java .kt .rb .php .cs .swift`) and
  `indexFiles` (`index`, `__init__`, `mod`).
- TypeScript ESM specifiers that name the emitted file (`./x.js`, `./y.mjs`) also try `x.ts`, `x.tsx`, `y.mts`.
- `dotted: true` handles Python: `from .a.b import c`, and absolute `pkg.mod` when `pkg/mod.py` exists,
  also under each of `sourceRoots` (e.g. `["src"]`).
- `members` (a template such as `$2`) lists the imported names; `from pkg import mod` links to `pkg/mod.py`
  when that file exists, else to the package.
- `rootPrefixes` maps module paths to the repo root (`example.com/app/`), or to a folder with
  `prefix=>dir/` (`example.com/svc/=>svc/`); `init` writes these from every `go.mod` it finds.
- Anything else is counted as `external` (third-party), not unresolved.
- Patterns read text, not syntax: an `import x` line inside a docstring, comment or string also counts.
  Narrow the pattern or exclude the file if that matters.

With `nameAs: "dir"` the nodes are packages (Go), and edges are package dependencies.
The board's tree view shows, per file, "imports N · imported by M"; the map shows the edges.

## Choosing direction and pairs

- Point from the layer that should be complete to the layer that must contain it: docs → code
  ("is every documented thing real?"), clients → router ("does every request have a handler?"),
  CLI → tools, tools → wire.
- For "is everything documented?", add the reverse pair or read the isolated names on the code layer.
- One join per pair that someone believes should agree. Pairs nobody claims should agree do not need a
  join; they belong in the glue matrix as `none` only if a user would expect them to match.

## Pitfalls

- **Generic patterns** (`"name":`) pull in unrelated strings. Narrow `include`.
- **Collisions after normalisation**: two different names folding to one key both get edges. Check
  `wb query` for names with unexpected partners.
- **Event names vs methods**: server-to-client events look like methods with no handler. Give them their
  own layer or mark them in a finding as intentional.
- **Self-joins**: allowed for `depends`; an edge from a node to itself is dropped.
