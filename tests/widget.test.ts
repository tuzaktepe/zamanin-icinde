import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("widget typography grows both sizes and reserves height for the three astro lines", () => {
  const read = (path: string) => readFileSync(new URL(`../android/app/src/main/res/${path}`, import.meta.url), "utf8");
  const medium = read("layout/widget_today_medium.xml");
  const small = read("layout/widget_today_small.xml");
  assert.match(medium, /widget_birthday_line[^\n]*maxLines="2"/);
  assert.doesNotMatch(medium, /layout_height="0dp"/);
  assert.match(small, /widget_nearest_title[^\n]*maxLines="2"/);
  assert.match(read("xml/today_widget_medium_info.xml"), /minHeight="180dp"/);
  for (const layout of [small, medium]) assert.match(layout, /includeFontPadding="false"/);
});
import { calculateAstroSnapshot } from "../app/astro.ts";
import { buildDailySnapshot } from "../app/daily-snapshot.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";
import { createWidgetSnapshot, widgetSnapshotSignature, WIDGET_MIN_REFRESH_MS } from "../app/widget-snapshot.ts";
import { currentAscendant } from "../app/sky/observer-location.ts";

import { loadSwiss } from "./swiss-fixture.ts";

const root = new URL("../", import.meta.url);
const now = new Date("2026-08-10T09:00:00.000Z");
const astro = calculateAstroSnapshot(now, new Date("2027-12-31T23:59:59.000Z"), new Date("2026-01-01T00:00:00.000Z"));
const daily = buildDailySnapshot({
  now,
  astro,
  planetary: calculatePlanetarySnapshot(now),
  timeRecords: [{ id: "trip", title: "Ukrayna Tatili", date: "2026-08-22", time: "" }],
  birthdays: [{ id: "ayse", name: "Örnek D", day: 10, month: 8 }],
});

test("widget yalnız görünür DailySnapshot özetini map eder", () => {
  const widget = createWidgetSnapshot(daily);
  assert.equal(widget.version, 4);
  assert.equal(widget.hasTime, true);
  assert.equal(widget.nearestTitle, "Ukrayna Tatili");
  assert.equal(widget.nearestDays, "12 gün");
  assert.equal(widget.birthdaySummary, "Bugün 1");
  assert.equal(widget.moonIllumination, Math.round(daily.moon.illumination));
  assert.deepEqual(widget.currentSky.map((body) => body.id), ["sun", "ascendant", "moon"]);
  assert.equal("timeRecords" in widget, false);
  assert.equal("birthdays" in widget, false);
});

test("widget Güneş, gerçek konum kaynaklı Yükselen ve Ay özetini üretir", async (t) => {
  await loadSwiss(t);
  const snapshot = daily;
  const location = { name: "İstanbul", displayName: "İstanbul, Türkiye", latitude: 41.00, longitude: 29.00, timezone: "Europe/Istanbul" };
  const widget = createWidgetSnapshot(snapshot, await currentAscendant(snapshot.calculatedAt, location));
  assert.deepEqual(widget.currentSky.map((item) => item.id), ["sun", "ascendant", "moon"]);
  const expected = await currentAscendant(snapshot.calculatedAt, location);
  assert.equal(widget.currentSky[1].sign, expected.sign);
  assert.equal(widget.currentSky[1].degree, expected.degree);
  assert.equal(widget.currentSky[1].available, true);
  const missing = createWidgetSnapshot(snapshot);
  assert.equal(missing.currentSky[1].available, false);
  assert.equal(missing.currentSky[1].sign, "—");
});

test("current Ascendant matches the synthetic J2000 Swiss Placidus regression vector", async (t) => {
  await loadSwiss(t);
  const ascendant = await currentAscendant(new Date("2000-01-01T12:00:00.000Z"), { latitude: 0, longitude: 0 });
  assert.ok(Math.abs(ascendant.longitude - 11.373899605) < 0.001);
  assert.equal(ascendant.sign, "Koç");
  assert.equal(ascendant.degree, 11);
  assert.equal(ascendant.minute, 22);
});

test("timestamp değişimi tek başına görünür widget güncellemesi sayılmaz", () => {
  const widget = createWidgetSnapshot(daily);
  assert.equal(widgetSnapshotSignature(widget), widgetSnapshotSignature({ ...widget, updatedAt: "2030-01-01T00:00:00.000Z" }));
  assert.equal(WIDGET_MIN_REFRESH_MS, 21_600_000);
});

