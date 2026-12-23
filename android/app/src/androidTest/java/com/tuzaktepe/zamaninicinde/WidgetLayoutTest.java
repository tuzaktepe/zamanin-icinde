package com.tuzaktepe.zamaninicinde;

import static org.junit.Assert.*;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;

public class WidgetLayoutTest {
    @Test public void allRowsFitAtMinimumAndExpandedSizes() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        float density = context.getResources().getDisplayMetrics().density;
        for (int[] size : new int[][]{{140,160,1},{200,210,1},{250,180,0},{320,220,0}}) {
            Bundle options = new Bundle();
            options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, size[0]);
            options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, size[1]);
            View view = TodayWidgetRenderer.render(context, size[2] == 1, options).apply(context, new FrameLayout(context));
            int width = Math.round(size[0]*density), height = Math.round(size[1]*density);
            view.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
            view.layout(0,0,width,height);
            View sky = view.findViewById(R.id.widget_current_sky);
            assertTrue(sky.getBottom() <= height);
            int bottom = 0;
            for (int id : new int[]{R.id.widget_sky_sun, R.id.widget_sky_ascendant, R.id.widget_sky_moon}) {
                TextView row = view.findViewById(id);
                assertTrue(row.getTop() >= bottom && row.getHeight() >= row.getLayout().getHeight());
                assertEquals(0, row.getLayout().getEllipsisCount(0));
                bottom = row.getBottom();
            }
            assertTrue(bottom <= sky.getHeight());
        }
    }
}
