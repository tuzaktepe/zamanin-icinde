package com.tuzaktepe.zamaninicinde;

import java.util.UUID;

/**
 * One monitor for the plugin, both providers and redraws in this app process.
 * Only the accepted generation crosses a restart. An unfinished lease belongs
 * to this instance, even if a new instance allocates the same next number.
 */
final class WidgetPublication {
    interface Store {
        long generation();
        boolean save(long generation, String raw);
    }

    private long base;
    private String ticket;
    private String pendingSignature;
    private long pendingAt;
    private String displayedSignature;
    private long displayedAt;
    private long displayedGeneration;

    synchronized String reserve(Store store, String signature, long elapsed, long minimumInterval) {
        ticket = null; // Even a return to the displayed A invalidates an outstanding B.
        base = store.generation();
        if (signature.equals(displayedSignature) && base == displayedGeneration
                && elapsed >= displayedAt && elapsed - displayedAt < minimumInterval) return null;
        pendingSignature = signature;
        pendingAt = elapsed;
        ticket = UUID.randomUUID().toString();
        return ticket;
    }

    synchronized boolean publish(Store store, String supplied, String raw, Runnable refresh) {
        if (ticket == null || !ticket.equals(supplied)) return false;
        ticket = null;
        if (base != store.generation()) return false;
        long next = Math.addExact(base, 1L);
        if (!store.save(next, raw)) throw new IllegalStateException("Widget write failed");
        // If delivery failed, the next request must refresh even if its digest is identical.
        refresh.run();
        displayedGeneration = next;
        displayedSignature = pendingSignature;
        displayedAt = pendingAt;
        return true;
    }

    synchronized void render(Runnable renderAndDeliver) {
        renderAndDeliver.run();
    }
}
