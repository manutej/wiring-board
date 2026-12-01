// @ts-check
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/** @typedef {import("./types.mjs").Board} Board */
/** @typedef {{level:"error"|"warn", law:string, path:string, message:string}} Issue */

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = join(here, "..", "..", "schemas");

/** @param {"board"|"config"|"overlay"} which */
export function loadSchema(which) {
  return JSON.parse(readFileSync(join(SCHEMA_DIR, `${which}.schema.json`), "utf8"));
}

/**
 * A small JSON Schema (2020-12 subset) validator: type, enum, const, required, properties,
 * additionalProperties, items, minItems, minLength, minimum, pattern, anyOf, oneOf, $ref (#/$defs/..).
 * Zero dependencies so the skill runs anywhere Node 18+ runs.
 * @param {any} schema @param {any} root @param {any} value @param {string} path @param {Issue[]} out
 */
function check(schema, root, value, path, out) {
  if (schema === true || schema === undefined) return;
  if (schema.$ref) {
    const ref = String(schema.$ref);
    const hash = ref.indexOf("#/");
    if (hash < 0) throw new Error(`unsupported $ref ${ref}`);
    // a sibling file ("board.schema.json#/...") becomes the root for refs inside it
    const base = hash > 0 ? loadSchema(/** @type {"board"|"config"|"overlay"} */ (ref.slice(0, hash).replace(".schema.json", ""))) : root;
    let s = base;
    for (const part of ref.slice(hash + 2).split("/")) s = s[part];
    check(s, base, value, path, out);
    return;
  }
  if (schema.allOf) for (const sub of schema.allOf) check(sub, root, value, path, out);
  const err = (/** @type {string} */ message) => out.push({ level: "error", law: "S0 schema", path, message });
  const own = (/** @type {object} */ o, /** @type {string} */ k) => Object.prototype.hasOwnProperty.call(o, k);
  if (schema.anyOf || schema.oneOf) {
    const alts = schema.anyOf ?? schema.oneOf;
    /** @type {Issue[][]} */
    const tries = [];
    for (const alt of alts) {
      /** @type {Issue[]} */
      const o = [];
      check(alt, root, value, path, o);
      tries.push(o);
    }
    const ok = tries.filter((t) => t.length === 0).length;
    if (schema.oneOf ? ok !== 1 : ok === 0) {
      // report the alternative that got furthest (fewest issues) to keep messages useful
      const best = tries.reduce((a, b) => (b.length < a.length ? b : a));
      if (best.length) out.push(...best); else err("matches none of the allowed shapes");
    }
    if (!schema.type && !schema.properties && !schema.required) return;
  }
  if (schema.const !== undefined && value !== schema.const) return err(`must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) return err(`must be one of ${schema.enum.join(", ")}; got ${JSON.stringify(value)}`);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    const okType = types.some((/** @type {string} */ t) => t === actual || (t === "integer" && Number.isInteger(value)) || (t === "number" && actual === "number"));
    if (!okType) return err(`expected ${types.join("|")}, got ${actual}`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) err(`shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) err(`does not match ${schema.pattern}: ${JSON.stringify(value)}`);
  }
  if (typeof value === "number" && schema.minimum !== undefined && value < schema.minimum) err(`below minimum ${schema.minimum}`);
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) err(`needs at least ${schema.minItems} item(s)`);
    if (schema.items) value.forEach((v, i) => check(schema.items, root, v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object" && (schema.properties || schema.required || schema.additionalProperties !== undefined)) {
    for (const r of schema.required ?? []) if (!own(value, r)) err(`missing required "${r}"`);
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (own(props, k)) check(props[k], root, v, `${path}.${k}`, out);
      else if (schema.additionalProperties === false) err(`unexpected property "${k}"`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") check(schema.additionalProperties, root, v, `${path}.${k}`, out);
    }
  }
}

/** @param {"board"|"config"|"overlay"} which @param {any} value @returns {Issue[]} */
export function validateSchema(which, value) {
  const schema = loadSchema(which);
  /** @type {Issue[]} */
  const out = [];
  check(schema, schema, value, "$", out);
  return out;
}

