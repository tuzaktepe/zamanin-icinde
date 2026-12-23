import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const requested = process.argv.slice(2).map(path => path.replaceAll("\\", "/").replace(/^\.\//, ""));
const available = readdirSync("tests").filter(file => /\.test\.(ts|mjs)$/.test(file)).map(file => "tests/" + file);
if (!requested.length || requested.some(file => !available.includes(file) || file === "tests/rendered-html.test.mjs")) {
  console.error("Pass live test paths, e.g. npm run test:focus -- tests/widget.test.ts. Use npm test for built HTML.");
  process.exit(2);
}
const run = spawnSync(process.execPath, ["--experimental-strip-types", "--test", ...requested], {stdio:"inherit"});
process.exit(run.status ?? 1);
