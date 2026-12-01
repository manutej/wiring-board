// Node CLI for toy-notes. Each command calls one MCP tool through the local daemon.
import { program } from "./program.js";
import { callTool } from "./daemon.js";

program.command("add <title>").action((title) => callTool("notes_add", { title }));

program.command("list").action(() => callTool("notes_list", {}));

program.command("rm <id>").action((id) => callTool("notes_remove", { id }));

program.command("search <q>").action((q) => callTool("notes_search", { query: q }));

program.command("archive <id>").action((id) => callTool("notes_archive", { id }));

program.parse(process.argv);
