import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const today = readFileSync(new URL("../app/TodayScreen.tsx", import.meta.url), "utf8");

test("fresh launch Bugün sekmesiyle başlar ve Ayarlar yalnız üst dişlidir", () => {
  assert.match(page, /useState<AppTab>\("today"\)/);
  const navSource = page.match(/const NAV:[\s\S]*?= \[([\s\S]*?)\n\];/)?.[1] ?? "";
  assert.equal((navSource.match(/\{ id:/g) ?? []).length, 5);
  assert.ok(navSource.indexOf('id: "today"') < navSource.indexOf('id: "times"'));
  assert.ok(navSource.indexOf('id: "times"') < navSource.indexOf('id: "astro"'));
  assert.ok(navSource.indexOf('id: "astro"') < navSource.indexOf('id: "birthdays"'));
  assert.ok(navSource.indexOf('id: "birthdays"') < navSource.indexOf('id: "holidays"'));
  assert.doesNotMatch(navSource, /id: "settings"/);
  assert.match(page, /className="settings-gear"[\s\S]*setActiveTab\("settings"\)/);
});

test("Bugün kartları ilgili ana görünümlere bağlanır", () => {
  assert.match(today, /openUpcoming\(item\.category, item\.id\)/);
  assert.match(today, /category === "birthday"\) onOpen\("birthdays"\)/);
  assert.match(today, /category === "holiday"\) onOpen\("holidays"\)/);
  assert.match(today, /else onOpen\("astro"\)/);
  assert.match(today, /onClick=\{onOpenAstroEvents\}>Tüm olaylar/);
  assert.doesNotMatch(today, /onOpen\("observation"\)|BU GECE GÖZLEM/);
  assert.match(today, /ANLIK GÖKYÜZÜ/);
  assert.match(today, /snapshot\.currentSky\.bodies\.slice\(0, 5\)/);
  assert.match(today, /onClick=\{onOpenCurrentSky\}>Tümünü gör/);
  assert.doesNotMatch(page, /ObservationHub|observationOpenKey/);
});

test("Bugün ekranı yaklaşanlar için anlamlı boş durum sunar", () => {
  assert.match(today, /Bu filtrede yaklaşan etkinlik yok/);
});

test("En Yakın Zaman filtrelenmiş birleşik akıştan en fazla beş olayı kompakt gösterir", () => {
  assert.match(today, /UPCOMING_PREVIEW_LIMIT = 5/);
  assert.match(today, /upcomingFilter === "all" \|\| item\.category === upcomingFilter/);
  assert.match(today, /\.slice\(0, UPCOMING_PREVIEW_LIMIT\)/);
  assert.match(today, /value: "all", label: "Tümü"/);
  assert.match(today, /value: "personal", label: "Zamanlar"/);
  assert.match(today, /value: "birthday", label: "Doğum Günleri"/);
  assert.match(today, /value: "astro", label: "Astro"/);
  assert.match(today, /EN YAKIN ZAMAN/);
  assert.match(today, /data-category=\{item\.category\}/);
  assert.match(page, /<h3 dir="auto">\{item\.name\}/);
  assert.match(today, /data-body=\{body\.id\}/);
  assert.doesNotMatch(today, /today-card-birthday|today-birthday-preview|today-card-summary/);
  assert.doesNotMatch(today, /className=\{index === 0 \? "primary"/);
  assert.doesNotMatch(today, /TEK AKIŞ|Yaklaşan Etkinlikler/);
});

test("Today Astro olay listesi niyeti tek kullanımlık, alt menü Astro ise normal açılıştır", () => {
  assert.match(page, /astroEventsScrollIntentRef\.current = true/);
  assert.match(page, /eventsAnchorRef\.current\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
  assert.match(page, /queueMicrotask\(onEventsScrollHandled\)/);
  assert.match(page, /astroEventsScrollIntentRef\.current = false/);
  assert.match(page, /if \(tab === "astro"\) \{ astroEventsScrollIntentRef\.current = false; currentSkyScrollIntentRef\.current = false; \}/);
  assert.match(page, /className="astro-events-anchor" ref=\{eventsAnchorRef\}/);
  assert.doesNotMatch(page, /setTimeout[\s\S]{0,180}eventsAnchorRef/);
});

test("Today Anlık Gökyüzü niyeti Astro current-sky bölümüne tek kullanımlık scroll uygular", () => {
  assert.match(page, /currentSkyScrollIntentRef\.current = true/);
  assert.match(page, /setCurrentSkyScrollKey\(\(value\) => value \+ 1\)/);
  assert.match(page, /currentSkyAnchorRef\.current\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
  assert.match(page, /className="astro-panel current-sky-anchor" ref=\{currentSkyAnchorRef\}/);
});

test("Bugün ve Astro aynı ortak snapshot akışını tüketir", () => {
  assert.match(page, /sharedAstroSnapshot[\s\S]*buildDailySnapshot/);
  assert.match(page, /snapshot=\{sharedAstroSnapshot\}/);
  assert.match(page, /snapshot=\{dailySnapshot\}/);
  assert.match(page, /currentSky=\{currentSkyCalculation\.snapshot\}/);
});
