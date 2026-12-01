// @ts-check
import { posix } from "node:path";
import { compile, expand, matchOffset } from "./fsutil.mjs";
import { normalize } from "./normalize.mjs";

/** @typedef {import("./types.mjs").GraphNode} GraphNode */
/** @typedef {import("./types.mjs").GraphEdge} GraphEdge */
/** @typedef {import("./types.mjs").JoinConfig} JoinConfig */
/** @typedef {import("./types.mjs").JoinSummary} JoinSummary */
/** @typedef {import("./types.mjs").Unresolved} Unresolved */
/** @typedef {import("./types.mjs").EdgeKind} EdgeKind */
/** @typedef {import("./types.mjs").NormalizeStep} NormalizeStep */

const DEFAULT_EMPTY = ["", "—", "–", "-", "⬜", "n/a", "N/A", "none", "TBD", "tbd"];
const DEFAULT_EXT = ["", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".mts", ".cts", ".py", ".go", ".rs", ".java", ".kt", ".rb", ".php", ".cs", ".swift"];
const DEFAULT_INDEX = ["index", "__init__", "mod"];

/** @param {string} anchor */
const fileOf = (anchor) => anchor.replace(/:\d+(-\d+)?$/, "");
/** @param {string} anchor */
const lineOf = (anchor) => Number((anchor.match(/:(\d+)(?:-\d+)?$/) || [])[1] || 0);

/**
 * Index the nodes of one layer by normalised name.
 * @param {GraphNode[]} nodes @param {string} layer @param {NormalizeStep[]|undefined} steps
 */
function indexLayer(nodes, layer, steps) {
  /** @type {Map<string, GraphNode[]>} */
  const ix = new Map();
  for (const n of nodes) {
    if (n.layer !== layer) continue;
    const k = normalize(n.name, steps);
    const arr = ix.get(k);
    if (arr) arr.push(n); else ix.set(k, [n]);
  }
  return ix;
}

/**
 * Nodes of one layer grouped by the files they are anchored in, sorted by line.
 * @param {GraphNode[]} nodes @param {string} layer
 */
function byFile(nodes, layer) {
  /** @type {Map<string, {line:number, node:GraphNode}[]>} */
  const m = new Map();
  for (const n of nodes) {
    if (n.layer !== layer) continue;
    for (const a of [n.anchor, ...(n.alsoAt ?? [])]) {
      const f = fileOf(a);
      const arr = m.get(f) ?? [];
      arr.push({ line: lineOf(a), node: n });
      m.set(f, arr);
    }
  }
  for (const arr of m.values()) arr.sort((x, y) => x.line - y.line);
  return m;
}

/**
 * Turn a documentation cell into candidate names.
 * Code spans win; otherwise the whole cell. Placeholders, flags and call parentheses are dropped.
 * @param {string} cell @param {string[]} stripPrefix
 */
export function cellCandidates(cell, stripPrefix) {
  const spans = [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  // an entirely italic cell (*prose* or _prose_) names nothing; `__init__` is not italic
  if (!spans.length && /^(\*(?!\*)[\s\S]*\*|_(?!_)[\s\S]*[^_]_)$/.test(cell.trim())) return [];
  const raw = spans.length ? spans : [cell];
  /** @type {string[]} */
  const out = [];
  for (let c of raw) {
    c = c.trim();
    for (const p of stripPrefix) if (c.startsWith(p)) c = c.slice(p.length);
    let prev = "";
    while (prev !== c) { prev = c; c = c.replace(/\([^()]*\)\??/g, ""); } // foo(bar(baz)) -> foo
    c = c
      .replace(/<[^>]*>/g, " ")           // <placeholder>
      .replace(/\[[^\]]*\]/g, " ")        // [optional]
      .replace(/(^|\s)--?[A-Za-z][\w-]*(=\S+)?/g, " ") // --flags
      .replace(/\s+/g, " ")
      .trim();
    if (c) out.push(c);
  }
  return out;
}

/**
 * Run every join rule. Pure over (nodes, repo).
 * @param {JoinConfig[]} joins
 * @param {GraphNode[]} nodes
 * @param {import("./fsutil.mjs").Repo} repo
 * @param {Set<string>} filesMatched
 * @returns {{edges: GraphEdge[], joins: JoinSummary[], unresolved: Unresolved[]}}
 */
