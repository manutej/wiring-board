// JavaScript client: every method sends one wire literal.
export async function connect() { return new Client(); }
export class Client {
  async send(method, params) { return { method, params }; }
  tool(name, args) { return this.send("mcp.tool", { name, args }); }
  add(title) { return this.send("notes.add", { name: title }); }
  list() { return this.send("notes.list", {}); }
  remove(id) { return this.send("notes.remove", { id }); }
  archive(id) { return this.send("notes.archive", { id }); }
}
