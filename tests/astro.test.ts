import test from "node:test";
import assert from "node:assert/strict";
import {
  Body,
  MakeTime,
  MoonPhase,
  SearchGlobalSolarEclipse,
  SearchLunarEclipse,
  SearchMoonPhase,
} from "astronomy-engine";
import {
  ZODIAC_SIGNS,
  calculateMoonStatus,
  calculateSky,
  calculateActiveIngresses,
  calculateAstroEventFeed,
  calculateAstroSnapshot,
  calculateNextIngresses,
  findNextIngress,
  formatZodiacDegree,
  geocentricLongitude,
  getGeocentricTropicalPosition,
  latestCompletedRetro,
  getAstroEventState,
  getAstroEventTarget,
  needsAstroRefresh,
  normalizeDegrees,
  sortAstroEvents,
  visibleAstroEvents,
  wrappedDeltaDegrees,
  zodiacPosition,
  type AstroEvent,
} from "../app/astro.ts";

test("astro derece ve dakikaları merkezî olarak çift haneli biçimlenir", () => {
  assert.equal(formatZodiacDegree(0, 7), "00°07′");
  assert.equal(formatZodiacDegree(4, 3), "04°03′");
  assert.equal(formatZodiacDegree(14, 31), "14°31′");
  assert.equal(zodiacPosition(4 + 3 / 60).text, "Koç 04°03′");
});

const eventBase = { category: "moon", title: "Test olayı", position: "Koç 0°00′" } as const;

function instantEvent(id: string, date: Date): AstroEvent {
  return { ...eventBase, id, date };
}

function retroEvent(id: string, startAt: Date, endAt: Date): AstroEvent {
  return { id, category: "retro", title: "Merkür Retrosu", date: startAt, startAt, endAt, position: "Aslan 0°00′" };
}

test("0/360 derece normalizasyonu ve tüm burç sınırları doğrudur", () => {
  assert.equal(normalizeDegrees(360), 0);
  assert.equal(normalizeDegrees(-0.25), 359.75);
  for (let index = 0; index < ZODIAC_SIGNS.length; index++) {
    const start = zodiacPosition(index * 30);
    assert.equal(start.sign, ZODIAC_SIGNS[index]);
    assert.equal(start.degree, 0);
    assert.equal(start.minute, 0);
    const end = zodiacPosition(index * 30 + 29 + 59 / 60);
    assert.equal(end.sign, ZODIAC_SIGNS[index]);
    assert.equal(end.degree, 29);
    assert.equal(end.minute, 59);
  }
});

test("sarılmış boylam farkı 359/0 geçişinde direkt ve retroyu ayırır", () => {
  assert.ok(Math.abs(wrappedDeltaDegrees(0.2, 359.8) - 0.4) < 1e-10);
  assert.ok(Math.abs(wrappedDeltaDegrees(359.2, 0.2) + 1) < 1e-10);
});

test("sabit UTC anında on cisim apparent jeosentrik tropikal of-date referansıyla eşleşir", () => {
  const instant = new Date("2026-07-19T11:36:00.000Z");
  const expected = [
    [Body.Sun, "Yengeç", 26, 49, 116.8330446],
    [Body.Moon, "Terazi", 3, 37, 183.6315161],
    [Body.Mercury, "Yengeç", 17, 12, 107.2007207],
    [Body.Venus, "Başak", 10, 44, 160.7453237],
    [Body.Mars, "İkizler", 14, 31, 74.5181151],
    [Body.Jupiter, "Aslan", 4, 11, 124.1917902],
    [Body.Saturn, "Koç", 14, 42, 14.7040882],
    [Body.Uranus, "İkizler", 4, 33, 64.5503639],
    [Body.Neptune, "Koç", 4, 22, 4.3793692],
    [Body.Pluto, "Kova", 4, 28, 304.4678616],
  ] as const;

  for (const [body, sign, degree, minute, jplLongitude] of expected) {
    const position = getGeocentricTropicalPosition(body, instant);
    assert.equal(position.sign, sign);
    assert.equal(position.degree, degree);
    const jplDifferenceArcMinutes = Math.abs(wrappedDeltaDegrees(position.longitude, jplLongitude)) * 60;
    if (position.minute !== minute) {
      // Astronomy Engine/VSOP Plüton değeri JPL DE441'den yalnızca 0,118′ ayrılır,
      // fakat iki sonuç 4°28′ dakika sınırının farklı taraflarında kalır.
      assert.equal(body, Body.Pluto);
    }
    assert.ok(jplDifferenceArcMinutes < 0.25, `${body} JPL farkı 0,25′ altında olmalı`);
    assert.equal(position.coordinateFrame, "apparent-geocentric-true-ecliptic-of-date");
    assert.equal(position.calculatedAt.toISOString(), instant.toISOString());
  }
});

