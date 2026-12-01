// A tiny stand-in for commander so the example has no dependencies.
export const program = {
  cmds: [],
  command(spec) { const c = { spec, action(fn) { c.fn = fn; return c; } }; this.cmds.push(c); return c; },
  parse(argv) { const [name, ...args] = argv.slice(2); const c = this.cmds.find((x) => x.spec.split(" ")[0] === name); if (c) c.fn(...args); },
};