export function runJoins(joins, nodes, repo, filesMatched) {
  /** @type {Map<string, GraphEdge>} */
  const edges = new Map();
  /** @type {JoinSummary[]} */
  const summaries = [];
  /** @type {Unresolved[]} */
  const unresolved = [];

  for (const j of joins) {
    /** @type {EdgeKind} */
    const kind = j.kind ?? (j.type === "import" ? "depends" : j.type === "call-site" ? "calls" : j.type === "cells" ? "documents" : "restates");
    const fromLinked = new Set(), toLinked = new Set();
    let count = 0, unres = 0, external = 0;
    /** @param {GraphNode} a @param {GraphNode} b @param {string|undefined} anchor */
    const link = (a, b, anchor) => {
      if (a.id === b.id) return;
      const key = `${a.id}\u0000${b.id}\u0000${kind}\u0000${j.id}`;
      if (!edges.has(key)) {
        edges.set(key, { from: a.id, to: b.id, kind, join: j.id, ...(anchor ? { anchor } : {}) });
        count++;
      }
      fromLinked.add(a.id); toLinked.add(b.id);
    };
    /** @param {string} anchor @param {string} target @param {string} reason */
    const miss = (anchor, target, reason) => { unres++; unresolved.push({ join: j.id, anchor, target, reason }); };

    if (j.type === "exact") {
      const ix = indexLayer(nodes, j.to, j.normalizeTo ?? j.normalize);
      for (const a of nodes) {
        if (a.layer !== j.from) continue;
        for (const b of ix.get(normalize(a.name, j.normalizeFrom ?? j.normalize)) ?? []) link(a, b, undefined);
      }
    } else if (j.type === "call-site") {
      const ix = indexLayer(nodes, j.to, j.normalize);
      const owners = byFile(nodes, j.from);
      const scope = j.scope ?? "nearest-preceding";
      for (const f of repo.select(j.include, j.exclude)) {
        const tf = repo.read(f);
        if (!tf) continue;
        const re = compile(j.pattern, j.flags);
        for (const m of tf.text.matchAll(re)) {
          filesMatched.add(f);
          const anchor = tf.anchor(matchOffset(m));
          const raw = expand(j.target, m, f);
          const targets = ix.get(normalize(raw, j.normalize));
          if (!targets || !targets.length) { miss(anchor, raw, `no ${j.to} node named "${raw}"`); continue; }
          const inFile = owners.get(f) ?? [];
          let sources = inFile.map((x) => x.node);
          if (scope === "nearest-preceding") {
            const line = tf.lineOf(matchOffset(m));
            const prev = inFile.filter((x) => x.line <= line);
            sources = prev.length ? [prev[prev.length - 1].node] : [];
          }
          if (!sources.length) { miss(anchor, raw, `call site has no ${j.from} node ${scope === "file" ? "in its file" : "before it in its file"}`); continue; }
          for (const a of sources) for (const b of targets) link(a, b, anchor);
        }
      }
    } else if (j.type === "cells") {
      const ix = indexLayer(nodes, j.to, j.normalize);
      const empty = new Set(j.empty ?? DEFAULT_EMPTY);
      for (const a of nodes) {
        if (a.layer !== j.from) continue;
        const cell = a.attrs?.[`cell:${j.to}`];
        if (cell === undefined || empty.has(cell.trim())) continue;
        const cands = cellCandidates(cell, j.stripPrefix ?? []);
        let hit = false;
        for (const c of cands) {
          /** @type {GraphNode[] | undefined} */
          let targets = ix.get(normalize(c, j.normalize));
          if (!targets && (j.match ?? "exact") === "longest-prefix") {
            // shorten by whole words before normalising, so `snake` and friends still apply
            const toks = c.split(" ");
            for (let k = toks.length - 1; k >= 1 && !targets; k--) targets = ix.get(normalize(toks.slice(0, k).join(" "), j.normalize));
          }
          for (const b of targets ?? []) { link(a, b, a.anchor); hit = true; }
        }
        if (!hit && cands.length) miss(a.anchor, cell, `${j.to} cell names no ${j.to} node`);
      }
    } else if (j.type === "import") {
      /** @type {Map<string, GraphNode>} */
      const fromByName = new Map(nodes.filter((n) => n.layer === j.from).map((n) => [n.name, n]));
      /** @type {Map<string, GraphNode>} */
      const toByName = new Map(nodes.filter((n) => n.layer === j.to).map((n) => [n.name, n]));
      const exts = j.extensions ?? DEFAULT_EXT;
      const idx = j.indexFiles ?? DEFAULT_INDEX;
      for (const f of repo.select(j.include, j.exclude)) {
        // file-named nodes (nameAs "path") or directory-named nodes (nameAs "dir", e.g. Go packages)
        const a = fromByName.get(f) ?? fromByName.get(posix.dirname(f));
        if (!a) continue;
        const tf = repo.read(f);
        if (!tf) continue;
        const re = compile(j.pattern, j.flags);
        for (const m of tf.text.matchAll(re)) {
          let spec = expand(j.target, m, f).trim();
          if (!spec) continue;
          const anchor = tf.anchor(matchOffset(m));
          const roots = ["", ...(j.sourceRoots ?? []).map((r) => r.replace(/\/+$/, "") + "/")];
          /** @type {string|null} */
          let base = null;
          if (spec.startsWith(".")) {
            if (j.dotted && !spec.startsWith("./") && !spec.startsWith("../")) {
              // python relative: .x.y / ..x
              const lead = (spec.match(/^\.+/) || [""])[0].length;
              let dir = posix.dirname(f);
              for (let k = 1; k < lead; k++) dir = posix.dirname(dir);
              base = posix.join(dir, spec.slice(lead).replace(/\./g, "/"));
            } else {
              base = posix.join(posix.dirname(f), spec);
            }
          } else {
            // "prefix" maps to the repo root; "prefix=>dir/" maps to a subdirectory (e.g. a nested go.mod)
            const pre = (j.rootPrefixes ?? []).map((x) => x.split("=>")).find(([p]) => spec.startsWith(p));
            if (pre !== undefined) base = (pre[1] ?? "") + spec.slice(pre[0].length).replace(/^\/+/, "");
            else if (j.dotted && toByName.size) {
              const rel = spec.replace(/\./g, "/");
              for (const r of roots) {
                const guess = r + rel;
                if ([...toByName.keys()].some((k) => k === guess || k.startsWith(guess + ".") || k.startsWith(guess + "/"))) { base = guess; break; }
              }
            }
          }
          if (base === null) { external++; continue; }
          base = posix.normalize(base);
          /** @param {string} b @returns {GraphNode|undefined} */
          const resolveBase = (b) => {
            /** @type {string[]} */
            const stems = [b];
            // TypeScript ESM: `./x.js` may name `x.ts`
            const ext = b.match(/\.(m|c)?jsx?$/);
            if (ext) { const s0 = b.slice(0, -ext[0].length); stems.push(s0 + ".ts", s0 + ".tsx", s0 + ".mts", s0 + ".cts", s0); }
            for (const st of stems) for (const e of exts) { const hit = toByName.get(st + e); if (hit) return hit; }
            for (const i of idx) for (const e of exts) { const hit = toByName.get(`${b}/${i}${e}`); if (hit) return hit; }
            return toByName.get(b);
          };
          // `from pkg import mod`: prefer the submodule file when the imported member is one
          const members = j.members ? expand(j.members, m, f).split(/[\s,()]+/).map((x) => x.split(/\s+as\s+/)[0]).filter((x) => /^\w+$/.test(x)) : [];
          const memberHits = members.map((mb) => { const st = posix.join(base ?? "", mb); for (const e of exts) { const h = toByName.get(st + e); if (h && e) return h; } for (const i of idx) for (const e of exts) { const h = toByName.get(`${st}/${i}${e}`); if (h) return h; } return undefined; }).filter((x) => x !== undefined);
          if (memberHits.length) { for (const b of memberHits) link(a, /** @type {GraphNode} */ (b), anchor); continue; }
          const b = resolveBase(base);
          if (b) link(a, b, anchor); else miss(anchor, spec, `import resolves to no ${j.to} node`);
        }
      }
    } else {
      throw new Error(`unknown join type in join ${/** @type {any} */ (j).id}`);
    }

    summaries.push({
      id: j.id, from: j.from, to: j.to, kind, type: j.type,
      ...(j.description ? { description: j.description } : {}),
      stats: { edges: count, fromLinked: fromLinked.size, toLinked: toLinked.size, unresolved: unres, ...(j.type === "import" ? { external } : {}) },
    });
  }
  return { edges: [...edges.values()], joins: summaries, unresolved };
}
