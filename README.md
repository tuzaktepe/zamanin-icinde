# Zamanın İçinde

[Türkçe](README.tr.md) · [Architecture](docs/architecture/CODEMAP.md) · [Privacy](PRIVACY.md) · [Contributing](CONTRIBUTING.md)

A Turkish-language calendar and sky explorer for the web and Android. **Today** combines personal countdowns, birthdays, Turkish holidays and the sky at the device's current time. The planetarium has a separate clock for exploring a different date.

## What works

- Add, edit, group and delete countdowns. Track birthdays, including leap day, and filter the calendar by month or year.
- View Moon phases, eclipses, planetary positions, stations and sign changes. Explore an orbital or zodiac view with manual pan, zoom and time travel.
- Select an observer city, view sky events, and calculate tropical natal charts with Placidus houses when precise birth data are available.
- Share a sky card. On Android, import contact birthdays with permission, schedule local notifications and add either home-screen widget.

The widgets can update calendar labels while the WebView is closed. Sky rows show the time of calculation and expire on refresh. Open the app to obtain fresh positions. Turkish religious holiday dates are supplied for 2026–2030.

## Privacy and place search

Personal records and recovery copies use local browser or Android WebView storage. Android backup is enabled. Home-screen widgets, reminders and shared images can reveal details. Review [privacy and deletion](PRIVACY.md) before entering personal information.

Pressing either place search button sends the entered place text to [Open-Meteo](https://open-meteo.com/en/terms). The app filters and formats [GeoNames](https://www.geonames.org/) results under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The free endpoint is limited to non-commercial use. Check [limits and attribution](THIRD_PARTY_NOTICES.md#location-results) before hosting a copy.

## Screenshots

Real screens from the mobile web build in Chrome at 390 × 844. The clock is fixed and all personal entries are fictional.

<img src="docs/screens/today.png" width="235" alt="Today with a fictional birthday and sky events"> <img src="docs/screens/times.png" width="235" alt="Countdowns for three sample events">

## Run locally

Use Node 24.13.1 (the CI version), npm and a clean checkout. Run locally with synthetic data. Keep development servers private. Windows PowerShell users can substitute `npm.cmd` for `npm`.

```sh
npm ci
npm run dev
```

Open the local address printed by the development server. React 19 and TypeScript share UI and domain code between Vinext/Cloudflare and a Vite SPA embedded by Capacitor 8. Astronomy Engine computes the current sky. Swiss Ephemeris runs in a local WASM module. Personal records live in localStorage. IndexedDB keeps verification digests. If verification fails, inspect the records and preserve a local copy before approving recovery. The D1 example is optional.

## Verify and build

```sh
npm run typecheck
npm run lint
npm run test:focus -- tests/date-utils.test.ts
npm run test:astro
npm run test:widget
npm test
```

The last command includes the production web build and all live Node tests. Use `npm run build` for web output only. For Android, install JDK 21 and Android SDK 36 and configure ANDROID_HOME or the ignored android/local.properties file.

```sh
npm run android:sync
cd android
bash gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

On Windows run `.\gradlew.bat` instead of `bash gradlew`. The debug package is under `android/app/build/outputs/apk/debug/`. With an attached test device or emulator run `:app:connectedDebugAndroidTest` using the same wrapper.

## Limitations and next steps

Phase 2 still needs physical Android acceptance. Check both widget sizes, reminder permissions, process restarts and upgrades on a test device. A browser test can simulate the bridge only. A recovery copy on the same device can be lost if app data is cleared. Some latitudes cannot produce a valid Placidus chart.

Start with the [data contracts](docs/architecture/SOURCE-OF-TRUTH.md) and [contribution guide](CONTRIBUTING.md). Upcoming work includes independent reference data, device acceptance, accessibility and provenance checks.

## Project status

This is a source-only candidate. See the [roadmap](ROADMAP.md), [test guide](docs/architecture/TEST-IMPACT.md) and [release checklist](docs/RELEASE-CHECKLIST.md). Review [security](SECURITY.md) before reporting a problem.

## License

The original project code is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`), without warranty to the extent permitted by law. Third-party materials retain their [own terms and notices](THIRD_PARTY_NOTICES.md).

This source tree includes build scripts and the Gradle Wrapper. npm retrieves Swiss Ephemeris through the locked browser package. The repository contains no APK or Swiss WASM. See [source and distribution details](docs/SOURCE-DISTRIBUTION.md) before sharing a build or running a public service.
