// @ts-check
/**
 * Text views of a board for places that cannot run the HTML page:
 *  - GitHub-flavoured Markdown with a Mermaid diagram: READMEs, PR and issue comments, Actions job
 *    summaries, wikis, Copilot Chat, and any Markdown viewer;
 *  - Mermaid alone: the layer diagram, or one name's restatement chain;
 *  - SARIF 2.1.0: findings and unresolved references as code-scanning alerts on GitHub, and in any
 *    SARIF viewer (VS Code, Visual Studio, Azure DevOps).
 * Everything here is derived from the board, never typed in, like the HTML page.
 */
import { createHash } from "node:crypto";
import { analyze } from "./analyze.mjs";

/** @typedef {import("./types.mjs").Board} Board */
/** @typedef {import("./types.mjs").Graph} Graph */
/** @typedef {import("./types.mjs").Finding} Finding */
/** @typedef {import("./types.mjs").GraphNode} GraphNode */
/** @typedef {{linkBase?: string, pathPrefix?: string}} LinkOpts */

export const TOOL = { name: "wiring-board", version: "1.1.0", informationUri: "https://github.com/manutej/wiring-board" };
const SEV_ORDER = { P1: 0, P2: 1, P3: 2 };

/** @param {string} a */
export function parseAnchor(a) {
  const m = String(a).match(/^(.*?)(?::(\d+)(?:-(\d+))?)?$/);
  const path = (m && m[1]) || String(a);
  return { path, start: m && m[2] ? Number(m[2]) : undefined, end: m && m[3] ? Number(m[3]) : undefined };
}

/**
 * Work out a link base (`https://github.com/o/r/blob/<sha>`) from the board's subject, when it names a
 * GitHub repository and a commit that looks like a SHA or a tag/branch without spaces.
 * @param {Partial<Board> & Graph} b
 */
export function inferLinkBase(b) {
  const s = b.meta?.subject ?? b.subject ?? {};
  const m = String(s.repo ?? "").match(/^(?:https?:\/\/|git@|ssh:\/\/git@)?(?:www\.)?github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/);
  if (!m || !s.commit || /\s/.test(s.commit)) return undefined;
  return `https://github.com/${m[1]}/blob/${seg(s.commit)}`;
}

/** Encode each path segment for a URL, parentheses included, slashes kept. @param {string} p */
const seg = (p) => p.split("/").map((x) => encodeURIComponent(x).replace(/\(/g, "%28").replace(/\)/g, "%29")).join("/");

