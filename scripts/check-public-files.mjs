import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Defense in depth for CI. Review history, content and images privately before pushing.
const names = (args) => execFileSync("git", ["ls-files", "-z", ...args], { encoding: "utf8" }).split("\0").filter(Boolean);
const blocked = /(?:^|\/)(?:\.git|\.idea|\.openai|\.codex|\.agents|\.gradle|\.kotlin|\.wrangler|\.vinext|\.next|node_modules|dist(?:-mobile)?|outputs?|coverage|security-audit-output|backups?|[^\x2f]*-artifacts|\.env[^/]*|\.dev\.vars[^/]*|local\.properties|key\.properties|(?:signing|secrets|keystore)\.properties|google-services\.json)(?:\/|$)|^android\/(?:.*\/)?build\/|\.(?:jks|keystore|p12|pfx|pem|key|apk|aab|apks|aar|db|sqlite\d*|vcf|hprof|zip|bak|7z|rar|tar|tgz|gz|log|tsbuildinfo)$/i;
const jar = "android/gradle/wrapper/gradle-wrapper.jar";
const all = names([]);
const violations = all.filter((name) => blocked.test(name) || (/\.jar$/i.test(name) && name !== jar));
if (violations.length || names(["-ci", "--exclude-standard"]).length) {
  throw new Error("Review tracked private, generated or ignored files locally before sharing.");
}
const digest = createHash("sha256").update(readFileSync(jar)).digest("hex");
if (digest !== "7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172") {
  throw new Error("Check the Gradle wrapper against the upstream release.");
}
const props = readFileSync("android/gradle/wrapper/gradle-wrapper.properties", "utf8").split(/\r?\n/);
const pin = (key, value) => {
  const lines = props.filter((line) => line.trimStart().startsWith(key));
  if (lines.length !== 1 || lines[0] !== key + "=" + value) throw new Error("Review the Gradle distribution pin.");
};
pin("distributionUrl", "https\\://services.gradle.org/distributions/gradle-8.14.3-all.zip");
pin("distributionSha256Sum", "ed1a8d686605fd7c23bdf62c7fc7add1c5b23b2bbc3721e661934ef4a4911d7c");
console.log("Reviewed", all.length, "tracked paths and the Gradle wrapper pins.");
