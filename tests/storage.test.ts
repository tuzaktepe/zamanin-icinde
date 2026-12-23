import test from "node:test";
import assert from "node:assert/strict";
import { appendTimeEntryToGroup, timeCollection, birthdayCollection, isWritable, convertTimeEntryToGroup, flattenTimeRecords, isTimeGroup, loadBirthdays, loadTimeEntries, loadTimeRecords, migrateBirthdays, migrateTimeEntries, migrateTimeRecords, readDateRange, readTheme, sortTimeRecords, writeStoredValue } from "../app/storage.ts";

const fallback = [{ id: "fallback", title: "Örnek", date: "2026-07-19", time: "" }];

test("boş ve bozuk JSON varsayılanları korur; geçerli boş dizi silinen kayıtları geri getirmez", () => {
  assert.deepEqual(loadTimeEntries(null, fallback), fallback);
  assert.deepEqual(loadTimeEntries("{bozuk", fallback), fallback);
  assert.deepEqual(loadTimeEntries("null", fallback), fallback);
  assert.deepEqual(loadTimeEntries("[]", fallback), []);
});

test("yalnız eksik anahtar ve kayıpsız dizi yazılabilir, boş dizi örnekleri geri getirmez", () => {
  const times = timeCollection(fallback);
  for (const [raw, status] of [
    [null, "absent"], ["[]", "ready"], [JSON.stringify(fallback), "ready"],
    ['[{"id":"x"}]', "partial"], ["{bozuk", "corrupt"], ["null", "corrupt"],
    ['{"schemaVersion":5,"items":[]}', "unsupported"],
    [JSON.stringify([{ ...fallback[0], version: 5 }]), "unsupported"],
    [JSON.stringify([{ ...fallback[0], kind: "future" }]), "unsupported"],
    [JSON.stringify([{ ...fallback[0], extra: "field" }]), "partial"],
    [JSON.stringify([fallback[0], fallback[0]]), "partial"],
  ] as const) {
    const snapshot = times.read(raw);
    assert.equal(snapshot.status, status);
    assert.equal(isWritable(snapshot.status), status === "absent" || status === "ready");
    assert.ok(snapshot.raw === raw);
  }
  assert.deepEqual(times.read(null).items, fallback);
  assert.deepEqual(times.read("[]").items, []);
  assert.deepEqual(times.read("{").items, []);
});

test("tek bozuk kayıt diğer geçerli kayıtları engellemez ve eski hidden alanı kaldırılır", () => {
  const migrated = migrateTimeEntries([
    { id: "ok", title: "Korunan", date: "2026-07-19", hidden: true },
    { id: "bad", title: "Bozuk", date: "2026-02-30" },
    { title: "Kimliksiz", date: "2026-07-20", time: "25:00" },
  ]);
  assert.equal(migrated.length, 2);
  assert.deepEqual(migrated[0], { id: "ok", title: "Korunan", date: "2026-07-19", time: "" });
  assert.match(migrated[1].id, /^time-/);
  assert.equal(migrated[1].time, "");
});

test("yinelenen ve eksik kimlikler kararlı biçimde benzersizleştirilir; migrasyon idempotenttir", () => {
  const input = [{ id: "same", title: "A", date: "2026-01-01" }, { id: "same", title: "B", date: "2026-01-02" }];
  const once = migrateTimeEntries(input);
  assert.deepEqual(once.map((item) => item.id), ["same", "same-2"]);
  assert.deepEqual(migrateTimeEntries(once), once);
});

test("eski tekil zaman dizisi yeni kayıt modeline kayıpsız taşınır", () => {
  const legacy = [{ id: "flight", title: "Uçuş", date: "2026-08-12", time: "08:30", example: true }];
  const migrated = loadTimeRecords(JSON.stringify(legacy), []);
  assert.deepEqual(migrated, legacy);
  assert.deepEqual(flattenTimeRecords(migrated), legacy);
});

