package com.tuzaktepe.zamaninicinde;

import static org.junit.Assert.*;
import org.junit.Test;
import java.time.Instant;
import java.util.TimeZone;

public class WidgetCalendarTest {
    private static final String ZONE = "Europe/Istanbul";
    private static long at(String iso) { return Instant.parse(iso).toEpochMilli(); }
    private static WidgetCalendar clock(String iso) {
        return new WidgetCalendar(at(iso), TimeZone.getTimeZone(ZONE));
    }

    @Test public void oldBirthdayAndSkyAreNotTodayAfterProcessRestart() {
        long original = at("2026-11-09T10:30:00Z");
        WidgetCalendar later = clock("2026-11-17T10:00:00Z");
        assertTrue(later.accepts(4, original, ZONE, "2026-11-09"));
        assertNull(later.relative(original));
        assertNull(later.countdown(original));
        assertFalse(later.skyFresh(original));
        assertEquals("Bugün", later.relative(at("2026-11-16T21:00:00Z")));
        assertEquals("Yarın", later.relative(at("2026-11-17T21:00:00Z")));
    }

    @Test public void localMidnightExpiresEvenAMinuteOldSky() {
        WidgetCalendar before = clock("2026-11-09T20:59:00Z");
        WidgetCalendar after = clock("2026-11-09T21:00:00Z");
        assertEquals(after.now, before.nextMidnight());
        assertTrue(before.skyFresh(before.now));
        assertFalse(after.skyFresh(before.now));
        assertEquals("Yarın", before.relative(after.now));
        assertEquals("Bugün", after.relative(after.now));
        assertEquals("Bugün", after.countdown(after.now));
        assertNull(after.countdown(before.now));
    }

    @Test public void rejectsClockRollbackTimezoneMismatchLegacyAndCorruption() {
        WidgetCalendar now = clock("2026-11-09T15:00:00Z");
        assertFalse(now.accepts(3, now.now, ZONE, "2026-11-09"));
        assertFalse(now.accepts(4, now.now, "UTC", "2026-11-09"));
        assertFalse(now.accepts(4, now.now, ZONE, "2026-11-10"));
        assertFalse(now.accepts(4, now.now + 1, ZONE, "2026-11-09"));
        assertFalse(now.accepts(4, 0, ZONE, "1970-01-01"));
        assertFalse(now.skyFresh(now.now - 21600000L));
        assertTrue(now.skyFresh(now.now - 21599999L));
    }

    @Test public void bothDstTransitionsUseCivilDatesAndRescheduleFromLocalTime() {
        TimeZone zone = TimeZone.getTimeZone("America/New_York");
        for (String[] dates : new String[][]{
            {"2026-03-08T05:00:00Z","2026-03-09T04:00:00Z"},
            {"2026-11-01T04:00:00Z","2026-11-02T05:00:00Z"}}) {
            WidgetCalendar clock = new WidgetCalendar(at(dates[0]), zone);
            assertEquals(at(dates[1]), clock.nextMidnight());
            assertEquals("Yarın", clock.relative(clock.nextMidnight()));
            assertEquals("Bugün", clock.relative(clock.nextMidnight()-1));
        }
    }
}
