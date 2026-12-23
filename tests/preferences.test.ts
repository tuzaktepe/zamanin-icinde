import test from "node:test";
import assert from "node:assert/strict";
import { APP_PREFERENCES_KEY, DEFAULT_APP_PREFERENCES, readAppPreferences } from "../app/preferences.ts";

test("bildirimler varsayılan olarak etkisizdir ve yeni ayar anahtarı sürümlüdür", () => {
  assert.equal(APP_PREFERENCES_KEY, "zi-preferences-v2");
  assert.equal(DEFAULT_APP_PREFERENCES.notifications.master, false);
  assert.ok(Object.values(DEFAULT_APP_PREFERENCES.notifications.categories).every((enabled) => !enabled));
  assert.equal(DEFAULT_APP_PREFERENCES.version, 4);
  assert.equal(DEFAULT_APP_PREFERENCES.natal.visible.sun, true);
  assert.equal(DEFAULT_APP_PREFERENCES.natal.visible.chiron, false);
});

test("tek observer location modeli yalnız geçerli manuel geocoding sonucunu korur", () => {
  const result = readAppPreferences(JSON.stringify({ observerLocation: { name: "İstanbul", displayName: "İstanbul, Türkiye", latitude: 41.00, longitude: 29.00, timezone: "Europe/Istanbul" } }));
  assert.equal(result.observerLocation?.timezone, "Europe/Istanbul");
  assert.equal(readAppPreferences(JSON.stringify({ observerLocation: { name: "x", displayName: "x", latitude: 999, longitude: 0, timezone: "UTC" } })).observerLocation, undefined);
});

test("doğum tarihi, burç ve gelecek yıl tercihleri yeniden açılışta korunur", () => {
  const stored = JSON.stringify({ version: 2, birthdayDateRange: "month", birthdayZodiac: "Yengeç", showFutureYears: true, lastContactSyncAt: "2026-07-19T13:42:00.000Z", notifications: { master: true, categories: { birthdays: false }, offsets: { birthdays: ["week"] }, hours: { birthdays: "08:15" } } });
  const result = readAppPreferences(stored);
  assert.equal(result.birthdayDateRange, "month");
  assert.equal(result.birthdayZodiac, "Yengeç");
  assert.equal(result.showFutureYears, true);
  assert.equal(result.notifications.master, true);
  assert.equal(result.notifications.categories.birthdays, false);
  assert.deepEqual(result.notifications.offsets.birthdays, ["week"]);
  assert.equal(result.notifications.hours.birthdays, "08:15");
  assert.equal(result.lastContactSyncAt, "2026-07-19T13:42:00.000Z");
  assert.equal(result.natal.visible.saturn, true);
});

test("natal görünüm ayarları reload sonrasında korunur, unsupported seçimler kapanır", () => {
  const result = readAppPreferences(JSON.stringify({ version: 3, natal: { showAspects: false, visible: { saturn: false, ascendant: false, lilith: true, ceres: true } } }));
  assert.equal(result.natal.showAspects, false);
  assert.equal(result.natal.visible.saturn, false);
  assert.equal(result.natal.visible.ascendant, false);
  assert.equal(result.natal.visible.lilith, true);
  assert.equal(result.natal.visible.ceres, false);
});

test("geçersiz kalıcı filtreler güvenli biçimde Tümü değerine döner", () => {
  const result = readAppPreferences(JSON.stringify({ birthdayDateRange: "old", birthdayZodiac: "Ejderha", notifications: { hours: { holidays: "99:00" } } }));
  assert.equal(result.birthdayDateRange, "all");
  assert.equal(result.birthdayZodiac, "all");
  assert.equal(result.notifications.hours.holidays, "09:00");
});