test("referans anda Merkür, Neptün ve Plüton retro; Satürn direkt görünür", () => {
  const instant = new Date("2026-07-19T11:36:00.000Z");
  assert.equal(getGeocentricTropicalPosition(Body.Mercury, instant).isRetrograde, true);
  assert.equal(getGeocentricTropicalPosition(Body.Neptune, instant).isRetrograde, true);
  assert.equal(getGeocentricTropicalPosition(Body.Pluto, instant).isRetrograde, true);
  assert.equal(getGeocentricTropicalPosition(Body.Saturn, instant).isRetrograde, false);
});

test("aynı UTC anı farklı saat dilimi gösterimlerinden bağımsız aynı boylamı üretir", () => {
  const instants = [
    new Date("2026-07-19T11:36:00.000Z"),
    new Date("2026-07-19T14:36:00.000+03:00"),
    new Date("2026-07-19T07:36:00.000-04:00"),
  ];
  const reference = geocentricLongitude(Body.Mars, instants[0]);
  instants.slice(1).forEach((instant) => assert.ok(Math.abs(geocentricLongitude(Body.Mars, instant) - reference) < 1e-10));
});

test("Ay Durumu ile Gökyüzü Şimdi aynı merkezî Ay konumunu kullanır", () => {
  const instant = new Date("2026-07-19T11:36:00.000Z");
  const skyMoon = calculateSky(instant).find((item) => item.bodyId === Body.Moon);
  const status = calculateMoonStatus(instant);
  assert.ok(skyMoon);
  assert.equal(status.position.longitude, skyMoon.longitude);
  assert.equal(status.position.text, skyMoon.text);
});

test("Astronomy Engine kesin Yeni Ay ve Dolunay açılarını bulur", () => {
  const start = new Date("2026-07-01T00:00:00Z");
  const newMoon = SearchMoonPhase(0, start, 40);
  const fullMoon = SearchMoonPhase(180, start, 40);
  assert.ok(newMoon);
  assert.ok(fullMoon);
  assert.ok(Math.abs(wrappedDeltaDegrees(MoonPhase(newMoon.date), 0)) < 0.001);
  assert.ok(Math.abs(wrappedDeltaDegrees(MoonPhase(fullMoon.date), 180)) < 0.001);
});

test("Güneş ve Ay tutulmaları ayrı gerçek olay türleri olarak aranır", () => {
  const start = new Date("2026-01-01T00:00:00Z");
  const solar = SearchGlobalSolarEclipse(MakeTime(start));
  const lunar = SearchLunarEclipse(start);
  assert.ok(["partial", "annular", "total"].includes(solar.kind));
  assert.ok(["penumbral", "partial", "total"].includes(lunar.kind));
  assert.notEqual(solar.peak.date.toISOString(), lunar.peak.date.toISOString());
});

test("UTC anı Europe/Istanbul saatinde doğru gösterilir", () => {
  const formatter = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  assert.equal(formatter.format(new Date("2026-01-15T00:00:00Z")), "03:00");
  assert.equal(formatter.format(new Date("2026-07-15T00:00:00Z")), "03:00");
});

test("olaylar kronolojik sıralanır ve tarih değişiminde yenileme gerekir", () => {
  const base = { category: "moon", title: "test", position: "Koç 0°00′" } as const;
  const events: AstroEvent[] = [
    { ...base, id: "later", date: new Date("2026-08-02T00:00:00Z") },
    { ...base, id: "earlier", date: new Date("2026-07-20T00:00:00Z") },
  ];
  assert.deepEqual(sortAstroEvents(events).map((event) => event.id), ["earlier", "later"]);
  assert.equal(needsAstroRefresh(new Date("2026-07-19T20:59:59Z"), new Date("2026-07-19T21:00:00Z")), true);
  assert.equal(needsAstroRefresh(new Date("2026-07-19T12:00:00Z"), new Date("2026-07-19T12:00:30Z")), false);
});

