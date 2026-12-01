import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";
import { extract } from "../skills/wiring-board/scripts/lib/extract.mjs";
import { build } from "../skills/wiring-board/scripts/lib/build.mjs";
import { render, safeJson } from "../skills/wiring-board/scripts/lib/render.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const TOY = join(here, "..", "examples", "toy-notes");
const config = JSON.parse(readFileSync(join(TOY, "wiring.config.json"), "utf8"));
const overlay = JSON.parse(readFileSync(join(TOY, ".wiring", "overlay.json"), "utf8"));
const board = build(extract(config, { cwd: TOY }), overlay);

function load(b) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(String(e && e.message || e)));
  vc.on("error", (e) => errors.push(String(e)));
  const dom = new JSDOM(render(b), { runScripts: "dangerously", url: "http://localhost/", pretendToBeVisual: true, virtualConsole: vc });
  return { dom, doc: dom.window.document, errors };
}

test("safeJson cannot close the data block", () => {
  const s = safeJson({ x: "</script><script>alert(1)</script><!--", y: " " });
  assert.ok(!s.includes("<") && !s.includes(">"));
  assert.deepEqual(JSON.parse(s), { x: "</script><script>alert(1)</script><!--", y: " " });
});

test("the page renders every section from the data with no script errors", () => {
  const { doc, errors } = load(board);
  assert.deepEqual(errors, []);
  assert.equal(doc.getElementById("title").textContent, "toy-notes wiring board");
  assert.equal(doc.querySelectorAll("#dots circle").length, board.nodes.length);
  const stats = doc.getElementById("stats").textContent;
  assert.match(stats, new RegExp(`${board.nodes.length}names across ${board.layers.length} layers`));
  assert.match(stats, /3call sites, cells or imports that resolve to nothing/);
  assert.equal(doc.querySelectorAll(".card").length, 1, "one spotlight");
  assert.equal(doc.querySelectorAll("#findings .f").length, board.findings.length);
  assert.equal(doc.querySelectorAll(".heat .c").length, board.dimensions.length * 4);
  assert.equal(doc.querySelectorAll("#gluewrap tbody tr").length, board.glue.length);
  assert.ok(doc.querySelectorAll("#tree .file").length >= 10);
  assert.match(doc.getElementById("flow").textContent, /cli>mcp to MCP tools: 4 of 5 matched, 1 unresolved/);
});

test("clicking a dot shows its restatements; clicking a file lights its names", () => {
  const { dom, doc } = load(board);
  const id = "wire:notes.add";
  const dot = [...doc.querySelectorAll("#dots circle")].find((c) => c.__id === id);
  dot.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  const panel = doc.getElementById("panel").textContent;
  assert.match(panel, /notes\.add/);
  assert.match(panel, /restated in/);
  assert.match(panel, /notes_add/);
  assert.match(panel, /CW-01/);
  assert.ok(doc.querySelectorAll("#links path").length >= 4);
  const fileBtn = doc.querySelector('#tree button[data-file="server/router.go"]');
  fileBtn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  const lit = doc.querySelectorAll("#dots circle.lit").length;
  assert.equal(lit, board.nodes.filter((n) => n.anchor.startsWith("server/router.go:")).length);
  assert.match(doc.getElementById("panel").textContent, /Wire methods · 6/);
});

test("finding filters and id links narrow the list", () => {
  const { dom, doc } = load(board);
  const p1 = [...doc.querySelectorAll("#filters button")].find((b) => b.getAttribute("data-v") === "P1");
  p1.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  assert.equal(doc.querySelectorAll("#findings .f").length, 1);
  const link = doc.querySelector('[data-ids="JC-02"]') || doc.createElement("button");
  link.setAttribute("data-ids", "JC-02"); doc.body.appendChild(link);
  link.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  assert.equal(doc.querySelectorAll("#findings .f").length, 1);
  assert.match(doc.querySelector("#findings .f").textContent, /notes\.compact/);
});

test("hostile names are escaped, never executed", () => {
  const b = structuredClone(board);
  b.meta.title = "<img src=x onerror=window.__pwned=1>";
  b.nodes[0].name = "<script>window.__pwned=2</script>";
  b.nodes[0].id = `${b.nodes[0].layer}:${b.nodes[0].name}`;
  b.findings[0].title = "<img src=x onerror=window.__pwned=3> title";
  const { dom, doc, errors } = load(b);
  assert.deepEqual(errors, []);
  assert.equal(dom.window.__pwned, undefined);
  assert.equal(doc.querySelectorAll("img").length, 0);
  assert.equal(doc.title, b.meta.title);
});

test("a bare graph (no overlay) renders with empty-state sections", () => {
  const g = extract(config, { cwd: TOY });
  const { doc, errors } = load(g);
  assert.deepEqual(errors, []);
  assert.match(doc.getElementById("findings").textContent, /No findings yet/);
  assert.match(doc.getElementById("gluewrap").textContent, /No glue matrix yet/);
});

test("hostile enums and odd layer ids cannot break or inject (hand-made boards)", () => {
  const b = structuredClone(board);
  b.findings[0].severity = "<img src=x onerror=window.__p=1>";
  b.findings[1].kind = "<img src=x onerror=window.__p=2>";
  b.layers[0].color = "red;background:url(x)";
  b.joins[0].stats.unresolved = "<img src=x onerror=window.__p=3>";
  b.joins[0].stats.edges = "<img src=x onerror=window.__p=4>";
  b.layers.push({ id: "constructor", label: "ctor" });
  b.nodes.push({ id: "constructor:x", layer: "constructor", name: "x", anchor: "a.js:1" });
  b.edges.push({ from: "constructor:x", to: b.nodes[0].id, kind: "restates" });
  const { dom, doc, errors } = load(b);
  assert.deepEqual(errors, []);
  assert.equal(dom.window.__p, undefined);
  assert.equal(doc.querySelectorAll("img").length, 0);
  const dot = [...doc.querySelectorAll("#dots circle")].find((c) => c.__id === "constructor:x");
  dot.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  assert.match(doc.getElementById("panel").textContent, /restated in/);
});

test("a title containing a placeholder is inert", () => {
  const b = structuredClone(board);
  b.meta.title = "__BOARD_JSON__ and __TITLE__";
  const { doc, errors } = load(b);
  assert.deepEqual(errors, []);
  assert.equal(doc.getElementById("title").textContent, "__BOARD_JSON__ and __TITLE__");
});
