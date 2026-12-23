import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { timeCollection } from "../app/storage.ts";

test("zaman grubu oluşturma ve güvenli CRUD UI sözleşmesi korunur", async () => {
  const [page, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  assert.match(page, /kind: "time-choice"/);
  assert.match(page, /Tekil zaman/);
  assert.match(page, /Grup oluştur/);
  assert.match(page, /kind: "convert-time"/);
  assert.match(page, /aria-label="Gruba dönüştür"/);
  assert.match(page, /ConvertTimeToGroupSheet/);
  assert.match(page, /convertTimeEntryToGroup\(timeRecords, modal\.item\.id/);
  assert.match(page, /Mevcut kayıt ilk alt zaman olarak korunacak/);
  assert.match(page, /İlk zamanın adı ve tarihi zorunludur/);
  assert.match(page, /aria-expanded=\{!group\.collapsed\}/);
  assert.match(page, /sortTimeEntries\(group\.items\)/);
  assert.match(page, /saveCollection\(timesCollection, timeState, next, setTimeState/);
  const later = { id: "b", title: "B", date: "2026-01-01", time: "" };
  const earlier = { ...later, id: "a", date: "0099-01-01" };
  assert.deepEqual(timeCollection([]).order([later, earlier]), [earlier, later]);
  assert.match(page, /DurationTotalsPopover/);
  assert.match(page, /target=\{localDate\(item\.date, item\.time\)\} now=\{now\}/);
  assert.match(page, /aria-label=\{`\$\{format\(totals\.days\)\} toplam gün; ayrıntıları göster`\}/);
  assert.match(page, /<strong>\{format\(totals\.days\)\}<\/strong><small>toplam gün<\/small><\/button>/);
  assert.doesNotMatch(page, /<strong>\{format\(totals\.days\)\}<\/strong><small>gün<\/small>/);
  assert.match(page, /aria-expanded=\{open\}/);
  assert.match(page, /setOpen\(\(value\) => !value\)/);
  assert.match(page, /document\.addEventListener\("pointerdown", closeOutside\)/);
  assert.match(page, /<strong>\{format\(totals\.months\)\}<\/strong> ay/);
  assert.match(css, /\.duration-total-popover \{[^}]*position: fixed;/s);
  assert.match(page, /grubuna zaman ekle/);
  assert.match(page, /grup adını düzenle/);
  assert.match(page, /grubunu sil/);
  assert.match(page, /içindeki tüm zaman kayıtları kalıcı olarak silinecek/);
  assert.match(page, /flattenTimeRecords\(timeRecords\)/);
  assert.match(css, /\.time-group-card/);
  assert.match(css, /\.time-group-item\.past/);
  assert.match(css, /\.add-group-time/);
  assert.match(css, /\.convert-time-preview/);
});
