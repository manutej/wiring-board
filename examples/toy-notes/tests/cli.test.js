import { run } from "./harness.js";
test("add then list", () => { run(["add", "milk"]); run(["list"]); });
test("remove", () => { run(["rm", "1"]); });
