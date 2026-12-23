import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Android rehber köprüsü yalnız READ_CONTACTS kullanır ve gerçek doğum günü satırlarını sorgular", async () => {
  const [plugin, manifest, activity, page, gradle] = await Promise.all([
    readFile(new URL("../android/app/src/main/java/com/tuzaktepe/zamaninicinde/BirthdayContactsPlugin.java", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/java/com/tuzaktepe/zamaninicinde/MainActivity.java", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../android/app/build.gradle", import.meta.url), "utf8"),
  ]);
  assert.match(plugin, /Manifest\.permission\.READ_CONTACTS/);
  assert.match(plugin, /ContactsContract\.Data\.CONTENT_URI/);
  assert.match(plugin, /ContactsContract\.Data\._ID/);
  assert.match(plugin, /CommonDataKinds\.Event\.TYPE_BIRTHDAY/);
  assert.match(plugin, /requestPermissionForAlias\("contacts", call/);
  assert.match(plugin, /Executors\.newSingleThreadExecutor/);
  assert.match(plugin, /YEARLESS_DATE/);
  assert.match(activity, /registerPlugin\(BirthdayContactsPlugin\.class\)/);
  assert.match(manifest, /android\.permission\.READ_CONTACTS/);
  assert.doesNotMatch(manifest, /WRITE_CONTACTS|GET_ACCOUNTS|READ_SMS|SEND_SMS|ACCESS_BACKGROUND_LOCATION|READ_EXTERNAL_STORAGE/);
  assert.doesNotMatch(page, /const CONTACTS|contact-ahmet|contact-ayse|contact-mehmet/);
  assert.match(gradle, /applicationId "com\.tuzaktepe\.zamaninicinde"/);
  assert.match(gradle, /versionCode 3/);
  assert.match(gradle, /versionName "1\.2"/);
});

test("yerel bildirim izni yalnız kullanıcı eyleminde istenir ve kesin alarm eklenmez", async () => {
  const [adapter, manifest] = await Promise.all([
    readFile(new URL("../app/native-notifications.ts", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8"),
  ]);
  assert.match(adapter, /ensureLocalNotificationPermission\(userInitiated: boolean\)/);
  assert.match(adapter, /if \(!userInitiated \|\| current\.display === "denied"\) return "denied"/);
  assert.match(adapter, /LocalNotifications\.requestPermissions\(\)/);
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.doesNotMatch(manifest, /SCHEDULE_EXACT_ALARM|USE_EXACT_ALARM|WRITE_CONTACTS|GET_ACCOUNTS|READ_SMS|ACCESS_BACKGROUND_LOCATION/);
});
