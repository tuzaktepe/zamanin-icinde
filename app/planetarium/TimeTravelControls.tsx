"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ModalLayer } from "../ModalLayer.tsx";
import { clampSimulationTime, formatSimulationTime, PLANETARIUM_TIME_RANGE, rulerInstant, temporalRulerTicks, simulationInputValue, simulationInstantFromInput, TIME_SCALES, type TimeScale } from "./time-travel.ts";

type Props = {
  instant: number;
  timeZone: string;
  collapsed: boolean;
  scale: TimeScale;
  onCollapse: (collapsed: boolean) => void;
  onScale: (scale: TimeScale) => void;
  onBegin: () => void;
  onPreview: (instant: number) => void;
  onCommit: (instant: number) => void;
  onOpenDate: () => void;
};

export function TimeTravelControls({ instant, timeZone, collapsed, scale, onCollapse, onScale, onBegin, onPreview, onCommit, onOpenDate }: Props) {
  const [preview, setPreview] = useState<number | null>(null);
  const gesture = useRef<{ id: number; anchor: number; x: number; width: number; delta: number; value: number } | null>(null);
  const frame = useRef<number | null>(null);
  const { halfWindow, step, edge } = TIME_SCALES[scale];
  const value = preview ?? instant;
  const tickAnchor = Math.floor(value / halfWindow) * halfWindow;
  const ticks = useMemo(() => temporalRulerTicks(tickAnchor, scale, timeZone), [tickAnchor, scale, timeZone]);
  const formatted = formatSimulationTime(value, timeZone);

  useEffect(() => () => { gesture.current = null; if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);

  function sample(event: React.PointerEvent<HTMLDivElement>) {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.id) return;
    drag.delta = event.clientX - drag.x;
    drag.value = rulerInstant(drag.anchor, drag.delta, drag.width, scale);
    if (frame.current === null) frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (gesture.current) { setPreview(gesture.current.value); onPreview(gesture.current.value); }
    });
  }
  function commitGesture() {
    const drag = gesture.current;
    if (!drag) return;
    gesture.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    setPreview(null);
    onCommit(rulerInstant(drag.anchor, drag.delta, drag.width, scale, true));
  }
  function finish(event: React.PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    event.stopPropagation();
    if (event.type === "pointerup") sample(event);
    commitGesture();
  }

  return <div className="planetarium-time-travel" aria-label="Zaman yolculuğu" data-collapsed={collapsed}>
    <div className="time-travel-heading">
      <button type="button" className="time-travel-date" onClick={() => { commitGesture(); onOpenDate(); }} aria-label={`Tarihe git: ${formatted}, ${timeZone}`}>
        <time dateTime={new Date(value).toISOString()}>{formatted}</time><span aria-hidden="true">▾</span>
      </button>
      <button type="button" className="time-travel-collapse" aria-expanded={!collapsed} aria-controls="time-travel-timeline" aria-label={collapsed ? "Zaman çizelgesini aç" : "Zaman çizelgesini gizle"} onClick={() => { commitGesture(); onCollapse(!collapsed); }}><span aria-hidden="true">{collapsed ? "⌃" : "⌄"}</span></button>
    </div>
    {!collapsed && <div id="time-travel-timeline">
      <div className="time-travel-ruler" role="slider" tabIndex={0} aria-label="Simülasyon zamanı" aria-orientation="horizontal" aria-valuemin={PLANETARIUM_TIME_RANGE.min} aria-valuemax={PLANETARIUM_TIME_RANGE.max} aria-valuenow={value} aria-valuetext={`${formatted}, ${timeZone}`} aria-describedby="time-travel-help"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || gesture.current) return;
          event.preventDefault(); event.stopPropagation(); event.currentTarget.focus();
          gesture.current = { id: event.pointerId, anchor: instant, x: event.clientX, width: event.currentTarget.getBoundingClientRect().width, delta: 0, value: instant };
          event.currentTarget.setPointerCapture(event.pointerId);
          setPreview(instant); onBegin();
        }}
        onPointerMove={sample} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
        onKeyDown={(event) => {
          const delta = ({ ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: halfWindow, PageDown: -halfWindow } as Record<string, number>)[event.key];
          const next = event.key === "Home" ? clampSimulationTime(instant - halfWindow) : event.key === "End" ? clampSimulationTime(instant + halfWindow) : delta !== undefined ? clampSimulationTime(instant + delta) : null;
          if (next !== null && !gesture.current) { event.preventDefault(); event.stopPropagation(); onCommit(next); }
        }}>
        <div className="time-travel-track" aria-hidden="true" style={{ transform: `translateX(${(tickAnchor - value) / halfWindow * 50}%)` }}>
          {ticks.map((tick) => <span className="time-travel-tick" key={tick.instant} style={{ left: `${50 + (tick.instant - tickAnchor) / halfWindow * 50}%` }}><i /><span>{tick.label}</span></span>)}
        </div>
        <span className="time-travel-center" aria-hidden="true" /><span className="time-travel-thumb" aria-hidden="true" />
      </div>
      <div className="time-travel-caption" id="time-travel-help"><span>−{edge}</span><span>{value === PLANETARIUM_TIME_RANGE.min || value === PLANETARIUM_TIME_RANGE.max ? "1900–2100 sınırı" : preview !== null ? "Bırakınca bu ana git" : "Cetveli sürükle"}</span><span>+{edge}</span>
        <label className="time-travel-scale"><span className="sr-only">Zaman ölçeği</span><select aria-label="Zaman ölçeği" value={scale} disabled={preview !== null} onChange={(event) => onScale(event.target.value as TimeScale)}>
          {Object.entries(TIME_SCALES).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select></label>
      </div>
    </div>}
  </div>;
}

export function SimulationDateSheet({ instant, timeZone, onCommit, onClose }: { instant: number; timeZone: string; onCommit: (instant: number) => void; onClose: () => void }) {
  const [value, setValue] = useState(() => simulationInputValue(instant, timeZone));
  const [error, setError] = useState("");
  return <ModalLayer className="simulation-date-layer" onClose={onClose}>
    <form className="simulation-date-sheet" aria-labelledby="simulation-date-title" onKeyDown={(event) => event.stopPropagation()} onSubmit={(event) => {
      event.preventDefault();
      try { onCommit(simulationInstantFromInput(value, timeZone)); onClose(); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Tarih çözümlenemedi."); }
    }}>
      <header><h3 id="simulation-date-title">Tarihe git</h3><button type="button" onClick={onClose} aria-label="Tarih seçiciyi kapat">×</button></header>
      <p>Seçili saat dilimi: <strong>{timeZone}</strong></p>
      <label>Tarih ve saat<input type="datetime-local" aria-label="Tarih ve saat" aria-describedby="simulation-date-range simulation-date-error" aria-invalid={Boolean(error)} required step="1" value={value} min={simulationInputValue(PLANETARIUM_TIME_RANGE.min, timeZone)} max={simulationInputValue(PLANETARIUM_TIME_RANGE.max, timeZone)} onChange={(event) => { setValue(event.target.value); setError(""); }} /></label>
      <p id="simulation-date-range">1900–2100 (UTC) · Yaz saati geçişinde belirsiz veya mevcut olmayan saatler kabul edilmez.</p>
      <p id="simulation-date-error" role="alert">{error}</p>
      <button type="submit" className="simulation-date-submit">Bu ana git</button>
    </form>
  </ModalLayer>;
}
