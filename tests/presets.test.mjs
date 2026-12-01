import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadPresets, initConfig } from "../skills/wiring-board/scripts/lib/init.mjs";
import { extract } from "../skills/wiring-board/scripts/lib/extract.mjs";
import { validateConfig } from "../skills/wiring-board/scripts/lib/validate.mjs";

/** One fixture per preset: files to write and the names each layer must find. */
const FIXTURES = {
  "cli-cobra": { files: { "cmd/root.go": 'import "github.com/spf13/cobra"\nvar a = &cobra.Command{\n\tUse: "serve [port]",\n}\nvar b = &cobra.Command{Use: "config:init"}\n' }, expect: { cli: ["config:init", "serve"] } },
  "cli-commander": { files: { "bin/cli.js": "program.command('deploy <env>')\nyargs.command(\"lint\", 'x')\n" }, expect: { cli: ["deploy", "lint"] } },
  "cli-python": { files: { "app/cli.py": "@app.command()\ndef sync_all():\n    pass\n\n@cli.command(name='x')\n@click.option('--v')\nasync def build():\n    pass\nsub.add_parser('init-db')\n" }, expect: { cli: ["build", "init-db", "sync_all"] } },
  "mcp-tools": { files: { "src/server.ts": "server.tool(\"search_docs\", {}, f)\nserver.registerTool('get-page', s, g)\n", "py/srv.py": "@mcp.tool()\ndef summarize(x):\n    return x\n" }, expect: { mcp: ["get-page", "search_docs", "summarize"] } },
  "openapi": { files: { "api/openapi.yaml": "paths:\n  /pets:\n    get:\n      operationId: listPets\n    post:\n      operationId: 'createPet'\n" }, expect: { http: ["createPet", "listPets"] } },
  "grpc-proto": { files: { "proto/svc.proto": "service S {\n  rpc GetThing (Req) returns (Res);\n  rpc  ListThings(Req) returns (stream Res);\n}\n" }, expect: { rpc: ["GetThing", "ListThings"] } },
  "router-switch": { files: { "server/router.go": 'switch m {\ncase "page.navigate":\ncase "vibium:element.click":\ncase "plain":\n}\n' }, expect: { wire: ["page.navigate", "vibium:element.click"] } },
  "http-routes": { files: { "web/app.js": "app.get('/health', h)\nrouter.post(\"/users/:id\", u)\n", "web/api.py": "@app.delete('/items/{id}')\ndef d(): pass\n" }, expect: { routes: ["delete /items/{id}", "get /health", "post /users/:id"] } },
  "env-vars": { files: { "a.js": "process.env.API_KEY; process.env['DB_URL']\n", "b.go": 'os.Getenv("PORT")\n', "c.py": "os.environ.get('HOME_DIR'); os.getenv(\"TOKEN\"); os.environ['X_Y']\n", "d.rs": 'env::var("RUST_LOG")\n' }, expect: { env: ["API_KEY", "DB_URL", "HOME_DIR", "PORT", "RUST_LOG", "TOKEN", "X_Y"] } },
  "make-targets": { files: { "Makefile": "all: build\nbuild:\n\tgo build\nVAR := 1\n.PHONY: test\ntest-e2e:\n" }, expect: { make: ["all", "build", "test-e2e"] } },
  "deps-js": { files: { "src/a.ts": "import { b } from './b';\nimport x from \"lodash\";\nexport * from './c.js';\n", "src/b.ts": "const c = require('./c.js')\n", "src/c.js": "export const c = 1\n" }, expect: { jsfiles: ["src/a.ts", "src/b.ts", "src/c.js"] }, edges: ["src/a.ts>src/b.ts", "src/a.ts>src/c.js", "src/b.ts>src/c.js"] },
  "deps-python": { files: { "pkg/__init__.py": "", "pkg/a.py": "from pkg.b import f\nfrom . import c\nimport os\n", "pkg/b.py": "from .c import g\n", "pkg/c.py": "g = 1\n" }, expect: { pyfiles: ["pkg/__init__.py", "pkg/a.py", "pkg/b.py", "pkg/c.py"] }, edges: ["pkg/a.py>pkg/b.py", "pkg/a.py>pkg/__init__.py", "pkg/b.py>pkg/c.py"] },
  "deps-go": { files: { "go.mod": "module example.com/app\n", "main.go": 'package main\nimport (\n\t"fmt"\n\t"example.com/app/internal/store"\n)\n', "internal/store/s.go": 'package store\nimport "example.com/app/internal/util"\n', "internal/util/u.go": "package util\n" }, expect: { gopkgs: [".", "internal/store", "internal/util"] }, edges: [".>internal/store", "internal/store>internal/util"] },
};

function scratch(files) {
  const root = mkdtempSync(join(tmpdir(), "wb-"));
  for (const [rel, text] of Object.entries(files)) { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); }
  return root;
}

test("every preset has a fixture", () => {
  assert.deepEqual(loadPresets().map((p) => p.id).sort(), Object.keys(FIXTURES).sort());
});

for (const preset of loadPresets()) {
  test(`preset ${preset.id}: detects, validates and extracts exactly the expected names`, () => {
    const fx = FIXTURES[preset.id];
    const root = scratch(fx.files);
    const { config, applied } = initConfig(root, { only: [preset.id] });
    assert.deepEqual(applied, [preset.id], "detected");
    assert.deepEqual(validateConfig(config), []);
    const g = extract(config, { cwd: root });
    for (const [layer, names] of Object.entries(fx.expect)) {
      assert.deepEqual(g.nodes.filter((n) => n.layer === layer).map((n) => n.name).sort(), [...names].sort(), `${layer} names`);
    }
    if (fx.edges) {
      const got = g.edges.filter((e) => e.kind === "depends").map((e) => `${e.from.split(":").slice(1).join(":")}>${e.to.split(":").slice(1).join(":")}`).sort();
      assert.deepEqual(got, [...fx.edges].sort(), "dependency edges");
    }
  });
}

test("init composes several presets and starter joins without id clashes", () => {
  const root = scratch({ ...FIXTURES["cli-cobra"].files, ...FIXTURES["mcp-tools"].files, ...FIXTURES["router-switch"].files });
  const { config, applied } = initConfig(root);
  for (const id of ["cli-cobra", "mcp-tools", "router-switch"]) assert.ok(applied.includes(id), id);
  assert.deepEqual(validateConfig(config), []);
  const ids = config.layers.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(config.joins.some((j) => j.id === "cli~mcp" && j.type === "exact"));
});
