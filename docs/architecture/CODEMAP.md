# Code map

## Görev rotaları

Start with the owner and the consumers affected by the change. Check framework discovery, workers and native registrations when imports alone cannot show the path.

| Task | Start here | Follow through |
|---|---|---|
| UI and navigation | `app/page.tsx`, `app/globals.css` | `mobile/main.tsx`, targeted UI tests, Android intents |
| Collections and recovery | `app/storage.ts`, `app/collection-write.ts`, `app/collection-revision.ts`, `app/collection-recovery.ts` | `app/birthday-cache.ts`, Home forms and the multi-tab browser suite |
| Current time and simulation | `app/use-app-clock.ts`, `app/date-utils.ts`, `app/temporal/simulation-clock.ts` | Today, calendar and Planetarium |
| Sky and natal | `app/astro.ts`, `app/natal/engine.ts`, `app/natal/placidus.ts`, `app/natal/birth-moment.ts` | `app/natal/cache.ts`, `app/sky/birth-sky-cache.ts`, workers, WASM and observer ASC |
| Android widgets | `app/daily-snapshot.ts`, `app/widget-snapshot.ts`, `app/native-today-widget.ts` | Plugin, providers, renderer, receiver and XML in `android/app/src/main` |
| Reminders | `app/notifications.ts`, `app/notification-source.ts`, `app/native-notifications.ts` | Permissions, resume, recovery and the installed Capacitor plugin |
| Build | `package.json`, lockfile, Vite configs, `build/sites-vite-plugin.ts`, `worker/index.ts` | Android wrapper, Capacitor configuration and [CI](../../.github/workflows/verify.yml) |

[Source contracts](SOURCE-OF-TRUTH.md) · [Test selection](TEST-IMPACT.md) · [Handoff](CODEX-WORKFLOW.md)
