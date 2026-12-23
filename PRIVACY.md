# Privacy and data handling

This describes the source tree. A website operator, device vendor, browser, keyboard or sharing app can have its own data practices. Physical Android backup, transfer and upgrade testing is still pending.

## What stays in the app

| Data | Storage and use | Removal and limits |
|---|---|---|
| Time entries, groups and birthdays | Browser or Android WebView localStorage. Records can include names, dates, times, birthplace text, chosen coordinates, time zone and contact references. Preferences include the separate observer location. | Edit or delete records in the app. Remove the observer city in settings. Clearing site or app storage can permanently lose records. |
| Verification and recovery | IndexedDB keeps verification digests. A user-requested recovery copy holds the original collection in localStorage, including rejected entries. It shares the same storage failure risks. | A digest cannot restore missing content. Reuse requires review and confirmation. After verified recovery the user can separately confirm deletion of that copy. A cancelled or failed attempt can leave it stored. Later edits and deletions do not rewrite an existing copy. |
| Natal and birth-sky calculations | Local caches include calculated positions and identifiers tied to birth inputs. | Successful deletion or a change to calculation inputs invalidates the affected entries. Failed cleanup may leave bytes on disk. Reopen and follow any retry prompt. |
| Widgets and reminders | Android app preferences keep a widget summary, including the next title and target, birthday counts, a visible name when available, time zone, timestamps and sky values. The app keeps managed notification IDs locally. Android also handles scheduled content and delivery. | Home and lock screens, notification history and linked devices may expose content. Removing a widget or revoking notification permission does not erase all stored data. Already delivered items may remain after edits. |

Current record flows have no application account, analytics SDK or application-owned remote record sync. Local browser storage is not an encrypted vault. Other scripts with access to the same origin may be able to read it. Use a trusted device and a dedicated web origin.

## When data can leave the device

- **Place search.** Typing alone does not start a request. The search button in the birthday form or sky settings sends the trimmed text to [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) over HTTPS. A query needs at least two characters. Parameters request up to eight results in Turkish and JSON. Anything entered in the search field, including a pasted address or a previously selected label, becomes part of the request URL. Enter only a place. The app does not append the person's name, date, time, contact ID, charts or collection digests. It requests no GPS permission. The request omits credentials and the referrer and rejects redirects. The service can still see the client IP address and normal connection metadata including the origin. Its [privacy terms](https://open-meteo.com/en/terms) describe server logs and deletion after 90 days.
- **Data credits.** Results use [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/) data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app filters results, formats fields and shortens some labels. It does not directly query the GeoNames web service. Following a credit link opens that site. The free endpoint is for non-commercial use under the [service limits](https://open-meteo.com/en/pricing). Review terms before deployment.
- **Web hosting.** A browser requests the page and assets from its host. The host may log connection and request metadata. This source tree does not determine a future operator's log retention.
- **Sharing.** A card can show a person's name, birth details, location and chart. Inspect the preview first. A download, gallery save or selected receiving app keeps its own copy. Android shares a temporary image with read access. When another share starts, the app attempts to remove temporary share files older than 24 hours. There is no guaranteed deletion at the 24-hour mark.
- **Android backups.** The manifest enables Android backup without custom exclusions. Depending on OS, device and account settings, cloud backup or device transfer may include app files, databases and private preferences. Do not assume that WebView records, digests, caches and recovery copies travel together. A partial restore can require review. Check device backup settings before using personal data. Clearing local storage cannot guarantee erasure of earlier backups.

## Contacts and deletion

Android requests read access to import or refresh birthdays. Opening that flow can read all matching birthday events before selection, including contact and event identifiers, display names and available date parts. Selected imports become local records. The app does not edit the phone address book. Denying or revoking access prevents new reads. It does not delete imports. Remove local entries separately and avoid importing them again.

After deletion, check widget and reminder updates. Remove any exported files, notification history and recovery copies separately where possible. For complete local removal, clear the relevant site or app storage only if you accept losing all local records. Data already shared or backed up is controlled separately. Never send personal records with a [security report](SECURITY.md).
