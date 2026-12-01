import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { extract } from "../skills/wiring-board/scripts/lib/extract.mjs";
import { build } from "../skills/wiring-board/scripts/lib/build.mjs";
import { toMarkdown, toMermaid, toSarif, chainMermaid, inferLinkBase, mm, md, code, fenced } from "../skills/wiring-board/scripts/lib/views.mjs";
import { serve } from "../skills/wiring-board/scripts/lib/serve.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const TOY = join(here, "..", "examples", "toy-notes");
const config = JSON.parse(readFileSync(join(TOY, "wiring.config.json"), "utf8"));
const overlay = JSON.parse(readFileSync(join(TOY, ".wiring", "overlay.json"), "utf8"));
const board = build(extract(config, { cwd: TOY }), overlay);

test("markdown: every section, a mermaid diagram, counts derived from the board", () => {
  const out = toMarkdown(board);
  for (const h of ["# toy-notes wiring board", "## How the layers are wired", "```mermaid", "## Breaks a user hits today", "## Findings", "## What falls off at each join", "## Unresolved references (3)", "## Glue: what keeps each pair in sync", "<details><summary>Where each name lives"]) assert.ok(out.includes(h), h);
  assert.match(out, /\| 46 \| 10 \| 39 \| 7 \| 3 \| 7 \| 5 \| 1 \|/);
  assert.ok(out.includes("`title`"), "inline code in titles survives");
  assert.equal((out.match(/^\| CW-01 /gm) || []).length, 1);
});

test("markdown: anchors link to GitHub lines when a link base is known", () => {
  const out = toMarkdown(board, { linkBase: "https://github.com/o/r/blob/abc1234", pathPrefix: "examples/toy-notes/" });
  assert.ok(out.includes("(https://github.com/o/r/blob/abc1234/examples/toy-notes/server/router.go#L9)"));
  assert.ok(out.includes("#L6-L21"), "ranges become #Lx-Ly");
  assert.equal(inferLinkBase({ ...board, meta: { ...board.meta, subject: { repo: "https://github.com/acme/app.git", commit: "4e1c9a2" } } }), "https://github.com/acme/app/blob/4e1c9a2");
  assert.equal(inferLinkBase(board), undefined, "examples/toy-notes is not a GitHub URL");
});

test("markdown: hostile names cannot break tables, fences or inject HTML", () => {
  const b = structuredClone(board);
  b.meta.title = "<img src=x onerror=alert(1)> | `x` ```";
  b.nodes[0].name = "a|b<script>alert(1)</script>";
  b.findings[1].title = "pipe | and <b>tag</b> and ``` fence";
  b.findings[0].evidence.left.items[0].quote = "```\nbreak out\n```";
  const out = toMarkdown(b);
  assert.ok(!/<img|<script|<b>/.test(out), "no raw HTML from data");
  assert.ok(out.includes("pipe \\| and &lt;b&gt;"), "pipes and tags escaped in table cells");
  assert.ok(out.includes("````text\n```\nbreak out\n```\n````"), "fence grows past backtick runs");
  assert.equal(code("a`b"), "`` a`b ``");
  assert.equal(fenced("x"), "```text\nx\n```");
  assert.equal(md("a_b*c"), "a\\_b\\*c");
  assert.equal(md("a\\|b"), "a\\\\\\|b", "a literal backslash before a pipe stays literal");
});

test("markdown: trimmed from the bottom to fit GitHub's comment limit", () => {
  const big = structuredClone(board);
  for (let i = 0; i < 3000; i++) big.nodes.push({ id: `files:pad/f${i}.js`, layer: "files", name: `pad/f${i}.js`, anchor: `pad/f${i}.js:1` });
  const out = toMarkdown(big, { maxChars: 20000 });
  assert.ok(out.length <= 20000, String(out.length));
  assert.match(out, /Trimmed to fit 20000 characters: dropped tree/);
  assert.ok(out.includes("## Breaks a user hits today"), "P1 evidence is kept");
});

