# 03 · Extractors: getting the names on each layer

An extractor turns files into names. Three types:

| type | one node per | key fields |
|---|---|---|
| `regex` | match of `pattern` in files matching `include` | `name` template (`$1`, `$<group>`, `${file}`, `${stem}`, `${dir}`, expanded once), optional `detail`, `attrs`, `normalize` steps for the name |
| `markdown-table` | row of any table whose header has `nameColumn` | `cells: { layerId: "Header text" }` stores each cell for a `cells` join |
| `files` | file matching `include` | `nameAs`: `path` (default), `stem`, or `dir` (one node per directory, e.g. Go packages) |

Patterns are JavaScript regular expressions, compiled with flags `gm` unless `flags` is given. In JSON,
double every backslash (`\\s`, `\\(`). Prefer `^[ \t]*` to `^\s*` (both anchor correctly, the first is
clearer). Globs support `**`, `*`, `?`, `{a,b}`, `[0-9]`, `[!x]`; a glob without `/` matches a file or
folder of that name at any depth (gitignore style: `build` excludes every `build/`). `.git`,
`node_modules`, `.venv`, `__pycache__` and `.wiring` are excluded at any depth; files over
`maxFileBytes` (2 MB) and binary files are skipped. Markdown tables inside fenced code blocks are ignored,
and only wrapping emphasis is removed from cells (`notes_add` keeps its underscore).

## How to write one well

1. Find the literal that *declares* the name, not one that merely mentions it (`Use: "serve"`, not `"serve"`).
2. Anchor the pattern on syntax around the literal, then capture only the name.
3. Run `wb extract` and compare the layer count with a hand count: `grep -rnE '<pattern>' <dir> | wc -l`.
   Differences are either duplicates (collapsed into `alsoAt`) or a pattern bug.
4. Exclude tests, fixtures, vendored and generated code unless they are the layer.
5. Write the `source` line: the next reader should be able to reproduce the layer from it alone.

## Tested presets (in `assets/presets/`, each has a fixture in the test suite)

| preset | layer | what it reads |
|---|---|---|
| `cli-cobra` | cli | Go `Use: "name ..."` |
| `cli-commander` | cli | `.command('name ...')` (commander, yargs) |
| `cli-python` | cli | click/typer explicit names or function names with `_`→`-`, argparse `add_parser('name')` |
| `mcp-tools` | mcp | `registerTool("x")`, `server.tool("x")`, Python `@mcp.tool` (bare, called, or with `name=`) |
| `openapi` | http | `operationId` in `*openapi*`/`*swagger*` YAML/JSON |
| `grpc-proto` | rpc | `rpc Method(` in `.proto` |
| `router-switch` | wire | `case "ns.method":` labels (JSON-RPC, WebSocket, BiDi, Redux reducers) |
| `http-routes` | routes | `app.get('/x')`, `@app.post("/x")` as `get /x` |
| `env-vars` | env | `process.env.X`, `os.Getenv("X")`, `os.getenv("X")`, `env::var("X")` |
| `make-targets` | make | Makefile targets (not `VAR := x`, not `.PHONY`) |
| `deps-js` | jsfiles | JS/TS files plus a relative-import `depends` join (TS ESM `./x.js` → `x.ts`) |
| `deps-python` | pyfiles | Python modules plus local imports, `from pkg import submodule`, `src/` layouts |
| `deps-go` | gopkgs | Go package directories plus imports under each `go.mod` module path (nested modules too) |

`wb presets` lists them; `wb init --only cli-cobra,mcp-tools` applies a subset.

## Recipes (untested starting points; verify counts before trusting)

Patterns shown raw. Capture group 1 is the name unless noted.

**CLIs**
- Rust clap derive, subcommand enum variants: `#\[command\([^)]*\)\]\s*(\w+)` (then normalise `kebab`).
- Rust clap builder: `Command::new\("([\w-]+)"\)`.
- oclif: one command per file → `files` extractor on `src/commands/**/*.ts`, `nameAs: "stem"`.
- .NET System.CommandLine: `new Command\("([\w-]+)"`.
- Swift ArgumentParser: `commandName:\s*"([\w-]+)"`.
- Shell scripts dispatching on `$1`: `^\s*([a-z][\w-]*)\)\s*$` inside `case "$1" in`.

