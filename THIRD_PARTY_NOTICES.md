# Third-party notices

The [project license](LICENSE) covers original code. Third-party material keeps its own copyright notices, licenses and trademark conditions. See the [component text index](docs/licenses/INDEX.md) and the [source distribution guide](docs/SOURCE-DISTRIBUTION.md).

## Android project files

The [Android template](https://github.com/ionic-team/capacitor/tree/8.4.2/android-template) comes from Capacitor CLI 8.4.2 under its [MIT license](docs/licenses/npm/capacitor--cli-8.4.2-LICENSE.txt). The [file map](docs/licenses/android-sources.tsv) identifies retained files, local adaptations and generated scripts as of 2026-12-22. Local changes include package naming, native activity integration, app configuration, permissions, resources and tests. The 11 default splash images retain the original mark. Inclusion of these template files conveys no rights to claim endorsement or use another project's brand as our own.

The [Gradle Wrapper](https://github.com/gradle/gradle/tree/v8.14.3/gradle/wrapper) JAR and launcher scripts retain their [Apache 2.0 terms](docs/licenses/gradle-wrapper.txt) and existing author notices. The scripts match the Capacitor template. The wrapper configuration includes a checked distribution digest. The Android ignore file credits [github/gitignore](https://github.com/github/gitignore) under [CC0 1.0](docs/licenses/upstream/github-gitignore-CC0.txt).

The Android robot in `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml` reproduces artwork created and shared by Google under the [Creative Commons Attribution 3.0 License](https://creativecommons.org/licenses/by/3.0/). The template vector is unchanged. Android is a trademark of Google LLC. See [Google’s artwork guidelines](https://developer.android.com/distribute/marketing-tools/brand-guidelines) for the required credit when reproducing the robot. The project's launcher PNGs have a separate source.

## Swiss Ephemeris browser 1.3.1

Packages: `@swisseph/browser` and `@swisseph/core`

Project: https://github.com/swisseph-js/swisseph

Swiss Ephemeris: https://www.astro.com/swisseph/

License: GNU Affero General Public License v3.0 (AGPL-3.0). The browser package
contains the Swiss Ephemeris C calculation engine compiled to WebAssembly and
uses its built-in Moshier ephemeris for offline major-planet calculations.
This project uses the AGPL option described in the [engine license notice](docs/licenses/swiss/v2.10.03-LICENSE.txt). The npm packages and compiled module are retrieved at installation.

The browser and core packages contain [AGPL v3](docs/licenses/swisseph-AGPL-3.0.txt). The [wrapper revision under review](https://github.com/swisseph-js/swisseph/tree/d15a8a30700f521489f01474385e86a4ce93b5aa) includes the C bridge and engine files. Preserve the upstream notices for [engine sources](docs/licenses/swiss/engine.txt), [heliacal computations](docs/licenses/swiss/swehel.txt) and the [conditional DLL header](docs/licenses/swiss/swedll.txt) where applicable. Do not imply upstream endorsement. Confirm the exact corresponding source and provide a tested download and build procedure before distributing covered binaries.

## Astronomy Engine 2.0.3

Project: https://github.com/cosinekitty/astronomy

MIT License

Copyright (c) 2019-2021 Don Cross <cosinekitty@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## d3-celestial star and constellation data

Project: https://github.com/ofrohn/d3-celestial

BSD 3-Clause License

Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
this list of conditions and the following disclaimer in the documentation and/or
other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors
may be used to endorse or promote products derived from this software without
specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## External data and dependencies

The historical d3-celestial notice is preserved. This tree contains no standalone d3-celestial catalog. Astronomy Engine contains constellation data derived from Roman (1987), distinct from a possible external catalog. Keep its own notice with the code. The Galactic conversion is consistent with the Hipparcos reference matrix. No reuse of another implementation is asserted.

### Build, web and native dependencies

- The [npm inventory](docs/npm-licenses.tsv) covers 832 lock paths across platforms. The [Android inventory](docs/android-licenses.tsv) describes the earlier debug graph. These lists identify dependencies and cannot establish what a specific binary contains.
- Preserve the [Gradle wrapper terms](docs/licenses/gradle-wrapper.txt), [Cordova license](docs/licenses/upstream/cordova-terms.txt), [Cordova NOTICE](docs/licenses/upstream/cordova.txt) and [Coroutines NOTICE](docs/licenses/upstream/coroutines.txt) where applicable. AndroidX, Chromium, Kotlin third-party portions and FlatBuffers require target review. Track changes to copied code.
- Capacitor Android includes [Ivan Pusic’s MIT notice](docs/licenses/upstream/FileUtils-header.txt), [Android Open Source Project](docs/licenses/upstream/UriMatcher-header.txt) and [Google](docs/licenses/upstream/WebViewLocalServer-header.txt) Apache notices, and a [Chromium copyright header](docs/licenses/upstream/AndroidProtocolHandler-header.txt). Resolve the full BSD terms for that code before delivery.
- If caniuse-lite data is distributed, credit [Can I use](https://caniuse.com/), identify modifications and supply the [CC BY 4.0 terms](docs/licenses/npm/caniuse-lite-1.0.30001793-LICENSE.txt).
- The [Next.js license](docs/licenses/upstream/next.txt) and [Drizzle ORM license](docs/licenses/upstream/drizzle-orm.txt) are included for review. Check each subpackage separately. Preserve all relevant MIT, ISC, BSD and Apache terms and notices. Review MPL files and the optional sharp/libvips licensing and relinking requirements if those libraries ship. Verify actual build products, including emitted styles and bundled helpers.
- The [component texts](docs/licenses/INDEX.md) include the Capacitor CLI template and Tailwind CSS license. Trademark clearance is separate. This tree contains no standalone font files. Include the correct OFL text and original credit if Geist files ship.

### React and server rendering

React, React DOM and react-server-dom-webpack are pinned to 19.2.9. The [Vite RSC plugin 0.5.41](https://github.com/vitejs/vite-plugin-react/blob/286987da22d22b0a84f543dd529dd61c695a5ee6/packages/plugin-rsc/package.json) is covered by the [Vite MIT license](docs/licenses/npm/vitejs--plugin-rsc-0.5.41-LICENSE.txt). Its fallback copy of React Server DOM 19.3.1 retains the [Meta MIT license](docs/licenses/npm/react-server-dom-webpack-19.2.6-LICENSE.txt). The plugin uses the explicitly installed React Server DOM package in this build. Next.js 16.5.3 retains its [MIT license](docs/licenses/upstream/next.txt). Its compiled components can have additional terms.

The [changed package inventory](docs/licenses/web-update.tsv) covers direct, transitive and optional platform archives. It records the license texts and separate Sharp/libvips obligations. The source tree does not redistribute those binaries.

The [platform inventory](docs/licenses/platform-update.tsv) records Capacitor Android 8.4.3, Vite 8.1.7, cross-spawn 7.1.2 and related dependencies. These packages declare MIT. Preserve their notices and Vite’s bundled license terms when distributing their code. The Android project template still comes from CLI 8.4.2.

### Location results

The two search controls use the [Open-Meteo geocoding API](https://open-meteo.com/en/docs/geocoding-api) with location data from [GeoNames](https://www.geonames.org/). Results are filtered, formatted and sometimes abbreviated. [Open-Meteo attribution](https://open-meteo.com/en/licence) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [GeoNames terms](https://www.geonames.org/export/).

The [free service terms](https://open-meteo.com/en/terms) allow non-commercial use only. Stay below 600 calls per minute, 5,000 per hour and 10,000 per day. [Pricing](https://open-meteo.com/en/pricing) also lists 300,000 calls per month. Limits can apply to the application and IP address. These are provider limits, not an app-enforced quota. Recheck them before deploying. Ads, subscriptions or other commercial deployment require suitable service arrangements. The source license does not grant API access rights. Do not embed service credentials in the client. The app does not call the GeoNames API directly.

### For compiled distributions

Match each distributed build to its source, include the applicable notices in accessible form and provide the source link for that version. Keep service attribution visible where the data appears.

### MIT notices from installed runtime packages

#### react 19.2.9, react-dom 19.2.9, scheduler 0.27.0

MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

#### @capacitor/android 8.4.3, @capacitor/core 8.4.2 and @capacitor/cli 8.4.2 Android template

MIT License

Copyright (c) 2017-present Drifty Co.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

#### @capacitor/local-notifications 8.2.0

Copyright 2020-present Ionic
https://ionic.io

MIT License

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
