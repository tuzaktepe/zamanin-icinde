# License and source distribution

**2026-12-22 · Source tree**

SPDX-License-Identifier: AGPL-3.0-only

The original code of Zamanın İçinde is free software. You may redistribute and modify it under version 3 only of the GNU Affero General Public License as published by the Free Software Foundation. It comes with no warranty, including for merchantability or fitness for a particular purpose, to the extent permitted by law. See [LICENSE](../LICENSE) for the complete terms.

Third-party software, notices, art and data retain [their own terms](../THIRD_PARTY_NOTICES.md). The project license grants no additional trademark rights. Keep license texts, warranty disclaimers, copyright notices and relevant change dates with redistributed copies. The [changelog](../CHANGELOG.md) records the project changes. The [contribution guide](../CONTRIBUTING.md) describes what to supply with future changes.

## What the source tree contains

| Material | Origin and editable inputs |
|---|---|
| Web, Android and worker code | See the [code map](architecture/CODEMAP.md), [build instructions](../README.md) and [verification guide](architecture/TEST-IMPACT.md). Configuration, scripts and package locks accompany the code. The source release contains no prebuilt application, APK, AAB, web bundle, WASM or private signing key. |
| Project icons | [Master artwork](../assets/app-icon-master.png) and the [generation script](../scripts/generate-app-icons.ps1). The project maintainer authorized sharing the artwork and derived icons. The image was generated using an OpenAI image tool. Existing provenance metadata is retained. The project license applies to the project’s rights in this artwork. |
| Screenshots | [Today](screens/today.png) and [Times](screens/times.png) show the app with fictional entries. The app code and styles supply the editable interface. No standalone font file is bundled. |
| Android template | [Capacitor 8.4.2](https://github.com/ionic-team/capacitor/tree/8.4.2/android-template) and its [MIT license](licenses/npm/capacitor--cli-8.4.2-LICENSE.txt). The [Android source map](licenses/android-sources.tsv) identifies exact matches, adaptations and generated configuration. Template artwork is separate from the project icons. |
| Build bootstrap | The checked-in Gradle Wrapper JAR is the [Gradle 8.14.3 wrapper](https://github.com/gradle/gradle/tree/v8.14.3/gradle/wrapper). It is a separate build tool distributed under [Apache 2.0](licenses/gradle-wrapper.txt). Its SHA-256 is `7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172`. Verify against [Gradle checksums](https://gradle.org/release-checksums/). The distribution URL and hash are in [wrapper properties](../android/gradle/wrapper/gradle-wrapper.properties). |
| Calendars and sky | [Holiday rules](../app/holidays.ts) implement Turkish calendar dates, including ten festival start dates for 2026–2030. For the legal categories see [Law 2429](https://www.resmigazete.gov.tr/arsiv/17284.pdf#page=2) and its [2016 amendment](https://www.resmigazete.gov.tr/eskiler/2016/10/20161029-3.htm). No separate ephemeris file or standalone third-party star catalog is included. [Astronomy Engine’s data notes](https://github.com/cosinekitty/astronomy/blob/master/generate/constellation/README.md) describe the external engine’s constellation table. The [galactic transform](../app/sky/sky-projection.ts) uses coefficients consistent with the [Hipparcos reference matrix](https://github.com/liberfa/erfa/blob/master/src/g2icrs.c). |

To regenerate the four web icons and fifteen Android PNGs, run `.\scripts\generate-app-icons.ps1` in PowerShell on Windows with System.Drawing available. Use a disposable checkout because the script overwrites those icons. A normal build uses the existing PNGs.

## Swiss Ephemeris

The application uses the AGPL option under the [Swiss Ephemeris licensing terms](https://www.astro.com/swisseph/swephprg.htm). The application’s [adapter](../app/natal/swiss-ephemeris-adapter.ts) loads the engine via npm. It uses the Moshier calculations provided by that package. The [npm lockfile](../package-lock.json) pins the following external packages and their integrity values.

| Package | Source reference | Archive SHA-256 |
|---|---|---|
| [@swisseph/browser 1.3.1](https://registry.npmjs.org/@swisseph/browser/-/browser-1.3.1.tgz) | [Browser wrapper](https://github.com/swisseph-js/swisseph/tree/d15a8a30700f521489f01474385e86a4ce93b5aa/packages/browser) | `3966466ff06f1b46ef5671ec7093023bed3a2e94088a6668ba8abe4941adc500` |
| [@swisseph/core 1.3.1](https://registry.npmjs.org/@swisseph/core/-/core-1.3.1.tgz) | [Core types and implementation](https://github.com/swisseph-js/swisseph/tree/d15a8a30700f521489f01474385e86a4ce93b5aa/packages/core) | `c9511892b426e56145889664a88028af1322245865a1e56c727a88208bd84656` |

These references identify the source revision that matches the inspected package metadata and embedded TypeScript sources. The nine C engine inputs in the [WASM build script](https://github.com/swisseph-js/swisseph/blob/d15a8a30700f521489f01474385e86a4ce93b5aa/packages/browser/build-wasm.sh) match [Swiss Ephemeris 2.10.03](https://github.com/aloistr/swisseph/tree/175e1fcb3108bcd5c0d146c803f51dcf23508012). The separate [C bridge](https://github.com/swisseph-js/swisseph/blob/d15a8a30700f521489f01474385e86a4ce93b5aa/packages/browser/src/swisseph_wasm.c) and [wrapper project](https://github.com/swisseph-js/swisseph/tree/d15a8a30700f521489f01474385e86a4ce93b5aa) are also needed.

For an independent source check, inspect the pinned wrapper checkout and its [build workflow](https://github.com/swisseph-js/swisseph/blob/d15a8a30700f521489f01474385e86a4ce93b5aa/.github/workflows/publish.yml). Its build stages use Node 24, pnpm 10.27.0, the frozen pnpm lock, an activated Emscripten SDK and the following commands from the upstream checkout. These are upstream build instructions, separate from this app’s normal installation.

```sh
pnpm install --frozen-lockfile
pnpm --filter @swisseph/core run build
pnpm --filter @swisseph/browser run build:all
```

The installed module has SHA-256 `c73d47b63f9879fafc99171fe1cf484b7f2dda214c0fd7d5299bad8542d56968`. The upstream workflow uses a floating SDK selection. The exact compiler version and signed build provenance of the prebuilt module have not been established. These references identify engineering evidence and do not supply an independently verified source bundle for a future binary release.

## When distributing a build or operating a service

1. Identify the actual output and its inputs. Compare the [npm inventory](npm-licenses.tsv) and [Android inventory](android-licenses.tsv) against what is delivered, including embedded libraries, generated CSS, native classes and platform packages. Resolve their licenses and notices for that target.
2. For covered object code, supply the corresponding source under section 6 of [the AGPL](../LICENSE). Include the preferred form for changing the work, applicable libraries, interface definitions, build and installation scripts, changes and dates. For Swiss WASM, establish the actual wrapper, C inputs, patches and build instructions for that module. Matching bytes can strengthen this check. A byte-identical build is not itself a license condition.
3. For an online download under section 6(d), offer equivalent source access at no extra charge from the same place. If another host provides the source, give clear directions next to the download and maintain availability. Review any applicable installation-information obligations separately. A moving upstream branch or just a package name cannot serve as a version-specific source offer.
4. When section 13 applies to a modified program supporting remote network interaction, prominently offer its corresponding source to those users through a network server at no charge. Check applicable legal notices and data attribution in the actual interface.
5. Recheck [service terms](https://open-meteo.com/en/terms), visible [attribution](https://open-meteo.com/en/licence) and [privacy](../PRIVACY.md) before deployment. Software licensing does not expand a service’s free usage tier.

The [release checklist](RELEASE-CHECKLIST.md) separates source publication from hosting and binary distribution.
