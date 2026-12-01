// @ts-check
import { analyze } from "./analyze.mjs";

/** @typedef {import("./types.mjs").Graph} Graph */
/** @typedef {import("./types.mjs").Board} Board */

/**
 * A compact markdown report an agent can read instead of the whole graph.
 * Lists counts per layer, join coverage, nodes with no partner, unresolved call sites and findings.
 * @param {Graph & Partial<Board>} g @param {{limit?: number}} [opts]
 */
export function report(g, opts = {}) {
  const limit = opts.limit ?? 25;
  const a = analyze(g);
  const label = new Map(g.layers.map((l) => [l.id, l.label]));
  const L = /** @type {string[]} */ ([]);
  const title = g.meta?.title ?? g.title ?? "Wiring board";
  L.push(`# ${title}: wiring report`, "");
  if (g.subject?.repo || g.subject?.commit) L.push(`Subject: ${g.subject?.repo ?? g.subject?.name ?? ""}${g.subject?.commit ? ` @ ${g.subject.commit}` : ""}`, "");
  L.push(`Scanned ${g.extraction.filesScanned} files (${g.extraction.linesScanned} lines); ${g.extraction.filesMatched} files contributed names. ${g.nodes.length} names, ${g.edges.length} joins.`, "");
  L.push("## Layers", "", "| layer | names | with a partner on another layer | no partner at all |", "|---|---:|---:|---:|");
  for (const l of g.layers) {
    const s = a.perLayer[l.id];
    L.push(`| ${l.label} (\`${l.id}\`) | ${s.count} | ${s.crossLayer} | ${s.isolated} |`);
  }
  L.push("", "## Joins", "", "| join | from → to | type | edges | from linked | to linked | unresolved |", "|---|---|---|---:|---:|---:|---:|");
  for (const j of g.joins) L.push(`| \`${j.id}\` | ${j.from} → ${j.to} | ${j.type} | ${j.stats.edges} | ${j.stats.fromLinked} | ${j.stats.toLinked} | ${j.stats.unresolved}${j.stats.external ? ` (+${j.stats.external} external)` : ""} |`);
  L.push("", "## What falls off at each join", "");
  for (const { join, missing } of a.joinGaps) {
    if (join.type === "manual") continue;
    const from = g.nodes.filter((n) => n.layer === join.from).length;
    const list = (/** @type {import("./types.mjs").GraphNode[]} */ ns) => ns.length ? `: ${ns.slice(0, limit).map((n) => `\`${n.name}\``).join(", ")}${ns.length > limit ? `, … (+${ns.length - limit})` : ""}` : "";
    const fromL = label.get(join.from) ?? join.from, toL = label.get(join.to) ?? join.to;
    if (join.type === "cells") {
      // split rows that name something missing from rows that leave the cell empty on purpose
      const missAnchors = new Set(g.unresolved.filter((u) => u.join === join.id).map((u) => u.anchor));
      const named = missing.filter((n) => missAnchors.has(n.anchor)), blank = missing.filter((n) => !missAnchors.has(n.anchor));
      L.push(`- **${join.id}**: ${from - missing.length} of ${from} ${fromL} match ${toL}; ${named.length} name something ${toL} lacks${list(named)}; ${blank.length} leave the cell empty or prose${list(blank)}`);
    } else if (join.type === "import") {
      L.push(`- **${join.id}**: ${missing.length} of ${from} ${fromL} import nothing inside the repository${list(missing)}`);
    } else {
      L.push(`- **${join.id}**: ${missing.length} of ${from} ${fromL} have no partner in ${toL}${list(missing) || "."}`);
    }
  }
  if (g.unresolved.length) {
    L.push("", `## Unresolved (${g.unresolved.length})`, "", "A call site, documentation cell or import that names something the target layer does not have. Each is a candidate break.", "");
    for (const u of g.unresolved.slice(0, limit * 2)) L.push(`- \`${u.anchor}\` · ${u.join} · \`${u.target}\`: ${u.reason}`);
    if (g.unresolved.length > limit * 2) L.push(`- … (+${g.unresolved.length - limit * 2})`);
  }
  const findings = g.findings ?? [];
  if (findings.length) {
    L.push("", `## Findings (${findings.length})`, "");
    const order = { P1: 0, P2: 1, P3: 2 };
    for (const f of [...findings].sort((x, y) => order[x.severity] - order[y.severity] || x.id.localeCompare(y.id))) {
      L.push(`- **${f.id}** ${f.severity} ${f.kind} · ${f.verdict.toLowerCase()} · ${f.title} — ${f.anchors.slice(0, 3).map((x) => `\`${x}\``).join(", ")}`);
    }
  }
  return L.join("\n") + "\n";
}

/**
 * Print the restatement chain for a name (like clicking a dot).
 * @param {Graph} g @param {string} q
 */
export function query(g, q) {
  const a = analyze(g);
  const ql = q.toLowerCase();
  const hits = g.nodes.filter((n) => n.id.toLowerCase() === ql || n.name.toLowerCase() === ql);
  const pool = hits.length ? hits : g.nodes.filter((n) => n.name.toLowerCase().includes(ql)).slice(0, 5);
  if (!pool.length) return `No node matches "${q}".\n`;
  const L = /** @type {string[]} */ ([]);
  for (const n of pool) {
    L.push(`## ${n.name}  (${n.layer})`, `anchor: ${n.anchor}${n.alsoAt?.length ? `  (+${n.alsoAt.length} more)` : ""}`);
    const c = a.chain(n.id, 2);
    if (!c.size) { L.push("no partner on any layer", ""); continue; }
    const byLayer = /** @type {Record<string,string[]>} */ ({});
    for (const [id, info] of c) {
      const m = a.byId.get(id);
      if (!m) continue;
      (byLayer[m.layer] ??= []).push(`${info.dir === "out" ? "→" : "←"} ${m.name} [${info.kind}${info.d > 1 ? `, via ${a.byId.get(info.via ?? "")?.name}` : ""}] ${m.anchor}`);
    }
    for (const [l, arr] of Object.entries(byLayer)) { L.push(`- ${l}:`); for (const s of arr) L.push(`  - ${s}`); }
    L.push("");
  }
  return L.join("\n") + "\n";
}