**Agent and API surfaces**
- MCP tool names in JSON tool lists: `"name"\s*:\s*"([a-z][\w-]*)"` restricted to the tools file.
- OpenAI/Anthropic function-calling schemas: `"name"\s*:\s*"(\w+)"\s*,\s*"description"`.
- GraphQL SDL fields of Query/Mutation: extract the type block first (`type (?:Query|Mutation)\s*\{([^}]*)\}`), then use a second layer on `^\s+(\w+)\s*[(:]` inside it; or one regex with the `s` flag per file.
- tRPC: `(\w+):\s*(?:publicProcedure|protectedProcedure)`.
- Next.js app routes: `files` on `app/**/route.{ts,js}`, `nameAs: "dir"`.
- Django URLs: `path\(\s*['"]([^'"]*)['"]`.
- Rails routes: `^\s*(get|post|put|patch|delete)\s+['"]([^'"]+)` → name `$1 $2`.
- Spring: `@(Get|Post|Put|Delete|Patch)Mapping\(\s*(?:value\s*=\s*)?"([^"]+)"` → `$1 $2`.
- WebSocket/event names: `\.on\(\s*['"]([\w:.-]+)['"]` and `\.emit\(\s*['"]([\w:.-]+)['"]` as two layers (consumers vs emitters).

**Clients and SDKs**
- Generic send/call literal: `\.(?:send|call|request|invoke)\(\s*['"]([\w.:/-]+)['"]` per language directory.
- Java maps: `put\(\s*"([\w.]+)"` for parameter keys sent.
- Python dict keys sent beside a call: `"(\w+)"\s*:` inside `_send(` lines (use `flags: "gm"` and a narrow include).

**Parameter keys (shape drift, the class that hides the worst breaks)**
- Go handlers reading untyped params: `params\["(\w+)"\]` → layer `wire-params`, name `${stem}.$1` to keep the handler.
- TS option interfaces: `^\s+(\w+)\??:\s` inside `interface \w+Options` blocks (narrow `include`).
- Join client keys to handler keys with `exact` after `snake`; every client key with no partner is a candidate P1.

**Config, flags, build**
- Feature flags: `(?:isEnabled|flag|variation)\(\s*['"]([\w.-]+)['"]`.
- CLI flags: Go `\.(?:String|Bool|Int|Duration)(?:Var)?P?\([^,]*?"([\w-]+)"`, commander `\.option\(\s*['"](?:-\w,\s*)?--([\w-]+)`.
- npm scripts: in `package.json`, `^\s{4}"([\w:-]+)"\s*:` with a narrow include (scripts block only, or accept noise).
- GitHub Actions jobs: `^  ([\w-]+):\s*$` in `.github/workflows/*.yml`.
- Terraform: `resource\s+"(\w+)"\s+"(\w+)"` → `$1.$2`.
- SQL tables: `create\s+table\s+(?:if\s+not\s+exists\s+)?["`]?(\w+)` with `flags: "gim"`.
- i18n keys: `t\(\s*['"]([\w.-]+)['"]` (code) vs JSON keys in `locales/en.json`.
- Analytics events: `track\(\s*['"]([\w .:-]+)['"]` vs a tracking-plan table (`markdown-table`).
- Design tokens: `--([\w-]+)\s*:` in CSS vs `var\(--([\w-]+)` usages (find dead tokens).

**Docs**
- Reference tables: `markdown-table` with `nameColumn` = the capability column and `cells` = one header per layer.
- Headings as names: `^#{2,3}\s+`?([\w .:/-]+?)`?\s*$`.
- Inline code mentions in prose: `` `([a-z][\w-]*(?: [a-z][\w-]*)*)` `` (noisy; restrict to one doc).

**Tests (coverage as glue)**
- JS/TS: `\b(?:it|test)\(\s*['"`]([^'"`]+)` for titles, plus a `call-site` join from tests to the layer they invoke.
- Go: `func (Test\w+)\(`. Python: `def (test_\w+)\(`.

## Names that cannot be extracted

Names built by concatenation, registered in loops, read from config at run time, or produced by code
generation that is not checked in. Do not guess them. Either extract from the generated artifact, add a
small hand-written layer (a `markdown-table` in `.wiring/manual.md` works), or list the gap in
`meta.method.cannotSee`.