test("tek anlık olay tam anda görünür, zaman geçince tamamlanır ve listeden kalkar", () => {
  const eventAt = new Date("2026-07-19T12:00:00Z");
  const event = instantEvent("instant", eventAt);
  assert.equal(getAstroEventState(event, new Date(eventAt.getTime() - 1000)), "upcoming");
  assert.equal(getAstroEventState(event, eventAt), "upcoming");
  assert.equal(getAstroEventTarget(event, eventAt)?.getTime(), eventAt.getTime());
  assert.equal(getAstroEventState(event, new Date(eventAt.getTime() + 1000)), "completed");
  assert.equal(getAstroEventTarget(event, new Date(eventAt.getTime() + 1000)), null);
  assert.equal(visibleAstroEvents([event], new Date(eventAt.getTime() - 1000)).length, 1);
  assert.equal(visibleAstroEvents([event], new Date(eventAt.getTime() + 1000)).length, 0);
});

test("retro başlangıcında hedef bitişe geçer, bitiş anında tamamlanıp listeden kalkar", () => {
  const startAt = new Date("2026-07-19T12:00:00Z");
  const endAt = new Date("2026-07-26T12:00:00Z");
  const event = retroEvent("retro", startAt, endAt);
  const beforeStart = new Date(startAt.getTime() - 1000);
  assert.equal(getAstroEventState(event, beforeStart), "upcoming");
  assert.equal(getAstroEventTarget(event, beforeStart)?.getTime(), startAt.getTime());
  assert.equal(getAstroEventState(event, startAt), "active");
  assert.equal(getAstroEventTarget(event, startAt)?.getTime(), endAt.getTime());
  assert.equal(getAstroEventState(event, new Date(endAt.getTime() - 1000)), "active");
  assert.equal(getAstroEventState(event, endAt), "completed");
  assert.equal(getAstroEventState(event, new Date(endAt.getTime() + 1000)), "completed");
  assert.equal(visibleAstroEvents([event], endAt).length, 0);
});

test("aktif retro ±1 ay dışında başlamış olsa da görünür; tamamlanan olay Tümü filtresinde dönmez", () => {
  const now = new Date("2026-07-19T12:00:00Z");
  const range = { start: new Date("2026-06-19T12:00:00Z"), end: new Date("2026-08-19T12:00:00Z") };
  const active = retroEvent("active", new Date("2026-05-01T00:00:00Z"), new Date("2026-09-01T00:00:00Z"));
  const completed = instantEvent("completed", new Date(now.getTime() - 1000));
  assert.deepEqual(visibleAstroEvents([active, completed], now, "all", range).map(({ event }) => event.id), ["active"]);
  assert.equal(visibleAstroEvents([completed], now, "all").length, 0);
});

test("gelecek ve aktif olaylar bir sonraki anlamlı hedefe göre sıralanır", () => {
  const now = new Date("2026-07-19T12:00:00Z");
  const active = retroEvent("active", new Date("2026-07-01T00:00:00Z"), new Date("2026-07-25T00:00:00Z"));
  const soon = instantEvent("soon", new Date("2026-07-20T00:00:00Z"));
  const upcomingRetro = retroEvent("upcoming-retro", new Date("2026-07-22T00:00:00Z"), new Date("2026-08-15T00:00:00Z"));
  assert.deepEqual(visibleAstroEvents([active, upcomingRetro, soon], now).map(({ event }) => event.id), ["soon", "upcoming-retro", "active"]);
});

test("hesaplanan retrolar bağımsız istasyonlar yerine başlangıç ve bitiş aralığı taşır", () => {
  const snapshot = calculateAstroSnapshot(
    new Date("2026-07-19T00:00:00Z"),
    new Date("2026-08-31T23:59:59Z"),
    new Date("2026-06-01T00:00:00Z"),
  );
  const retros = snapshot.events.filter((event) => event.category === "retro" && event.kind !== "completed-retro");
  assert.ok(retros.length > 0);
  retros.forEach((event) => {
    assert.ok(event.startAt instanceof Date);
    assert.ok(event.endAt instanceof Date);
    assert.ok(event.endAt > event.startAt);
    assert.match(event.title, /Retrosu$/);
  });
});

test("direkt gezegenin sonraki burç geçişi gerçek sınır aramasıyla bulunur", () => {
  const ingress = findNextIngress(Body.Sun, "Güneş", new Date("2026-07-19T00:00:00Z"));
  assert.ok(ingress);
  assert.equal(ingress.position.sign, "Aslan");
  assert.equal(ingress.position.degree, 0);
  assert.equal(ingress.retrograde, false);
  assert.match(ingress.date.toISOString(), /^2026-07-22T19:1/);
});