test("zaman grupları ve alt kayıtları doğrulanır, sıralı saklama tekrarında kararlı kalır", () => {
  const input = [{
    kind: "group", id: "trip", title: " Ukrayna Tatili ", createdAt: "2026-08-01T10:00:00+03:00", collapsed: true,
    items: [
      { id: "return", title: "Dönüş", date: "2026-08-20", time: "17:45" },
      { id: "festival", title: "Festival", date: "2026-08-14", time: "19:00" },
      { id: "invalid", title: "Bozuk", date: "2026-02-30", time: "10:00" },
    ],
  }];
  const migrated = migrateTimeRecords(input);
  assert.equal(migrated.length, 1);
  assert.ok(isTimeGroup(migrated[0]));
  assert.equal(migrated[0].title, "Ukrayna Tatili");
  assert.equal(migrated[0].collapsed, true);
  assert.deepEqual(migrated[0].items.map((item) => item.title), ["Festival", "Dönüş"]);
  assert.deepEqual(migrateTimeRecords(migrated), migrated);
  assert.equal(flattenTimeRecords(migrated).length, 2);
  const complete = { ...input[0], title: "Grup", items: input[0].items.slice(0, 2) };
  const reader = timeCollection([]);
  const snapshot = reader.read(JSON.stringify([complete]));
  assert.equal(snapshot.status, "ready");
  assert.ok(isTimeGroup(snapshot.items[0]));
  assert.equal(snapshot.items[0].createdAt, complete.createdAt);
  assert.deepEqual(reader.read(JSON.stringify(snapshot.items)).items, snapshot.items);
});

test("tekil zaman gruba atomik dönüştürülür; hedef, kimlik ve ayarlar korunur", () => {
  const source = [
    { id: "trip", title: "Ukrayna Tatili", date: "2026-08-12", time: "08:30", example: true },
    { id: "other", title: "Diğer kayıt", date: "2027-01-03", time: "12:15" },
  ];
  const converted = convertTimeEntryToGroup(source, "trip", "UKRAYNA TATİLİ", "group-trip", "2026-08-09T12:00:00.000Z");
  assert.equal(converted.length, 2);
  assert.ok(isTimeGroup(converted[0]));
  assert.deepEqual(converted[0].items, [source[0]]);
  assert.equal(converted[0].items[0].id, "trip");
  assert.equal(converted[0].items[0].date, "2026-08-12");
  assert.equal(converted[0].items[0].time, "08:30");
  assert.equal(converted[0].items[0].example, true);
  assert.equal(flattenTimeRecords(converted).filter((item) => item.id === "trip").length, 1);
  assert.deepEqual(converted[1], source[1]);
});

test("dönüşen gruba yeni alt zaman eklenir ve yeniden yüklemede grup korunur", () => {
  const source = [{ id: "departure", title: "Gidiş", date: "2026-08-12", time: "08:30" }];
  const converted = convertTimeEntryToGroup(source, "departure", "Ukrayna Tatili", "trip-group", "2026-08-09T12:00:00.000Z");
  const appended = appendTimeEntryToGroup(converted, "trip-group", { id: "return", title: "Dönüş", date: "2026-08-20", time: "17:45" });
  const reloaded = loadTimeRecords(JSON.stringify(appended), []);
  assert.ok(isTimeGroup(reloaded[0]));
  assert.deepEqual(reloaded[0].items.map((item) => item.id), ["departure", "return"]);
  assert.equal(flattenTimeRecords(reloaded).length, 2);
});

test("grup alt zamanları aynı günde saate göre sıralanır ve ekleme/düzenleme sonrası yeniden yerleşir", () => {
  const source = [{
    kind: "group" as const, id: "g", title: "Grup", createdAt: new Date(0).toISOString(), collapsed: false,
    items: [
      { id: "late", title: "Geç", date: "2026-08-10", time: "18:00" },
      { id: "early", title: "Erken", date: "2026-08-10", time: "08:00" },
    ],
  }];
  const appended = appendTimeEntryToGroup(source, "g", { id: "middle", title: "Orta", date: "2026-08-10", time: "12:00" });
  assert.ok(isTimeGroup(appended[0]));
  assert.deepEqual(appended[0].items.map((item) => item.id), ["early", "middle", "late"]);
  const edited = sortTimeRecords([{ ...appended[0], items: appended[0].items.map((item) => item.id === "late" ? { ...item, date: "2012-01-01", time: "" } : item) }]);
  assert.ok(isTimeGroup(edited[0]));
  assert.deepEqual(edited[0].items.map((item) => item.id), ["late", "early", "middle"]);
});

