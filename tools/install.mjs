#!/usr/bin/env node
// @ts-check
/**
 * Copy the wiring-board skill into the folder an agent scans for skills.
 *   node tools/install.mjs --target agents|copilot|codex|claude|cursor|gemini|all [--scope project|user] [--dest <repo>] [--link] [--dry-run]
 * project scope installs under --dest (default: current directory); user scope installs under your home folder.
 */
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "skills", "wiring-board");

/** @type {Record<string, {project: string, user: string}>} */
export const TARGETS = {
  agents: { project: ".agents/skills", user: ".agents/skills" },
  copilot: { project: ".github/skills", user: ".copilot/skills" },
  codex: { project: ".agents/skills", user: ".agents/skills" },
  claude: { project: ".claude/skills", user: ".claude/skills" },
  cursor: { project: ".cursor/skills", user: ".cursor/skills" },
  gemini: { project: ".gemini/skills", user: ".gemini/skills" },
};

/** @param {string[]} argv */
function parse(argv) {
  /** @type {Record<string, string|boolean>} */
  const f = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    if (argv[i + 1] && !argv[i + 1].startsWith("--")) f[k] = argv[++i]; else f[k] = true;
  }
  return f;
}

/** @param {string[]} argv */
export function install(argv) {
  const f = parse(argv);
  const target = typeof f.target === "string" ? f.target : "agents";
  const scope = f.scope === "user" ? "user" : "project";
  const base = scope === "user" ? homedir() : resolve(typeof f.dest === "string" ? f.dest : ".");
  const names = target === "all" ? [...new Set(Object.values(TARGETS).map((t) => t[scope]))] : [TARGETS[target]?.[scope]];
  if (names.some((n) => !n)) throw new Error(`unknown target "${target}"; use one of ${Object.keys(TARGETS).join(", ")}, all`);
  /** @type {string[]} */
  const done = [];
  for (const rel of /** @type {string[]} */ (names)) {
    const dest = join(base, rel, "wiring-board");
    if (f["dry-run"]) { done.push(dest); continue; }
    mkdirSync(dirname(dest), { recursive: true });
    if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
    if (f.link) symlinkSync(SRC, dest, "dir"); else cpSync(SRC, dest, { recursive: true });
    done.push(dest);
  }
  return done;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try { for (const d of install(process.argv.slice(2))) process.stdout.write(`installed wiring-board → ${d}\n`); }
  catch (e) { process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`); process.exitCode = 1; }
}
