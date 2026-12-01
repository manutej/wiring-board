#!/usr/bin/env node
// @ts-check
/**
 * wiring-board: map one capability surface across every layer that restates it.
 * Zero dependencies. Node 18+.
 *
 *   wiring-board init      [--root .] [--out wiring.config.json] [--only id,id]
 *   wiring-board presets
 *   wiring-board extract   --config wiring.config.json [--out .wiring/graph.json]
 *   wiring-board build     --graph .wiring/graph.json [--overlay .wiring/overlay.json] [--out .wiring/board.json]
 *   wiring-board validate  <board.json|graph.json> [--config wiring.config.json] [--overlay overlay.json] [--root <repo>] [--strict]
 *   wiring-board report    <board.json|graph.json> [--limit 25]
 *   wiring-board query     <board.json|graph.json> <name> [--format text|mermaid]
 *   wiring-board diff      <before.json> <after.json> [--fail]   (fails on drift: removed names, lost edges, new orphans, new unresolved)
 *   wiring-board render    <board.json|graph.json> [--format html|md|mermaid|sarif] [--out <file>|-] [--link-base <url>] [--path-prefix <dir/>] [--max-chars N] [--orphans] [--template t.html]
 *   wiring-board serve     [.wiring|board.html] [--port 4173] [--host 127.0.0.1]
 *   wiring-board all       --config wiring.config.json [--overlay .wiring/overlay.json] [--out-dir .wiring] [--link-base <url>] [--path-prefix <dir/>]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join, relative } from "node:path";
import { extract } from "./lib/extract.mjs";
import { build } from "./lib/build.mjs";
import { validateBoard, validateConfig, validateOverlay } from "./lib/validate.mjs";
import { report, query, diff } from "./lib/report.mjs";
import { render } from "./lib/render.mjs";
import { initConfig, loadPresets } from "./lib/init.mjs";
import { toMarkdown, toMermaid, toSarif, chainMermaid } from "./lib/views.mjs";
import { serve } from "./lib/serve.mjs";

/** @typedef {import("./lib/validate.mjs").Issue} Issue */

const VERSION = "1.1.0";

const BOOLEAN_FLAGS = new Set(["strict", "fail", "force", "help", "orphans"]);
const DEFAULT_OUT = { html: "wiring-board.html", md: "board.md", mermaid: "board.mmd", sarif: "board.sarif" };

/**
 * Render a board in one format.
 * @param {any} board @param {string} format @param {Record<string,string|boolean>} flags
 */
function renderAs(board, format, flags) {
  const linkBase = str(flags, "link-base"), pathPrefix = str(flags, "path-prefix");
  const maxChars = str(flags, "max-chars");
  if (format === "html") return render(board, { template: str(flags, "template") });
  if (format === "md") return toMarkdown(board, { linkBase, pathPrefix, ...(maxChars ? { maxChars: Number(maxChars) } : {}) });
  if (format === "mermaid") return toMermaid(board);
  if (format === "sarif") return JSON.stringify(toSarif(board, { pathPrefix, orphans: !!flags.orphans }), null, 2) + "\n";
  throw new Error(`unknown --format "${format}"; use html, md, mermaid or sarif`);
}

/** @param {string} p @param {string} text */
const emit = (p, text) => { if (p === "-") process.stdout.write(text); else write(p, text); };

