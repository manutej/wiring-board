// @ts-check
/** @typedef {import("./types.mjs").Graph} Graph */
/** @typedef {import("./types.mjs").GraphNode} GraphNode */

/**
 * Derived facts shared by report, query, diff and the renderer's logic (the renderer re-derives
 * them in the browser so the page never trusts a stored count).
 * @param {Graph} g
 */
export function analyze(g) {
  /** @type {Map<string, {to:string, kind:string, dir:"out"|"in", anchor?:string}[]>} */
  const adj = new Map();
  for (const n of g.nodes) adj.set(n.id, []);
  for (const e of g.edges) {
    adj.get(e.from)?.push({ to: e.to, kind: e.kind, dir: "out", anchor: e.anchor });
    adj.get(e.to)?.push({ to: e.from, kind: e.kind, dir: "in", anchor: e.anchor });
  }
  /** @type {Map<string, GraphNode>} */
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  /** @param {string} id */
  const partnerLayers = (id) => new Set((adj.get(id) ?? []).map((x) => byId.get(x.to)?.layer).filter((l) => l && l !== byId.get(id)?.layer));
  const isolated = g.nodes.filter((n) => (adj.get(n.id) ?? []).length === 0);
  /** @type {Record<string, {count:number, isolated:number, crossLayer:number}>} */
  const perLayer = {};
  for (const l of g.layers) perLayer[l.id] = { count: 0, isolated: 0, crossLayer: 0 };
  for (const n of g.nodes) {
    const s = perLayer[n.layer] ?? (perLayer[n.layer] = { count: 0, isolated: 0, crossLayer: 0 });
    s.count++;
    if (!(adj.get(n.id) ?? []).length) s.isolated++;
    if (partnerLayers(n.id).size) s.crossLayer++;
  }
  /**
   * Depth-limited restatement chain from a node (undirected), like clicking a dot on the board.
   * @param {string} id @param {number} [depth]
   */
  const chain = (id, depth = 2) => {
    /** @type {Map<string, {d:number, via?:string, kind:string, dir:string, anchor?:string}>} */
    const seen = new Map();
    let frontier = [id];
    for (let d = 1; d <= depth; d++) {
      /** @type {string[]} */
      const next = [];
      for (const cur of frontier) for (const x of adj.get(cur) ?? []) {
        if (x.to === id || seen.has(x.to)) continue;
        seen.set(x.to, { d, ...(d > 1 ? { via: cur } : {}), kind: x.kind, dir: x.dir, anchor: x.anchor });
        next.push(x.to);
      }
      frontier = next;
    }
    return seen;
  };
  /**
   * For each join, the from-nodes that found no partner in the to-layer through that join.
   */
  const joinGaps = g.joins.map((j) => {
    const linked = new Set(g.edges.filter((e) => e.join === j.id).map((e) => e.from));
    const fromNodes = g.nodes.filter((n) => n.layer === j.from);
    return { join: j, missing: fromNodes.filter((n) => !linked.has(n.id)) };
  });
  return { adj, byId, isolated, perLayer, chain, joinGaps };
}
