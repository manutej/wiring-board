#!/usr/bin/env node
// Rebuild examples/toy-notes/.wiring with a pinned timestamp, so `npm run check` leaves committed files unchanged.
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const r = spawnSync(process.execPath, [join(root, "skills", "wiring-board", "scripts", "wiring-board.mjs"), "all", "--config", "wiring.config.json", "--strict"], {
  cwd: join(root, "examples", "toy-notes"), stdio: "inherit", env: { ...process.env, SOURCE_DATE_EPOCH: String(Date.parse("2026-12-01T00:00:00Z") / 1000) },
});
process.exitCode = r.status ?? 1;
