// @ts-check
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
export const TEMPLATE = join(here, "..", "..", "assets", "board-template.html");

/** @param {string} s */
const escHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/**
 * Serialise JSON so it is safe inside <script type="application/json">: no `<`, `>`, `&`,
 * U+2028 or U+2029 survive literally, so `</script>` and `<!--` cannot close the block.
 * @param {unknown} value
 */
export function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/**
 * Render a board (or a bare graph) into one self-contained, offline HTML file.
 * @param {any} board
 * @param {{template?: string}} [opts]
 */
export function render(board, opts = {}) {
  const tpl = readFileSync(opts.template ?? TEMPLATE, "utf8");
  const title = board.meta?.title ?? board.title ?? "Wiring board";
  // one pass: inserted text is never scanned again, so a title or name containing a placeholder is inert
  return tpl.replace(/__TITLE__|__BOARD_JSON__/g, (m) => (m === "__TITLE__" ? escHtml(String(title)) : safeJson(board)));
}