test("iki widget receiver'ı, ölçülü periyot ve uygulama açma tıklaması tanımlıdır", () => {
  const manifest = readFileSync(new URL("android/app/src/main/AndroidManifest.xml", root), "utf8");
  const smallInfo = readFileSync(new URL("android/app/src/main/res/xml/today_widget_small_info.xml", root), "utf8");
  const mediumInfo = readFileSync(new URL("android/app/src/main/res/xml/today_widget_medium_info.xml", root), "utf8");
  const renderer = readFileSync(new URL("android/app/src/main/java/com/tuzaktepe/zamaninicinde/TodayWidgetRenderer.java", root), "utf8");
  const plugin = readFileSync(new URL("android/app/src/main/java/com/tuzaktepe/zamaninicinde/TodayWidgetPlugin.java", root), "utf8");
  const activity = readFileSync(new URL("android/app/src/main/java/com/tuzaktepe/zamaninicinde/MainActivity.java", root), "utf8");
  const nativeBridge = readFileSync(new URL("app/native-today-widget.ts", root), "utf8");
  const page = readFileSync(new URL("app/page.tsx", root), "utf8");
  const widgetDimens = readFileSync(new URL("android/app/src/main/res/values/widget_dimens.xml", root), "utf8");
  const widgetColors = readFileSync(new URL("android/app/src/main/res/values/widget_colors.xml", root), "utf8");
  assert.match(manifest, /TodayWidgetSmallProvider/);
  assert.match(manifest, /TodayWidgetMediumProvider/);
  assert.match(smallInfo, /targetCellWidth="2"[\s\S]*targetCellHeight="2"/);
  assert.match(mediumInfo, /targetCellWidth="4"[\s\S]*targetCellHeight="2"/);
  assert.match(smallInfo, /updatePeriodMillis="21600000"/);
  assert.match(mediumInfo, /updatePeriodMillis="21600000"/);
  assert.match(renderer, /new Intent\(context, MainActivity\.class\)/);
  assert.match(renderer, /FLAG_IMMUTABLE/);
  assert.doesNotMatch(renderer, /Dokun ve ekle/);
  assert.doesNotMatch(renderer, /widget_observation_line|observationLabel/);
  assert.match(renderer, /widget_current_sky/);
  assert.match(renderer, /OPEN_CURRENT_SKY_ACTION/);
  assert.match(renderer, /skyLine\(data, 0, true\)/);
  assert.match(renderer, /skyLine\(data, 2, false\)/);
  assert.match(manifest, /launchMode="singleTask"/);
  assert.match(activity, /protected void onNewIntent\(Intent intent\)/);
  assert.match(activity, /setIntent\(intent\);[\s\S]*super\.onNewIntent\(intent\)/);
  assert.match(plugin, /OPEN_TODAY_ACTION/);
  assert.match(plugin, /OPEN_CURRENT_SKY_ACTION/);
  assert.match(plugin, /public void load\(\)/);
  assert.match(plugin, /handleOnNewIntent\(Intent intent\)/);
  assert.match(plugin, /notifyListeners\("openToday"/);
  assert.match(plugin, /notifyListeners\("openCurrentSky"/);
  assert.match(plugin, /consumeOpenAction/);
  assert.match(plugin, /private String pendingOpenAction/);
  assert.doesNotMatch(plugin, /pendingOpenToday|pendingOpenCurrentSky/);
  assert.match(nativeBridge, /addListener\("openToday", handlers\.onToday\)/);
  assert.match(nativeBridge, /addListener\("openCurrentSky", handlers\.onCurrentSky\)/);
  assert.match(nativeBridge, /consumeOpenAction\(\)/);
  assert.match(page, /listenForTodayWidgetOpen[\s\S]*onToday:[\s\S]*setActiveTab\("today"\)/);
  assert.match(page, /onCurrentSky:[\s\S]*setActiveTab\("astro"\)/);
  const smallLayout = readFileSync(new URL("android/app/src/main/res/layout/widget_today_small.xml", root), "utf8");
  assert.match(smallLayout, /textSize="@dimen\/widget_small_primary_text"/);
  assert.match(smallLayout, /textColor="@color\/widget_planet_sun"/);
  assert.match(widgetDimens, /name="widget_small_primary_text">26sp/);
  assert.match(widgetDimens, /name="widget_small_title_text">17sp/);
  assert.match(widgetDimens, /name="widget_small_sky_secondary_text">16sp/);
  const mediumLayout = readFileSync(new URL("android/app/src/main/res/layout/widget_today_medium.xml", root), "utf8");
  assert.match(mediumLayout, /widget_current_sky/);
  for (const layout of [smallLayout, mediumLayout]) {
    assert.match(layout, /widget_current_sky[^\n]*orientation="vertical"/);
    assert.match(layout, /widget_sky_sun[\s\S]*widget_sky_ascendant[\s\S]*widget_sky_moon/);
  }
  const refresh = readFileSync(new URL("android/app/src/main/java/com/tuzaktepe/zamaninicinde/TodayWidgetRefresh.java", root), "utf8");
  for (const action of ["BOOT_COMPLETED", "TIME_SET", "TIMEZONE_CHANGED", "MY_PACKAGE_REPLACED"]) assert.ok(manifest.includes(action));
  assert.match(refresh, /setWindow\(AlarmManager.RTC,/);
  assert.doesNotMatch(manifest, /SCHEDULE_EXACT_ALARM|USE_EXACT_ALARM|FOREGROUND_SERVICE/);
  assert.doesNotMatch(mediumLayout, /widget_sky_mercury/);
  assert.match(mediumLayout, /textSize="@dimen\/widget_medium_primary_text"/);
  assert.match(mediumLayout, /textColor="@color\/widget_accent_birthday"/);
  assert.match(widgetDimens, /name="widget_medium_primary_text">19sp/);
  assert.match(widgetDimens, /name="widget_medium_sky_text">18sp/);
  assert.match(widgetColors, /name="widget_text_primary">#F5F7FC/);
  assert.match(widgetColors, /name="widget_planet_ascendant">#C5AAE8/);
});