test("mermaid: one box per layer, one arrow per join, labels escaped", () => {
  const m = toMermaid(board);
  assert.ok(m.startsWith("flowchart TB\n"));
  assert.equal((m.match(/^  L\d+[[(/]/gm) || []).length, board.layers.length);
  assert.equal((m.match(/-->\|/g) || []).length, board.joins.length);
  assert.ok(m.includes("doc#62;cli: 4/7 · 1 unresolved"));
  assert.equal(mm('a"b<c>|#'), "a#34;b#60;c#62;#124;#35;");
  const b = structuredClone(board);
  b.layers[0].label = 'x"] --> evil["y';
  assert.ok(!toMermaid(b).includes('x"]'), "a label cannot close its node");
});

test("mermaid: a name's chain groups partners by layer; unknown names are reported", () => {
  const c = chainMermaid(board, "notes.add");
  assert.ok(c.startsWith("flowchart LR\n"));
  assert.ok(c.includes('subgraph g0["') && c.includes("server/router.go:8"));
  assert.match(chainMermaid(board, "notes.compact"), /no partner on any layer/);
  assert.match(chainMermaid(board, "zzz-none"), /no name matches/);
});

test("sarif: findings and unresolved references as code-scanning results", () => {
  const s = toSarif(board, { pathPrefix: "examples/toy-notes/" });
  assert.equal(s.version, "2.1.0");
  const run = s.runs[0];
  assert.equal(run.tool.driver.name, "wiring-board");
  assert.equal(run.results.length, board.findings.length + board.unresolved.length);
  const p1 = run.results.find((r) => r.properties?.id === "CW-01");
  assert.equal(p1.level, "error");
  assert.equal(p1.locations[0].physicalLocation.artifactLocation.uri, "examples/toy-notes/clients/python/notes/client.py");
  assert.equal(p1.locations[0].physicalLocation.region.startLine, 10);
  assert.equal(p1.relatedLocations.length, 1);
  assert.ok(run.results.find((r) => r.properties?.id === "DC-02").suppressions, "intentional findings are suppressed");
  const range = run.results.find((r) => r.properties?.id === "CW-02").relatedLocations[0].physicalLocation.region;
  assert.deepEqual(range, { startLine: 6, endLine: 21 });
  for (const r of run.results) {
    assert.ok(r.ruleId && run.tool.driver.rules[r.ruleIndex].id === r.ruleId, "ruleIndex points at its rule");
    assert.ok(Object.values(r.partialFingerprints)[0].length === 32);
  }
  assert.deepEqual(toSarif(board).runs[0].results.map((r) => r.partialFingerprints), run.results.map((r) => r.partialFingerprints), "fingerprints do not depend on the path prefix");
  const withOrphans = toSarif(board, { orphans: true }).runs[0].results.filter((r) => r.ruleId === "wiring-board/orphan");
  assert.equal(withOrphans.length, 7);
});

test("serve: serves the board, its files, and nothing outside the folder", async () => {
  const { server, url } = await serve({ target: join(TOY, ".wiring"), port: 0 });
  try {
    const home = await fetch(url);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-type"), /text\/html/);
    assert.match(await home.text(), /toy-notes wiring board/);
    assert.equal((await fetch(url + "board.md")).status, 200);
    assert.notEqual((await fetch(url + "..%2F..%2F..%2Fpackage.json")).status, 200);
    assert.notEqual((await fetch(url + "../wiring.config.json")).status, 200);
    assert.equal((await fetch(url, { method: "POST" })).status, 405);
    assert.equal((await fetch(url + "nope.html")).status, 404);
  } finally { server.close(); }
});

test("markdown renders as GitHub-flavoured Markdown: every table row keeps its columns, hostile text stays text", async () => {
  const { micromark } = await import("micromark");
  const { gfm, gfmHtml } = await import("micromark-extension-gfm");
  const b = structuredClone(board);
  b.findings[1].title = "pipe | and <b>tag</b> and a\\|b back`slash ``` fence";
  b.nodes.find((n) => n.id === "cli:archive").name = "arch|ive<img src=x>";
  b.nodes.find((n) => n.id === "cli:archive").id = "cli:arch|ive<img src=x>";
  b.glue[0].sees = "a | b `c|d`";
  const html = micromark(toMarkdown(b, { linkBase: "https://github.com/o/r/blob/x" }), { extensions: [gfm()], htmlExtensions: [gfmHtml()] });
  assert.ok(!/<img|<b>/.test(html), "no HTML from data survives");
  const tables = [...html.matchAll(/<table>([\s\S]*?)<\/table>/g)].map((m) => m[1]);
  assert.ok(tables.length >= 4, `tables: ${tables.length}`);
  for (const t of tables) {
    const head = (t.match(/<thead>[\s\S]*?<\/thead>/) || [""])[0];
    const cols = (head.match(/<th[ >]/g) || []).length;
    for (const row of t.match(/<tr>[\s\S]*?<\/tr>/g) || []) assert.equal((row.match(/<t[hd][ >]/g) || []).length, cols, row.slice(0, 160));
  }
  assert.match(html, /<code class="language-mermaid">flowchart TB/);
  assert.match(html, /<a href="https:\/\/github.com\/o\/r\/blob\/x\/server\/router.go#L9"><code>server\/router.go:9<\/code><\/a>/);
});