/**
 * Compare two graphs. `drift` is what a CI gate should fail on: a name removed, an edge lost, a name
 * newly orphaned, or a new unresolved reference. Added names and edges are reported but are not drift.
 * @param {Graph} before @param {Graph} after
 */
export function diff(before, after) {
  const ids = (/** @type {Graph} */ g) => new Set(g.nodes.map((n) => n.id));
  const ek = (/** @type {Graph} */ g) => new Set(g.edges.map((e) => `${e.from} → ${e.to} (${e.kind})`));
  const uk = (/** @type {Graph} */ g) => new Set((g.unresolved ?? []).map((u) => `${u.join} ${u.target} (${u.reason})`));
  const b = ids(before), a = ids(after), be = ek(before), ae = ek(after), bu = uk(before), au = uk(after);
  const added = [...a].filter((x) => !b.has(x));
  const removed = [...b].filter((x) => !a.has(x));
  const lostEdges = [...be].filter((x) => !ae.has(x));
  const newEdges = [...ae].filter((x) => !be.has(x));
  const newUnresolved = [...au].filter((x) => !bu.has(x));
  const fixedUnresolved = [...bu].filter((x) => !au.has(x));
  const isoB = new Set(analyze(before).isolated.map((n) => n.id));
  const newlyIsolated = analyze(after).isolated.map((n) => n.id).filter((id) => !isoB.has(id));
  const drift = removed.length + lostEdges.length + newlyIsolated.length + newUnresolved.length > 0;
  return { added, removed, newEdges, lostEdges, newlyIsolated, newUnresolved, fixedUnresolved, drift, changed: drift || added.length + newEdges.length + fixedUnresolved.length > 0 };
}
