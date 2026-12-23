package com.tuzaktepe.zamaninicinde;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import java.util.TimeZone;

/** One non-waking, inexact midnight alarm for all instances. The providers also
 * refresh independently on the platform's periodic and resize callbacks. */
public final class TodayWidgetRefresh extends BroadcastReceiver {
    private static final String MIDNIGHT = "com.tuzaktepe.zamaninicinde.WIDGET_MIDNIGHT";

    @Override public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (MIDNIGHT.equals(action) || Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
            || Intent.ACTION_DATE_CHANGED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            refresh(context);
        }
    }

    static void refresh(Context context) {
        TodayWidgetPlugin.PUBLICATION.render(() -> refreshAll(context));
    }

    private static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] small = manager.getAppWidgetIds(new ComponentName(context, TodayWidgetSmallProvider.class));
        int[] medium = manager.getAppWidgetIds(new ComponentName(context, TodayWidgetMediumProvider.class));
        update(context, manager, small, true);
        update(context, manager, medium, false);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        PendingIntent alarm = PendingIntent.getBroadcast(context, 420, new Intent(context, TodayWidgetRefresh.class).setAction(MIDNIGHT),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (small.length + medium.length == 0) {
            alarms.cancel(alarm);
            return;
        }
        long midnight = new WidgetCalendar(System.currentTimeMillis(), TimeZone.getDefault()).nextMidnight();
        alarms.setWindow(AlarmManager.RTC, midnight, 15 * 60_000L, alarm);
    }

    private static void update(Context context, AppWidgetManager manager, int[] ids, boolean small) {
        for (int id : ids) {
            manager.updateAppWidget(id, TodayWidgetRenderer.render(context, small, manager.getAppWidgetOptions(id)));
        }
    }

    static void resize(Context context, AppWidgetManager manager, int id, boolean small, Bundle options) {
        TodayWidgetPlugin.PUBLICATION.render(() ->
            manager.updateAppWidget(id, TodayWidgetRenderer.render(context, small, options)));
    }
}