/** A path prefix always ends with one slash, or is empty. @param {string|undefined} p */
export const prefixOf = (p) => (p ? p.replace(/\\/g, "/").replace(/\/*$/, "/") : "");

/**
 * Markdown link for an anchor, or a code span when no link base is known.
 * @param {string} anchor @param {LinkOpts} o
 */
export function anchorLink(anchor, o) {
  const label = code(anchor);
  if (!o.linkBase) return label;
  const { path, start, end } = parseAnchor(anchor);
  const full = prefixOf(o.pathPrefix) + path;
  const url = `${o.linkBase.replace(/\/+$/, "")}/${seg(full)}${start ? `#L${start}${end ? `-L${end}` : ""}` : ""}`;
  return `[${label}](${url})`;
}

/** Inline code that survives backticks in the text. @param {string} s */
export function code(s) {
  const t = String(s).replace(/\r\n?|\n/g, " ");
  const runs = t.match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(0, ...runs.map((r) => r.length)) + 1);
  return fence === "`" ? `\`${t}\`` : `${fence} ${t} ${fence}`;
}

/** Fenced block that survives backtick runs in the text. @param {string} s @param {string} [lang] */
export function fenced(s, lang = "text") {
  const runs = String(s).match(/`{3,}/g) ?? [];
  const fence = "`".repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  return `${fence}${lang}\n${s}\n${fence}`;
}

/** Text safe inside a GitHub table cell or paragraph (no HTML, no pipes, one line). @param {unknown} s */
export function md(s) {
  // backslashes first, so the escapes added below are never doubled
  return String(s ?? "")
    .replace(/\r\n?|\n/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/[|`*_[\]#~]/g, (c) => `\\${c}`)
    .replace(/@(?=[\w-])/g, "@\u200b"); // no @-mentions from data in PR comments
}

/**
 * A GitHub table row. Inside a table every unescaped `|` (including those in code spans) must be `\|`.
 * @param {string[]} cells
 */
export function row(cells) {
  return `| ${cells.map((c) => String(c).replace(/(?<!\\)\|/g, "\\|")).join(" | ")} |`;
}

/** Text safe inside a quoted Mermaid label (numeric entity codes, which Mermaid documents). @param {unknown} s */
export function mm(s) {
  // `%` blocks %%{init}%% directives and comments; a backtick would start a markdown string
  return String(s ?? "").replace(/\r\n?|\n/g, " ").replace(/#/g, "#35;").replace(/"/g, "#34;").replace(/</g, "#60;").replace(/>/g, "#62;")
    .replace(/[|]/g, "#124;").replace(/`/g, "#96;").replace(/%/g, "#37;");
}

/**
 * Markdown text that keeps the author's inline `code` spans and escapes everything else.
 * @param {unknown} s
 */
export function mdi(s) {
  return String(s ?? "").split(/(`[^`\n]+`)/g).map((part, i) => (i % 2 ? code(part.slice(1, -1)) : md(part))).join("");
}

/**
 * The layer diagram: one box per layer (names, orphans, P1/P2 count) and one arrow per join
 * (matched / total and unresolved).
 * @param {Partial<Board> & Graph} b
 */
export function toMermaid(b) {
  const a = analyze(b);
  const order = (b.meta?.layerOrder?.length ? b.meta.layerOrder : b.layers.map((l) => l.id)).filter((id) => b.layers.some((l) => l.id === id));
  for (const l of b.layers) if (!order.includes(l.id)) order.push(l.id);
  const idOf = new Map(order.map((id, i) => [id, `L${i}`]));
  const fby = new Map((b.findings ?? []).map((f) => [f.id, f]));
  const L = ["flowchart TB"];
  for (const id of order) {
    const lay = b.layers.find((l) => l.id === id);
    const s = a.perLayer[id] ?? { count: 0, isolated: 0, crossLayer: 0 };
    const hot = b.nodes.filter((n) => n.layer === id && (n.findings ?? []).some((f) => { const x = fby.get(f); return x && x.severity !== "P3"; })).length;
    const shape = lay?.kind === "doc" ? ["[/", "/]"] : lay?.kind === "filesystem" ? ["[(", ")]"] : ["[", "]"];
    L.push(`  ${idOf.get(id)}${shape[0]}"${mm(lay?.label ?? id)}<br/>${s.count} names · ${s.isolated} no partner${hot ? ` · ${hot} in P1/P2` : ""}"${shape[1]}`);
  }
  for (const { join, missing } of a.joinGaps) {
    if (!idOf.has(join.from) || !idOf.has(join.to)) continue;
    const total = b.nodes.filter((n) => n.layer === join.from).length;
    const label = `${join.id}: ${total - missing.length}/${total}${join.stats.unresolved ? ` · ${join.stats.unresolved} unresolved` : ""}`;
    L.push(`  ${idOf.get(join.from)} -->|"${mm(label)}"| ${idOf.get(join.to)}`);
  }
  const broken = (b.joins ?? []).filter((j) => j.stats.unresolved > 0 && idOf.has(j.from)).map((j) => idOf.get(j.from));
  if (broken.length) L.push(`  classDef gap stroke:#b3261e,stroke-width:2px`, `  class ${[...new Set(broken)].join(",")} gap`);
  return L.join("\n") + "\n";
}

/**
 * One name's restatement chain (two hops), grouped by layer, as a Mermaid flowchart.
 * @param {Partial<Board> & Graph} b @param {string} q
 */
export function chainMermaid(b, q) {
  const a = analyze(b);
  const ql = q.toLowerCase();
  const n = b.nodes.find((x) => x.id.toLowerCase() === ql) ?? b.nodes.find((x) => x.name.toLowerCase() === ql) ?? b.nodes.find((x) => x.name.toLowerCase().includes(ql));
  if (!n) return `flowchart LR\n  none["no name matches ${mm(q)}"]\n`;
  const c = a.chain(n.id, 2);
  /** @type {Map<string,string>} */
  const ids = new Map([[n.id, "n0"]]);
  let k = 1;
  for (const id of c.keys()) ids.set(id, `n${k++}`);
  const label = (/** @type {string} */ lid) => b.layers.find((l) => l.id === lid)?.label ?? lid;
  const L = ["flowchart LR", `  n0(["${mm(n.name)}<br/>${mm(label(n.layer))} · ${mm(n.anchor)}"])`];
  /** @type {Record<string,string[]>} */
  const groups = Object.create(null);
  for (const id of c.keys()) { const m = a.byId.get(id); if (m) (groups[m.layer] ??= []).push(id); }
  let gi = 0;
  for (const [lid, members] of Object.entries(groups)) {
    L.push(`  subgraph g${gi++}["${mm(label(lid))}"]`);
    for (const id of members) { const m = a.byId.get(id); if (m) L.push(`    ${ids.get(id)}["${mm(m.name)}<br/>${mm(m.anchor)}"]`); }
    L.push("  end");
  }
  for (const [id, info] of c) {
    const from = info.d === 1 ? n.id : info.via ?? n.id;
    L.push(`  ${ids.get(from)} ${info.d === 1 ? "---" : "-.-"}|"${mm(info.kind)}"| ${ids.get(id)}`);
  }
  if (!c.size) L.push(`  n0 --- none["no partner on any layer"]`);
  return L.join("\n") + "\n";
}

/**
 * GitHub-flavoured Markdown with a Mermaid diagram. Sections are dropped from the bottom up when the
 * result would exceed `maxChars` (65,536 is GitHub's comment limit; 1 MiB for a job summary).
 * @param {Partial<Board> & Graph} b
 * @param {LinkOpts & {maxChars?: number, limit?: number, htmlHint?: string}} [opts]
 */
export function toMarkdown(b, opts = {}) {
  const o = { linkBase: opts.linkBase ?? inferLinkBase(b), pathPrefix: opts.pathPrefix ?? "" };
  const limit = opts.limit ?? 20;
  const maxChars = opts.maxChars ?? 60000;
  const a = analyze(b);
  const label = new Map(b.layers.map((l) => [l.id, l.label]));
  const findings = [...(b.findings ?? [])].sort((x, y) => SEV_ORDER[x.severity] - SEV_ORDER[y.severity] || x.id.localeCompare(y.id));
  const title = b.meta?.title ?? b.title ?? "Wiring board";
  const subject = b.meta?.subject ?? b.subject ?? {};
  const list = (/** @type {string[]} */ xs) => (xs.length > limit ? `${xs.slice(0, limit).join(", ")}, … (+${xs.length - limit})` : xs.join(", "));

  /** @type {{key:string, text:string, keep?:boolean}[]} */
  const S = [];
  const head = [`# ${md(title)}`, ""];
  if (b.meta?.lede) head.push(`> ${mdi(b.meta.lede)}`, "");
  if (subject.repo || subject.name || subject.commit) head.push(`**Subject:** ${code(subject.repo ?? subject.name ?? "")}${subject.commit ? ` at ${code(subject.commit)}` : ""} · extracted ${md(String(b.generatedAt).slice(0, 10))}`, "");
  const p1 = findings.filter((f) => f.severity === "P1").length;
  const conf = findings.filter((f) => f.verdict === "CONFIRMED").length;
  head.push("| names | layers | joins | no partner | unresolved | findings | confirmed | P1 |", "|---:|---:|---:|---:|---:|---:|---:|---:|",
    row([b.nodes.length, b.layers.length, b.edges.length, a.isolated.length, b.unresolved.length, findings.length, conf, p1].map(String)), "");
  S.push({ key: "head", text: head.join("\n"), keep: true });

  S.push({ key: "map", keep: true, text: ["## How the layers are wired", "", "Each box is a layer (names it carries, names with no partner anywhere, names in P1/P2 findings); each arrow is a join (from-names matched / total, unresolved references). Red boxes have unresolved references.", "", fenced(toMermaid(b).trimEnd(), "mermaid"), ""].join("\n") });

  const spots = (b.spotlights ?? []).map((id) => findings.find((f) => f.id === id)).filter((f) => f && f.evidence);
  if (spots.length) {
    const T = ["## Breaks a user hits today", ""];
    for (const f of /** @type {Finding[]} */ (spots)) {
      const ev = /** @type {NonNullable<Finding["evidence"]>} */ (f.evidence);
      T.push(`### ${md(f.id)} · ${mdi(f.title)}`, "");
      for (const side of [ev.left, ev.right]) {
        T.push(`**${md(side.label)}**`, "");
        for (const it of side.items) T.push(`${it.anchor ? anchorLink(it.anchor, o) : code(`$ ${it.command ?? ""}`)}`, "", fenced(it.quote), "");
      }
      if (ev.verdict) T.push(`> ${mdi(ev.verdict)}`, "");
    }
    S.push({ key: "spot", text: T.join("\n"), keep: true });
  }

  if (findings.length) {
    const T = ["## Findings", "", "| id | sev | kind | verdict | finding | where |", "|---|---|---|---|---|---|"];
    for (const f of findings) T.push(row([md(f.id), f.severity, md(f.kind), md(f.verdict.toLowerCase()), mdi(f.title), `${f.anchors.slice(0, 3).map((x) => anchorLink(x, o)).join("<br>")}${f.anchors.length > 3 ? ` (+${f.anchors.length - 3})` : ""}`]));
    S.push({ key: "findings", text: T.join("\n") + "\n", keep: true });
  }

  const G = ["## What falls off at each join", "", "| join | from → to | matched | unresolved | from-names with no partner |", "|---|---|---:|---:|---|"];
  for (const { join, missing } of a.joinGaps) {
    if (join.type === "manual") continue;
    const total = b.nodes.filter((n) => n.layer === join.from).length;
    G.push(row([code(join.id), `${md(label.get(join.from) ?? join.from)} → ${md(label.get(join.to) ?? join.to)}`, `${total - missing.length} / ${total}`, String(join.stats.unresolved), md(list(missing.map((n) => n.name)))]));
  }
  S.push({ key: "gaps", text: G.join("\n") + "\n" });

  if (b.unresolved.length) {
    const T = [`## Unresolved references (${b.unresolved.length})`, "", "A call site, documentation cell or import that names something the target layer does not have.", ""];
    for (const u of b.unresolved.slice(0, limit * 3)) T.push(`- ${anchorLink(u.anchor, o)} · ${code(u.join)} · ${code(u.target)}: ${md(u.reason)}`);
    if (b.unresolved.length > limit * 3) T.push(`- … and ${b.unresolved.length - limit * 3} more in \`report.md\``);
    S.push({ key: "unresolved", text: T.join("\n") + "\n" });
  }

  if ((b.glue ?? []).length) {
    const lv = { none: "**nothing**", names: "names only", hand: "hand-kept list", construction: "by construction" };
    const T = ["## Glue: what keeps each pair in sync", "", "| surface pair | checked by | what the check sees | findings |", "|---|---|---|---|"];
    for (const g of [...(b.glue ?? [])].sort((x, y) => (y.findings?.length ?? 0) - (x.findings?.length ?? 0))) {
      T.push(row([mdi(g.pair), `${lv[g.level] ?? md(g.level)}: ${mdi(g.check)}`, mdi(g.sees ?? ""), (g.findings ?? []).map((x) => md(x)).join(", ")]));
    }
    S.push({ key: "glue", text: T.join("\n") + "\n" });
  }

  // file-system tree: per file, names per layer and the worst finding
  /** @type {Map<string, Map<string, number>>} */
  const files = new Map();
  for (const n of b.nodes) for (const an of [n.anchor, ...(n.alsoAt ?? [])]) {
    const p = parseAnchor(an).path;
    const m = files.get(p) ?? new Map();
    m.set(n.layer, (m.get(n.layer) ?? 0) + 1);
    files.set(p, m);
  }
  /** @type {Map<string, string[]>} files grouped by directory, one level, so nesting is never wrong */
  const byDir = new Map();
  for (const p of [...files.keys()].sort()) {
    const i = p.lastIndexOf("/");
    const d = i < 0 ? "." : p.slice(0, i);
    const arr = byDir.get(d) ?? [];
    arr.push(p); byDir.set(d, arr);
  }
  /** @type {string[]} */
  const fileLines = [];
  for (const [d, ps] of byDir) {
    fileLines.push(`- **${md(d === "." ? "(repository root)" : d + "/")}**`);
    for (const p of ps) {
      const counts = [...(files.get(p) ?? new Map())].map(([l, c]) => `${md(label.get(l) ?? l)} ${c}`).join(" · ");
      fileLines.push(`  - ${anchorLink(p, o)}: ${counts}`);
    }
  }
  S.push({ key: "tree", text: [`<details><summary>Where each name lives (${files.size} files)</summary>`, "", ...fileLines, "", "</details>", ""].join("\n") });

  if (a.isolated.length) {
    /** @type {Record<string, string[]>} */
    const byL = Object.create(null);
    for (const n of a.isolated) (byL[n.layer] ??= []).push(n.name);
    const T = [`<details><summary>Names with no partner on any layer (${a.isolated.length})</summary>`, ""];
    for (const [l, ns] of Object.entries(byL)) T.push(`- **${md(label.get(l) ?? l)}**: ${md(list(ns))}`);
    S.push({ key: "orphans", text: [...T, "", "</details>", ""].join("\n") });
  }

  const foot = `\n---\n_Generated by [wiring-board](${TOOL.informationUri}) from \`board.json\`; every number is computed from the data. ${md(opts.htmlHint ?? "Open wiring-board.html for the interactive map.")}_\n`;
  let out = S.map((s) => s.text).join("\n");
  if (out.length + foot.length > maxChars) {
    const dropOrder = ["tree", "orphans", "unresolved", "gaps", "glue"];
    const dropped = [];
    for (const k of dropOrder) {
      const i = S.findIndex((s) => s.key === k);
      if (i >= 0) { S.splice(i, 1); dropped.push(k); }
      out = S.map((s) => s.text).join("\n");
      if (out.length + foot.length + 200 <= maxChars) break;
    }
    out += `\n> Trimmed to fit ${maxChars} characters: dropped ${dropped.join(", ")}. The full board is in \`board.json\` and \`wiring-board.html\`.\n`;
    if (out.length + foot.length > maxChars) out = closeFences(out.slice(0, maxChars - foot.length - 120).replace(/\n[^\n]*$/, "")) + "\n\n> … truncated to fit.\n";
  }
  return out + foot;
}

/**
 * Close a code fence left open by truncation, so the rest of the document is not swallowed.
 * @param {string} text
 */
export function closeFences(text) {
  /** @type {string|null} */
  let open = null;
  for (const line of text.split("\n")) {
    const m = line.match(/^(`{3,}|~{3,})/);
    if (!m) continue;
    if (open === null) open = m[1];
    else if (m[1][0] === open[0] && m[1].length >= open.length && line.trim() === m[1]) open = null;
  }
  return open === null ? text : `${text}\n${open}`;
}

/** @param {string} s */
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 32);

/**
 * SARIF 2.1.0 for GitHub code scanning and SARIF viewers. Findings become results (P1 error, P2
 * warning, P3 note; INTENTIONAL ones carry a suppression); unresolved references become warnings;
 * names with no partner become notes when `orphans` is set.
 * @param {Partial<Board> & Graph} b
 * @param {{pathPrefix?: string, orphans?: boolean, maxResults?: number, category?: string}} [opts]
 * @returns {import("sarif").Log}
 */
export function toSarif(b, opts = {}) {
  const prefix = prefixOf(opts.pathPrefix);
  /** @type {Record<string, "error"|"warning"|"note">} rule defaults; each result carries its own level */
  const kindLevel = { break: "error", inconsistency: "warning", risk: "warning", unglued: "note", dead: "note", opportunity: "note" };
  const maxResults = opts.maxResults ?? 5000;
  /** @type {Record<string, "error"|"warning"|"note">} */
  const level = { P1: "error", P2: "warning", P3: "note" };
  const kinds = {
    break: "A user hits wrong behaviour because two layers disagree.",
    inconsistency: "Two places that should agree say different things.",
    risk: "A latent wiring problem that has not bitten yet.",
    unglued: "Nothing checks that this pair of layers stays in sync.",
    dead: "Declared but never reached from any other layer.",
    opportunity: "A typed check that would catch a whole class of drift.",
  };
  /** @param {string} id @param {string} name @param {string} short @param {"error"|"warning"|"note"} lvl @returns {import("sarif").ReportingDescriptor} */
  const rule = (id, name, short, lvl) => ({ id, name, shortDescription: { text: short }, fullDescription: { text: short }, helpUri: `${TOOL.informationUri}/blob/main/skills/wiring-board/references/05-findings-protocol.md`, defaultConfiguration: { level: lvl }, properties: { tags: ["wiring-board", "maintainability"] } });
  /** @type {import("sarif").ReportingDescriptor[]} */
  const rules = [];
  /** @type {Map<string, number>} */
  const ruleIndex = new Map();
  /** @param {import("sarif").ReportingDescriptor} r */
  const useRule = (r) => { if (!ruleIndex.has(r.id)) { ruleIndex.set(r.id, rules.length); rules.push(r); } return r.id; };
  /** @param {string} anchor @param {number} [id] @param {string} [msg] @returns {import("sarif").Location} */
  const loc = (anchor, id, msg) => {
    const { path, start, end } = parseAnchor(anchor);
    return { ...(id !== undefined ? { id } : {}), physicalLocation: { artifactLocation: { uri: seg(prefix + path), uriBaseId: "%SRCROOT%" }, region: { startLine: start ?? 1, ...(end ? { endLine: end } : {}) } }, ...(msg ? { message: { text: msg } } : {}) };
  };
  /** @type {import("sarif").Result[]} */
  const results = [];
  for (const f of b.findings ?? []) {
    const ruleId = useRule(rule(`wiring-board/${f.kind}`, f.kind.replace(/^./, (c) => c.toUpperCase()), kinds[f.kind], kindLevel[f.kind] ?? "warning"));
    const [first, ...rest] = f.anchors;
    results.push({
      ruleId, ruleIndex: ruleIndex.get(ruleId), level: level[f.severity],
      message: { text: `${f.id} (${f.severity}, ${f.verdict.toLowerCase()}): ${f.title}${f.repro ? `\nRepro: ${f.repro}` : ""}${f.note ? `\n${f.note}` : ""}` },
      locations: [loc(first)],
      ...(rest.length ? { relatedLocations: rest.map((x, i) => loc(x, i + 1, `other side of ${f.id}`)) } : {}),
      partialFingerprints: { "wiringBoardFinding/v1": sha(`${f.id}\u0000${f.kind}\u0000${f.title}`) },
      ...(f.verdict === "INTENTIONAL" ? { suppressions: [{ kind: "external", justification: f.note ?? "documented as intentional" }] } : {}),
      properties: { id: f.id, severity: f.severity, verdict: f.verdict, dimension: f.dimension },
    });
  }
  if (b.unresolved.length) {
    const ruleId = useRule(rule("wiring-board/unresolved", "UnresolvedReference", "A call site, documentation cell or import names something the target layer does not have.", "warning"));
    for (const u of b.unresolved) results.push({
      ruleId, ruleIndex: ruleIndex.get(ruleId), level: "warning",
      message: { text: `${u.reason}: ${u.target} (join ${u.join})` }, locations: [loc(u.anchor)],
      partialFingerprints: { "wiringBoardUnresolved/v1": sha(`${u.join}\u0000${u.target}\u0000${parseAnchor(u.anchor).path}`) },
    });
  }
  if (opts.orphans) {
    const a = analyze(b);
    const ruleId = useRule(rule("wiring-board/orphan", "OrphanName", "A name with no partner on any other layer.", "note"));
    for (const n of a.isolated) results.push({
      ruleId, ruleIndex: ruleIndex.get(ruleId), level: "note", message: { text: `${n.name} (${n.layer}) has no partner on any layer` }, locations: [loc(n.anchor)],
      partialFingerprints: { "wiringBoardOrphan/v1": sha(n.id) },
    });
  }
  const capped = results.length > maxResults;
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: { driver: { ...TOOL, rules } },
      automationDetails: { id: `${opts.category ?? "wiring-board"}/` },
      originalUriBaseIds: { "%SRCROOT%": { description: { text: "repository root" } } },
      results: results.slice(0, maxResults),
      properties: { subject: b.meta?.subject ?? b.subject ?? {}, ...(capped ? { truncatedFrom: results.length } : {}) },
    }],
  };
}
