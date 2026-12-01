import { connect } from "../clients/js/client.js";
export async function callTool(name, args) { const c = await connect(); return c.tool(name, args); }
