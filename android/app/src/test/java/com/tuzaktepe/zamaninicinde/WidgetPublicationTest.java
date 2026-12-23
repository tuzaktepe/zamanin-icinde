package com.tuzaktepe.zamaninicinde;

import static org.junit.Assert.*;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public class WidgetPublicationTest {
    private static final class Disk implements WidgetPublication.Store {
        long generation;
        String raw = "legacy";
        boolean fail;
        public long generation() { return generation; }
        public boolean save(long next, String payload) {
            if (fail) return false;
            generation = next;
            raw = payload;
            return true;
        }
    }
    private final Disk disk = new Disk();
    private final WidgetPublication queue = new WidgetPublication();
    private final List<String> views = new ArrayList<>();

    private String issue(String signature) {
        return queue.reserve(disk, signature, 100, 600);
    }
    private boolean deliver(String token, String value) {
        return queue.publish(disk, token, value, () -> views.add(disk.raw));
    }

    @Test public void delayedAndRepeatedDeliveriesCannotResurrectPeople() {
        String a = issue("person");
        String b = issue("empty");
        assertTrue(deliver(b, "empty"));
        assertFalse(deliver(a, "person"));
        assertFalse(deliver(b, "person"));
        assertNull(issue("empty"));
        assertEquals("empty", disk.raw);
        assertEquals(List.of("empty"), views);
    }

    @Test public void returnToLastRenderedValueRevokesOutstandingWrite() {
        assertTrue(deliver(issue("A"), "A"));
        String b = issue("B");
        assertNull(issue("A"));
        assertFalse(deliver(b, "B"));
        assertEquals("A", disk.raw);
        assertNotNull(queue.reserve(disk, "A", 700, 600));
    }

    @Test public void failedSaveAndInterruptedRenderNeverSuppressRetry() {
        assertTrue(deliver(issue("before"), "before"));
        long previous = disk.generation;
        disk.fail = true;
        assertThrows(IllegalStateException.class, () -> deliver(issue("edit"), "edit"));
        assertEquals(previous, disk.generation);
        assertEquals("before", disk.raw);
        assertEquals(List.of("before"), views);
        disk.fail = false;
        String edit = issue("edit");
        assertThrows(IllegalStateException.class, () -> queue.publish(disk, edit, "edit", () -> {
            throw new IllegalStateException("injected renderer failure");
        }));
        assertEquals("edit", disk.raw);
        assertTrue(deliver(issue("edit"), "edit"));
        assertEquals(List.of("before", "edit"), views);
    }

    @Test public void processRestartKeepsCommittedOrderAndRejectsPreviousSessionTicket() {
        assertTrue(deliver(issue("old"), "old"));
        long first = disk.generation;
        String abandoned = issue("stale");
        WidgetPublication restarted = new WidgetPublication();
        String fresh = restarted.reserve(disk, "empty", 0, 600);
        assertNotEquals(abandoned, fresh);
        assertFalse(restarted.publish(disk, abandoned, "stale", () -> fail("stale render")));
        assertTrue(restarted.publish(disk, fresh, "empty", () -> views.add(disk.raw)));
        assertTrue(disk.generation > first);
        assertFalse(deliver(abandoned, "stale"));
        assertEquals("empty", disk.raw);
    }

    @Test public void resizeAndBothProvidersDeliverTheLatestSnapshotToAllIds() throws Exception {
        String deletion = issue("empty");
        CountDownLatch rendering = new CountDownLatch(1), release = new CountDownLatch(1);
        FutureTask<Void> resize = new FutureTask<>(() -> {
            queue.render(() -> {
                String raw = disk.raw;
                rendering.countDown();
                try { assertTrue(release.await(5, TimeUnit.SECONDS)); }
                catch (InterruptedException e) { throw new AssertionError(e); }
                views.add("small-1:" + raw);
            });
            return null;
        });
        new Thread(resize).start();
        assertTrue(rendering.await(5, TimeUnit.SECONDS));
        CountDownLatch started = new CountDownLatch(1);
        FutureTask<Boolean> save = new FutureTask<>(() -> {
            started.countDown();
            return queue.publish(disk, deletion, "empty", () -> queue.render(() -> {
                for (String id : List.of("small-1", "small-2", "medium-3", "medium-4"))
                    views.add(id + ":" + disk.raw);
            }));
        });
        Thread writer = new Thread(save);
        writer.start();
        try {
            assertTrue(started.await(5, TimeUnit.SECONDS));
            long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(3);
            while (!save.isDone() && writer.getState() != Thread.State.BLOCKED && System.nanoTime() < end)
                Thread.yield();
            assertEquals(Thread.State.BLOCKED, writer.getState());
        } finally { release.countDown(); }
        resize.get(5, TimeUnit.SECONDS);
        assertTrue(save.get(5, TimeUnit.SECONDS));
        assertEquals(List.of("small-1:legacy", "small-1:empty", "small-2:empty", "medium-3:empty", "medium-4:empty"), views);
    }
}
