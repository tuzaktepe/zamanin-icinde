import { relativeDayLabel } from "./date-utils.ts";
import { astroEventHeading } from "./astro-presentation.ts";
import { useMemo, useState } from "react";
import type { DailySnapshot, DailyUpcomingCategory } from "./daily-snapshot";
import { formatDegreeMinute } from "./natal/zodiac.ts";
import { formatVisualSkyEventWindow, type VisualSkyEvent } from "./sky/visual-sky-events.ts";

type TodayDestination = "times" | "birthdays" | "astro" | "holidays";
const UPCOMING_PREVIEW_LIMIT = 5;
type UpcomingFilter = "all" | "personal" | "birthday" | "astro";
const UPCOMING_FILTERS: { value: UpcomingFilter; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "personal", label: "Zamanlar" },
  { value: "birthday", label: "Doğum Günleri" },
  { value: "astro", label: "Astro" },
];
function shortDate(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("tr-TR", { timeZone: timezone, day: "numeric", month: "long", year: "numeric" }).format(date);
}
const timeDistance = relativeDayLabel;

export function TodayScreen({ snapshot, loading, visualSkyEvent, onOpenVisualSkyEvent, onOpen, onOpenAstroEvents, onOpenCurrentSky, onRefresh, onShare }: {
  snapshot: DailySnapshot | null;
  loading: boolean;
  visualSkyEvent?: VisualSkyEvent;
  onOpenVisualSkyEvent: (event: VisualSkyEvent) => void;
  onOpen: (destination: TodayDestination, focusId?: string) => void;
  onOpenAstroEvents: () => void;
  onOpenCurrentSky: () => void;
  onRefresh: () => void;
  onShare: () => void;
}) {
  const [upcomingFilter, setUpcomingFilter] = useState<UpcomingFilter>("all");
  const upcoming = useMemo(() => snapshot?.upcoming
    .filter((item) => upcomingFilter === "all" || item.category === upcomingFilter)
    .slice(0, UPCOMING_PREVIEW_LIMIT) ?? [], [snapshot, upcomingFilter]);
  if (!snapshot) return <section className="today-screen" aria-labelledby="today-title"><div className="today-loading" role="status">{loading ? "Bugün hazırlanıyor…" : "Bugünün özeti oluşturulamadı."}</div></section>;
  const openUpcoming = (category: DailyUpcomingCategory, id: string) => {
    if (category === "personal") onOpen("times", id.split(":")[1] === "single" ? id.split(":")[2] : id.split(":")[1]);
    else if (category === "birthday") onOpen("birthdays");
    else if (category === "holiday") onOpen("holidays");
    else onOpen("astro");
  };

  return <section className="today-screen" aria-labelledby="today-title">
    <div className="today-hero">
      <div><small>Bugün</small><h2 id="today-title">{snapshot.date.label}</h2><p>{snapshot.date.weekday} · {snapshot.date.timezone} · {snapshot.date.localTime}</p></div>
      <button type="button" className="today-refresh" onClick={onRefresh} aria-label="Bugünü yenile" title="Yenile">↻</button>
    </div>

    <div className="today-grid">
      <section className="today-nearest" aria-labelledby="today-nearest-title">
        <div className="today-nearest-head"><div><span aria-hidden="true">⌛</span><small id="today-nearest-title">EN YAKIN ZAMAN</small></div><button type="button" onClick={onOpenAstroEvents}>Tüm olaylar</button></div>
        <div className="today-nearest-filters" role="group" aria-label="En Yakın Zaman filtresi">{UPCOMING_FILTERS.map((filter) => <button type="button" aria-pressed={upcomingFilter === filter.value} className={upcomingFilter === filter.value ? "selected" : ""} onClick={() => setUpcomingFilter(filter.value)} key={filter.value}>{filter.label}</button>)}</div>
        <div className="today-nearest-list">{upcoming.length ? upcoming.map((item) => <button type="button" data-category={item.category} onClick={() => openUpcoming(item.category, item.id)} key={item.id}><span aria-hidden="true">{item.icon}</span><span><strong>{item.category === "astro" ? astroEventHeading(item.title, item.context, item.kind === "ingress") : item.context ? `${item.context} · ${item.title}` : item.title}</strong><small>{shortDate(item.date, snapshot.date.timezone)}</small></span><b>{timeDistance(item.daysUntil)}</b></button>) : <div className="today-nearest-empty" role="status"><strong>Bu filtrede yaklaşan etkinlik yok</strong></div>}</div>
      </section>

      {visualSkyEvent && <section className="today-visual-event" aria-labelledby="today-visual-event-title"><small>ÖZEL GÖKYÜZÜ OLAYI</small><h3 id="today-visual-event-title">{visualSkyEvent.title}</h3><p>{visualSkyEvent.objects.map((object) => object.name).join(" · ")}</p><div><time dateTime={visualSkyEvent.startAt.toISOString()}>{formatVisualSkyEventWindow(visualSkyEvent, snapshot.date.timezone)}</time><button type="button" onClick={() => onOpenVisualSkyEvent(visualSkyEvent)}>Gör</button></div></section>}

      <section className="today-card today-card-sky" aria-labelledby="current-sky-card-title">
        <div className="today-sky-head"><small id="current-sky-card-title">ANLIK GÖKYÜZÜ</small><time dateTime={snapshot.currentSky.timestamp.toISOString()}>{new Intl.DateTimeFormat("tr-TR", { timeZone: snapshot.date.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(snapshot.currentSky.timestamp)}</time></div>
        <div className="today-sky-list">{snapshot.currentSky.bodies.slice(0, 5).map((body) => <div data-body={body.id} key={body.id}><span className="today-sky-name"><i aria-hidden="true">{body.glyph}</i><strong>{body.name}{body.retrograde && <sup>R</sup>}</strong></span><span className="today-sky-value">{formatDegreeMinute(body.signDegree, body.signMinute)} {body.sign}{body.id === "moon" ? ` · %${Math.round(snapshot.currentSky.moon.illumination)}` : ""}</span></div>)}</div>
        <button type="button" className="today-sky-open" onClick={onOpenCurrentSky}>Tümünü gör <span aria-hidden="true">›</span></button>
      </section>
    </div>

    <button type="button" className="today-share" onClick={onShare}><span aria-hidden="true">↗</span><span><strong>Bugünün gökyüzünü paylaş</strong><small>1080 × 1920 görsel oluştur</small></span></button>
    <p className="today-source">Astronomi: Astronomy Engine · {new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" }).format(snapshot.calculatedAt)}</p>
  </section>;
}
