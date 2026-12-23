package com.tuzaktepe.zamaninicinde;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.os.Bundle;
import android.util.TypedValue;
import java.util.TimeZone;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

final class TodayWidgetRenderer {
    private TodayWidgetRenderer() {}

    private static JSONObject snapshot(Context context) {
        String raw = context.getSharedPreferences(TodayWidgetPlugin.PREFERENCES, Context.MODE_PRIVATE)
            .getString(TodayWidgetPlugin.SNAPSHOT_KEY, "{}");
        try { return new JSONObject(raw); }
        catch (Exception ignored) { return new JSONObject(); }
    }

    private static PendingIntent openApp(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(action);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String skyLine(JSONObject data, int index, boolean compact) {
        JSONArray sky = data.optJSONArray("currentSky");
        if (sky == null || index >= sky.length()) return new String[]{"☉ Güneş —", "AC Yükselen —", "☽ Ay —"}[index];
        JSONObject body = sky.optJSONObject(index);
        if (body == null) return "—";
        String glyph = body.optString("glyph", "✦");
        String name = body.optString("name", "");
        String sign = body.optString("sign", "");
        boolean available = body.optBoolean("available", true);
        int degree = body.optInt("degree", 0);
        String retro = body.optBoolean("retrograde", false) ? " R" : "";
        String moon = "moon".equals(body.optString("id")) ? " · %" + data.optInt("moonIllumination", 0) : "";
        if (!available) return compact ? glyph + " " + name + " —" : glyph + " " + name + " · —";
        return compact
            ? glyph + " " + sign + " " + degree + "°" + moon
            : glyph + " " + name + retro + " · " + sign + " " + degree + "°" + moon;
    }

    private static String birthdays(JSONObject data, WidgetCalendar clock) {
        JSONArray days = data.optJSONArray("birthdayDays");
        if (days == null) return "Yenilemek için dokun";
        if (days.length() == 0) return "Yaklaşan yok";
        for (int i = 0; i < days.length(); i++) {
            JSONObject item = days.optJSONObject(i);
            if (item == null || item.optInt("count") < 1) continue;
            String label = clock.relative(item.optLong("at", 0));
            if (label == null) continue;
            String name = item.optString("name", "");
            if (label.equals("Bugün") || name.isEmpty()) return label + " · " + item.optInt("count") + " doğum günü";
            return name + " · " + label;
        }
        return "Doğum günlerini yenile";
    }

    static RemoteViews render(Context context, boolean small, Bundle options) {
        return render(context, small, options, new WidgetCalendar(System.currentTimeMillis(), TimeZone.getDefault()));
    }

    static RemoteViews render(Context context, boolean small, Bundle options, WidgetCalendar clock) {
        JSONObject stored = snapshot(context);
        long at = stored.optLong("generatedAtMs", 0);
        boolean valid = clock.accepts(stored.optInt("version"), at, stored.optString("zone"), stored.optString("localDay"));
        boolean fresh = valid && clock.skyFresh(at);
        JSONObject data = fresh ? stored : new JSONObject();
        int width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, small ? 140 : 250);
        int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, small ? 160 : 180);
        if (width <= 0) width = small ? 140 : 250;
        if (height <= 0) height = small ? 160 : 180;
        RemoteViews views = new RemoteViews(context.getPackageName(), small ? R.layout.widget_today_small : R.layout.widget_today_medium);
        boolean hasTime = valid && stored.optBoolean("hasTime", false);
        String days = hasTime ? clock.countdown(stored.optLong("targetMs", 0)) : null;
        String title = days != null ? stored.optString("nearestTitle", "Zaman")
            : valid && !hasTime ? "Henüz zaman yok" : "Yenilemek için dokun";
        boolean compact = small || width < 240;
        String date = clock.format(clock.now, compact ? "d MMM" : "d MMMM yyyy");
        String stamp = fresh ? clock.format(at, "HH:mm") : "Yenile";
        views.setTextViewText(R.id.widget_date, date + "  ·  " + stamp);
        int[] sizes;
        if (small) {
            views.setTextViewText(R.id.widget_nearest_title, title);
            views.setTextViewText(R.id.widget_nearest_days, days == null ? "—" : days);
            sizes = new int[]{R.dimen.widget_small_heading_text, R.dimen.widget_small_primary_text,
                R.dimen.widget_small_title_text, R.dimen.widget_small_sky_primary_text,
                R.dimen.widget_small_sky_secondary_text, R.dimen.widget_small_sky_secondary_text};
        } else {
            views.setTextViewText(R.id.widget_time_line, "⌛  " + (days == null ? "" : days + " · ") + title);
            views.setTextViewText(R.id.widget_birthday_line, "✦  " + (valid ? birthdays(stored, clock) : "Doğum günlerini yenile"));
            sizes = new int[]{R.dimen.widget_medium_date_text, R.dimen.widget_medium_primary_text,
                R.dimen.widget_medium_secondary_text, R.dimen.widget_medium_sky_text,
                R.dimen.widget_medium_sky_text, R.dimen.widget_medium_sky_text};
        }
        String[] sky = compact
            ? new String[]{skyLine(data, 0, true), skyLine(data, 1, true), skyLine(data, 2, true)}
            : new String[]{skyLine(data, 0, false), skyLine(data, 1, false), skyLine(data, 2, false)};
        if (compact && width < 185) sky[2] = sky[2].split(" · %")[0];
        int[] ids = {R.id.widget_date, small ? R.id.widget_nearest_days : R.id.widget_time_line,
            small ? R.id.widget_nearest_title : R.id.widget_birthday_line, R.id.widget_sky_sun,
            R.id.widget_sky_ascendant, R.id.widget_sky_moon};
        for (int i = 0; i < sky.length; i++) views.setTextViewText(ids[i + 3], sky[i]);
        // Reserve all six lines and their XML gaps before allowing a wrapped title.
        float density = context.getResources().getDisplayMetrics().density;
        float available = (height - (small ? 32 : 48)) * density;
        float total = 0;
        for (int size : sizes) total += context.getResources().getDimension(size);
        int lines = available >= 1.25f * (total + context.getResources().getDimension(sizes[2])) ? 2 : 1;
        views.setInt(ids[2], "setMaxLines", lines);
        float scale = Math.min(1f, available / (1.25f * total));
        android.graphics.Paint measure = new android.graphics.Paint();
        for (int i = 0; i < ids.length; i++) {
            float px = context.getResources().getDimension(sizes[i]) * scale;
            if (i >= 3 || i == 0) {
                measure.setTextSize(px);
                measure.setFakeBoldText(true);
                float widthPx = measure.measureText(i == 0 ? date + "  ·  " + stamp : sky[i - 3]);
                px *= Math.min(1f, (width - (small ? 17 : 24)) * density / Math.max(widthPx, 1));
            }
            views.setTextViewTextSize(ids[i], TypedValue.COMPLEX_UNIT_PX, Math.max(1f, px));
        }
        views.setOnClickPendingIntent(R.id.widget_current_sky, openApp(context, TodayWidgetPlugin.OPEN_CURRENT_SKY_ACTION, small ? 302 : 402));
        views.setOnClickPendingIntent(R.id.widget_root, openApp(context, TodayWidgetPlugin.OPEN_TODAY_ACTION, small ? 301 : 401));
        return views;
    }
}
