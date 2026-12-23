"use client";

import { LocationAttribution } from "../LocationAttribution";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { calendarDayDifference, currentBirthdayAge, formatBirthdayDate, nextBirthday } from "../date-utils.ts";
import type { Birthday } from "../storage.ts";
import { calculateMajorAspects } from "./aspects.ts";
import { readOrCalculateNatalChart } from "./cache.ts";
import { personCacheGuard } from "../birthday-cache.ts";
import { getNatalChartEngine } from "./swiss-ephemeris-adapter.ts";
import { visibleNatalObjects, type NatalDisplaySettings } from "./registry.ts";
import { formatDegreeMinute, normalizeLongitude, ZODIAC_GLYPHS } from "./zodiac.ts";
import type { NatalChartData, NatalPlanet, NatalReadyBirthday } from "./types.ts";

export function NatalChartIcon({ size = 24 }: { size?: number }) {
  return <svg className="natal-chart-icon" viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
    <circle cx="16" cy="16" r="13" /><circle cx="16" cy="16" r="7.5" />
    {Array.from({ length: 12 }, (_, index) => { const angle = index * Math.PI / 6; return <line key={index} x1={16 + Math.cos(angle) * 7.5} y1={16 + Math.sin(angle) * 7.5} x2={16 + Math.cos(angle) * 13} y2={16 + Math.sin(angle) * 13} />; })}
    <circle cx="16" cy="16" r="1.5" fill="currentColor" stroke="none" />
  </svg>;
}

