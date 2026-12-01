# Contributing

Thanks for helping. The bar: a change keeps the engine zero-dependency, typed, tested, and honest
(no count or anchor the data cannot back).

1. `npm install`, then `npm run check` must pass (strict typecheck, tests, example build).
2. **New preset**: add `skills/wiring-board/assets/presets/<id>.json` and a fixture in
   `tests/presets.test.mjs` that asserts the exact names (and edges, for dependency presets). Document
   it in `references/03-extractors.md`.
3. **New join type or field**: update `scripts/lib/types.mjs`, `schemas/config.schema.json`,
   `references/04-joins.md`, and add a test.
4. **Board contract change**: update `schemas/board.schema.json`, `types.mjs`,
   `references/02-board-contract.md` and `CHANGELOG.md`; bump the minor version for additive changes.
5. **Renderer change**: keep every user string escaped and every count derived; extend
   `tests/render.test.mjs`. Check light, dark, a 420 px viewport and keyboard navigation.
6. **New law**: add it to `LAWS` and `checkLaws` in `scripts/lib/validate.mjs` (global or under one
   element type: the ontology stays two levels deep), document it, and add a failing-case test.

Please include a one-line rationale in the PR for any new law or default.
