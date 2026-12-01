// @ts-check
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { Repo, DEFAULT_EXCLUDE } from "./fsutil.mjs";

/** @typedef {import("./types.mjs").Config} Config */
/** @typedef {import("./types.mjs").LayerConfig} LayerConfig */
/** @typedef {import("./types.mjs").JoinConfig} JoinConfig */
/** @typedef {{id:string, description:string, detect:{include:string[], contains:string}, layers:LayerConfig[], joins?:JoinConfig[]}} Preset */

const here = dirname(fileURLToPath(import.meta.url));
export const PRESET_DIR = join(here, "..", "..", "assets", "presets");

/** @returns {Preset[]} */
export function loadPresets() {
  return readdirSync(PRESET_DIR).filter((f) => f.endsWith(".json")).sort()
    .map((f) => JSON.parse(readFileSync(join(PRESET_DIR, f), "utf8")));
}

/**
 * Detect which presets apply to a repository and compose a starter config.
 * Detection is cheap and honest: a preset applies when some file matching its globs
 * contains one of its marker strings. The result is a starting point to review, not a verdict.
 * @param {string} root
 * @param {{only?: string[], maxFilesPerPreset?: number}} [opts]
 * @returns {{config: Config, applied: string[], skipped: string[]}}
 */
export function initConfig(root, opts = {}) {
  const abs = resolve(root);
  const repo = new Repo(abs, DEFAULT_EXCLUDE, 1_000_000);
  const presets = loadPresets().filter((p) => !opts.only || opts.only.includes(p.id));
  /** @type {LayerConfig[]} */
  const layers = [];
  /** @type {JoinConfig[]} */
  const joins = [];
  /** @type {string[]} */
  const applied = [];
  /** @type {string[]} */
  const skipped = [];
  const used = new Set();
  let goModule = "";
  const goMod = join(abs, "go.mod");
  if (existsSync(goMod)) goModule = (readFileSync(goMod, "utf8").match(/^module\s+(\S+)/m) || [])[1] ?? "";

  for (const p of presets) {
    const markers = p.detect.contains.split("|").filter(Boolean);
    const files = repo.select(p.detect.include).slice(0, opts.maxFilesPerPreset ?? 4000);
    const hit = files.some((f) => { const tf = repo.read(f); return !!tf && markers.some((m) => tf.text.includes(m)); });
    if (!hit) { skipped.push(p.id); continue; }
    applied.push(p.id);
    /** @type {Record<string,string>} */
    const rename = {};
    for (const l of p.layers) {
      let id = l.id, k = 2;
      while (used.has(id)) id = `${l.id}${k++}`;
      used.add(id); rename[l.id] = id;
      layers.push({ ...l, id });
    }
    for (const j of p.joins ?? []) {
      /** @type {any} */
      const copy = { ...j, from: rename[j.from] ?? j.from, to: rename[j.to] ?? j.to };
      if (copy.rootPrefixes) copy.rootPrefixes = copy.rootPrefixes.map((/** @type {string} */ x) => x.replace("MODULE_PATH", goModule || "MODULE_PATH"));
      joins.push(copy);
    }
  }

  // Starter cross-layer joins: exact names after snake-case folding between interface/transport layers.
  const joinable = layers.filter((l) => ["interface", "transport", "client", "doc"].includes(l.kind ?? "other"));
  for (let i = 0; i < joinable.length; i++) for (let k = i + 1; k < joinable.length; k++) {
    const a = joinable[i], b = joinable[k];
    joins.push({ id: `${a.id}~${b.id}`, type: "exact", from: a.id, to: b.id, kind: "restates", normalize: ["snake"], description: "starter join (init): same name after snake_case folding; review before trusting" });
  }

  /** @type {Config} */
  const config = {
    title: `${abs.split(/[\\/]/).pop()} wiring board`,
    subject: { name: abs.split(/[\\/]/).pop() ?? "repo" },
    root: ".",
    exclude: ["dist/**", "build/**", "vendor/**", "**/*.min.js", "**/fixtures/**"],
    layers,
    joins,
  };
  return { config, applied, skipped };
}
