package com.tuzaktepe.zamaninicinde;

import android.Manifest;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(
    name = "BirthdayContacts",
    permissions = { @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }) }
)
public class BirthdayContactsPlugin extends Plugin {
    private static final Pattern FULL_DATE = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");
    private static final Pattern YEARLESS_DATE = Pattern.compile("^--(\\d{2})-(\\d{2})$");
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getBirthdays(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            requestPermissionForAlias("contacts", call, "contactsPermissionCallback");
            return;
        }
        loadBirthdays(call);
    }

    @PermissionCallback
    private void contactsPermissionCallback(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) {
            loadBirthdays(call);
            return;
        }
        JSObject result = new JSObject();
        result.put("permission", "denied");
        result.put("contacts", new JSArray());
        result.put(
            "canOpenSettings",
            !ActivityCompat.shouldShowRequestPermissionRationale(getActivity(), Manifest.permission.READ_CONTACTS)
        );
        call.resolve(result);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(
            android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    private void loadBirthdays(PluginCall call) {
        executor.execute(() -> {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                String[] projection = {
                    ContactsContract.Data._ID,
                    ContactsContract.Data.CONTACT_ID,
                    ContactsContract.Contacts.DISPLAY_NAME_PRIMARY,
                    ContactsContract.CommonDataKinds.Event.START_DATE
                };
                String selection = ContactsContract.Data.MIMETYPE + "=? AND "
                    + ContactsContract.CommonDataKinds.Event.TYPE + "=?";
                String[] selectionArgs = {
                    ContactsContract.CommonDataKinds.Event.CONTENT_ITEM_TYPE,
                    String.valueOf(ContactsContract.CommonDataKinds.Event.TYPE_BIRTHDAY)
                };
                Map<String, JSObject> unique = new LinkedHashMap<>();
                try (Cursor cursor = resolver.query(
                    ContactsContract.Data.CONTENT_URI,
                    projection,
                    selection,
                    selectionArgs,
                    ContactsContract.Contacts.DISPLAY_NAME_PRIMARY + " COLLATE LOCALIZED ASC"
                )) {
                    if (cursor != null) {
                        int eventIdColumn = cursor.getColumnIndexOrThrow(ContactsContract.Data._ID);
                        int idColumn = cursor.getColumnIndexOrThrow(ContactsContract.Data.CONTACT_ID);
                        int nameColumn = cursor.getColumnIndexOrThrow(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY);
                        int dateColumn = cursor.getColumnIndexOrThrow(ContactsContract.CommonDataKinds.Event.START_DATE);
                        while (cursor.moveToNext()) {
                            String id = cursor.getString(idColumn);
                            String name = cursor.getString(nameColumn);
                            String rawDate = cursor.getString(dateColumn);
                            if (id == null || name == null || name.trim().isEmpty() || unique.containsKey(id)) continue;
                            ParsedBirthday parsed = parseBirthday(rawDate);
                            if (parsed == null) continue;
                            JSObject contact = new JSObject();
                            contact.put("id", id);
                            contact.put("eventId", cursor.getString(eventIdColumn));
                            contact.put("name", name.trim());
                            contact.put("day", parsed.day);
                            contact.put("month", parsed.month);
                            if (parsed.year != null) contact.put("year", parsed.year);
                            unique.put(id, contact);
                        }
                    }
                }
                JSArray contacts = new JSArray();
                for (JSObject contact : unique.values()) contacts.put(contact);
                JSObject result = new JSObject();
                result.put("permission", "granted");
                result.put("contacts", contacts);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Telefon rehberi okunamadı.", error);
            }
        });
    }

    private ParsedBirthday parseBirthday(String value) {
        if (value == null) return null;
        Matcher yearless = YEARLESS_DATE.matcher(value.trim());
        if (yearless.matches()) {
            int month = Integer.parseInt(yearless.group(1));
            int day = Integer.parseInt(yearless.group(2));
            return validDate(null, month, day) ? new ParsedBirthday(null, month, day) : null;
        }
        Matcher full = FULL_DATE.matcher(value.trim());
        if (!full.matches()) return null;
        int rawYear = Integer.parseInt(full.group(1));
        int month = Integer.parseInt(full.group(2));
        int day = Integer.parseInt(full.group(3));
        Integer year = rawYear == 0 || rawYear == 1604 ? null : rawYear;
        return validDate(year, month, day) ? new ParsedBirthday(year, month, day) : null;
    }

    private boolean validDate(Integer year, int month, int day) {
        if (month < 1 || month > 12 || day < 1) return false;
        int[] lengths = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
        int validationYear = year == null ? 2000 : year;
        if (month == 2 && (validationYear % 400 == 0 || (validationYear % 4 == 0 && validationYear % 100 != 0))) {
            lengths[1] = 29;
        }
        return day <= lengths[month - 1];
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private static class ParsedBirthday {
        final Integer year;
        final int month;
        final int day;

        ParsedBirthday(Integer year, int month, int day) {
            this.year = year;
            this.month = month;
            this.day = day;
        }
    }
}
