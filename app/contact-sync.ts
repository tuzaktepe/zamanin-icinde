import type { NativeBirthdayContact } from "./native-contacts.ts";
import type { Birthday } from "./storage.ts";

export type ContactChange = { current: Birthday; contact: NativeBirthdayContact; changedFields: Array<"name" | "birthday"> };
export type ContactSyncPreview = {
  added: NativeBirthdayContact[];
  changed: ContactChange[];
  unchanged: Array<{ current: Birthday; contact: NativeBirthdayContact }>;
  missing: Birthday[];
};

export function contactBirthdayValue(item: Pick<NativeBirthdayContact, "day" | "month" | "year">) {
  const monthDay = `${String(item.month).padStart(2, "0")}-${String(item.day).padStart(2, "0")}`;
  return item.year === undefined ? `--${monthDay}` : `${String(item.year).padStart(4, "0")}-${monthDay}`;
}

export function createContactBirthday(contact: NativeBirthdayContact, id: string, syncedAt: string): Birthday {
  return {
    id,
    name: contact.name,
    day: contact.day,
    month: contact.month,
    ...(contact.year === undefined ? {} : { year: contact.year }),
    source: "contacts",
    contactId: contact.id,
    ...(contact.eventId ? { contactEventId: contact.eventId } : {}),
    lastSyncedAt: syncedAt,
    importedName: contact.name,
    importedBirthday: contactBirthdayValue(contact),
  };
}

export function buildContactSyncPreview(existing: readonly Birthday[], incoming: readonly NativeBirthdayContact[]): ContactSyncPreview {
  const imported = existing.filter((item) => item.source === "contacts" && item.contactId);
  const currentByContact = new Map(imported.map((item) => [item.contactId!, item]));
  const incomingByContact = new Map<string, NativeBirthdayContact>();
  for (const contact of incoming) if (!incomingByContact.has(contact.id)) incomingByContact.set(contact.id, contact);

  const added: NativeBirthdayContact[] = [];
  const changed: ContactChange[] = [];
  const unchanged: Array<{ current: Birthday; contact: NativeBirthdayContact }> = [];
  for (const contact of incomingByContact.values()) {
    const current = currentByContact.get(contact.id);
    if (!current) { added.push(contact); continue; }
    const changedFields: ContactChange["changedFields"] = [];
    if ((current.importedName ?? current.name) !== contact.name) changedFields.push("name");
    if ((current.importedBirthday ?? contactBirthdayValue(current)) !== contactBirthdayValue(contact)) changedFields.push("birthday");
    if (changedFields.length) changed.push({ current, contact, changedFields });
    else unchanged.push({ current, contact });
  }
  const missing = imported.filter((item) => !incomingByContact.has(item.contactId!));
  return { added, changed, unchanged, missing };
}

export function applyContactSync(
  existing: readonly Birthday[],
  preview: ContactSyncPreview,
  syncedAt: string,
  createId: () => string,
) {
  const updates = new Map<string, Birthday>();
  for (const { current, contact } of [...preview.changed, ...preview.unchanged]) {
    const keepUserValue = current.userModified === true;
    updates.set(current.id, {
      ...current,
      ...(keepUserValue ? {} : {
        name: contact.name,
        day: contact.day,
        month: contact.month,
        year: contact.year,
      }),
      contactEventId: contact.eventId,
      lastSyncedAt: syncedAt,
      importedName: contact.name,
      importedBirthday: contactBirthdayValue(contact),
    });
  }
  const retained = existing.map((item) => updates.get(item.id) ?? item);
  const added = preview.added.map((contact) => createContactBirthday(contact, createId(), syncedAt));
  return [...added, ...retained];
}
