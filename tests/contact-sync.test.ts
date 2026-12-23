import test from "node:test";
import assert from "node:assert/strict";
import { applyContactSync, buildContactSyncPreview, createContactBirthday } from "../app/contact-sync.ts";
import type { NativeBirthdayContact } from "../app/native-contacts.ts";
import type { Birthday } from "../app/storage.ts";

const syncedAt = "2026-07-19T13:42:00.000Z";

test("ilk aktarım rehber kaynak kimliğini ve yılsız tarihi korur", () => {
  const contact: NativeBirthdayContact = { id: "42", eventId: "91", name: "Demo 01", day: 12, month: 7 };
  assert.deepEqual(createContactBirthday(contact, "local", syncedAt), { id: "local", name: "Demo 01", day: 12, month: 7, source: "contacts", contactId: "42", contactEventId: "91", lastSyncedAt: syncedAt, importedName: "Demo 01", importedBirthday: "--07-12" });
});

test("rehber güncelleme yeni, değişen, aynı ve kayıp kişileri ayırır", () => {
  const existing: Birthday[] = [
    createContactBirthday({ id: "1", name: "Demo 02", day: 1, month: 1, year: 1990 }, "a", syncedAt),
    { ...createContactBirthday({ id: "2", name: "Demo 03", day: 2, month: 2 }, "b", syncedAt), name: "Benim Demo 03", userModified: true },
    createContactBirthday({ id: "3", name: "Kayıp", day: 3, month: 3 }, "c", syncedAt),
    { id: "manual", name: "Elle", day: 4, month: 4 },
  ];
  const incoming: NativeBirthdayContact[] = [{ id: "1", name: "Demo 02", day: 1, month: 1, year: 1990 }, { id: "2", name: "Demo 03 Yeni", day: 22, month: 2 }, { id: "4", name: "Yeni", day: 4, month: 4 }];
  const preview = buildContactSyncPreview(existing, incoming);
  assert.equal(preview.added.length, 1);
  assert.equal(preview.changed.length, 1);
  assert.equal(preview.unchanged.length, 1);
  assert.equal(preview.missing.length, 1);
  const applied = applyContactSync(existing, preview, "2026-07-20T09:00:00Z", () => "new-id");
  assert.equal(applied.filter((item) => item.contactId === "4").length, 1);
  assert.equal(applied.find((item) => item.id === "b")?.name, "Benim Demo 03");
  assert.ok(applied.some((item) => item.id === "c"));
  assert.ok(applied.some((item) => item.id === "manual"));
  const second = buildContactSyncPreview(applied, incoming);
  assert.equal(second.added.length, 0);
});
