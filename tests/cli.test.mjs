import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const BIN = join(here, "..", "skills", "wiring-board", "scripts", "wiring-board.mjs");
const TOY = join(here, "..", "examples", "toy-notes");
const run = (args, cwd) => spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8" });

test("cli: all → validate → report → query → render → diff, in a scratch copy", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-cli-"));
  cpSync(TOY, dir, { recursive: true });
  const all = run(["all", "--config", "wiring.config.json"], dir);
  assert.equal(all.status, 0, all.stderr);
  for (const f of ["graph.json", "board.json", "report.md", "wiring-board.html"]) assert.ok(existsSync(join(dir, ".wiring", f)), f);
  assert.equal(run(["validate", ".wiring/board.json", "--config", "wiring.config.json", "--strict"], dir).status, 0);
  assert.equal(run(["validate", "--strict", ".wiring/board.json", "--root", "."], dir).status, 0, "boolean flags do not swallow positionals");
  assert.equal(run(["report", ".wiring/board.json", "--limit", "abc"], dir).status, 2);
  assert.match(run(["report", ".wiring/board.json"], dir).stdout, /## Unresolved \(3\)/);
  assert.match(run(["query", ".wiring/board.json", "archive"], dir).stdout, /archive/);
  assert.equal(run(["diff", ".wiring/graph.json", ".wiring/graph.json", "--fail"], dir).status, 0);
  const g = JSON.parse(readFileSync(join(dir, ".wiring", "graph.json"), "utf8"));
  g.nodes = g.nodes.filter((n) => n.id !== "cli:archive");
  writeFileSync(join(dir, "after.json"), JSON.stringify(g));
  assert.equal(run(["diff", ".wiring/graph.json", "after.json", "--fail"], dir).status, 1);
});

test("cli: a broken board is refused by render and validate", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-bad-"));
  writeFileSync(join(dir, "b.json"), JSON.stringify({ version: "1.0", generatedAt: "x", layers: [{ id: "a", label: "A" }], nodes: [{ id: "a:x", layer: "a", name: "x", anchor: "/abs:1" }], edges: [], joins: [], unresolved: [], extraction: { filesScanned: 0, linesScanned: 0, filesMatched: 0, perLayer: {} } }));
  assert.equal(run(["validate", "b.json"], dir).status, 1);
  assert.equal(run(["render", "b.json"], dir).status, 1);
});

test("cli: help and unknown commands", () => {
  assert.match(run(["help"], here).stdout, /wiring-board extract/);
  assert.equal(run(["nope"], here).status, 2);
});

test("install: copies a runnable skill into each agent's folder", async () => {
  const { install } = await import("../tools/install.mjs");
  const dest = mkdtempSync(join(tmpdir(), "wb-inst-"));
  const paths = install(["--target", "all", "--scope", "project", "--dest", dest]);
  assert.equal(paths.length, 5, "agents/codex share .agents/skills");
  const installedBin = join(dest, ".github", "skills", "wiring-board", "scripts", "wiring-board.mjs");
  const work = mkdtempSync(join(tmpdir(), "wb-run-"));
  cpSync(TOY, work, { recursive: true });
  const r = spawnSync(process.execPath, [installedBin, "all", "--config", "wiring.config.json"], { cwd: work, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.throws(() => install(["--target", "nope"]));
});

test("pack: the .skill zip lists SKILL.md under wiring-board/", async () => {
  const { zipStore } = await import("../tools/pack-skill.mjs");
  const z = zipStore([{ name: "wiring-board/SKILL.md", data: Buffer.from("---\nname: wiring-board\n---\n") }]);
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.ok(z.includes(Buffer.from("wiring-board/SKILL.md")));
  assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50);
});

test("cli: init --root writes a root relative to the config file", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-init-"));
  cpSync(TOY, join(dir, "repo"), { recursive: true });
  const r = run(["init", "--root", "repo", "--out", "cfg/wiring.config.json"], dir);
  assert.equal(r.status, 0, r.stderr);
  const cfg = JSON.parse(readFileSync(join(dir, "cfg", "wiring.config.json"), "utf8"));
  assert.equal(cfg.root, "../repo");
  assert.equal(run(["extract", "--config", "cfg/wiring.config.json", "--out", "g.json"], dir).status, 0);
  const g = JSON.parse(readFileSync(join(dir, "g.json"), "utf8"));
  assert.ok(g.nodes.length > 0);
});

test("cli: render to md, mermaid and sarif, including stdout", () => {
  const dir = mkdtempSync(join(tmpdir(), "wb-views-"));
  cpSync(TOY, dir, { recursive: true });
  assert.equal(run(["all", "--config", "wiring.config.json"], dir).status, 0);
  for (const f of ["board.md", "board.mmd", "board.sarif"]) assert.ok(existsSync(join(dir, ".wiring", f)), f);
  const md = run(["render", ".wiring/board.json", "--format", "md", "--out", "-", "--link-base", "https://github.com/o/r/blob/x"], dir);
  assert.equal(md.status, 0); assert.match(md.stdout, /^# toy-notes wiring board/); assert.match(md.stdout, /github\.com\/o\/r\/blob\/x\/server\/router\.go#L9/);
  const sarif = JSON.parse(run(["render", ".wiring/board.json", "--format", "sarif", "--out", "-"], dir).stdout);
  assert.equal(sarif.version, "2.1.0");
  assert.match(run(["query", ".wiring/board.json", "notes.add", "--format", "mermaid"], dir).stdout, /^flowchart LR/);
  assert.equal(run(["render", ".wiring/board.json", "--format", "pdf"], dir).status, 1);
});
