// @ts-check
import { resolve } from "node:path";
import { Repo, DEFAULT_EXCLUDE, expand, compile, matchOffset } from "./fsutil.mjs";
import { normalize } from "./normalize.mjs";
import { runJoins } from "./join.mjs";

/** @typedef {import("./types.mjs").Config} Config */
/** @typedef {import("./types.mjs").Graph} Graph */
/** @typedef {import("./types.mjs").GraphNode} GraphNode */
/** @typedef {import("./types.mjs").LayerConfig} LayerConfig */

export const SCHEMA_VERSION = "1.0";

/**
 * Remove wrapping markdown emphasis or code marks (`**x**`, `*x*`, `__x__`, `_x_`, `` `x` ``)
 * without touching characters inside the text, so `notes_add` keeps its underscore.
 * @param {string} s
 */
export function unwrap(s) {
  let t = s.trim(), prev = "";
  while (t !== prev) {
    prev = t;
    const m = t.match(/^(\*\*|__|\*|_|`)([\s\S]+)\1$/);
    if (m && !(m[1].length === 1 && m[2].startsWith(m[1]))) t = m[2].trim();
  }
  return t;
}

/**
 * Parse the markdown tables of a file. Returns rows with header->cell maps and line numbers.
 * @param {import("./fsutil.mjs").TextFile} tf
 * @returns {{headers:string[], rows:{cells:Record<string,string>, line:number}[]}[]}
 */
export function markdownTables(tf) {
  const lines = tf.text.split("\n");
  /** @type {{headers:string[], rows:{cells:Record<string,string>, line:number}[]}[]} */
  const tables = [];
  /** @param {string} l */
  const splitRow = (l) => {
    let s = l.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    // split on pipes not escaped and not inside backticks
    /** @type {string[]} */
    const cells = [];
    let cur = "", tick = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "`") tick = !tick;
      if (c === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
      if (c === "|" && !tick) { cells.push(cur.trim()); cur = ""; continue; }
      cur += c;
    }
    cells.push(cur.trim());
    return cells;
  };
  let fence = false;
  for (let i = 0; i + 1 < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const head = lines[i], sepLine = lines[i + 1];
    if (!head.includes("|") || !/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(sepLine)) continue;
    const headers = splitRow(head).map(unwrap);
    /** @type {{cells:Record<string,string>, line:number}[]} */
    const rows = [];
    let j = i + 2;
    for (; j < lines.length && lines[j].includes("|") && lines[j].trim() !== ""; j++) {
      const vals = splitRow(lines[j]);
      /** @type {Record<string,string>} */
      const cells = {};
      headers.forEach((h, k) => { cells[h] = vals[k] ?? ""; });
      rows.push({ cells, line: j + 1 });
    }
    tables.push({ headers, rows });
    i = j - 1;
  }
  return tables;
}

/**
 * Run all extractors and joins described by a config over a repository.
 * @param {Config} config
 * @param {{cwd?: string}} [opts]
 * @returns {Graph}
 */
export function extract(config, opts = {}) {
  const root = resolve(opts.cwd ?? process.cwd(), config.root ?? ".");
  const repo = new Repo(root, [...DEFAULT_EXCLUDE, ...(config.exclude ?? [])], config.maxFileBytes ?? 2_000_000);
  /** @type {Map<string, GraphNode>} */
  const nodes = new Map();
  /** @type {Set<string>} */
  const filesMatched = new Set();
  /** @type {Record<string, number>} */
  const perLayer = {};

  /** @param {string} layer @param {string} name @param {string} anchor @param {Partial<GraphNode>} [extra] */
  const add = (layer, name, anchor, extra = {}) => {
    const clean = name.trim();
    if (!clean) return;
    const id = `${layer}:${clean}`;
    const prev = nodes.get(id);
    if (prev) {
      if (prev.anchor !== anchor && !(prev.alsoAt ?? []).includes(anchor)) (prev.alsoAt ??= []).push(anchor);
      return;
    }
    nodes.set(id, { id, layer, name: clean, anchor, ...extra });
  };

  for (const layer of config.layers) {
    for (const ex of layer.extract ?? []) {
      const files = repo.select(ex.include, ex.exclude);
      if (ex.type === "files") {
        for (const f of files) {
          const nm = ex.nameAs === "stem" ? expand("${stem}", null, f) : ex.nameAs === "dir" ? expand("${dir}", null, f) : f;
          add(layer.id, nm, `${f}:1`);
          filesMatched.add(f);
        }
        continue;
      }
      for (const f of files) {
        const tf = repo.read(f);
        if (!tf) continue;
        if (ex.type === "regex") {
          const re = compile(ex.pattern, ex.flags);
          for (const m of tf.text.matchAll(re)) {
            const name = ex.normalize ? normalize(expand(ex.name, m, f), ex.normalize) : expand(ex.name, m, f);
            /** @type {Partial<GraphNode>} */
            const extra = {};
            if (ex.detail) extra.detail = expand(ex.detail, m, f);
            if (ex.attrs) {
              /** @type {Record<string,string>} */
              const a = {};
              for (const [k, v] of Object.entries(ex.attrs)) a[k] = expand(v, m, f);
              extra.attrs = a;
            }
            add(layer.id, name, tf.anchor(matchOffset(m)), extra);
            filesMatched.add(f);
          }
        } else if (ex.type === "markdown-table") {
          for (const t of markdownTables(tf)) {
            if (!t.headers.includes(ex.nameColumn)) continue;
            const wanted = Object.values(ex.cells);
            if (!wanted.some((h) => t.headers.includes(h))) continue;
            for (const r of t.rows) {
              const label = unwrap(r.cells[ex.nameColumn]);
              if (!label) continue;
              /** @type {Record<string,string>} */
              const attrs = {};
              for (const [lid, h] of Object.entries(ex.cells)) if (h in r.cells) attrs[`cell:${lid}`] = r.cells[h];
              // documentation rows are distinct even when two rows share a label
              const taken = nodes.has(`${layer.id}:${label}`);
              add(layer.id, taken ? `${label} · ${f}:${r.line}` : label, `${f}:${r.line}`, { attrs });
              filesMatched.add(f);
            }
          }
        } else {
          throw new Error(`unknown extractor type in layer ${layer.id}`);
        }
      }
    }
  }

  for (const n of nodes.values()) perLayer[n.layer] = (perLayer[n.layer] ?? 0) + 1;
  const layers = config.layers.map((l) => ({ id: l.id, label: l.label, kind: l.kind ?? "other", ...(l.color ? { color: l.color } : {}), ...(l.source ? { source: l.source } : {}) }));
  const nodeList = [...nodes.values()].sort((a, b) => (a.layer === b.layer ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : 0));
  // keep layer order from config
  const order = new Map(layers.map((l, i) => [l.id, i]));
  nodeList.sort((a, b) => (order.get(a.layer) ?? 0) - (order.get(b.layer) ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const { edges, joins, unresolved } = runJoins(config.joins ?? [], nodeList, repo, filesMatched);

  return {
    version: SCHEMA_VERSION,
    // SOURCE_DATE_EPOCH (reproducible-builds convention) pins the timestamp so outputs are byte-identical
    generatedAt: (process.env.SOURCE_DATE_EPOCH && /^\d+$/.test(process.env.SOURCE_DATE_EPOCH) ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000) : new Date()).toISOString(),
    ...(config.title ? { title: config.title } : {}),
    ...(config.subject ? { subject: config.subject } : {}),
    layers,
    nodes: nodeList,
    edges,
    joins,
    unresolved,
    extraction: {
      filesScanned: repo.cache.size,
      linesScanned: repo.linesScanned,
      filesMatched: filesMatched.size,
      perLayer,
    },
  };
}