test("ana zaman kayıtları grup içindeki ilk tarih dahil eskiden yeniye sıralanır", () => {
  const sorted = sortTimeRecords([
    { id: "future", title: "Gelecek", date: "2028-01-01", time: "" },
    { kind: "group", id: "group", title: "Grup", createdAt: new Date(0).toISOString(), collapsed: false, items: [{ id: "past", title: "Geçmiş", date: "2013-06-01", time: "09:00" }] },
    { id: "now", title: "Bugün", date: "2026-08-10", time: "" },
  ]);
  assert.deepEqual(sorted.map((item) => item.id), ["group", "now", "future"]);
});

test("geçersiz dönüşüm eski tekil diziyi değiştirmez", () => {
  const source = [{ id: "kept", title: "Korunan", date: "2026-08-12", time: "08:30" }];
  assert.equal(convertTimeEntryToGroup(source, "missing", "Grup", "new-group", new Date().toISOString()), source);
  assert.equal(convertTimeEntryToGroup(source, "kept", "", "new-group", new Date().toISOString()), source);
  assert.deepEqual(source, [{ id: "kept", title: "Korunan", date: "2026-08-12", time: "08:30" }]);
});

test("doğum günü migrasyonu eksik alanları tamamlar ve geçersiz tarihi ayıklar", () => {
  const migrated = migrateBirthdays([{ day: 29, month: 2, year: 2000 }, { name: "Hatalı", day: 31, month: 4, year: 2000 }]);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].name, "İsimsiz kişi");
  assert.deepEqual(loadBirthdays("{bozuk", [{ id: "fallback", name: "Örnek", day: 1, month: 1 }]), [{ id: "fallback", name: "Örnek", day: 1, month: 1 }]);
});

test("doğum yılı boş kalabilir; mevcut ve gelecek yıllar kayıpta korunur", () => {
  const migrated = migrateBirthdays([
    { id: "blank", name: "Örnek D", day: 12, month: 7, year: "" },
    { id: "current", name: "Bugün", day: 19, month: 7, year: 2026 },
    { id: "future", name: "Örnek E", day: 18, month: 11, year: 2028 },
  ]);
  assert.deepEqual(migrated[0], { id: "blank", name: "Örnek D", day: 12, month: 7 });
  assert.equal(migrated[1].year, 2026);
  assert.equal(migrated[2].year, 2028);
});

test("doğum günü önizlemesinde eksilen satır, ad veya isteğe bağlı alan yazma izni vermez", () => {
  const birthdays = birthdayCollection([]);
  const valid = { name: "A", day: 29, month: 2 };
  assert.equal(birthdays.read(JSON.stringify([valid])).status, "ready");
  for (const invalid of [
    { name: "B", month: 2 }, { day: 1, month: 2 }, { ...valid, year: 99 },
    { ...valid, birthTime: "25:00" }, { ...valid, birthLatitude: 12 },
    { ...valid, source: "contacts" }, { ...valid, example: true },
  ]) {
    const raw = JSON.stringify([valid, invalid]);
    const snapshot = birthdays.read(raw);
    assert.equal(snapshot.status, "partial");
    assert.equal(snapshot.items[0].name, "A");
    assert.ok(snapshot.raw === raw);
  }
});

test("geçersiz düzenleme diğer mevcut doğru doğum günü kaydını bozmaz", () => {
  const migrated = migrateBirthdays([
    { id: "kept", name: "Korunan", day: 12, month: 7, year: 1995 },
    { id: "invalid-edit", name: "Bozuk düzenleme", day: 29, month: 2, year: 2027 },
  ]);
  assert.deepEqual(migrated, [{ id: "kept", name: "Korunan", day: 12, month: 7, year: 1995 }]);
});

test("tema, ortak filtre ve kapalı depolama güvenle işlenir", () => {
  assert.equal(readTheme("dark"), "dark");
  assert.equal(readTheme("sepya"), undefined);
  assert.equal(readDateRange("month"), "month");
  assert.equal(readDateRange("hidden"), undefined);
  assert.equal(writeStoredValue({ setItem() { throw new Error("kapalı"); } }, "a", "b"), false);
});
