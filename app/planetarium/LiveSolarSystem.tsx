"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatZodiacDegree } from "../astro.ts";
import { calendarRemainingText, formatTurkishDateTime } from "../date-utils.ts";
import { calculatePlanetarySnapshot } from "./astronomy-position-service.ts";
import { PlanetariumCanvas } from "./PlanetariumCanvas.tsx";
import { motionStatusLabel } from "./motion-analyzer.ts";
import { DEFAULT_PLANETARIUM_PREFERENCES, PLANETARIUM_PREFERENCES_KEY, readPlanetariumPreferences } from "./preferences.ts";
import { SIMULATION_RATES, SIMULATION_SPEED_LABELS, SimulationClock } from "../temporal/simulation-clock.ts";
import { ScrubScheduler } from "../temporal/scrub-scheduler.ts";
import { SimulationDateSheet, TimeTravelControls } from "./TimeTravelControls.tsx";
import { clampSimulationTime, formatSimulationTime, PLANETARIUM_TIME_RANGE, simulationTimeZone } from "./time-travel.ts";
import { interpolatePlanetarySnapshots } from "./snapshot-interpolation.ts";
import type { PlanetId, PlanetarySnapshot, PlanetariumPreferences, SimulationSpeed } from "./types.ts";

import type { ObserverLocation } from "../sky/observer-location.ts";
import { usePlanetariumHouses } from "./use-planetarium-houses.ts";

import { useNextIngress } from "./use-next-ingress.ts";

const MINUTE = 60_000;

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

function loadPreferences() {
  try { return readPlanetariumPreferences(localStorage.getItem(PLANETARIUM_PREFERENCES_KEY)); }
  catch { return { ...DEFAULT_PLANETARIUM_PREFERENCES }; }
}