/**
 * The law ontology. Global laws hold for the whole board; local laws hold per element.
 * Depth is two: (board) -> (element type) -> law. Each law is one sentence a reviewer can check by hand.
 */
export const LAWS = {
  global: {
    "G1 unique ids": "Every node id, layer id and finding id is unique.",
    "G2 closed references": "Every edge endpoint, node layer, spotlight, glue finding and node finding refers to something that exists.",
    "G3 derived counts": "No count is stored that the renderer can derive; meta.stats only carries counts the graph cannot know (e.g. repo size).",
    "G4 repo-relative anchors": "Every anchor is repo-relative (no absolute paths, no '..').",
    "G5 one subject": "The board describes one repository at one commit (subject.commit set when subject.repo is set).",
    "G6 anchors exist": "With --root, every file an anchor names exists in the repository (checked as a warning).",
  },
  local: {
    layer: { "L-layer-1 used": "A layer with zero nodes is reported (an extractor that finds nothing is usually a broken pattern)." },
    node: {
      "L-node-1 id shape": "node.id equals `${layer}:${name}`.",
      "L-node-2 anchored": "Every node has an anchor with a line number, except file and directory nodes.",
    },
    edge: {
      "L-edge-1 no loops": "An edge never joins a node to itself.",
      "L-edge-2 known join": "edge.join, when set, names a join in joins[].",
    },
    finding: {
      "L-find-1 P1 has two anchors": "A P1 finding cites at least two distinct anchors (one per side of the break).",
      "L-find-2 P1 is confirmed": "A P1 finding is CONFIRMED by a second agent, or carries evidence quotes for both sides.",
      "L-find-3 reproducible": "Every finding other than INTENTIONAL carries a repro command a human can re-run.",
      "L-find-4 intentional agrees": "verdict INTENTIONAL implies intentional: true.",
      "L-find-5 refuted is dropped": "REFUTED findings do not appear on a published board.",
      "L-find-6 known dimension": "finding.dimension is listed in dimensions[] when dimensions[] is non-empty.",
    },
    glue: { "L-glue-1 layers exist": "glue.layers name existing layers." },
  },
};

/**
 * Check the law ontology on a graph or board.
 * @param {any} b
 * @returns {Issue[]}
 */
