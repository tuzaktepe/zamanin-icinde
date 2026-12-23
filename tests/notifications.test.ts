import test from "node:test";
import assert from "node:assert/strict";
import { buildNotificationPlan, deterministicNotificationId } from "../app/notifications.ts";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "../app/preferences.ts";
import type { NotificationCategory, NotificationPreferences } from "../app/preferences.ts";
import type { AstroEvent } from "../app/astro.ts";

function preferences(category?: NotificationCategory): NotificationPreferences {
  const result = structuredClone(DEFAULT_NOTIFICATION_PREFERENCES);
  result.master = Boolean(category);
  Object.keys(result.categories).forEach((key) => { result.categories[key as NotificationCategory] = key === category; });
  return result;
}

test("varsayılan ayarlar plan ve açılış izni üretmez", () => {
  const result = buildNotificationPlan({ now: new Date(2026, 6, 19, 12), preferences: structuredClone(DEFAULT_NOTIFICATION_PREFERENCES), birthdays: [], times: [], holidays: [] });
  assert.deepEqual(result, []);
});

test("doğum günü için olay günü, bir gün ve bir hafta önce takvim planları oluşturulur", () => {
  const prefs = preferences("birthdays");
  prefs.offsets.birthdays = ["event", "day", "week"];
  prefs.hours.birthdays = "09:00";
  const result = buildNotificationPlan({ now: new Date(2026, 6, 19, 12), preferences: prefs, birthdays: [{ id: "ayse", name: "Örnek D", day: 1, month: 8 }], times: [], holidays: [] });
  assert.deepEqual(result.map((item) => [item.at.getFullYear(), item.at.getMonth() + 1, item.at.getDate(), item.at.getHours()]), [[2026,7,25,9],[2026,7,31,9],[2026,8,1,9]]);
  assert.match(result[0].body, /1 hafta/);
  assert.equal(new Set(result.map((item) => item.id)).size, result.length);
});

test("zaman kaydı gerçek saatini, saatsiz kayıt varsayılan saati kullanır ve silinince planı kalmaz", () => {
  const prefs = preferences("times");
  prefs.offsets.times = ["event", "day"];
  prefs.hours.times = "08:30";
  const input = { now: new Date(2026, 6, 19, 12), preferences: prefs, birthdays: [], holidays: [] };
  const result = buildNotificationPlan({ ...input, times: [{ id: "clock", title: "Saatli", date: "2026-07-25", time: "16:45" }, { id: "plain", title: "Saatsiz", date: "2026-07-26", time: "" }] });
  assert.ok(result.some((item) => item.at.getHours() === 16 && item.at.getMinutes() === 45));
  assert.ok(result.some((item) => item.at.getHours() === 8 && item.at.getMinutes() === 30));
  assert.deepEqual(buildNotificationPlan({ ...input, times: [] }), []);
});

test("aynı tatil ve aynı offset ikinci kez planlanmaz", () => {
  const prefs = preferences("holidays");
  prefs.offsets.holidays = ["event"];
  const holiday = { key: "aug30", name: "Zafer Bayramı", start: "2026-08-30", kind: "Tam gün" as const };
  const result = buildNotificationPlan({ now: new Date(2026, 6, 19), preferences: prefs, birthdays: [], times: [], holidays: [holiday, holiday] });
  assert.equal(result.length, 1);
});

test("astro kategorileri gerçek olay verisini kullanır ve 12 aylık ufku aşmaz", () => {
  const prefs = preferences("newMoon");
  const events: AstroEvent[] = [
    { id: "near", category: "moon", title: "Yeni Ay", date: new Date(2026, 7, 12, 20, 37), position: "Aslan 20°01′", kind: "instant" },
    { id: "far", category: "moon", title: "Yeni Ay", date: new Date(2028, 7, 12), position: "Aslan 20°01′", kind: "instant" },
  ];
  const result = buildNotificationPlan({ now: new Date(2026, 6, 19), preferences: prefs, birthdays: [], times: [], holidays: [], astroEvents: events });
  assert.equal(result.length, 1);
  assert.match(result[0].body, /Aslan 20°01′/);
});

test("deterministik kimlik mantıksal anahtar için kararlıdır", () => {
  assert.equal(deterministicNotificationId("birthday:a:2026-07-20:event"), deterministicNotificationId("birthday:a:2026-07-20:event"));
  assert.notEqual(deterministicNotificationId("birthday:a:2026-07-20:event"), deterministicNotificationId("birthday:a:2026-07-20:day"));
});
