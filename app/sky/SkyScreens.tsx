"use client";

import { LocationAttribution } from "../LocationAttribution";

import { useEffect, useMemo, useState } from "react";
import { groupVisualSkyEvents, formatVisualEventGroup } from "./visual-event-groups.ts";
import { formatTurkishDateTime } from "../date-utils.ts";
import { normalizeBirthMoment } from "../natal/birth-moment.ts";
import type { NatalReadyBirthday } from "../natal/types.ts";
import { loadBirthSky } from "../birthday-cache.ts";
import type { ObserverLocation } from "./observer-location.ts";
import { calculateSkyProjection, type SkyProjection } from "./sky-projection.ts";
import { SkyProjectionView } from "./SkyProjectionView.tsx";
import { SkyVisualShareSheet } from "./SkyVisualShareSheet.tsx";
import type { SkyVisualShareInput } from "./sky-share-renderer.ts";
import { formatVisualSkyEventWindow, uniqueVisualSkyEvents, type VisualSkyEvent } from "./visual-sky-events.ts";

function InternalSkyHeader({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return <header className="internal-header"><button type="button" onClick={onBack} aria-label="Geri dön">‹</button><div><h2>{title}</h2><p>{subtitle}</p></div></header>;
}

function shortPlace(value: string) {
  const parts = value.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length > 2 ? `${parts[0]}, ${parts.at(-1)}` : parts.join(", ");
}

export function BirthSkyScreen({ person, onBack, onMessage }: { person: NatalReadyBirthday; onBack: () => void; onMessage: (message: string) => void }) {
  const instant = useMemo(() => normalizeBirthMoment({ year: person.year, month: person.month, day: person.day, time: person.birthTime, timeZoneId: person.birthTimeZoneId }), [person]);
  const [result, setResult] = useState<{ person: NatalReadyBirthday; projection?: SkyProjection; error?: string }>();
  useEffect(() => {
    let disposed = false;
    void Promise.resolve().then(() => loadBirthSky(person, instant)).then(projection => {
      if (!disposed) setResult({ person, projection });
    }).catch(() => {
      if (!disposed) setResult({ person, error: "Kişi doğrulanamadı. Listeyi yenileyin." });
    });
    return () => { disposed = true; };
  }, [instant, person]);
  const projection = result?.person === person ? result.projection : undefined;
  const [shareInput, setShareInput] = useState<SkyVisualShareInput | null>(null);
  if (!projection) return <section className="birth-sky-screen">
    <InternalSkyHeader title={person.name} subtitle="Doğum Gökyüzü" onBack={onBack} />
    <p role="status">{result?.person === person && result.error || "Doğum gökyüzü hazırlanıyor…"}</p>
  </section>;
  const dateText = new Intl.DateTimeFormat("tr-TR", { timeZone: person.birthTimeZoneId, day: "numeric", month: "long", year: "numeric" }).format(instant);
  const place = shortPlace(person.placeDisplayName ?? person.birthPlace);
  return <section className="birth-sky-screen" aria-labelledby="birth-sky-title">
    <InternalSkyHeader title={person.name} subtitle="Doğum Gökyüzü" onBack={onBack} />
    <div className="birth-sky-summary"><h3 id="birth-sky-title">{person.name}</h3><strong>{dateText} · {person.birthTime}</strong><span>{place}</span>{person.placeDisplayName && <LocationAttribution />}</div>
    <SkyProjectionView projection={projection} label={`${person.name} doğum anı gökyüzü`} />
    <div className="sky-screen-actions"><button type="button" className="secondary-button" onClick={() => setShareInput({ kind: "birth", title: person.name, subtitle: `${dateText} · ${person.birthTime}`, location: place, geocoded: !!person.placeDisplayName, projection })}>Kaydet</button><button type="button" className="primary-button" onClick={() => setShareInput({ kind: "birth", title: person.name, subtitle: `${dateText} · ${person.birthTime}`, location: place, geocoded: !!person.placeDisplayName, projection })}>Paylaş</button></div>
    {shareInput && <SkyVisualShareSheet input={shareInput} onClose={() => setShareInput(null)} onMessage={onMessage} />}
  </section>;
}

export function VisualSkyPanel({ now, location, events, focusEventId, onFocusHandled, onMessage }: {
  now: Date;
  location?: ObserverLocation;
  events: VisualSkyEvent[];
  focusEventId?: string | null;
  onFocusHandled?: () => void;
  onMessage: (message: string) => void;
}) {
  const [showCurrent, setShowCurrent] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shareInput, setShareInput] = useState<SkyVisualShareInput | null>(null);
  const visibleEvents = useMemo(() => uniqueVisualSkyEvents(events), [events]);
  const groups = useMemo(() => groupVisualSkyEvents(visibleEvents, location?.timezone ?? "Europe/Istanbul"), [visibleEvents, location?.timezone]);
  const currentProjection = useMemo(() => location && showCurrent ? calculateSkyProjection(now, location) : undefined, [location, now, showCurrent]);
  const effectiveSelectedId = focusEventId ?? selectedId;
  const selected = effectiveSelectedId ? visibleEvents.find((event) => event.id === effectiveSelectedId) : undefined;
  const selectedProjection = useMemo(() => selected && location ? (selected.projection ?? calculateSkyProjection(selected.bestAt, location)) : undefined, [location, selected]);
  if (!location) return <section className="astro-panel visual-sky-panel" aria-labelledby="visual-sky-title"><div className="astro-panel-head"><h3 id="visual-sky-title">Görsel Gökyüzü</h3></div><div className="visual-sky-empty"><strong>Gökyüzü konumu gerekli</strong><p>Ayarlar → Gökyüzü Konumu alanından manuel şehir seçin. GPS izni istenmez.</p></div></section>;
  if (selected && selectedProjection) {
    const group = groups.find((item) => item.occurrences.some((event) => event.id === selected.id));
    const highlighted = new Set(selected.objects.map((object) => object.id));
    const date = new Intl.DateTimeFormat("tr-TR", { timeZone: location.timezone, day: "numeric", month: "long", year: "numeric" }).format(selected.bestAt);
    const best = new Intl.DateTimeFormat("tr-TR", { timeZone: location.timezone, hour: "2-digit", minute: "2-digit" }).format(selected.bestAt);
    const share = (): SkyVisualShareInput => ({ kind: "event", title: selected.title, subtitle: `${date} · En iyi ${best}`, location: location.name, projection: selectedProjection, detail: selected.objects.map((object) => object.name).join(" · "), highlightedIds: selected.objects.map((object) => object.id) });
    return <section className="astro-panel visual-event-detail" aria-labelledby="visual-event-detail-title"><button type="button" className="inline-back" onClick={() => { setSelectedId(null); onFocusHandled?.(); }}>‹ Olaylara dön</button><div className="visual-event-heading"><small>ÖZEL GÖKYÜZÜ OLAYI</small><h3 id="visual-event-detail-title">{selected.title}</h3><p>{formatVisualSkyEventWindow(selected, location.timezone)} · En iyi {best}</p></div>{group && group.occurrences.length > 1 && <div className="visual-occurrences" role="group" aria-label="Günlük gözlem aralıkları"><strong>{group.occurrences.length} gece · Gün seçin</strong>{group.occurrences.map((event) => <button type="button" key={event.id} aria-pressed={selected.id === event.id} onClick={() => { setSelectedId(event.id); onFocusHandled?.(); }}><time dateTime={event.startAt.toISOString()}>{formatVisualSkyEventWindow(event, location.timezone)}</time></button>)}</div>}<div className="visual-event-object-list">{selected.objects.map((object) => <span key={object.id}>{object.glyph} {object.name}</span>)}</div>{selected.direction && <p className="visual-event-note">Yön: {selected.direction}</p>}{selected.opticalNote && <p className="visual-event-note">{selected.opticalNote}</p>}<SkyProjectionView projection={selectedProjection} highlightedIds={highlighted} label={`${selected.title} gökyüzü projeksiyonu`} /><div className="sky-screen-actions"><button type="button" className="secondary-button" onClick={() => setShareInput(share())}>Kaydet</button><button type="button" className="primary-button" onClick={() => setShareInput(share())}>Paylaş</button></div>{shareInput && <SkyVisualShareSheet input={shareInput} onClose={() => setShareInput(null)} onMessage={onMessage} />}</section>;
  }
  return <section className="astro-panel visual-sky-panel" aria-labelledby="visual-sky-title">
    <div className="astro-panel-head"><div><h3 id="visual-sky-title">Görsel Gökyüzü</h3><small>{location.displayName}</small><LocationAttribution /></div><button type="button" className="visual-sky-toggle" onClick={() => setShowCurrent((value) => !value)}>{showCurrent ? "Kapat" : "Göster"}</button></div>
    {showCurrent && currentProjection && <><SkyProjectionView projection={currentProjection} /><p className="visual-event-note">{formatTurkishDateTime(now)} · {currentProjection.sunAltitude <= -6 ? "Karanlık gökyüzü" : "Güneş ufka yakın veya üzerinde"}</p></>}
    <div className="visual-events-list"><div><h4>Görsel Gökyüzü Olayları</h4><span>{groups.length}</span></div>{groups.length ? groups.map((group) => { const event = group.occurrences[0]; return <button type="button" key={group.id} onClick={() => setSelectedId(event.id)}><span><strong>{event.title}</strong><small>{event.objects.map((object) => object.name).join(" · ")}</small></span><span className="visual-group-window">{formatVisualEventGroup(group, location.timezone)}</span>{group.occurrences.length > 1 && <small className="visual-night-count">{group.occurrences.length} gece</small>}</button>; }) : <p className="visual-sky-no-event">Yakın dönemde konservatif eşikleri geçen özel bir olay bulunmadı.</p>}</div>
  </section>;
}
