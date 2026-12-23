import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the Zamanın İçinde application shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="tr"/i);
  assert.match(html, /<title>Zamanın İçinde — Mobil Önizleme<\/title>/i);
  assert.match(html, /aria-label="Uygulama hazırlanıyor"/);
  assert.match(html, /Zamanların hazırlanıyor…/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|react-loading-skeleton/i);
});

test("keeps shared filters, labelled counters, safe deletion, and astro accordions in the product contract", async () => {
  const [page, astro, astroClient, clock, dateUtils, storage, css, layout, packageJson, notices] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/astro.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/astro-worker-client.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/use-app-clock.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/date-utils.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/storage.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8"),
  ]);

  assert.match(page, /zi-date-range/);
  assert.match(page, /value="month">±1 Ay/);
  assert.match(page, /timeCollection\(DEFAULT_TIMES\)/);
  assert.match(page, /birthdayCollection\(DEFAULT_BIRTHDAYS\)/);
  assert.match(page, /hydrateCollection\(localStorage, timesCollection\)/);
  assert.match(page, /hydrateCollection\(localStorage, birthdaysCollection\)/);
  assert.match(page, /removeItem\("zi-hidden-holidays"\)/);
  assert.doesNotMatch(page, /value="hidden">Gizlenenler/);
  assert.doesNotMatch(page, /function CardMenu|className="card-actions"/);
  assert.match(clock, /window\.setInterval\(tick, 1000\)/);
  assert.match(clock, /visibilitychange/);
  assert.equal((page + astro + clock).match(/setInterval\(/g)?.length, 1);
  assert.match(page, /padStart\(2, "0"\)/);
  assert.match(page, /currentBirthdayAge\(item, now\)/);
  assert.match(page, /formatBirthdayDate\(item\)/);
  assert.match(page, /direction=\{info\.direction\}/);
  assert.match(page, /className="counter-track"/);
  assert.match(page, /className="counter-unit" data-counter-unit/);
  assert.match(page, /className="counter-value"/);
  assert.match(page, /className="counter-label"/);
  assert.match(page, /className="counter-separator" data-counter-separator/);
  assert.match(page, /index < values\.length - 1/);
  assert.doesNotMatch(page, /className="counter-values"|className="counter-labels"/);
  assert.match(dateUtils, /\["Yl", "Ay", "Gn", "Sa", "Dk", "Sn"\]/);
  assert.match(page, /aria-label="Kaydı düzenle"/);
  assert.match(page, /aria-label="Kaydı sil"/);
  assert.match(page, /group \? "Grubu sil" : "Kaydı sil"/);
  assert.match(page, /Bu kaydı silmek istediğine emin misin\?/);
  assert.match(page, /onConfirm=\{confirmDelete\}/);
  assert.match(page, /group \? "Grubu sil" : "Sil"/);
  assert.match(page, /Tekil zaman/);
  assert.match(page, /Grup oluştur/);
  assert.match(page, /Bu grup ve içindeki tüm zaman kayıtları kalıcı olarak silinecek/);
  assert.match(page, /event\.key !== "Escape"/);
  assert.match(page, /previousFocus\?\.focus\(\)/);
  assert.match(page, /aria-expanded=\{isOpen\}/);
  assert.match(page, /setOpenBodies\(\(current\) => \{ const next = new Set\(current\)/);
  assert.match(page, /aria-label="Tüm gezegen ayrıntılarını aç\/kapat"/);
  assert.match(page, /aria-checked=\{allOpen \? true : someOpen \? "mixed" : false\}/);
  assert.doesNotMatch(page, /Tümünü aç|Tümünü kapat|>−1 ay<|>\+1 ay</);
  assert.match(page, /getAstroHeavyData\(\{ observation: filterNow, rangeStart, rangeEnd \}\)/);
  assert.match(astroClient, /new Worker\(new URL\("\.\/astro-worker\.ts", import\.meta\.url\)/);
  assert.match(astroClient, /MAX_CACHE_ENTRIES = 4/);
  assert.match(astroClient, /const inFlight = new Map/);
  assert.doesNotMatch(page, /calculateAstroSnapshot\(|calculateNextIngresses\(/);
  assert.match(page, /\[astroCalculationDay, dailyRefreshKey\]\)/);
  assert.match(page, /<form className="sheet-form" onSubmit=\{submit\} noValidate>/);
  assert.match(page, /Seçilen ay için geçerli bir gün girin\./);
  assert.match(page, /visibleAstroEvents\(snapshot\.events, now, filter, eventRange\)/);
  assert.match(page, /event\.kind === "active-ingress"/);
  assert.match(page, /relativeCalendarDiff\(counterTarget, now\)/);
  assert.doesNotMatch(page, /relativeCalendarDiff\(event\.date, now\)/);
  assert.doesNotMatch(page, /astro-countdown[^\n]*direction=(?:"past"|\{[^}]*past[^}]*\})/);
  assert.match(css, /\.filter-select select/);
  assert.match(css, /\.card-icon-actions button/);
  assert.match(css, /width: 89%; max-width: 382px/);
  assert.match(css, /grid-template-columns: repeat\(5, minmax\(2ch, max-content\) max-content\) minmax\(2ch, max-content\)/);
  assert.match(css, /\.astro-event\[data-category="season"\]/);
  assert.match(css, /--astro-ingress:/);
  assert.match(layout, /title: "Zamanın İçinde — Mobil Önizleme"/);
  assert.match(packageJson, /"name": "zamanin-icinde-html-onizleme"/);
  assert.match(packageJson, /"astronomy-engine": "\^2\.0\.3"/);
  assert.match(page, /Astrolojik Takvim/);
  assert.match(page, /useState<AppTab>\("today"\)/);
  assert.match(page, /Tropikal · Jeosantrik · \{localZone\}/);
  assert.match(page, /const localZone = Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/);
  const navSource = page.match(/const NAV:[\s\S]*?= \[([\s\S]*?)\n\];/)?.[1] ?? "";
  assert.deepEqual([...navSource.matchAll(/id: "([^"]+)"/g)].map((match) => match[1]), ["today", "times", "astro", "birthdays", "holidays"]);
  assert.deepEqual([...navSource.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]), ["Bugün", "Zamanlar", "Astro", "Doğum Günleri", "Resmî Tatiller"]);
  assert.match(page, /onClick=\{\(\) => openBottomTab\(item\.id\)\}/);
  assert.match(page, /if \(tab === "astro"\) \{ astroEventsScrollIntentRef\.current = false; currentSkyScrollIntentRef\.current = false; \}/);
  assert.match(page, /activeTab === "astro" && <AstroScreen/);
  assert.match(page, /activeTab === "holidays"/);
  assert.match(page, /className=\{activeTab === item\.id \? "active" : ""\}/);
  assert.match(page, /aria-current=\{activeTab === item\.id \? "page" : undefined\}/);
  assert.match(page, /aria-label=\{item\.label\}/);
  assert.match(page, /<NavIcon name=\{item\.icon\}/);
  assert.doesNotMatch(page, /icon: "[◷♡✦□⚙]"/);
  assert.match(page, /<MoonPhaseVisual phaseAngle=\{snapshot\.moon\.phaseAngle\}/);
  assert.match(page, /Rehber aktarımı Android uygulamasında kullanılabilir\./);
  assert.doesNotMatch(page, /const CONTACTS|3 örnek kişi bulundu|telefon rehberi yerine örnek kişiler/);
  assert.doesNotMatch(page, /setInterval\(calculate/);
  assert.match(storage, /STORAGE_SCHEMA_VERSION = 4/);
  assert.match(astro, /GeoVector\(body, date, true\)/);
  assert.match(astro, /SearchGlobalSolarEclipse/);
  assert.match(astro, /refineSpeedZero/);
  assert.match(astro, /refineIngress/);
  assert.match(css, /grid-template-columns: repeat\(5, 1fr\)/);
  assert.match(notices, /MIT License/);
});

test("ortak sayaç altı dikey birim, beş gerçek ayraç ve değişmeyen DOM yapısı kullanır", async () => {
  const [page, dateUtils] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/date-utils.ts", import.meta.url), "utf8"),
  ]);
  assert.match(dateUtils, /COUNTER_LABELS = \["Yl", "Ay", "Gn", "Sa", "Dk", "Sn"\]/);
  assert.match(page, /values\.flatMap\(\(value, index\) => \[/);
  assert.match(page, /String\(value\)\.padStart\(2, "0"\)/);
  assert.match(page, /index < values\.length - 1 \? <span className="counter-separator"/);
  assert.match(page, /counter-display \$\{direction\}/);
  assert.match(page, /direction: CounterDirection/);
  assert.match(page, /direction=\{direction\}/);
  assert.doesNotMatch(page, /counterText\(parts\)|values\.join\(""\)/);
  assert.ok((page.match(/<CounterDisplay\b/g) ?? []).length >= 5);
  assert.match(page, /<RelativeCounter target=\{snapshot\.moon\.nextPhaseAt\}/);
  assert.match(page, /<IngressDetails ingress=\{ingress\}/);
  assert.match(page, /next\.has\(bodyKey\)\) next\.delete\(bodyKey\); else next\.add\(bodyKey\)/);
});

test("yeni filtre, rehber güncelleme ve yerel bildirim sözleşmeleri korunur", async () => {
  const [page, preferences, contacts, notifications, adapter, astro, manifest] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/preferences.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/contact-sync.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/notifications.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/native-notifications.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/astro.ts", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8"),
  ]);
  assert.match(page, /className="zodiac-chips"/);
  assert.match(page, /aria-pressed=\{preferences\.birthdayZodiac === sign\}/);
  assert.match(page, /zodiacCounts\[sign\]/);
  assert.match(page, /filterBirthdaysByNatalReadiness\(birthdays, birthdayChartFilter\)/);
  assert.match(page, /filterByBirthdayZodiac\(dateFiltered, preferences\.birthdayZodiac\)/);
  assert.match(page, /Haritası Olanlar/);
  assert.match(page, /With Birth Chart/);
  assert.match(preferences, /zi-preferences-v2/);
  assert.match(page, /formatZodiacDegree\(item\.signDegree, item\.signMinute\)/);
  assert.match(astro, /String\(degree\)\.padStart\(2, "0"\)/);
  assert.match(page, /className="settings-card theme-row"/);
  assert.match(page, /\["light", "dark", "system"\]/);
  assert.match(page, /className="compact-switch"/);
  assert.doesNotMatch(page, /id="settings-future"|className="holiday-controls"/);
  assert.match(page, /Rehberi güncelle/);
  assert.match(contacts, /buildContactSyncPreview/);
  assert.match(contacts, /current\.userModified === true/);
  assert.match(notifications, /NOTIFICATION_HORIZON_MONTHS/);
  assert.match(notifications, /deterministicNotificationId/);
  assert.match(adapter, /LocalNotifications\.schedule/);
  assert.match(manifest, /POST_NOTIFICATIONS/);
  assert.doesNotMatch(manifest, /SCHEDULE_EXACT_ALARM/);
});
