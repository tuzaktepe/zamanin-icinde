# Zamanın İçinde

Check status and the relevant staged, unstaged and untracked work before editing. Preserve user changes and data. Start with the matching [CODEMAP row](docs/architecture/CODEMAP.md#görev-rotaları) and choose R0–R3 checks by [actual impact](docs/architecture/TEST-IMPACT.md#doğrulama-kararı). Expand the review and checks if evidence is missing. Use the [handoff](docs/architecture/CODEX-WORKFLOW.md#devir) for results and the ten-task sample.

## Domain boundaries

- Keep real time (`use-app-clock`) separate from Planetarium simulation (`temporal/simulation-clock`). Use `date-utils` for civil days and `natal/birth-moment` for historical IANA conversion.
- `astro` owns current longitudes and signed speed. `natal/placidus` validates Swiss houses for Natal, Planetarium and current observer ASC. Never invent birth data or substitute houses.
- `storage` owns record migrations. Preserve legacy reads and corrupt-data guards. `DailySnapshot` feeds Today and `widget-snapshot`. Preserve native refresh via `TodayWidgetRefresh` and `WidgetCalendar`, including tap behavior.
- Do not restore Gözlem, observation scoring or Motion sensor tracking. Retain astronomical motion analysis.

## Repository authority

No destructive Git operations or history rewrites. Commits, pushes, remotes, signing and publication require explicit authorization. Keep credentials, private fixtures and machine paths out of shared material. Original project code is licensed under AGPL-3.0-only. Keep third-party notices and check [source distribution terms](docs/SOURCE-DISTRIBUTION.md) before packaging.
