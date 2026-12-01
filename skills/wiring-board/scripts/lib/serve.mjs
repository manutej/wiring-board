// @ts-check
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, realpathSync } from "node:fs";
import { join, resolve, extname, sep, relative } from "node:path";

const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".mmd": "text/plain; charset=utf-8", ".sarif": "application/sarif+json; charset=utf-8", ".png": "image/png" };

/**
 * Serve a .wiring folder (or one HTML file) over HTTP so the board opens in VS Code's Simple Browser,
 * a Codespaces or dev-container forwarded port, a JetBrains or Cursor preview, or any browser.
 * Read-only, no directory listing, no dotfiles, never serves outside the folder (symlinks are resolved
 * first), answers malformed URLs with 400, binds to 127.0.0.1 by default.
 * @param {{target?: string, port?: number, host?: string}} opts
 */
export function serve(opts = {}) {
  const target = resolve(opts.target ?? ".wiring");
  const isFile = existsSync(target) && statSync(target).isFile();
  const root = isFile ? resolve(target, "..") : target;
  const index = isFile ? target : join(root, "wiring-board.html");
  const realRoot = realpathSync(root);
  const server = createServer((req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
      const url = new URL(req.url ?? "/", "http://localhost");
      const want = url.pathname === "/" ? index : resolve(root, "." + decodeURIComponent(url.pathname));
      // single-file mode serves only that file; folder mode serves files whose real path stays inside
      if (isFile && want !== index) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
      if (!existsSync(want) || !statSync(want).isFile()) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
      const real = realpathSync(want);
      if (!isFile && !real.startsWith(realRoot + sep)) { res.writeHead(403, { "content-type": "text/plain" }).end("forbidden"); return; }
      if (!isFile && relative(realRoot, real).split(sep).some((x) => x.startsWith("."))) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
      const type = TYPES[/** @type {keyof typeof TYPES} */ (extname(real).toLowerCase())] ?? "application/octet-stream";
      res.writeHead(200, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
      res.end(req.method === "HEAD" ? undefined : readFileSync(real));
    } catch {
      if (!res.headersSent) res.writeHead(400, { "content-type": "text/plain" });
      res.end("bad request");
    }
  });
  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port ?? 4173, opts.host ?? "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : opts.port ?? 4173;
      ok({ server, url: `http://${opts.host && opts.host !== "0.0.0.0" ? opts.host : "127.0.0.1"}:${port}/` });
    });
  });
}