export function checkLaws(b) {
  /** @type {Issue[]} */
  const out = [];
  /** @param {"error"|"warn"} level @param {string} law @param {string} path @param {string} message */
  const push = (level, law, path, message) => out.push({ level, law, path, message });
  const layers = new Set();
  for (const [i, l] of (b.layers ?? []).entries()) {
    if (layers.has(l.id)) push("error", "G1 unique ids", `$.layers[${i}]`, `duplicate layer id ${l.id}`);
    layers.add(l.id);
  }
  /** @type {Map<string, any>} */
  const nodes = new Map();
  /** @type {Record<string, number>} */
  const perLayer = {};
  for (const [i, n] of (b.nodes ?? []).entries()) {
    const p = `$.nodes[${i}]`;
    if (nodes.has(n.id)) push("error", "G1 unique ids", p, `duplicate node id ${n.id}`);
    nodes.set(n.id, n);
    if (!layers.has(n.layer)) push("error", "G2 closed references", p, `node layer "${n.layer}" is not a layer`);
    if (n.id !== `${n.layer}:${n.name}`) push("error", "L-node-1 id shape", p, `id "${n.id}" should be "${n.layer}:${n.name}"`);
    perLayer[n.layer] = (perLayer[n.layer] ?? 0) + 1;
  }
  for (const l of b.layers ?? []) if (!perLayer[l.id]) push("warn", "L-layer-1 used", `$.layers.${l.id}`, `layer "${l.id}" has no nodes: check its extractor`);
  const joinIds = new Set();
  for (const [i, j] of (b.joins ?? []).entries()) {
    if (joinIds.has(j.id)) push("error", "G1 unique ids", `$.joins[${i}]`, `duplicate join id ${j.id}`);
    joinIds.add(j.id);
    for (const side of ["from", "to"]) if (j[side] !== "*" && !layers.has(j[side])) push("error", "G2 closed references", `$.joins[${i}]`, `join ${j.id} ${side} "${j[side]}" is not a layer`);
  }
  for (const [i, u] of (b.unresolved ?? []).entries()) if (!joinIds.has(u.join)) push("error", "G2 closed references", `$.unresolved[${i}]`, `unknown join ${u.join}`);
  const order = b.meta?.layerOrder ?? [];
  if (new Set(order).size !== order.length) push("error", "G1 unique ids", "$.meta.layerOrder", "layerOrder repeats a layer");
  for (const l of order) if (!layers.has(l)) push("error", "G2 closed references", "$.meta.layerOrder", `unknown layer ${l}`);
  const dimSeen = new Set();
  for (const [i, d] of (b.dimensions ?? []).entries()) { if (dimSeen.has(d.id)) push("error", "G1 unique ids", `$.dimensions[${i}]`, `duplicate dimension ${d.id}`); dimSeen.add(d.id); }
  for (const [i, e] of (b.edges ?? []).entries()) {
    const p = `$.edges[${i}]`;
    if (!nodes.has(e.from)) push("error", "G2 closed references", p, `edge from unknown node ${e.from}`);
    if (!nodes.has(e.to)) push("error", "G2 closed references", p, `edge to unknown node ${e.to}`);
    if (e.from === e.to) push("error", "L-edge-1 no loops", p, `self edge on ${e.from}`);
    if (e.join && !joinIds.has(e.join)) push("error", "L-edge-2 known join", p, `unknown join ${e.join}`);
  }
  if (b.subject?.repo && !b.subject?.commit) push("warn", "G5 one subject", "$.subject", "subject.repo is set without subject.commit: anchors will drift");
  const findings = new Map();
  const dims = new Set((b.dimensions ?? []).map((/** @type {any} */ d) => d.id));
  for (const [i, f] of (b.findings ?? []).entries()) {
    const p = `$.findings[${i}]`;
    if (findings.has(f.id)) push("error", "G1 unique ids", p, `duplicate finding id ${f.id}`);
    findings.set(f.id, f);
    const distinct = new Set(f.anchors ?? []).size;
    if (f.severity === "P1" && distinct < 2) push("error", "L-find-1 P1 has two anchors", p, `${f.id} is P1 with ${distinct} distinct anchor(s)`);
    if (f.severity === "P1" && f.verdict !== "CONFIRMED" && !f.evidence) push("error", "L-find-2 P1 is confirmed", p, `${f.id} is P1 but ${f.verdict} and has no evidence`);
    if (f.verdict !== "INTENTIONAL" && f.verdict !== "REFUTED" && !f.repro) push("warn", "L-find-3 reproducible", p, `${f.id} has no repro command`);
    if (f.verdict === "INTENTIONAL" && f.intentional !== true) push("error", "L-find-4 intentional agrees", p, `${f.id} verdict INTENTIONAL needs intentional: true`);
    if (f.verdict === "REFUTED") push("error", "L-find-5 refuted is dropped", p, `${f.id} is REFUTED: drop it from the board and log it elsewhere`);
    if (dims.size && !dims.has(f.dimension)) push("error", "L-find-6 known dimension", p, `${f.id} dimension "${f.dimension}" not in dimensions[]`);
    for (const nid of f.nodes ?? []) if (!nodes.has(nid)) push("error", "G2 closed references", p, `${f.id} names unknown node ${nid}`);
  }
  for (const [i, n] of (b.nodes ?? []).entries()) for (const fid of n.findings ?? []) if (!findings.has(fid)) push("error", "G2 closed references", `$.nodes[${i}]`, `node finding ${fid} does not exist`);
  for (const [i, s] of (b.spotlights ?? []).entries()) {
    const f = findings.get(s);
    if (!f) push("error", "G2 closed references", `$.spotlights[${i}]`, `spotlight ${s} is not a finding`);
    else if (!f.evidence) push("error", "G2 closed references", `$.spotlights[${i}]`, `spotlight ${s} has no evidence to show`);
  }
  for (const [i, g] of (b.glue ?? []).entries()) {
    for (const fid of g.findings ?? []) if (!findings.has(fid)) push("error", "G2 closed references", `$.glue[${i}]`, `glue row names unknown finding ${fid}`);
    for (const l of g.layers ?? []) if (!layers.has(l)) push("error", "L-glue-1 layers exist", `$.glue[${i}]`, `unknown layer ${l}`);
  }
  // G4 is enforced by the schema pattern on every anchor; G3 is a review law (see references/05-findings-protocol.md).
  // L-node-2: anchors with a line, except whole-file / directory nodes
  for (const [i, n] of (b.nodes ?? []).entries()) {
    const lay = (b.layers ?? []).find((/** @type {any} */ l) => l.id === n.layer);
    if (lay?.kind !== "filesystem" && !/:\d+(-\d+)?$/.test(n.anchor)) push("warn", "L-node-2 anchored", `$.nodes[${i}]`, `${n.id} anchor has no line number`);
  }
  return out;
}

