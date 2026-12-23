import { formatVisualSkyEventWindow, type VisualSkyEvent } from "./visual-sky-events.ts";
import { calendarDayOrdinal, localCalendarParts } from "../date-utils.ts";

export type VisualEventGroup = { id: string; occurrences: VisualSkyEvent[]; approximate: boolean };
// A majority of the shorter nightly window must overlap. No detector changes.
export const VISUAL_GROUP_MINIMUM_OVERLAP = 0.5;

function localWindow(event: VisualSkyEvent, timeZone: string) {
  const start = localCalendarParts(event.startAt, timeZone), end = localCalendarParts(event.endAt, timeZone);
  return { day: calendarDayOrdinal(start), start: start.hour * 60 + start.minute, end: (calendarDayOrdinal(end) - calendarDayOrdinal(start)) * 1440 + end.hour * 60 + end.minute };
}

function overlappingWindows(a: ReturnType<typeof localWindow>, b: ReturnType<typeof localWindow>) {
  const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  return overlap > 0 && overlap >= Math.min(a.end - a.start, b.end - b.start) * VISUAL_GROUP_MINIMUM_OVERLAP;
}

export function groupVisualSkyEvents(events: readonly VisualSkyEvent[], timeZone: string): VisualEventGroup[] {
  const buckets = new Map<string, VisualSkyEvent[]>();
  for (const event of events) {
    const key = JSON.stringify([event.type ?? "planet-visibility", [...new Set(event.objects.map((object) => object.id))].sort()]);
    buckets.set(key, [...(buckets.get(key) ?? []), event]);
  }
  const groups: VisualEventGroup[] = [];
  for (const bucket of buckets.values()) {
    let group: VisualEventGroup | undefined;
    for (const event of [...bucket].sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id.localeCompare(b.id))) {
      const window = localWindow(event, timeZone);
      const previous = group?.occurrences.at(-1);
      const close = previous && localWindow(previous, timeZone).day + 1 === window.day
        && overlappingWindows(localWindow(previous, timeZone), window);
      if (!close) { group = { id: event.id, occurrences: [], approximate: false }; groups.push(group); }
      group!.occurrences.push(event);
      const first = localWindow(group!.occurrences[0], timeZone);
      group!.approximate ||= first.start !== window.start || first.end !== window.end;
    }
  }
  return groups.sort((a, b) => a.occurrences[0].startAt.getTime() - b.occurrences[0].startAt.getTime() || a.id.localeCompare(b.id));
}

export function formatVisualEventGroup(group: VisualEventGroup, timeZone: string) {
  const first = group.occurrences[0], last = group.occurrences.at(-1)!;
  if (group.occurrences.length === 1) return formatVisualSkyEventWindow(first, timeZone);
  const date = new Intl.DateTimeFormat("tr-TR", { timeZone, day: "numeric", month: "long" });
  const year = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" });
  const dates = year.format(first.startAt) === year.format(last.startAt) ? date : new Intl.DateTimeFormat("tr-TR", { timeZone, day: "numeric", month: "long", year: "numeric" });
  const windows = group.occurrences.map((item) => localWindow(item, timeZone));
  const earliest = Math.min(...windows.map((item) => item.start)), latest = Math.max(...windows.map((item) => item.end));
  const time = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  const overnight = latest >= 1440 ? " (+1 gün)" : "";
  return `${dates.formatRange(first.startAt, last.startAt)} · ${time(earliest)}–${time(latest)}${overnight}${group.approximate ? " civarı" : ""}`;
}
