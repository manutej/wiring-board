// @ts-check
import { readdirSync, readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { join, relative, sep, posix } from "node:path";

export const DEFAULT_EXCLUDE = [
  "**/.git/**", "**/node_modules/**", "**/.venv/**", "**/__pycache__/**",
  "**/.wiring/**", "**/.next/**", "**/.turbo/**",
];

/**
 * Convert a glob to an anchored RegExp over forward-slash relative paths.
 * Supports `**`, `*`, `?`, `{a,b}` and `[...]` / `[!...]` classes. Unbalanced `{` or `[` are literal.
 * A glob with no `/` matches a file or directory of that name at any depth (gitignore style),
 * so `build` excludes every `build/` folder and `Makefile` finds every Makefile.
 * @param {string} glob
 * @returns {RegExp}
 */
export function globToRegExp(glob) {
  /** @param {string} c */
  const lit = (c) => c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  let re = "";
  let i = 0;
  let braceDepth = 0;
  // count closing braces available so an unbalanced `{` stays literal
  let closers = (glob.match(/\}/g) || []).length;
  while (i < glob.length) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") { re += "(?:.*/)?"; i += 3; continue; }
        re += ".*"; i += 2; continue;
      }
      re += "[^/]*"; i += 1; continue;
    }
    if (c === "?") { re += "[^/]"; i += 1; continue; }
    if (c === "{" && closers > braceDepth) { braceDepth += 1; re += "(?:"; i += 1; continue; }
    if (c === "}" && braceDepth > 0) { braceDepth -= 1; closers -= 1; re += ")"; i += 1; continue; }
    if (c === "," && braceDepth > 0) { re += "|"; i += 1; continue; }
    if (c === "[") {
      const end = glob.indexOf("]", i + 2);
      if (end > i) {
        let cls = glob.slice(i + 1, end).replace(/\\/g, "\\\\");
        if (cls.startsWith("!") || cls.startsWith("^")) cls = "^/" + cls.slice(1);
        re += "[" + cls + "]";
        i = end + 1; continue;
      }
    }
    re += lit(c);
    i += 1;
  }
  if (braceDepth > 0) return new RegExp("^" + lit(glob) + "$");
  if (!glob.includes("/")) return new RegExp("^(?:.*/)?" + re + "(?:/.*)?$");
  return new RegExp("^" + re + "$");
}

/**
 * @param {string[]} globs
 * @returns {(p:string)=>boolean}
 */
export function matcher(globs) {
  const res = globs.map(globToRegExp);
  return (p) => res.some((r) => r.test(p));
}

/**
 * Walk `root` and return repo-relative forward-slash paths of regular files.
 * Symlinks are not followed.
 * @param {string} root
 * @param {string[]} exclude
 * @returns {string[]}
 */
export function walk(root, exclude) {
  const isExcluded = matcher(exclude);
  /** @type {string[]} */
  const out = [];
  /** @param {string} dir */
  const visit = (dir) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const abs = join(dir, e.name);
      const rel = toPosix(relative(root, abs));
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (isExcluded(rel + "/") || isExcluded(rel + "/x")) continue;
        visit(abs);
      } else if (e.isFile()) {
        if (!isExcluded(rel)) out.push(rel);
      }
    }
  };
  visit(root);
  return out;
}

/** @param {string} p */
export function toPosix(p) { return sep === "/" ? p : p.split(sep).join(posix.sep); }

/**
 * True when the first 8 KB contain a NUL byte.
 * @param {string} abs
 */
export function looksBinary(abs) {
  const fd = openSync(abs, "r");
  try {
    const buf = Buffer.alloc(8192);
    const n = readSync(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, n).includes(0);
  } finally { closeSync(fd); }
}

/**
 * A text file with a fast offset -> line lookup.
 */
export class TextFile {
  /** @param {string} rel @param {string} text */
  constructor(rel, text) {
    this.rel = rel;
    this.text = text;
    /** @type {number[]} */
    this.starts = [0];
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) this.starts.push(i + 1);
  }
  get lineCount() { return this.starts.length; }
  /** 1-based line of a character offset. @param {number} offset */
  lineOf(offset) {
    let lo = 0, hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.starts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  }
  /** @param {number} offset */
  anchor(offset) { return `${this.rel}:${this.lineOf(offset)}`; }
}

/**
 * Caching reader for text files under a root.
 */
export class Repo {
  /** @param {string} root @param {string[]} exclude @param {number} maxBytes */
  constructor(root, exclude, maxBytes) {
    this.root = root;
    this.maxBytes = maxBytes;
    this.files = walk(root, exclude);
    /** @type {Map<string, TextFile|null>} */
    this.cache = new Map();
    this.linesScanned = 0;
  }
  /** @param {string[]} include @param {string[]} [exclude] */
  select(include, exclude = []) {
    const inc = matcher(include);
    const exc = matcher(exclude);
    return this.files.filter((f) => inc(f) && !exc(f));
  }
  /** @param {string} rel @returns {TextFile|null} */
  read(rel) {
    if (this.cache.has(rel)) return this.cache.get(rel) ?? null;
    const abs = join(this.root, rel);
    /** @type {TextFile|null} */
    let tf = null;
    try {
      const st = statSync(abs);
      if (st.size <= this.maxBytes && !looksBinary(abs)) {
        tf = new TextFile(rel, readFileSync(abs, "utf8"));
        this.linesScanned += tf.lineCount;
      }
    } catch { tf = null; }
    this.cache.set(rel, tf);
    return tf;
  }
}

/**
 * Expand a name template against a RegExp match and file context.
 * `$0`..`$9`, `$<group>`, `${file}`, `${stem}`, `${dir}`, `${base}`.
 * @param {string} tpl
 * @param {RegExpMatchArray | null} m
 * @param {string} rel
 */
export function expand(tpl, m, rel) {
  const base = rel.split("/").pop() ?? rel;
  const stem = base.replace(/\.[^.]+$/, "");
  const dir = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : ".";
  // one pass, so text captured from a file is never re-expanded
  return tpl.replace(/\$\{(file|stem|dir|base)\}|\$<([A-Za-z_][A-Za-z0-9_]*)>|\$(\d)/g, (_, k, g, d) => {
    if (k) return k === "file" ? rel : k === "stem" ? stem : k === "dir" ? dir : base;
    if (g) return (m && m.groups && m.groups[g]) || "";
    return (m && m[Number(d)]) || "";
  });
}

/**
 * Compile a user pattern; always global + multiline unless flags given.
 * @param {string} pattern @param {string} [flags]
 */
export function compile(pattern, flags) {
  let f = flags ?? "gm";
  if (!f.includes("g")) f += "g";
  return new RegExp(pattern, f);
}

/**
 * Offset of a match's first non-whitespace character, so a pattern that starts with `^\s*`
 * (which can swallow preceding blank lines) still anchors on the line that holds the name.
 * @param {RegExpMatchArray} m
 */
export function matchOffset(m) {
  const lead = (m[0].match(/^\s*/) || [""])[0].length;
  return (m.index ?? 0) + (lead < m[0].length ? lead : 0);
}
