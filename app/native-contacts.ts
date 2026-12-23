import { Capacitor, registerPlugin } from "@capacitor/core";

export type NativeBirthdayContact = {
  id: string;
  eventId?: string;
  name: string;
  day: number;
  month: number;
  year?: number;
};

type ContactsResult = {
  contacts: NativeBirthdayContact[];
  permission: "granted" | "denied";
  canOpenSettings?: boolean;
};

interface BirthdayContactsPlugin {
  getBirthdays(): Promise<ContactsResult>;
  openAppSettings(): Promise<void>;
}

const BirthdayContacts = registerPlugin<BirthdayContactsPlugin>("BirthdayContacts");

export function isNativeAndroid() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export function readNativeBirthdayContacts() {
  return BirthdayContacts.getBirthdays();
}

export function openNativeAppSettings() {
  return BirthdayContacts.openAppSettings();
}
