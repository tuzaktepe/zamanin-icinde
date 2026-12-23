# Roadmap

Priorities reflect risk and evidence. P0 blocks a responsible release, P1 improves correctness or maintainability, and P2 needs further validation. Costs are rough engineering estimates for a first useful result. They do not commit the maintainer to a schedule.

## Completed locally

Shared validated Placidus calculation, observer ASC, signed motion direction, narrowed compiler scope, protected storage and user-approved recovery, widget sequencing and reminder reconciliation, widget rollover, vertical layout and CI draft. See [the changelog](CHANGELOG.md). The [release gates](docs/RELEASE-CHECKLIST.md) are still open.

## Opportunities

| Priority | Current gap and proposed check | Benefit | Cost | Risk and fit |
|---|---|---|---|---|
| P0 | Compare a synthetic UTC, latitude and longitude matrix with separately generated swetest tables and independent JPL Horizons vectors | Catch engine drift and verify frame, time scale and angle tolerance | 3–5 days | High if frames differ. Store fixtures beside Node tests, never upload birth records |
| P0 | Exercise both widget sizes across boot, Doze, time changes and process death on API 24, 31 and 36 | Establish real launcher behaviour and delay bounds | 2–4 days | Medium. Existing instrumentation and adb, plus physical launcher access |
| P0 | Build a release SBOM, audit transitive notices and reproduce WASM from matching sources | Resolve redistribution and provenance blockers | 3–6 days plus rights review | High. Extend the lock inventory and Gradle evidence with reviewed POMs and sources |
| P0 | Sanitize fixtures, old reports and author metadata in a reviewed publication tree | Prevent exposure of personal data | 1–3 days | High. Separate approval for history or publication |
| P1 | Generated boundary cases and differential tests for longitude wrapping, DST gaps, station crossings and polar rejection | Detect edge cases without a growing hand-written case list | 1–2 days | Low. Seeded Node loops first, keep the failing seed |
| P1 | Compare approved synthetic screenshots for narrow phones, landscape and font scaling | Catch clipping before release | 2–3 days | Medium. Reuse Playwright and instrumented RemoteViews. Pin fonts and devices |
| P1 | Profile cold start, WASM load, repeated timeline drags, memory and frame times with Android Studio, Perfetto or Macrobenchmark | Identify causes of jank and crashes | 2–4 days | Medium. Benchmark a non-debuggable profileable build, isolate optional test tools |
| P1 | Validate managed reminders across permission changes, edits and interrupted scheduling on devices | Check for delayed or duplicated reminders | Test with synthetic events and multiple OS versions |
| P1 | Map imports and worker/native registrations to the test matrix in CI | Flag missing owner docs and recommend focused tests | 2–3 days | Medium. TypeScript AST can miss dynamic references. Core and unknown changes still run the full suite |
| P1 | Check keyboard focus, labels, contrast, large fonts, TalkBack and reduced motion | Improve readability and navigation | 1–3 days | Low. Existing browser checks plus manual device review |
| P2 | Extract Turkish messages into reviewed catalogs and localize dates, plurals and RTL layout | Enable international contributions | 4–8 days | Medium. Preserve internal IDs, Turkish defaults and event identity |
| P2 | Publish reproducible setup notes, synthetic starter issues and a fixture guide | Shorten first contribution time | 1–2 days | Low. Start with the bilingual README and templates |
| P2 | Investigate expensive scans and gradual Home separation after profiling | Reduce repeated work while protecting state and navigation | 3–6 days per slice | High for coupled changes. Separate independent changes |
