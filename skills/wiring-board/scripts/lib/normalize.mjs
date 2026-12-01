// @ts-check
/** @typedef {import("./types.mjs").NormalizeStep} NormalizeStep */

/**
 * Split an identifier into lower-case words: `getHTTPResponse` -> [get, http, response],
 * `browser_find-all.v2` -> [browser, find, all, v2].
 * @param {string} s
 */
export function words(s) {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

/**
 * Apply a pipeline of normalisation steps. Named steps:
 * `lower`, `upper`, `trim`, `snake`, `kebab`, `camel`, `dot`, `alnum` (drop non-alphanumerics),
 * `words` (space-joined words). Object steps: `{op:"replace", pattern, flags?, with}`.
 * @param {string} name
 * @param {NormalizeStep[] | undefined} steps
 */
export function normalize(name, steps) {
  let s = name;
  for (const step of steps ?? []) {
    if (typeof step === "string") {
      switch (step) {
        case "lower": s = s.toLowerCase(); break;
        case "upper": s = s.toUpperCase(); break;
        case "trim": s = s.trim(); break;
        case "snake": s = words(s).join("_"); break;
        case "kebab": s = words(s).join("-"); break;
        case "dot": s = words(s).join("."); break;
        case "words": s = words(s).join(" "); break;
        case "camel": { const w = words(s); s = w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x)).join(""); break; }
        case "alnum": s = s.replace(/[^A-Za-z0-9]/g, "").toLowerCase(); break;
        default: throw new Error(`unknown normalize step "${step}"`);
      }
    } else if (step && step.op === "replace") {
      s = s.replace(new RegExp(step.pattern, step.flags ?? "g"), step.with);
    } else {
      throw new Error(`bad normalize step ${JSON.stringify(step)}`);
    }
  }
  return s;
}
