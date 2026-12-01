import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { extract } from "../skills/wiring-board/scripts/lib/extract.mjs";
import { build } from "../skills/wiring-board/scripts/lib/build.mjs";
import { validateBoard, validateConfig, validateSchema, LAWS } from "../skills/wiring-board/scripts/lib/validate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const TOY = join(here, "..", "examples", "toy-notes");
const config = JSON.parse(readFileSync(join(TOY, "wiring.config.json"), "utf8"));
const overlay = JSON.parse(readFileSync(join(TOY, ".wiring", "overlay.json"), "utf8"));
const board = build(extract(config, { cwd: TOY }), overlay);
const laws = (issues) => issues.filter((i) => i.level === "error").map((i) => i.law);

test("the example board and config are clean", () => {
  assert.deepEqual(validateBoard(board), []);
  assert.deepEqual(validateConfig(config), []);
});

test("schema: anchors must be repo-relative", () => {
  for (const bad of ["/etc/passwd:1", "../secret.txt:3", "a/../../b.js:1", "C:\\x.js:1"]) {
    const b = structuredClone(board);
    b.nodes[0].anchor = bad;
    assert.ok(laws(validateBoard(b)).includes("S0 schema"), `rejects ${bad}`);
  }
  const ok = structuredClone(board);
  ok.nodes[0].anchor = "dir with space/file.md:12-14";
  assert.ok(!laws(validateBoard(ok)).includes("S0 schema"));
});

test("schema: unknown properties and bad enums are rejected", () => {
  const b = structuredClone(board);
  b.findings[0].severity = "P0";
  b.layers[0].colour = "#fff";
  const errs = validateSchema("board", b).map((i) => i.message).join("\n");
  assert.match(errs, /one of P1, P2, P3/);
  assert.match(errs, /unexpected property "colour"/);
});

test("laws: duplicate ids, dangling edges, loops", () => {
  const b = structuredClone(board);
  b.nodes.push(structuredClone(b.nodes[0]));
  b.edges.push({ from: "cli:nope", to: b.nodes[0].id, kind: "calls" });
  b.edges.push({ from: b.nodes[0].id, to: b.nodes[0].id, kind: "calls" });
  const l = laws(validateBoard(b));
  assert.ok(l.includes("G1 unique ids"));
  assert.ok(l.includes("G2 closed references"));
  assert.ok(l.includes("L-edge-1 no loops"));
});

test("laws: P1 needs two anchors and a confirmation or evidence", () => {
  const b = structuredClone(board);
  const f = b.findings.find((x) => x.id === "CW-01");
  f.anchors = [f.anchors[0]];
  f.verdict = "UNVERIFIED";
  delete f.evidence;
  b.spotlights = [];
  const l = laws(validateBoard(b));
  assert.ok(l.includes("L-find-1 P1 has two anchors"));
  assert.ok(l.includes("L-find-2 P1 is confirmed"));
});

test("laws: node id shape and unknown dimension", () => {
  const b = structuredClone(board);
  b.nodes[1].id = "cli:something-else";
  b.findings[1].dimension = "mystery";
  const l = laws(validateBoard(b));
  assert.ok(l.includes("L-node-1 id shape"));
  assert.ok(l.includes("L-find-6 known dimension"));
});

test("config: bad regex and undeclared join layers are caught", () => {
  const c = structuredClone(config);
  c.layers[1].extract[0].pattern = "(unclosed";
  c.joins[0].to = "ghost";
  const l = laws(validateConfig(c));
  assert.ok(l.includes("S1 regex compiles"));
  assert.ok(l.includes("G2 closed references"));
});

test("the law ontology is two levels deep and every law has a sentence", () => {
  assert.ok(Object.keys(LAWS.global).length >= 4);
  for (const [, group] of Object.entries(LAWS.local)) for (const [k, v] of Object.entries(group)) {
    assert.match(k, /^L-/); assert.ok(v.length > 10);
  }
});

test("laws added after review: intentional flag, distinct P1 anchors, duplicates, layerOrder, joins", () => {
  const b = structuredClone(board);
  const intent = b.findings.find((f) => f.verdict === "INTENTIONAL"); delete intent.intentional;
  const p1 = b.findings.find((f) => f.id === "CW-01"); p1.anchors = [p1.anchors[0], p1.anchors[0]];
  b.dimensions.push(structuredClone(b.dimensions[0]));
  b.joins.push(structuredClone(b.joins[0]));
  b.meta.layerOrder = ["doc", "doc", "ghost"];
  b.unresolved.push({ join: "nope", anchor: "a.js:1", target: "x", reason: "y" });
  const l = laws(validateBoard(b));
  for (const law of ["L-find-4 intentional agrees", "L-find-1 P1 has two anchors", "G1 unique ids", "G2 closed references"]) assert.ok(l.includes(law), law);
});

test("evidence anchors obey the anchor rules; command evidence is allowed", () => {
  const b = structuredClone(board);
  const item = b.findings.find((f) => f.id === "CW-01").evidence.left.items[0];
  item.anchor = "/etc/passwd:1";
  assert.ok(laws(validateBoard(b)).includes("S0 schema"));
  item.anchor = "a\\..\\..\\b:1";
  assert.ok(laws(validateBoard(b)).includes("S0 schema"));
  delete item.anchor; item.command = "grep -rnw near clicker/";
  assert.ok(!laws(validateBoard(b)).includes("S0 schema"));
});

test("overlay typos are rejected; prototype keys do not bypass the schema", async () => {
  const { validateOverlay } = await import("../skills/wiring-board/scripts/lib/validate.mjs");
  assert.deepEqual(validateOverlay(overlay), []);
  assert.ok(validateOverlay({ findngs: [] }).some((i) => /unexpected property "findngs"/.test(i.message)));
  const proto = JSON.parse('{"constructor": 1, "toString": 2}');
  assert.ok(validateOverlay(proto).length >= 2);
});

test("G6: with a root, anchors naming missing files warn", () => {
  const b = structuredClone(board);
  b.findings[0].anchors.push("no/such/file.go:3");
  const issues = validateBoard(b, { root: TOY });
  assert.ok(issues.some((i) => i.law === "G6 anchors exist" && /no\/such\/file.go/.test(i.message)));
  assert.equal(validateBoard(board, { root: TOY }).length, 0);
});
