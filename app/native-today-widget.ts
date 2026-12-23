import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { DailySnapshot } from "./daily-snapshot";
import { createWidgetSnapshot, widgetSnapshotSignature, WIDGET_MIN_REFRESH_MS, type WidgetSnapshot } from "./widget-snapshot";
import { currentAscendant, type ObserverLocation } from "./sky/observer-location.ts";
import { digest } from "./collection-revision.ts";
import { publishChecked } from "./collection-write.ts";
import type { CollectionStatus } from "./storage.ts";

const TodayWidget = registerPlugin<{
  reserve(options: { signature: string; minimumInterval: number }): Promise<{ ticket?: string; skipped?: boolean }>;
  update(options: { snapshot: WidgetSnapshot; ticket: string }): Promise<{ saved: boolean }>;
  consumeOpenAction(): Promise<{ openToday: boolean; openCurrentSky: boolean }>;
  addListener(eventName: "openToday", listener: () => void): Promise<PluginListenerHandle>;
  addListener(eventName: "openCurrentSky", listener: () => void): Promise<PluginListenerHandle>;
}>("TodayWidget");

type Source = {
  signal: AbortSignal;
  times: string | null | undefined;
  birthdays: string | null | undefined;
  observerLocation?: ObserverLocation;
  saving: () => boolean;
  onInvalid: (times: CollectionStatus, birthdays: CollectionStatus) => void;
  rebuild: (current: { times: string | null; birthdays: string | null }) => DailySnapshot | null;
};

let latestWidgetRequest = 0;

// A lost reserve reply must not stall other tabs. Expiry grants no ticket.
function waitForTicket<T>(reply: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const cancel = () => { cleanup(); resolve(undefined); };
    const timeout = window.setTimeout(cancel, 5000);
    function cleanup() {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    reply.then(value => { cleanup(); resolve(value); }, error => { cleanup(); reject(error); });
  });
}

export async function updateTodayWidgets(snapshot: DailySnapshot, source: Source) {
  if (typeof window === "undefined" || Capacitor.getPlatform() !== "android" || !navigator.locks?.request) return false;
  const { signal, observerLocation } = source;
  const request = ++latestWidgetRequest;
  const obsolete = () => signal.aborted || request !== latestWidgetRequest;
  const ascendant = observerLocation
    ? await currentAscendant(snapshot.calculatedAt, observerLocation).catch(() => undefined)
    : undefined;
  if (obsolete()) return false;
  let { times, birthdays } = source;
  let widget = createWidgetSnapshot(snapshot, ascendant);

  async function checked<T>(start: () => Promise<T>) {
    if (obsolete()) return;
    const result = await publishChecked(signal, times, birthdays, async () => {
      if (!obsolete() && !source.saving()) return start();
    });
    if (result?.time && !obsolete()) source.onInvalid(result.time.status, result.birthday.status);
    return result;
  }

  async function reserve() {
    const signature = await digest(widgetSnapshotSignature(widget));
    return checked(() => TodayWidget.reserve({ signature, minimumInterval: WIDGET_MIN_REFRESH_MS }));
  }

  // Serialize reservations, never hold a lock waiting for update delivery.
  // Android revokes the previous ticket even on an unchanged projection.
  const publication = await navigator.locks.request("zi-widget-publication", { signal }, async () => {
    let reservation = await reserve();
    const pair = reservation?.newer;
    if (pair && !obsolete() && !source.saving()) {
      // Concurrent edits to different lists can leave both screens stale.
      // Rebuild once, without changing either screen or inferring a deletion.
      if ((pair.times === null && times !== null) || (pair.birthdays === null && birthdays !== null)) return;
      const fresh = source.rebuild(pair);
      if (!fresh) return;
      times = pair.times;
      birthdays = pair.birthdays;
      widget = createWidgetSnapshot(fresh, ascendant);
      reservation = await reserve();
    }
    if (!reservation?.task) return;
    const lease = await waitForTicket(reservation.task, signal);
    if (lease?.skipped) return { skipped: true };
    const ticket = lease?.ticket;
    if (!ticket) return;
    const delivery = await checked(() => TodayWidget.update({ ticket, snapshot: widget }));
    return { skipped: false, task: delivery?.task };
  });
  const saved = await publication?.task;
  if (publication?.skipped || saved?.saved) {
    // v1 cached the entire visible signature (including names) in Web Storage.
    try { localStorage.removeItem("zi-widget-sync-v1"); } catch { /* no longer used */ }
  }
  return saved?.saved === true;
}

export async function listenForTodayWidgetOpen(handlers: { onToday: () => void; onCurrentSky: () => void }) {
  if (typeof window === "undefined" || Capacitor.getPlatform() !== "android") return () => undefined;
  const todayListener = await TodayWidget.addListener("openToday", handlers.onToday);
  const skyListener = await TodayWidget.addListener("openCurrentSky", handlers.onCurrentSky);
  const initial = await TodayWidget.consumeOpenAction();
  if (initial.openCurrentSky) handlers.onCurrentSky();
  else if (initial.openToday) handlers.onToday();
  return () => { void todayListener.remove(); void skyListener.remove(); };
}
