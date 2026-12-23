import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateAstroSnapshot } from "../app/astro.ts";
import { buildDailySnapshot } from "../app/daily-snapshot.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";
import { SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH, shareSummary } from "../app/share-card-renderer.ts";
import { DEFAULT_SHARE_PREFERENCES } from "../app/share-preferences.ts";

const root = new URL("../", import.meta.url);
const now = new Date("2026-08-10T20:30:00.000Z");

test("paylaşım kompozisyonu sabit 1080×1920 boyutundadır", () => {
  assert.equal(SHARE_CARD_WIDTH, 1080);
  assert.equal(SHARE_CARD_HEIGHT, 1920);
});

test("kapatılan olay türleri paylaşım özetinden çıkar ve sonuç dördü aşmaz", () => {
  const astro = calculateAstroSnapshot(now, new Date("2027-12-31T23:59:59.000Z"), new Date("2026-01-01T00:00:00.000Z"));
  const daily = buildDailySnapshot({ now, astro, planetary: calculatePlanetarySnapshot(now), timeRecords: [], birthdays: [] });
  const snapshot = { ...daily, astro: { ...daily.astro, highlights: [
    { kind: "eclipse" as const, title: "Ay Tutulması", detail: "5 gün sonra", date: new Date(), days: 5, priority: 900 },
    { kind: "moon" as const, title: "Dolunay", detail: "2 gün sonra", date: new Date(), days: 2, priority: 700 },
    { kind: "retro" as const, title: "Merkür direkt", detail: "Bugün", date: new Date(), days: 0, priority: 600 },
    { kind: "ingress" as const, title: "Venüs geçişi", detail: "6 gün sonra", date: new Date(), days: 6, priority: 400 },
  ] } };
  const preferences = { ...DEFAULT_SHARE_PREFERENCES, toggles: { ...DEFAULT_SHARE_PREFERENCES.toggles, moonPhase: false, eclipses: false, retrogrades: false } };
  const items = shareSummary(snapshot, preferences);
  assert.deepEqual(items.map((item) => item.title), ["Dolunay", "Venüs geçişi"]);
  assert.ok(items.length <= 4);
  const eclipseFirst = shareSummary(snapshot, DEFAULT_SHARE_PREFERENCES);
  assert.equal(eclipseFirst[0].title, "Ay Tutulması");
});

test("Android paylaşımı cache dosyası, FileProvider ve native chooser kullanır", () => {
  const java = readFileSync(new URL("android/app/src/main/java/com/tuzaktepe/zamaninicinde/SkySharePlugin.java", root), "utf8");
  const paths = readFileSync(new URL("android/app/src/main/res/xml/file_paths.xml", root), "utf8");
  assert.match(java, /getCacheDir\(\), "shared-sky"/);
  assert.match(java, /MAX_FILE_AGE_MS/);
  assert.match(java, /FileProvider\.getUriForFile/);
  assert.match(java, /Intent\.ACTION_SEND/);
  assert.match(java, /Intent\.createChooser/);
  assert.match(java, /FLAG_GRANT_READ_URI_PERMISSION/);
  assert.match(java, /MediaStore\.Images\.Media\.EXTERNAL_CONTENT_URI/);
  assert.match(java, /RELATIVE_PATH/);
  assert.doesNotMatch(java, /WRITE_EXTERNAL_STORAGE/);
  assert.match(paths, /<cache-path[^>]+path="shared-sky\/"/);
  assert.doesNotMatch(paths, /<external-path|path="\."/);
});

test("paylaşım UI tek sütun ve ortak PNG pipeline ile kaydet/paylaş aksiyonları sunar", () => {
  const sheet = readFileSync(new URL("app/ShareSkySheet.tsx", root), "utf8");
  const renderer = readFileSync(new URL("app/share-card-renderer.ts", root), "utf8");
  assert.match(sheet, /function createPng\(\)/);
  assert.match(sheet, /saveSkyPng\(canvas\)/);
  assert.match(sheet, /shareSkyPng\(canvas\)/);
  assert.match(sheet, /Galeriye Kaydet/);
  assert.match(renderer, /ctx\.moveTo\(0, 0\)/);
  assert.doesNotMatch(renderer, /Google Play'de/);
  assert.match(renderer, /const label = "Google Play"/);
  assert.match(renderer, /drawGooglePlayIcon\(/);
  assert.doesNotMatch(renderer, /real-sky|belowHorizonPlanets/);
  assert.match(sheet, /renderShareCard\(previewRef\.current,/);
  assert.match(sheet, /renderShareCard\(canvas,/);
});
