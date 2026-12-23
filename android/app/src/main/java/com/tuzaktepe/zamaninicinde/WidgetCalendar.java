package com.tuzaktepe.zamaninicinde;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** One reading of the device clock per render. Works on API 24 without java.time. */
final class WidgetCalendar {
    private static final long DAY = 86_400_000L;
    private static final Locale TR = Locale.forLanguageTag("tr-TR");
    final long now;
    private final TimeZone zone;

    WidgetCalendar(long now, TimeZone zone) {
        this.now = now;
        this.zone = zone;
    }

    String format(long at, String pattern) {
        SimpleDateFormat formatter = new SimpleDateFormat(pattern, TR);
        formatter.setTimeZone(zone);
        return formatter.format(new Date(at));
    }

    private long day(long ms) {
        return Math.floorDiv(ms + zone.getOffset(ms), DAY);
    }

    boolean accepts(int version, long generated, String zoneId, String localDay) {
        return version == 4 && generated > 0 && generated <= now
            && zone.getID().equals(zoneId) && format(generated, "yyyy-MM-dd").equals(localDay);
    }

    boolean skyFresh(long generated) {
        return generated > 0 && generated <= now && day(generated) == day(now)
            && now - generated < 6 * 3_600_000L;
    }

    String relative(long target) {
        long days = day(target) - day(now);
        if (days < 0) return null;
        if (days == 0) return "Bugün";
        return days == 1 ? "Yarın" : days + " gün";
    }

    String countdown(long target) {
        return target > 0 && target >= now - now % 60000L ? relative(target) : null;
    }

    long nextMidnight() {
        Calendar next = Calendar.getInstance(zone, Locale.ROOT);
        next.setTimeInMillis(now);
        next.add(Calendar.DAY_OF_MONTH, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        return next.getTimeInMillis();
    }
}
