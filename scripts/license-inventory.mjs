import { readFileSync, writeFileSync } from "node:fs";

const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
const root = packages[""];
const direct = new Set(Object.keys({ ...root.dependencies, ...root.devDependencies }));
const entries = Object.entries(packages).filter(([path]) => path).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
const rows = entries.map(([path, p]) => {
  const name = path.split("node_modules/").at(-1);
  return [path, p.version, p.license || "REVIEW", direct.has(name) && path === "node_modules/" + name ? "direct" : "transitive",
    p.dev ? "dev" : "production tree", p.optional ? "optional" : "", p.integrity ? "integrity" : p.inBundle ? "bundled" : "REVIEW"].join("\t");
});
const output = ["Lock path\tVersion\tDeclared license\tRelation\tScope\tPlatform\tLock verification", ...rows, ""].join("\n");
const target = "docs/npm-licenses.tsv";
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8").replaceAll("\r\n", "\n") !== output) throw new Error("Refresh and review " + target);
} else writeFileSync(target, output);
console.log(rows.length + " npm lock entries reviewed for metadata");
