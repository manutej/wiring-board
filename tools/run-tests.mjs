#!/usr/bin/env node
// Cross-platform test runner: passes tests/*.test.mjs explicitly so shells without globbing
// (Windows cmd) and auto-discovery (which would pick up the example repo's own tests) both behave.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "tests");
const files = readdirSync(dir).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => join(dir, f));
const r = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exitCode = r.status ?? 1;
