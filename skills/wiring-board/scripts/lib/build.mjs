// @ts-check
/** @typedef {import("./types.mjs").Graph} Graph */
/** @typedef {import("./types.mjs").Board} Board */
/** @typedef {import("./types.mjs").GraphEdge} GraphEdge */
/** @typedef {import("./types.mjs").Overlay} Overlay */

/**
 * Merge an extracted graph with the human/agent overlay (meta, findings, glue, spotlights,
 * hand-verified edges) into a board. Pure: same inputs, same output.
 * @param {Graph} graph
 * @param {Overlay & {edges?: GraphEdge[]}} overlay
 * @returns {Board}
 */
export function build(graph, overlay = {}) {
  const findings = (overlay.findings ?? []).filter((f) => f.verdict !== "REFUTED");
  const nodes = graph.nodes.map((n) => ({ ...n, findings: /** @type {string[]} */ ([]) }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  /** @type {Map<string, typeof nodes>} */
  const byAnchor = new Map();
  for (const n of nodes) for (const a of [n.anchor, ...(n.alsoAt ?? [])]) {
    const arr = byAnchor.get(a) ?? [];
    arr.push(n); byAnchor.set(a, arr);
  }
  for (const f of findings) {
    const hit = new Set(f.nodes ?? []);
    for (const a of f.anchors) for (const n of byAnchor.get(a) ?? []) hit.add(n.id);
    for (const id of hit) { const n = byId.get(id); if (n && !n.findings.includes(f.id)) n.findings.push(f.id); }
  }
  for (const n of nodes) if (!n.findings.length) delete (/** @type {any} */ (n)).findings;

  const manual = (overlay.edges ?? []).map((e) => ({ ...e, join: e.join ?? "manual" }));
  const joins = [...graph.joins];
  if (manual.length && !joins.some((j) => j.id === "manual")) {
    const from = new Set(manual.map((e) => e.from)), to = new Set(manual.map((e) => e.to));
    joins.push({ id: "manual", from: "*", to: "*", kind: "restates", type: "manual", description: "hand-verified edges added by a reviewer, each with an anchor", stats: { edges: manual.length, fromLinked: from.size, toLinked: to.size, unresolved: 0 } });
  }

  const dims = overlay.dimensions ?? [...new Set(findings.map((f) => f.dimension))].map((id) => ({ id }));
  const subject = overlay.meta?.subject ?? graph.subject;
  return {
    ...graph,
    ...(subject ? { subject } : {}),
    nodes,
    edges: [...graph.edges, ...manual],
    joins,
    meta: { title: overlay.meta?.title ?? graph.title ?? "Wiring board", ...overlay.meta, ...(subject ? { subject } : {}) },
    dimensions: dims,
    findings,
    glue: overlay.glue ?? [],
    spotlights: overlay.spotlights ?? findings.filter((f) => f.severity === "P1" && f.evidence).map((f) => f.id),
  };
}