test("retro gezegen önceki burca 29°59′ sınırından geri dönebilir", () => {
  const ingress = findNextIngress(Body.Mercury, "Merkür", new Date("2025-03-28T00:00:00Z"));
  assert.ok(ingress);
  assert.equal(ingress.position.sign, "Balık");
  assert.equal(ingress.position.degree, 29);
  assert.equal(ingress.retrograde, true);
  // Previous one-minute bracket rounded into 02:17; retain that reference tolerance
  // and require the refined instant itself to straddle the actual sign boundary.
  assert.ok(Math.abs(+ingress.date - Date.parse("2025-03-30T02:17:00Z")) < 60000);
  assert.equal(zodiacPosition(geocentricLongitude(Body.Mercury, new Date(+ingress.date - 1100))).sign, "Koç");
  assert.equal(zodiacPosition(geocentricLongitude(Body.Mercury, ingress.date)).sign, "Balık");
});

test("akordeon hesabı Gökyüzü Şimdi listesindeki on cismin tümünü kapsar", () => {
  const ingresses = calculateNextIngresses(new Date("2026-07-19T00:00:00Z"));
  assert.equal(ingresses.length, 10);
  assert.deepEqual(ingresses.map((item) => item.body), ["Güneş", "Ay", "Merkür", "Venüs", "Mars", "Jüpiter", "Satürn", "Uranüs", "Neptün", "Plüton"]);
});

test("on cismin aktif burç durumu ve bir sonraki gerçek ingress'i birlikte üretilir", () => {
  const now = new Date("2026-07-19T11:36:00.000Z");
  const nextIngresses = calculateNextIngresses(now);
  const activeIngresses = calculateActiveIngresses(now, nextIngresses);
  assert.equal(activeIngresses.length, 10);
  assert.equal(new Set(activeIngresses.map((item) => item.bodyId)).size, 10);
  activeIngresses.forEach((item) => {
    assert.ok(item.enteredAt <= now);
    assert.ok(item.exitsAt > now);
    assert.equal(item.status, "active");
  });
  const sun = activeIngresses.find((item) => item.bodyId === Body.Sun);
  assert.ok(sun);
  assert.equal(sun.currentSign, "Yengeç");
  assert.equal(sun.nextSign, "Aslan");
});

test("olay akışı aktif Güneş kartını, gelecek Güneş ingress'ini ve tek son retroyu korur", () => {
  const now = new Date("2026-07-19T11:36:00.000Z");
  const feed = calculateAstroEventFeed(now, new Date("2026-01-01T00:00:00Z"), new Date("2026-12-31T23:59:59Z"));
  const activeSun = feed.find((event) => event.bodyId === Body.Sun && event.kind === "active-ingress");
  const nextSun = feed.find((event) => event.bodyId === Body.Sun && event.kind === "future-ingress");
  const completedRetros = feed.filter((event) => event.kind === "completed-retro");
  assert.ok(activeSun);
  assert.equal(activeSun.title, "Güneş Yengeç Burcunda");
  assert.ok(activeSun.startAt && activeSun.startAt <= now);
  assert.ok(activeSun.endAt && activeSun.endAt > now);
  assert.ok(nextSun);
  assert.equal(nextSun.title, "Güneş Aslan Burcuna Geçiyor");
  assert.equal(completedRetros.length, 1);
  assert.match(completedRetros[0].title, /Retrosu Sona Erdi$/);
  assert.equal(latestCompletedRetro(now)?.id, completedRetros[0].id);
});

test("aktif burç kartı ±1 ay filtresinde kalır ve sayacı giriş anından geçmişe çalışır", () => {
  const now = new Date("2026-07-19T11:36:00.000Z");
  const feed = calculateAstroEventFeed(now, new Date("2026-01-01T00:00:00Z"), new Date("2026-12-31T23:59:59Z"));
  const range = { start: new Date("2026-06-19T11:36:00Z"), end: new Date("2026-08-19T11:36:00Z") };
  const visible = visibleAstroEvents(feed, now, "ingress", range);
  const activeSun = visible.find(({ event }) => event.bodyId === Body.Sun && event.kind === "active-ingress");
  assert.ok(activeSun);
  assert.equal(activeSun.state, "active");
  assert.ok(activeSun.event.startAt && activeSun.event.startAt < now);
  assert.equal(visible.filter(({ event }) => event.bodyId === Body.Sun && event.kind === "active-ingress").length, 1);
  assert.equal(visible.filter(({ event }) => event.bodyId === Body.Sun && event.kind === "future-ingress").length, 1);
});

test.skip("HTML ve Kotlin/JVM sonuçları aynı doğrulama anında eşleşir", () => {
  // Kotlin/APK katmanı kullanıcı onayı verilmeden oluşturulmayacak.
});
