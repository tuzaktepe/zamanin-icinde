package com.tuzaktepe.zamaninicinde;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

public class TodayWidgetMediumProvider extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        TodayWidgetRefresh.refresh(context);
    }

    @Override public void onDisabled(Context context) {
        TodayWidgetRefresh.refresh(context);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        TodayWidgetRefresh.resize(context, manager, id, false, options);
    }
}