function InternalHeader({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return <header className="internal-header"><button type="button" onClick={onBack} aria-label="Geri dön">‹</button><div><h2>{title}</h2><p>{subtitle}</p></div></header>;
}

export function BirthdayDetailScreen({ person, now, onBack, onEdit, onOpenNatal, onOpenBirthSky }: { person: Birthday; now: Date; onBack: () => void; onEdit: () => void; onOpenNatal?: () => void; onOpenBirthSky?: () => void }) {
  const age = currentBirthdayAge(person, now);
  const upcoming = nextBirthday(person, now);
  return <section className="birthday-detail" aria-labelledby="birthday-detail-title">
    <InternalHeader title={person.name} subtitle="Kişi detayı" onBack={onBack} />
    <div className="person-hero"><span aria-hidden="true">{person.name.trim().charAt(0).toLocaleUpperCase("tr-TR")}</span><div><h3 id="birthday-detail-title" dir="auto">{person.name}</h3><p>{formatBirthdayDate(person)}</p></div></div>
    <dl className="person-facts">
      <div><dt>Doğum tarihi</dt><dd>{formatBirthdayDate(person)}</dd></div>
      {age !== undefined && <div><dt>Yaş</dt><dd>{age}</dd></div>}
      <div><dt>Yaklaşan doğum günü</dt><dd>{new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(upcoming.next)}</dd></div>
      <div><dt>Kalan gün</dt><dd>{Math.max(0, calendarDayDifference(upcoming.next, now))}</dd></div>
      {person.birthTime && <div><dt>Doğum saati</dt><dd>{person.birthTime}</dd></div>}
      {person.birthPlace && <div><dt>Doğum yeri</dt><dd>{person.placeDisplayName ?? person.birthPlace}</dd></div>}
    </dl>
    {person.placeDisplayName && <LocationAttribution />}
    {onOpenNatal && <button type="button" className="natal-primary-action" onClick={onOpenNatal}><NatalChartIcon size={28} /><span><strong>Doğum Haritası</strong><small>Tropikal · Placidus</small></span><b>›</b></button>}
    {onOpenBirthSky && <button type="button" className="natal-primary-action birth-sky-action" onClick={onOpenBirthSky}><span className="birth-sky-action-icon" aria-hidden="true">✦</span><span><strong>Doğum Gökyüzü</strong><small>Doğum anı · Ufuk · Samanyolu</small></span><b>›</b></button>}
    <button type="button" className="secondary-button person-edit-action" onClick={onEdit}>Bilgileri düzenle</button>
  </section>;
}

function pointAtScreenAngle(degrees: number, radius: number, center = 200) {
  const radians = degrees * Math.PI / 180;
  return { x: center + Math.cos(radians) * radius, y: center - Math.sin(radians) * radius };
}

function screenAngle(longitude: number, ascendant: number) {
  return normalizeLongitude(180 - normalizeLongitude(longitude - ascendant));
}

function point(longitude: number, radius: number, ascendant: number) {
  return pointAtScreenAngle(screenAngle(longitude, ascendant), radius);
}

type WheelMarker = { object: NatalPlanet; actual: { x: number; y: number }; glyph: { x: number; y: number }; degree: { x: number; y: number } };

export function layoutNatalMarkers(objects: readonly NatalPlanet[], ascendant: number): WheelMarker[] {
  const sorted = [...objects].sort((a, b) => screenAngle(a.longitude, ascendant) - screenAngle(b.longitude, ascendant));
  const levels = new Map<string, number>();
  let clusterLevel = 0;
  sorted.forEach((object, index) => {
    const previous = sorted[index - 1];
    const gap = previous ? screenAngle(object.longitude, ascendant) - screenAngle(previous.longitude, ascendant) : 360;
    clusterLevel = gap < 11 ? (clusterLevel + 1) % 3 : 0;
    levels.set(object.id, clusterLevel);
  });
  if (sorted.length > 1) {
    const wrapGap = normalizeLongitude(screenAngle(sorted[0].longitude, ascendant) - screenAngle(sorted.at(-1)!.longitude, ascendant));
    if (wrapGap < 11 && levels.get(sorted[0].id) === levels.get(sorted.at(-1)!.id)) levels.set(sorted[0].id, 1);
  }
  return objects.map((object) => {
    const angle = screenAngle(object.longitude, ascendant);
    const labelRadius = [132, 115, 98][levels.get(object.id) ?? 0];
    return { object, actual: pointAtScreenAngle(angle, 148), glyph: pointAtScreenAngle(angle, labelRadius), degree: pointAtScreenAngle(angle, labelRadius - 13) };
  });
}

function NatalWheel({ data, settings }: { data: NatalChartData; settings: NatalDisplaySettings }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pointerStartsRef = useRef(new Map<number, { x: number; y: number }>());
  const pointerTargetsRef = useRef(new Map<number, string | null>());
  const gestureRef = useRef<{ distance: number; centerX: number; centerY: number; scale: number; x: number; y: number } | null>(null);
  const pinchingRef = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const ascendant = data.angles.ascendant.longitude;
  const visibleObjects = useMemo(() => visibleNatalObjects([...data.planets, ...(data.points ?? [])], settings), [data.planets, data.points, settings]);
  const markers = useMemo(() => layoutNatalMarkers(visibleObjects, ascendant), [ascendant, visibleObjects]);
  const aspects = useMemo(() => settings.showAspects ? calculateMajorAspects(visibleObjects) : [], [settings.showAspects, visibleObjects]);
  const positions = useMemo(() => new Map<string, { x: number; y: number }>(visibleObjects.map((object) => [object.id, point(object.longitude, 69, ascendant)])), [ascendant, visibleObjects]);
  const objectDetails = useMemo(() => new Map<string, { id: string; name: string; sign: string; degree: number; minute: number; retrograde: boolean; house?: number }>([
    ...visibleObjects.map((object) => [object.id, { id: object.id, name: object.name, sign: object.sign, degree: object.signDegree, minute: object.signMinute, retrograde: object.retrograde, house: object.house }] as const),
    ...(settings.visible.ascendant ? [["ascendant", { id: "ascendant", name: "ASC", sign: data.angles.ascendant.sign, degree: data.angles.ascendant.degree, minute: data.angles.ascendant.minute, retrograde: false }] as const] : []),
    ...(settings.visible.midheaven ? [["midheaven", { id: "midheaven", name: "MC", sign: data.angles.midheaven.sign, degree: data.angles.midheaven.degree, minute: data.angles.midheaven.minute, retrograde: false }] as const] : []),
  ]), [data.angles, settings.visible.ascendant, settings.visible.midheaven, visibleObjects]);
  const selectedObject = selectedObjectId ? objectDetails.get(selectedObjectId) : undefined;
  const clampTransform = useCallback((next: { scale: number; x: number; y: number }) => {
    const scale = Math.min(4, Math.max(1, next.scale));
    if (scale === 1) return { scale: 1, x: 0, y: 0 };
    const viewport = viewportRef.current;
    const width = viewport?.clientWidth ?? 0;
    const height = viewport?.clientHeight ?? width;
    const maxX = width * (scale - 1) / 2;
    const maxY = height * (scale - 1) / 2;
    return { scale, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
  }, []);
  const resetTransform = useCallback(() => setTransform({ scale: 1, x: 0, y: 0 }), []);
  const resetGestureView = useCallback(() => {
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = null;
    lastTapRef.current = null;
    setSelectedObjectId(null);
    resetTransform();
  }, [resetTransform]);
  const changeZoom = useCallback((delta: number) => setTransform((current) => clampTransform({ ...current, scale: current.scale + delta })), [clampTransform]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setTransform((current) => clampTransform(current)));
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [clampTransform]);
  useEffect(() => () => { if (tapTimerRef.current) clearTimeout(tapTimerRef.current); }, []);

  function pointerCenter(points: Array<{ x: number; y: number }>) {
    return { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
  }
  function pointerDistance(points: Array<{ x: number; y: number }>) {
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }
  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pointerStartsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pointerTargetsRef.current.set(event.pointerId, (event.target as Element).closest?.("[data-natal-object]")?.getAttribute("data-natal-object") ?? null);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events used by browser QA may not support capture.
    }
    const points = [...pointersRef.current.values()];
    if (points.length === 2) {
      pinchingRef.current = true;
      const center = pointerCenter(points);
      gestureRef.current = { distance: Math.max(1, pointerDistance(points)), centerX: center.x, centerY: center.y, ...transform };
    } else if (points.length === 1) {
      gestureRef.current = { distance: 0, centerX: points[0].x, centerY: points[0].y, ...transform };
    }
  }
  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (points.length >= 2) {
      event.preventDefault();
      const center = pointerCenter(points);
      setTransform(clampTransform({
        scale: gesture.scale * pointerDistance(points) / gesture.distance,
        x: gesture.x + center.x - gesture.centerX,
        y: gesture.y + center.y - gesture.centerY,
      }));
    } else if (points.length === 1 && transform.scale > 1) {
      event.preventDefault();
      setTransform(clampTransform({ ...transform, x: gesture.x + points[0].x - gesture.centerX, y: gesture.y + points[0].y - gesture.centerY }));
    }
  }
  function finishPointer(event: ReactPointerEvent<HTMLDivElement>, allowDoubleTap: boolean) {
    const start = pointerStartsRef.current.get(event.pointerId);
    const targetId = pointerTargetsRef.current.get(event.pointerId) ?? null;
    const wasOnlyPointer = pointersRef.current.size === 1;
    pointersRef.current.delete(event.pointerId);
    pointerStartsRef.current.delete(event.pointerId);
    pointerTargetsRef.current.delete(event.pointerId);
    if (allowDoubleTap && wasOnlyPointer && !pinchingRef.current && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 10) {
      const now = Date.now();
      const last = lastTapRef.current;
      if (last && now - last.time < 320 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 32) {
        if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
        resetGestureView();
        lastTapRef.current = null;
      } else {
        lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
        if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
        tapTimerRef.current = setTimeout(() => {
          if (targetId && objectDetails.has(targetId)) setSelectedObjectId(targetId);
          tapTimerRef.current = null;
        }, 325);
      }
    }
    const points = [...pointersRef.current.values()];
    if (!points.length) {
      gestureRef.current = null;
      pinchingRef.current = false;
    } else {
      gestureRef.current = { distance: 0, centerX: points[0].x, centerY: points[0].y, ...transform };
    }
  }
  return <div className="natal-wheel-frame">
    <div className="natal-wheel-wrap" ref={viewportRef} style={{ touchAction: transform.scale > 1 ? "none" : "pan-y" }} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={(event) => finishPointer(event, true)} onPointerCancel={(event) => finishPointer(event, false)} onDoubleClick={resetGestureView} aria-label={`Doğum haritası yakınlaştırma alanı, ${transform.scale.toFixed(1)} kat`}>
      <div className="natal-wheel-canvas" style={{ transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})` }}><svg className="natal-wheel" viewBox="0 0 400 400" role="img" aria-label="Derece ölçekli, major açılı, gerçek Placidus evli doğum haritası">
      <circle cx="200" cy="200" r="190" className="wheel-outline" /><circle cx="200" cy="200" r="160" className="wheel-ring" /><circle cx="200" cy="200" r="76" className="wheel-center" />
      {Array.from({ length: 360 }, (_, degree) => {
        const outer = point(degree, 190, ascendant);
        const length = degree % 10 === 0 ? 10 : degree % 5 === 0 ? 6.5 : 3;
        const inner = point(degree, 190 - length, ascendant);
        return <line key={`tick-${degree}`} x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} className={`degree-tick ${degree % 10 === 0 ? "major" : degree % 5 === 0 ? "medium" : "minor"}`} />;
      })}
      {Array.from({ length: 12 }, (_, index) => {
        const inner = point(index * 30, 160, ascendant); const outer = point(index * 30, 190, ascendant); const glyphAt = point(index * 30 + 15, 173, ascendant);
        return <g key={`sign-${index}`}><line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} className="zodiac-boundary" /><text x={glyphAt.x} y={glyphAt.y} className="zodiac-glyph">{`${ZODIAC_GLYPHS[index]}\uFE0E`}</text></g>;
      })}
      {data.houses.map((cusp, index) => {
        const inner = point(cusp, 76, ascendant); const outer = point(cusp, 160, ascendant); const next = data.houses[(index + 1) % 12]; const arc = normalizeLongitude(next - cusp); const labelAt = point(cusp + arc / 2, 87, ascendant);
        return <g key={`house-${index}`}><line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} className={`house-cusp ${[0, 3, 6, 9].includes(index) ? "angular" : ""}`} /><text x={labelAt.x} y={labelAt.y} className={`house-number ${[0, 3, 6, 9].includes(index) ? "angular" : ""}`}>{index + 1}</text></g>;
      })}
      {aspects.map((aspect) => { const first = positions.get(aspect.firstId); const second = positions.get(aspect.secondId); return first && second ? <line key={`${aspect.firstId}-${aspect.secondId}-${aspect.type}`} x1={first.x} y1={first.y} x2={second.x} y2={second.y} className={`aspect-line ${aspect.type}`} /> : null; })}
      {markers.map(({ object, actual, glyph, degree }) => <g className={`natal-object-hit${selectedObjectId === object.id ? " selected" : ""}`} data-natal-object={object.id} role="button" tabIndex={0} aria-label={`${object.name} detayını aç`} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedObjectId(object.id); } }} key={object.id}><line x1={actual.x} y1={actual.y} x2={glyph.x} y2={glyph.y} className="planet-leader" /><circle cx={glyph.x} cy={glyph.y} r="13" className="natal-hit-target" /><circle cx={actual.x} cy={actual.y} r="2.6" className="planet-marker" /><text x={glyph.x} y={glyph.y} className="planet-glyph">{object.glyph}</text><text x={degree.x} y={degree.y} className="planet-degree">{formatDegreeMinute(object.signDegree, object.signMinute)}</text></g>)}
      {([settings.visible.ascendant ? ["ASC", data.angles.ascendant.longitude, "asc", "ascendant"] : null, settings.visible.midheaven ? ["MC", data.angles.midheaven.longitude, "mc", "midheaven"] : null] as Array<[string, number, string, string] | null>).filter((value): value is [string, number, string, string] => value !== null).map(([label, longitude, className, id]) => { const inner = point(longitude, 73, ascendant); const outer = point(longitude, 194, ascendant); const textAt = point(longitude, 198, ascendant); return <g className={`natal-object-hit${selectedObjectId === id ? " selected" : ""}`} data-natal-object={id} role="button" tabIndex={0} aria-label={`${label} detayını aç`} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedObjectId(id); } }} key={label}><line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} className={`angle-line ${className}`} /><circle cx={textAt.x} cy={textAt.y} r="13" className="natal-hit-target" /><text x={textAt.x} y={textAt.y} className="angle-label">{label}</text></g>; })}
    </svg></div></div>
    {selectedObject && <div className="natal-object-popover" role="dialog" aria-label={`${selectedObject.name} konumu`}><span className="natal-object-popover-glyph" aria-hidden="true">{selectedObject.name === "ASC" || selectedObject.name === "MC" ? selectedObject.name : visibleObjects.find((object) => object.id === selectedObject.id)?.glyph}</span><div><strong>{selectedObject.name}{selectedObject.retrograde ? " R" : ""}</strong><p>{selectedObject.sign} {formatDegreeMinute(selectedObject.degree, selectedObject.minute)}</p>{selectedObject.house !== undefined && <small>{selectedObject.house}. Ev</small>}</div><button type="button" onClick={() => setSelectedObjectId(null)} aria-label="Detayı kapat">×</button></div>}
    <div className="natal-zoom-controls" role="group" aria-label="Harita yakınlaştırma kontrolleri"><button type="button" onClick={() => changeZoom(.5)} disabled={transform.scale >= 4} aria-label="Yakınlaştır">+</button><button type="button" onClick={() => changeZoom(-.5)} disabled={transform.scale <= 1} aria-label="Uzaklaştır">−</button><button type="button" onClick={resetTransform} disabled={transform.scale === 1 && transform.x === 0 && transform.y === 0}>Reset</button><output aria-live="polite">{transform.scale.toFixed(1)}×</output></div>
    {settings.showAspects && <div className="aspect-legend" aria-label="Açı renkleri"><span className="conjunction">Kavuşum</span><span className="opposition">Karşıt</span><span className="square">Kare</span><span className="trine">Üçgen</span><span className="sextile">Sekstil</span></div>}
  </div>;
}

function TableBlock({ title, objects }: { title?: string; objects: readonly NatalPlanet[] }) {
  if (!objects.length) return null;
  return <section className={title ? "natal-extra-table" : undefined}>{title && <h3>{title}</h3>}<div className="natal-table" role="table" aria-label={title ?? "Gezegen konumları"}>
    <div className="natal-table-head" role="row"><span>GEZEGEN</span><span>BURÇ</span><span>DERECE</span><span>EV</span></div>
    {objects.map((object) => <div className="natal-table-row" data-natal-object={object.id} role="row" key={object.id}><span><i aria-hidden="true">{object.glyph}</i>{object.name}{object.retrograde && <sup aria-label="Retrograde">R</sup>}</span><span>{object.sign}</span><span>{formatDegreeMinute(object.signDegree, object.signMinute)}</span><span>{object.house}</span></div>)}
  </div></section>;
}

function NatalTable({ data, settings }: { data: NatalChartData; settings: NatalDisplaySettings }) {
  const planets = visibleNatalObjects(data.planets, settings);
  const points = visibleNatalObjects(data.points ?? [], settings);
  const showAsc = settings.visible.ascendant; const showMc = settings.visible.midheaven;
  return <><TableBlock objects={planets} /><TableBlock title="EK NOKTALAR" objects={points} />{(showAsc || showMc) && <section className="natal-angles" aria-labelledby="angles-title"><h3 id="angles-title">AÇI NOKTALARI</h3><div>
    {showAsc && <span><b>ASC</b><small>{data.angles.ascendant.sign} {formatDegreeMinute(data.angles.ascendant.degree, data.angles.ascendant.minute)}</small></span>}
    {showMc && <span><b>MC</b><small>{data.angles.midheaven.sign} {formatDegreeMinute(data.angles.midheaven.degree, data.angles.midheaven.minute)}</small></span>}
  </div></section>}</>;
}

function shortPlace(person: NatalReadyBirthday) {
  const raw = (person.placeDisplayName ?? person.birthPlace).replace(/Türkiye Cumhuriyeti/giu, "Türkiye");
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 2) return parts.join(", ");
  return `${parts[0]}, ${parts.at(-1)}`;
}

export function NatalChartScreen({ person, settings, onBack }: { person: NatalReadyBirthday; settings: NatalDisplaySettings; onBack: () => void }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [data, setData] = useState<NatalChartData | null>(null);
  const [error, setError] = useState("");
  const [refreshRequest, setRefreshRequest] = useState(0);
  const refreshPerson = useRef<string | null>(null);
  useEffect(() => {
    let disposed = false;
    const refresh = refreshPerson.current === person.id;
    refreshPerson.current = null;
    queueMicrotask(() => { if (!disposed) { setData(null); setError(""); } });
    void Promise.resolve().then(() => readOrCalculateNatalChart(localStorage, person, async (input) => (await getNatalChartEngine()).calculate(input), refresh, personCacheGuard(person))).then((result) => { if (!disposed) setData(result); }).catch((reason) => { if (!disposed) setError(reason instanceof Error ? reason.message : "Doğum haritası hesaplanamadı."); });
    return () => { disposed = true; };
  }, [person, refreshRequest]);

  return <section className="natal-screen" aria-labelledby="natal-screen-title">
    <InternalHeader title={person.name} subtitle="Doğum Haritası" onBack={onBack} />
    <div className="natal-birth-summary"><strong>{String(person.day).padStart(2, "0")}.{String(person.month).padStart(2, "0")}.{person.year} · {person.birthTime}</strong><span>{shortPlace(person)} · Tropical · Placidus</span>{person.placeDisplayName && <LocationAttribution />}</div>
    <div className="natal-view-toolbar"><div className="natal-view-switch" role="tablist" aria-label="Doğum haritası görünümü"><button type="button" role="tab" aria-selected={view === "chart"} onClick={() => setView("chart")}>Harita</button><button type="button" role="tab" aria-selected={view === "table"} onClick={() => setView("table")}>Tablo</button></div><button type="button" className="natal-refresh" aria-label={`${person.name} doğum haritasını yenile`} title="Haritayı yeniden hesapla" disabled={!data && !error} onClick={() => { refreshPerson.current = person.id; setRefreshRequest((value) => value + 1); }}>↻</button></div>
    {!data && !error && <div className="natal-loading" role="status"><span /><p>Doğum haritası hesaplanıyor…</p></div>}
    {error && <div className="natal-error" role="alert"><strong>Harita oluşturulamadı</strong><p>{error}</p></div>}
    {data && view === "chart" && <NatalWheel data={data} settings={settings} />}
    {data && view === "table" && <NatalTable data={data} settings={settings} />}
  </section>;
}