/** @param {string[]} argv */
function parse(argv) {
  /** @type {string[]} */
  const pos = [];
  /** @type {Record<string, string|boolean>} */
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=", 2);
      if (v !== undefined) flags[k] = v;
      else if (!BOOLEAN_FLAGS.has(k) && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

/** @param {string} p */
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
/** @param {string} p @param {string} text */
const write = (p, text) => { mkdirSync(dirname(resolve(p)), { recursive: true }); writeFileSync(p, text); };
/** @param {Record<string,string|boolean>} f @param {string} k @param {string} [d] */
const str = (f, k, d) => (typeof f[k] === "string" ? /** @type {string} */ (f[k]) : d);

/** @param {Issue[]} issues @param {boolean} strict */
function printIssues(issues, strict) {
  const errors = issues.filter((i) => i.level === "error");
  const warns = issues.filter((i) => i.level === "warn");
  for (const i of issues) process.stderr.write(`${i.level === "error" ? "✗" : "!"} [${i.law}] ${i.path}: ${i.message}\n`);
  const fail = errors.length > 0 || (strict && warns.length > 0);
  process.stderr.write(`${fail ? "FAIL" : "OK"}: ${errors.length} error(s), ${warns.length} warning(s)\n`);
  return fail ? 1 : 0;
}

const HELP = readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith(" *   wiring-board")).map((l) => l.slice(3)).join("\n");

/** @param {string[]} argv @returns {number} */
export function main(argv) {
  const [cmd, ...rest] = argv;
  const { pos, flags } = parse(rest);
  switch (cmd) {
    case "init": {
      const root = str(flags, "root", ".") ?? ".";
      const outPath = str(flags, "out", "wiring.config.json") ?? "wiring.config.json";
      if (existsSync(outPath) && !flags.force) { process.stderr.write(`${outPath} exists; pass --force to overwrite\n`); return 1; }
      const only = typeof flags.only === "string" ? flags.only.split(",") : undefined;
      const { config, applied, skipped } = initConfig(root, { only });
      // the config's root is relative to the config file, wherever init was run from
      config.root = relative(dirname(resolve(outPath)), resolve(root)).split("\\").join("/") || ".";
      write(outPath, JSON.stringify(config, null, 2) + "\n");
      process.stdout.write(`wrote ${outPath}\napplied presets: ${applied.join(", ") || "(none)"}\nnot detected: ${skipped.join(", ")}\n`);
      if (!applied.length) process.stdout.write("No preset matched. Write layers by hand: see references/03-extractors.md.\n");
      return 0;
    }
    case "presets": {
      for (const p of loadPresets()) process.stdout.write(`${p.id.padEnd(16)} ${p.description}\n`);
      return 0;
    }
    case "extract": {
      const cfgPath = str(flags, "config", "wiring.config.json") ?? "wiring.config.json";
      const config = readJson(cfgPath);
      const issues = validateConfig(config);
      if (issues.some((i) => i.level === "error")) return printIssues(issues, false);
      const graph = extract(config, { cwd: dirname(resolve(cfgPath)) });
      const outPath = str(flags, "out", ".wiring/graph.json") ?? ".wiring/graph.json";
      write(outPath, JSON.stringify(graph, null, 2) + "\n");
      const per = Object.entries(graph.extraction.perLayer).map(([k, v]) => `${k}=${v}`).join(" ");
      process.stdout.write(`wrote ${outPath}: ${graph.nodes.length} names (${per}), ${graph.edges.length} edges, ${graph.unresolved.length} unresolved, ${graph.extraction.filesScanned} files read\n`);
      for (const l of graph.layers) if (!graph.extraction.perLayer[l.id]) process.stdout.write(`! layer "${l.id}" found nothing: check its include globs and pattern\n`);
      return 0;
    }
    case "build": {
      const graph = readJson(str(flags, "graph", ".wiring/graph.json") ?? ".wiring/graph.json");
      const ovPath = str(flags, "overlay", ".wiring/overlay.json") ?? ".wiring/overlay.json";
      const overlay = existsSync(ovPath) ? readJson(ovPath) : {};
      const ovIssues = validateOverlay(overlay);
      if (ovIssues.some((i) => i.level === "error")) return printIssues(ovIssues, false);
      const board = build(graph, overlay);
      const issues = validateBoard(board);
      const outPath = str(flags, "out", ".wiring/board.json") ?? ".wiring/board.json";
      write(outPath, JSON.stringify(board, null, 2) + "\n");
      process.stdout.write(`wrote ${outPath}: ${board.findings.length} findings, ${board.glue.length} glue rows\n`);
      return printIssues(issues, !!flags.strict);
    }
    case "validate": {
      if (!pos[0]) { process.stderr.write("usage: wiring-board validate <board.json> [--config wiring.config.json] [--strict]\n"); return 2; }
      /** @type {Issue[]} */
      const issues = [...validateBoard(readJson(pos[0]), { root: str(flags, "root") })];
      const cfg = str(flags, "config");
      if (cfg) issues.push(...validateConfig(readJson(cfg)));
      const ov = str(flags, "overlay");
      if (ov) issues.push(...validateOverlay(readJson(ov)));
      return printIssues(issues, !!flags.strict);
    }
    case "report": {
      if (!pos[0]) { process.stderr.write("usage: wiring-board report <board.json>\n"); return 2; }
      const limit = Number(str(flags, "limit", "25"));
      if (!Number.isInteger(limit) || limit < 1) { process.stderr.write("--limit must be a positive integer\n"); return 2; }
      process.stdout.write(report(readJson(pos[0]), { limit }));
      return 0;
    }
    case "query": {
      if (!pos[0] || !pos[1]) { process.stderr.write("usage: wiring-board query <board.json> <name>\n"); return 2; }
      const g = readJson(pos[0]), name = pos.slice(1).join(" ");
      process.stdout.write(str(flags, "format") === "mermaid" ? chainMermaid(g, name) : query(g, name));
      return 0;
    }
    case "diff": {
      if (!pos[0] || !pos[1]) { process.stderr.write("usage: wiring-board diff <before.json> <after.json> [--fail]\n"); return 2; }
      const d = diff(readJson(pos[0]), readJson(pos[1]));
      process.stdout.write(JSON.stringify(d, null, 2) + "\n");
      return flags.fail && d.drift ? 1 : 0;
    }
    case "render": {
      if (!pos[0]) { process.stderr.write("usage: wiring-board render <board.json> [--out wiring-board.html]\n"); return 2; }
      const format = str(flags, "format", "html") ?? "html";
      const outPath = str(flags, "out", DEFAULT_OUT[/** @type {keyof typeof DEFAULT_OUT} */ (format)] ?? "board.out") ?? "board.out";
      const board = readJson(pos[0]);
      const issues = validateBoard(board);
      if (issues.some((i) => i.level === "error")) return printIssues(issues, false);
      emit(outPath, renderAs(board, format, flags));
      if (outPath !== "-") process.stdout.write(`wrote ${outPath}\n`);
      return 0;
    }
    case "serve": {
      serve({ target: pos[0] ?? ".wiring", port: Number(str(flags, "port", "4173")), host: str(flags, "host", "127.0.0.1") })
        .then(({ url }) => process.stdout.write(`serving the wiring board at ${url}\n- VS Code / Cursor: run "Simple Browser: Show" and paste the URL\n- Codespaces / dev containers: open the forwarded port in the Ports panel\n- Ctrl+C to stop\n`))
        .catch((e) => { process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`); process.exitCode = 1; });
      return 0;
    }
    case "all": {
      const cfgPath = str(flags, "config", "wiring.config.json") ?? "wiring.config.json";
      const dir = str(flags, "out-dir", ".wiring") ?? ".wiring";
      const config = readJson(cfgPath);
      const cIssues = validateConfig(config);
      if (cIssues.some((i) => i.level === "error")) return printIssues(cIssues, false);
      const graph = extract(config, { cwd: dirname(resolve(cfgPath)) });
      write(join(dir, "graph.json"), JSON.stringify(graph, null, 2) + "\n");
      const ovPath = str(flags, "overlay", join(dir, "overlay.json")) ?? join(dir, "overlay.json");
      const overlay = existsSync(ovPath) ? readJson(ovPath) : {};
      const ovIssues = validateOverlay(overlay);
      if (ovIssues.some((i) => i.level === "error")) return printIssues(ovIssues, false);
      const board = build(graph, overlay);
      write(join(dir, "board.json"), JSON.stringify(board, null, 2) + "\n");
      write(join(dir, "report.md"), report(board));
      const issues = validateBoard(board, { root: dirname(resolve(cfgPath)) + "/" + (config.root ?? ".") });
      const ok = !issues.some((i) => i.level === "error");
      if (ok) for (const f of /** @type {const} */ (["html", "md", "mermaid", "sarif"])) write(join(dir, DEFAULT_OUT[f]), renderAs(board, f, flags));
      process.stdout.write(`wrote ${dir}/graph.json, board.json, report.md${ok ? ", wiring-board.html, board.md, board.mmd, board.sarif" : ""}: ${board.nodes.length} names, ${board.edges.length} edges, ${board.unresolved.length} unresolved, ${board.findings.length} findings\n`);
      return printIssues(issues, !!flags.strict);
    }
    case "--version": case "version": process.stdout.write(VERSION + "\n"); return 0;
    case undefined: case "help": case "--help": case "-h":
      process.stdout.write(`wiring-board ${VERSION}\n\n${HELP}\n`); return cmd === undefined ? 2 : 0;
    default:
      process.stderr.write(`unknown command "${cmd}"\n\n${HELP}\n`); return 2;
  }
}

/** @param {string} p */
const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
const isMain = !!process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url));
if (isMain) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`); process.exitCode = 1; }
}
