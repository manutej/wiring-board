// MCP server: each tool forwards to one wire method on the Go router.
import { rpc } from "./rpc";

server.registerTool("notes_add", { title: "string" }, (a) => rpc("notes.add", { title: a.title }));

server.registerTool("notes_list", {}, () => rpc("notes.list", {}));

server.registerTool("notes_remove", { id: "string" }, (a) => rpc("notes.remove", { id: a.id }));

server.registerTool("notes_search", { query: "string" }, (a) => rpc("notes.search", { q: a.query }));

server.registerTool("notes_export", {}, () => rpc("notes.export", {}));