/**
 * G6: every file named by an anchor exists under root (warnings).
 * @param {any} b @param {string} root
 * @returns {Issue[]}
 */
export function checkAnchorsExist(b, root) {
  /** @type {Issue[]} */
  const out = [];
  /** @type {Map<string,string>} */
  const files = new Map();
  /** @param {string|undefined} a @param {string} where */
  const add = (a, where) => { if (a && !files.has(a.replace(/:\d+(-\d+)?$/, ""))) files.set(a.replace(/:\d+(-\d+)?$/, ""), where); };
  for (const [i, n] of (b.nodes ?? []).entries()) add(n.anchor, `$.nodes[${i}]`);
  for (const [i, f] of (b.findings ?? []).entries()) {
    for (const a of f.anchors ?? []) add(a, `$.findings[${i}]`);
    for (const side of [f.evidence?.left, f.evidence?.right]) for (const it of side?.items ?? []) add(it.anchor, `$.findings[${i}].evidence`);
  }
  for (const [f, where] of files) if (!existsSync(join(root, f))) out.push({ level: "warn", law: "G6 anchors exist", path: where, message: `${f} does not exist under ${root}` });
  return out;
}

/**
 * Validate a board (or graph) against the schema and the laws.
 * @param {any} board @param {{root?: string}} [opts]
 */
export function validateBoard(board, opts = {}) {
  return [...validateSchema("board", board), ...checkLaws(board), ...(opts.root ? checkAnchorsExist(board, opts.root) : [])];
}

/** @param {any} overlay */
export function validateOverlay(overlay) {
  return validateSchema("overlay", overlay);
}

/**
 * Semantic checks for a config beyond its schema.
 * @param {any} config
 * @returns {Issue[]}
 */
export function validateConfig(config) {
  const out = validateSchema("config", config);
  const ids = new Set();
  for (const l of config.layers ?? []) {
    if (ids.has(l.id)) out.push({ level: "error", law: "G1 unique ids", path: "$.layers", message: `duplicate layer ${l.id}` });
    ids.add(l.id);
    for (const ex of l.extract ?? []) {
      if (ex.pattern) { try { new RegExp(ex.pattern, ex.flags ?? "gm"); } catch (e) { out.push({ level: "error", law: "S1 regex compiles", path: `$.layers.${l.id}`, message: String(e) }); } }
    }
  }
  const jids = new Set();
  for (const j of config.joins ?? []) {
    if (jids.has(j.id)) out.push({ level: "error", law: "G1 unique ids", path: "$.joins", message: `duplicate join ${j.id}` });
    jids.add(j.id);
    for (const side of ["from", "to"]) if (!ids.has(j[side])) out.push({ level: "error", law: "G2 closed references", path: `$.joins.${j.id}`, message: `${side} layer "${j[side]}" is not declared` });
    if (j.pattern) { try { new RegExp(j.pattern, j.flags ?? "gm"); } catch (e) { out.push({ level: "error", law: "S1 regex compiles", path: `$.joins.${j.id}`, message: String(e) }); } }
  }
  return out;
}
