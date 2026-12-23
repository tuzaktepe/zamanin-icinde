package com.tuzaktepe.zamaninicinde;

import static org.junit.Assert.*;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.TimeZone;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class WidgetPublicationAndroidTest {
    @Test public void lateDeliveryAndNewSessionRenderOnlyTheCommittedSnapshot() throws Exception {
        Context target = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String file = "test_widget_" + UUID.randomUUID();
        Context isolated = new ContextWrapper(target) {
            @Override public SharedPreferences getSharedPreferences(String name, int mode) {
                return super.getSharedPreferences(TodayWidgetPlugin.PREFERENCES.equals(name) ? file : name, mode);
            }
        };
        try {
            WidgetCalendar clock = new WidgetCalendar(1767225600000L, TimeZone.getTimeZone("UTC"));
            JSONObject tomorrow = new JSONObject().put("at", clock.nextMidnight()).put("count", 1).put("name", "Test");
            JSONObject data = new JSONObject().put("version", 4).put("zone", "UTC").put("localDay", "2026-01-01")
                .put("generatedAtMs", clock.now).put("hasTime", false);
            String before = data.put("birthdayDays", new JSONArray().put(tomorrow)).toString();
            String after = data.put("birthdayDays", new JSONArray()).toString();
            assertTrue(target.getSharedPreferences(file, Context.MODE_PRIVATE).edit()
                .putString(TodayWidgetPlugin.SNAPSHOT_KEY, before).commit());
            WidgetPublication queue = new WidgetPublication();
            WidgetPublication.Store store = new TodayWidgetPlugin.PreferencesStore(isolated);
            assertEquals(0L, store.generation());
            assertTrue(line(isolated, clock, false).contains("Test"));
            String old = queue.reserve(store, "before", 1, 10);
            String newer = queue.reserve(store, "after", 2, 10);
            assertTrue(queue.publish(store, newer, after, () -> assertTrue(line(isolated, clock, false).contains("Yaklaşan yok"))));
            assertFalse(queue.publish(store, old, before, () -> fail("late render")));
            WidgetPublication.Store reopened = new TodayWidgetPlugin.PreferencesStore(isolated);
            assertEquals(1L, reopened.generation());
            assertFalse(new WidgetPublication().publish(reopened, old, before, () -> fail("old session")));
            assertEquals(after, target.getSharedPreferences(file, Context.MODE_PRIVATE).getString(TodayWidgetPlugin.SNAPSHOT_KEY, null));
            assertTrue(line(isolated, clock, false).contains("Yaklaşan yok"));
            assertTrue(line(isolated, clock, true).contains("Henüz zaman yok"));
        } finally {
            target.deleteSharedPreferences(file);
        }
    }

    private static String line(Context context, WidgetCalendar clock, boolean small) {
        Bundle options = new Bundle();
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, small ? 140 : 250);
        View root = TodayWidgetRenderer.render(context, small, options, clock).apply(context, new FrameLayout(context));
        TextView text = root.findViewById(small ? R.id.widget_nearest_title : R.id.widget_birthday_line);
        return text.getText().toString();
    }
}