export function LiveSolarSystemCard({ now, observerLocation }: { now: Date; observerLocation?: ObserverLocation }) {
  const [open, setOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const closePlanetarium = useCallback(() => setOpen(false), []);
  const minuteKey = Math.floor(now.getTime() / MINUTE);
  const snapshot = useMemo(() => calculatePlanetarySnapshot(new Date(minuteKey * MINUTE)), [minuteKey]);
  const retrograde = snapshot.bodies.filter((planet) => planet.isRetrograde);

  return <>
    <article className="solar-system-card" aria-labelledby="live-solar-title">
      <button type="button" className="solar-card-open-surface" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="solar-card-heading">
          <span><strong id="live-solar-title">CANLI GÜNEŞ SİSTEMİ</strong><small>Gezegenlerin güncel konumlarını ve hareketlerini izle</small></span>
          <time dateTime={now.toISOString()}>{formatTurkishDateTime(now)}</time>
        </span>
        <PlanetariumCanvas snapshot={snapshot} mode="orbit" preferences={{ ...DEFAULT_PLANETARIUM_PREFERENCES, showLabels: false, showTrails: false }} preview active={!open} reducedMotion={reducedMotion} />
        <span className="solar-card-footer">
          <span className="retro-summary">{retrograde.length ? retrograde.slice(0, 4).map((planet) => <span key={planet.id}>{planet.symbol} {planet.name} <b>R</b></span>) : <span>Retro gezegen yok</span>}</span>
          <b className="open-planetarium-label">Tam ekran aç <span aria-hidden="true">↗</span></b>
        </span>
      </button>
    </article>
    {open && <PlanetariumDialog initialDate={now} observerLocation={observerLocation} onClose={closePlanetarium} />}
  </>;
}

type Timeline = { from: PlanetarySnapshot; to: PlanetarySnapshot };

function sampleDuration(speed: SimulationSpeed, lowPower: boolean) {
  const realWindow = lowPower ? 800 : 400;
  return Math.max(MINUTE, SIMULATION_RATES[speed] * realWindow);
}

function createTimeline(date: Date, speed: SimulationSpeed, lowPower: boolean, previous?: PlanetarySnapshot, playing = true): Timeline {
  const from = calculatePlanetarySnapshot(date, previous);
  const end = clampSimulationTime(date.getTime() + sampleDuration(speed, lowPower));
  const to = playing && end > +date ? calculatePlanetarySnapshot(new Date(end), from) : from;
  return { from, to };
}

function PlanetariumDialog({ initialDate, observerLocation, onClose }: { initialDate: Date; observerLocation?: ObserverLocation; onClose: () => void }) {
  const [preferences, setPreferences] = useState<PlanetariumPreferences>(loadPreferences);
  const [clock] = useState(() => new SimulationClock({ date: initialDate, speed: preferences.speed, live: true, range: PLANETARIUM_TIME_RANGE }));
  const [scrubber] = useState(() => new ScrubScheduler());
  const [simulatedDate, setSimulatedDate] = useState(() => new Date(initialDate));
  const [timeline, setTimeline] = useState(() => createTimeline(initialDate, preferences.speed, preferences.lowPower));
  const timelineRef = useRef(timeline);
  const [selectedId, setSelectedId] = useState<PlanetId | null>(null);
  const selectedRef = useRef<PlanetId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [live, setLive] = useState(() => clock.isLive());
  const [scrubbing, setScrubbing] = useState(false);
  const [timeResetToken, setTimeResetToken] = useState(0);
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const dateSheetRef = useRef(false);
  const timeZone = simulationTimeZone(observerLocation?.timezone);
  const forceClosing = useRef(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => { timelineRef.current = timeline; }, [timeline]);
  useEffect(() => { selectedRef.current = selectedId; }, [selectedId]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  const resetTimeline = useCallback((date: Date, nextPreferences: PlanetariumPreferences = preferences) => {
    const next = createTimeline(date, clock.getSpeed(), nextPreferences.lowPower, timelineRef.current.from, clock.isPlaying());
    timelineRef.current = next;
    setTimeline(next);
    setSimulatedDate(date);
    setPlaying(clock.isPlaying());
    setLive(clock.isLive());
  }, [clock, preferences]);

  useEffect(() => {
    try { localStorage.setItem(PLANETARIUM_PREFERENCES_KEY, JSON.stringify(preferences)); } catch { /* Tercihler geçici olarak bellekte kalır. */ }
  }, [preferences]);

  useEffect(() => {
    window.history.pushState({ ziPlanetarium: true }, "");
    const handleBack = () => {
      if (forceClosing.current) { onClose(); return; }
      if (dateSheetRef.current) { dateSheetRef.current = false; setDateSheetOpen(false); return; }
      if (selectedRef.current) setSelectedId(null);
      else onClose();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (dateSheetRef.current) return;
      if (selectedRef.current) window.history.back();
      else {
        forceClosing.current = true;
        window.history.back();
      }
    };
    window.addEventListener("popstate", handleBack);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("popstate", handleBack);
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);

  const advanceSimulation = useCallback((time: number) => {
    const preview = scrubber.flush(time, reducedMotion || preferences.lowPower ? 200 : 100);
    if (preview !== null) {
      resetTimeline(clock.setSimulationTime(preview, time));
      return;
    }
    if (!clock.isPlaying()) return;
    const date = clock.tick(time);
    const currentTimeline = timelineRef.current;
    if (date < currentTimeline.from.calculatedAt || date >= currentTimeline.to.calculatedAt) {
      const next = createTimeline(date, clock.getSpeed(), preferences.lowPower, currentTimeline.to, clock.isPlaying());
      timelineRef.current = next;
      setTimeline(next);
    }
    setSimulatedDate(date);
    setPlaying(clock.isPlaying());
    setLive(clock.isLive());
  }, [clock, preferences.lowPower, reducedMotion, resetTimeline, scrubber]);

  useEffect(() => {
    const visibility = () => {
      if (document.visibilityState === "hidden") clock.suspend(performance.now());
      else if (clock.isLive()) {
        const date = clock.resetNow(performance.now());
        resetTimeline(date);
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [clock, resetTimeline]);

  const renderedSnapshot = useMemo(
    () => interpolatePlanetarySnapshots(timeline.from, timeline.to, simulatedDate),
    [simulatedDate, timeline],
  );
  const houses = usePlanetariumHouses(simulatedDate, observerLocation, preferences.mode === "zodiac", !playing && !scrubbing);
  const retroCount = renderedSnapshot.bodies.filter((planet) => planet.isRetrograde).length;
  const selected = renderedSnapshot.bodies.find((planet) => planet.id === selectedId) ?? null;

  function selectPlanet(id: PlanetId) {
    if (selectedRef.current === id) { closeDetails(); return; }
    if (!selectedRef.current) window.history.pushState({ ziPlanetarium: true, planet: id }, "");
    setSelectedId(id);
  }

  function closeDetails() {
    if (selectedRef.current) window.history.back();
  }

  function closeDialog() {
    forceClosing.current = true;
    window.history.go(selectedRef.current ? -2 : -1);
  }

  function togglePlayback() {
    setTimeResetToken((token) => token + 1);
    scrubber.cancel(); setScrubbing(false);
    const next = !playing;
    clock.setPlaying(next, performance.now());
    resetTimeline(clock.tick(performance.now()));
  }

  function setSpeed(speed: SimulationSpeed) {
    setTimeResetToken((token) => token + 1);
    scrubber.cancel(); setScrubbing(false);
    const nextPreferences = { ...preferences, speed };
    clock.setSpeed(speed, performance.now());
    setPreferences(nextPreferences);
    resetTimeline(clock.tick(performance.now()), nextPreferences);
  }

  function goNow() {
    setTimeResetToken((token) => token + 1);
    scrubber.cancel();
    setScrubbing(false);
    const date = clock.resetNow(performance.now());
    const next = { ...preferences, speed: "realtime" as const };
    setPreferences(next);
    resetTimeline(date, next);
  }

  function step(direction: -1 | 1) {
    setTimeResetToken((token) => token + 1);
    setScrubbing(false);
    scrubber.cancel();
    const date = clock.shift(direction, performance.now());
    resetTimeline(date);
  }

  function commitTime(instant: number) {
    setScrubbing(false);
    resetTimeline(clock.setSimulationTime(scrubber.commit(instant), performance.now()));
  }

  function openDateSheet() {
    window.history.pushState({ ziPlanetarium: true, timeTravel: true }, "");
    dateSheetRef.current = true;
    setDateSheetOpen(true);
  }

  function updatePreference<K extends keyof PlanetariumPreferences>(key: K, value: PlanetariumPreferences[K]) {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    if (key === "lowPower") resetTimeline(simulatedDate, next);
  }

  return <section className="planetarium-dialog" role="dialog" aria-modal="true" aria-labelledby="planetarium-title" data-simulation-time={simulatedDate.toISOString()} data-live={live} data-playing={playing} data-scrubbing={scrubbing}>
    <div className="planetarium-top">
    <header className="planetarium-header">
      <button type="button" className="planetarium-icon-button" onClick={closeDialog} aria-label="Canlı Güneş Sistemi'ni kapat">←</button>
      <div><h2 id="planetarium-title">CANLI GÜNEŞ SİSTEMİ</h2><span className="planetarium-time-state">{live ? "● CANLI" : "SEÇİLİ ZAMAN"} · {timeZone}</span></div>
      <button type="button" className="planetarium-icon-button" aria-expanded={settingsOpen} aria-controls="planetarium-settings" onClick={() => setSettingsOpen((open) => !open)} aria-label="Görünüm katmanları">⚙</button>
    </header>

    <div className="planetarium-segments" role="group" aria-label="Planetaryum görünümü">
      <button type="button" aria-pressed={preferences.mode === "orbit"} onClick={() => updatePreference("mode", "orbit")}>YÖRÜNGE</button>
      <button type="button" aria-pressed={preferences.mode === "zodiac"} onClick={() => updatePreference("mode", "zodiac")}>ZODYAK</button>
    </div>

    <div className="planetarium-status-row"><p className="planetarium-status" title={preferences.speed !== "realtime" ? "Hızlandırılmış astronomik gösterim" : undefined}>{!playing ? "Duraklatıldı" : live ? "Canlı" : preferences.speed === "realtime" ? "Seçili an · 1×" : "Hızlı akış"} · {renderedSnapshot.bodies.length} cisim · {retroCount} retro</p></div>
    {preferences.mode === "zodiac" && <p className="planetarium-house-status" role="status">{houses.message}</p>}
    </div>

    {settingsOpen && <div className="planetarium-settings" id="planetarium-settings">
      <PlanetariumSwitch label="Etiketler" checked={preferences.showLabels} onChange={(value) => updatePreference("showLabels", value)} />
      <PlanetariumSwitch label="Retro göstergeleri" checked={preferences.showRetroMarkers !== false} onChange={(value) => updatePreference("showRetroMarkers", value)} />
      {preferences.mode === "zodiac" && <PlanetariumSwitch label="Derece etiketleri" checked={preferences.showDegreeLabels !== false} onChange={(value) => updatePreference("showDegreeLabels", value)} />}
      <PlanetariumSwitch label="Hareket izlerini göster" checked={preferences.showTrails} onChange={(value) => updatePreference("showTrails", value)} />
      <PlanetariumSwitch label="Yörünge çizgilerini göster" checked={preferences.showOrbits} onChange={(value) => updatePreference("showOrbits", value)} />
      <PlanetariumSwitch label="Dekoratif gezegen dönüşleri" checked={preferences.decorativeRotation} onChange={(value) => updatePreference("decorativeRotation", value)} />
      <PlanetariumSwitch label="Düşük güç modu" checked={preferences.lowPower} onChange={(value) => updatePreference("lowPower", value)} />
    </div>}

    <div className="planetarium-stage">
      <PlanetariumCanvas snapshot={renderedSnapshot} mode={preferences.mode} preferences={preferences} selectedId={selectedId} onSelect={selectPlanet} reducedMotion={reducedMotion} scrubbing={scrubbing} onFrame={advanceSimulation} houses={preferences.mode === "zodiac" ? houses.data : undefined} />
      <p className="planetarium-science-note">{preferences.mode === "orbit" ? "Yörüngeler ekrana sığması için şematik olarak ölçeklenmiştir." : "Dünya merkezli · Tropikal zodyak · 0° Koç başlangıcı"}</p>
      <p className="planetarium-gesture-note">Sürükleyerek döndür · İki parmakla yakınlaştır · Çift dokunarak sıfırla</p>
    </div>

    <div className="planetarium-object-chips" role="group" aria-label="Gök cismi seçimi">{renderedSnapshot.bodies.map((planet) => <button type="button" key={planet.id} aria-pressed={selectedId === planet.id} onClick={() => selectPlanet(planet.id)}><span style={{ color: planet.visualStyle.color }} aria-hidden="true">{planet.symbol}</span>{planet.name}</button>)}</div>
    <div className="planetarium-selection-slot">{selected ? <PlanetDetailCard key={selected.id} searching={!scrubbing && (!playing || live)} live={live} planet={selected} date={simulatedDate} timeZone={timeZone} mode={preferences.mode} onClose={closeDetails} /> : <p>Konumunu görmek için bir gök cismi seçin.</p>}</div>
    <TimeTravelControls key={timeResetToken} collapsed={preferences.timelineCollapsed === true} scale={preferences.timelineScale ?? "day"} onCollapse={(value) => updatePreference("timelineCollapsed", value)} onScale={(value) => updatePreference("timelineScale", value)} instant={+simulatedDate} timeZone={timeZone} onBegin={() => { clock.pausePlayback(performance.now()); setPlaying(false); setLive(false); setScrubbing(true); }} onPreview={(instant) => scrubber.enqueue(instant)} onCommit={commitTime} onOpenDate={openDateSheet} />
    <div className="planetarium-controls" aria-label="Simülasyon kontrolleri">
      <div className="planetarium-transport">
        <button type="button" onClick={() => step(-1)} aria-label="Simülasyonu geri al">−</button>
        <button type="button" onClick={togglePlayback} aria-label={playing ? "Duraklat" : "Oynat"}>{playing ? "Ⅱ" : "▶"}</button>
        <button type="button" className="now-button" onClick={goNow}>Şimdi</button>
        <button type="button" onClick={() => step(1)} aria-label="Simülasyonu ileri al">+</button>
      </div>
      <label><span>Hız</span><select value={preferences.speed} onChange={(event) => setSpeed(event.target.value as SimulationSpeed)}>{(Object.keys(SIMULATION_SPEED_LABELS) as SimulationSpeed[]).map((speed) => <option value={speed} key={speed}>{SIMULATION_SPEED_LABELS[speed]}</option>)}</select></label>
    </div>

    {dateSheetOpen && <SimulationDateSheet instant={+simulatedDate} timeZone={timeZone} onCommit={commitTime} onClose={() => window.history.back()} />}
  </section>;
}

function PlanetariumSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="planetarium-switch"><span>{label}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i /></label>;
}

function PlanetDetailCard({ planet, date, timeZone, mode, searching, live, onClose }: { planet: PlanetarySnapshot["bodies"][number]; date: Date; timeZone: string; mode: "orbit" | "zodiac"; searching: boolean; live: boolean; onClose: () => void }) {
  const next = useNextIngress(planet.bodyId, planet.name, +date, searching && planet.id !== "earth", live);
  const position = planet.zodiacSign && planet.degreeInSign !== null && planet.minuteInDegree !== null
    ? `${planet.zodiacSign} ${formatZodiacDegree(planet.degreeInSign, planet.minuteInDegree)}`
    : "Jeosantrik görünümün merkezi";
  const signedSpeed = `${planet.speedDegPerDay < 0 ? "−" : "+"}${Math.abs(planet.speedDegPerDay).toFixed(3)}°/gün`;
  const distance = (au: number) => `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: au < .01 ? 5 : 3 }).format(au)} AB`;
  return <aside className="planet-detail-card" aria-label={`${planet.name} ayrıntıları`}>
    <div className="planet-detail-compact"><span className="planet-detail-glyph" style={{ color: planet.visualStyle.color }} aria-hidden="true">{planet.symbol}</span><div><h3>{planet.name}</h3><p><strong>{position}</strong>{planet.id !== "earth" && <span className="planet-detail-motion"> · {motionStatusLabel(planet)}</span>}</p></div></div>
    <details className="planet-detail-more"><summary aria-label={`${planet.name} ek bilgileri`}>⋯</summary><div className="planet-detail-extra">
      <dl className="planet-data-grid">
        {planet.id !== "earth" && <><dt>Açısal hız</dt><dd>{signedSpeed}</dd><dt>Dünya’ya uzaklık</dt><dd>{distance(planet.geocentricDistanceAu)}</dd></>}
        {planet.id !== "sun" && <><dt>Güneş’e uzaklık</dt><dd>{distance(planet.heliocentricPosition.distanceAu)}</dd></>}
      </dl>
      {planet.id !== "earth" && <div className="planet-next-ingress" data-status={next.status}>
        {next.ingress ? <><p>Sonraki geçiş: <strong>{next.ingress.position.text}</strong>{next.ingress.retrograde ? " · Retro dönüş" : ""}</p><p>Giriş: <time dateTime={next.ingress.date.toISOString()}>{formatSimulationTime(+next.ingress.date, timeZone)}</time></p><p>Kalan: <strong>{calendarRemainingText(next.ingress.date, date, timeZone)}</strong></p></>
          : <p role="status">{next.status === "pending" ? "Sonraki geçiş hesaplanıyor…" : next.status === "error" ? "Geçiş şu anda hesaplanamadı." : "Arama / desteklenen tarih sınırına kadar geçiş bulunamadı."}</p>}
      </div>}
      <details className="planet-technical"><summary>Teknik bilgi</summary><p>AB: astronomik birim. Açısal hız ve burç: Dünya merkezli tropikal konum. Uzaklıklar Astronomy Engine vektörlerinden hesaplanır.</p><p>{mode === "orbit" ? "Yörünge: Güneş merkezli J2000 ekliptik çerçeve; görsel ölçek şematiktir." : "Zodyak: tarihin görünür jeosantrik ekliptik boylamı."}</p><time dateTime={date.toISOString()}>{formatSimulationTime(+date, timeZone)} · {timeZone}</time></details>
    </div></details>
    <button type="button" className="detail-close" onClick={onClose} aria-label="Gezegen ayrıntılarını kapat">×</button>
  </aside>;
}
