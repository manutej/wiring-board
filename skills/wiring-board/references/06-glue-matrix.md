# 06 · The glue matrix

Drift happens between pairs of layers that nothing checks. The glue matrix records, for each pair a user
would expect to agree, what keeps it in sync **today**, and links the findings each gap explains.

## Levels

| level | meaning | typical form | drift risk |
|---|---|---|---|
| `none` | Nothing links the pair. | Two hand-written files. | Highest: breaks are found by users. |
| `names` | A check compares names, not shapes. | A drift script diffing command names vs docs rows. | Catches renames and deletions; misses argument, key and default drift. |
| `hand` | A hand-kept list or test pins the pair. | A test asserting "87 tools"; a table in a test file. | Holds until someone forgets to update the list. |
| `construction` | One side is generated from the other, or both from one source. | Clients generated from a schema; docs generated from CLI metadata. | Lowest: drift is impossible by construction. |

## How to fill a row

1. `pair`: the two (or more) layers in plain words: "client param keys vs router reads".
2. `level`: the strongest mechanism that actually runs in CI today. A script that exists but never runs
   is `none`; say so in `check`.
3. `check`: name the mechanism and where it lives (`make check-api-drift`, `tests/mcp/server.test.js:160`).
4. `sees`: what that mechanism can observe, and the measured gap ("names only; 4 breaks in param keys").
5. `findings`: the ids this gap explains. The board sorts rows by how many findings they explain.

## Reading it

Rows at `none` with many findings are where a single typed check pays for itself. The usual upgrade
path is `none → names → construction`:

- **names**: extract both layers (this skill's config already does) and run `wb diff` in CI.
- **construction**: pick one source of truth (an OpenAPI/JSON Schema, a proto, a typed tool registry)
  and generate the others, or generate a contract test that every layer must pass.

A good board ends with one recommendation: the cheapest glue that would have caught the most findings,
named concretely ("one cover per capability with cells {command, tool, dispatch case, router case,
client literal, docs row}, checked in CI").
