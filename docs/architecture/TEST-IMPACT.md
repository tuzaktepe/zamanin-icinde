# Verification by impact

## Doğrulama kararı

| Tier | Scope | Minimum evidence |
|---|---|---|
| R0 | Isolated text, docs or style | Resolve links, commands and templates. Check a style change at the target viewport. |
| R1 | Local behavior such as search filtering | Focused regression, direct consumers and affected interaction |
| R2 | Shared presentation, cache or state | Producer, consumers, lifecycle and persistence checks. Run the full suite for uncertain impact or shared contracts. |
| R3 | Calculations, clocks, migration, native, build or release | Start focused. Run the full suite for core, schema, dependency and release changes. For isolated native changes run relevant Android compilation, tests, lint and platform checks. |

Run typecheck and lint for TypeScript behavior. Expand checks if scope is uncertain. Use the [README](../../README.md) and [package scripts](../../package.json) for commands. `npm test` builds the web app and discovers Node tests. It does not run the separate Chrome or Android checks. Report skipped tests explicitly.

For persistence and cross-tab work run `node --test scripts/collection-tabs-qa.mjs` with an externally provided Playwright module and Chrome. `PLAYWRIGHT_MODULE_PATH` points to the module and `CHROME_PATH` to the executable. Use an isolated synthetic profile. Bridge doubles cannot prove device behavior.

For Android, sync first, then run wrapper tasks for affected targets. Include `:app:compileDebugAndroidTestJavaWithJavac` when instrumentation changes. Use test hardware for cold starts, permission changes, interrupted saves, reboots, time-zone changes and both widget sizes. Never infer physical acceptance from compilation.

For calculation changes include real WASM and independent reference data. The fixed J2000 vector in the public test draft comes from the same engine. It detects regression only.
