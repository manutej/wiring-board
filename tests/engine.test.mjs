import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { globToRegExp } from "../skills/wiring-board/scripts/lib/fsutil.mjs";
import { normalize, words } from "../skills/wiring-board/scripts/lib/normalize.mjs";
import { extract } from "../skills/wiring-board/scripts/lib/extract.mjs";
import { cellCandidates } from "../skills/wiring-board/scripts/lib/join.mjs";
import { build } from "../skills/wiring-board/scripts/lib/build.mjs";
import { report, query, diff } from "../skills/wiring-board/scripts/lib/report.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const TOY = join(here, "..", "examples", "toy-notes");
const config = JSON.parse(readFileSync(join(TOY, "wiring.config.json"), "utf8"));
const overlay = JSON.parse(readFileSync(join(TOY, ".wiring", "overlay.json"), "utf8"));
const graph = extract(config, { cwd: TOY });
const ids = new Set(graph.nodes.map((n) => n.id));
const has = (a, b) => graph.edges.some((e) => e.from === a && e.to === b);

test("globs: **, *, ?, braces, classes", () => {
  const m = (g, p) => globToRegExp(g).test(p);
  assert.ok(m("src/**/*.js", "src/a.js"));
  assert.ok(m("src/**/*.js", "src/x/y/a.js"));
  assert.ok(!m("src/**/*.js", "lib/a.js"));
  assert.ok(m("**/*.{ts,js}", "a/b.ts") && m("**/*.{ts,js}", "b.js"));
  assert.ok(!m("*.js", "a/b.js"));
  assert.ok(m("a?.md", "ab.md") && !m("a?.md", "a/.md"));
  assert.ok(m("file[0-9].txt", "file3.txt") && !m("file[!0-9].txt", "file3.txt"));
  assert.ok(m("**/node_modules/**", "node_modules/x") && m("**/node_modules/**", "a/node_modules/x/y"));
  assert.ok(m("a.b.c", "a.b.c") && !m("a.b.c", "aXbXc"), "dots are literal");
});

test("normalize: case folds and replace steps", () => {
  assert.deepEqual(words("getHTTPResponse"), ["get", "http", "response"]);
  assert.equal(normalize("browser_findAll", ["snake"]), "browser_find_all");
  assert.equal(normalize("find-all", ["camel"]), "findAll");
  assert.equal(normalize("vibium:page.navigate", [{ op: "replace", pattern: "^vibium:", with: "" }, "snake"]), "page_navigate");
  assert.equal(normalize("A-b_C", ["alnum"]), "abc");
  assert.throws(() => normalize("x", ["nope"]));
});

test("cells: code spans win, placeholders and flags drop, italics are prose", () => {
  assert.deepEqual(cellCandidates("`vibium find <sel> --all`", ["vibium "]), ["find"]);
  assert.deepEqual(cellCandidates("`a.b` / `a.c`", []), ["a.b", "a.c"]);
  assert.deepEqual(cellCandidates("*client-side event*", []), []);
  assert.deepEqual(cellCandidates("page.go(url)", []), ["page.go"]);
});

test("extract: names per layer on the toy repo", () => {
  assert.deepEqual(graph.extraction.perLayer, { doc: 7, cli: 5, mcp: 5, wire: 6, js: 5, py: 3, tests: 2, env: 3, envdoc: 2, files: 8 });
  assert.ok(ids.has("wire:notes.compact") && ids.has("cli:archive") && ids.has("doc:Tag a note"));
  const add = graph.nodes.find((n) => n.id === "wire:notes.add");
  assert.equal(add.anchor, "server/router.go:8");
});

test("joins: call sites attach to the nearest preceding owner", () => {
  assert.ok(has("cli:add", "mcp:notes_add"));
  assert.ok(has("cli:search", "mcp:notes_search"));
  assert.ok(!has("cli:add", "mcp:notes_list"), "nearest-preceding must not smear across commands");
  assert.ok(has("mcp:notes_search", "wire:notes.search"));
  assert.ok(has("tests:add then list", "cli:list"));
});

test("joins: documentation cells resolve by longest prefix and report misses", () => {
  assert.ok(has("doc:Add a note", "cli:add"));
  assert.ok(has("doc:Remove a note", "cli:rm"));
  assert.ok(!graph.edges.some((e) => e.from === "doc:Watch for changes"), "italic cell is not a name");
  const misses = graph.unresolved.map((u) => `${u.join} ${u.target}`).sort();
  assert.deepEqual(misses, ["cli>mcp notes_archive", "doc>cli `notes tag <id> <tag>`", "doc>wire `notes.tag`"]);
});

test("joins: exact client literals and relative imports", () => {
  assert.ok(has("py:notes.add", "wire:notes.add"));
  assert.ok(!graph.edges.some((e) => e.from === "js:notes.archive"));
  assert.ok(has("files:cli/index.js", "files:cli/program.js"));
  assert.ok(has("files:cli/daemon.js", "files:clients/js/client.js"));
  assert.ok(has("files:mcp/server.ts", "files:mcp/rpc.ts"), "extensionless TS import resolves");
});

test("extract is deterministic apart from the timestamp", () => {
  const again = extract(config, { cwd: TOY });
  assert.deepEqual({ ...again, generatedAt: "" }, { ...graph, generatedAt: "" });
});

test("build: attaches findings by anchor and explicit node ids; drops REFUTED", () => {
  const ov = structuredClone(overlay);
  ov.findings.push({ id: "XX-09", dimension: "chain", kind: "risk", severity: "P3", verdict: "REFUTED", title: "a refuted thing to drop", anchors: ["cli/index.js:5"] });
  const b = build(graph, ov);
  assert.ok(!b.findings.some((f) => f.id === "XX-09"));
  const node = (id) => b.nodes.find((n) => n.id === id);
  assert.deepEqual(node("py:notes.add").findings, ["CW-01"]);
  assert.deepEqual(node("wire:notes.compact").findings, ["JC-02"]);
  assert.equal(node("cli:add").findings, undefined);
  assert.deepEqual(b.spotlights, ["CW-01"], "default spotlights = P1 with evidence");
});

test("report, query and diff read like a person would want", () => {
  const b = build(graph, overlay);
  const r = report(b);
  assert.match(r, /\| CLI commands \(`cli`\) \| 5 \| 4 \| 1 \|/);
  assert.match(r, /cli>mcp · `notes_archive`/);
  assert.match(r, /\*\*CW-01\*\* P1 break/);
  const q = query(b, "notes.compact");
  assert.match(q, /no partner on any layer/);
  const smaller = { ...graph, nodes: graph.nodes.filter((n) => n.id !== "cli:archive"), edges: graph.edges.filter((e) => e.to !== "mcp:notes_add") };
  const d = diff(graph, smaller);
  assert.deepEqual(d.removed, ["cli:archive"]);
  assert.ok(d.lostEdges.some((x) => x.startsWith("cli:add → mcp:notes_add")));
  assert.ok(d.newlyIsolated.length === 0 || d.newlyIsolated.every((x) => typeof x === "string"));
  assert.equal(d.changed, true);
  assert.equal(diff(graph, graph).changed, false);
});
