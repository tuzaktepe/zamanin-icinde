"use client";

import { useEffect, useRef, useState } from "react";
import { hitTestPlanetarium } from "./hit-test.ts";
import type { PlanetariumHouses } from "./placidus-houses.ts";
import { createPlanetariumRenderCache, drawPlanetarium, drawStaticLayer, responsiveDefaultView, rotatePlanetariumView, zoomPlanetariumView, type CanvasPalette, type RenderOptions } from "./canvas-renderer.ts";
import type { PlanetHitTarget, PlanetId, PlanetarySnapshot, PlanetariumMode, PlanetariumPreferences, ViewTransform } from "./types.ts";

type Props = {
  snapshot: PlanetarySnapshot;
  mode: PlanetariumMode;
  preferences: PlanetariumPreferences;
  selectedId?: PlanetId | null;
  onSelect?: (id: PlanetId) => void;
  preview?: boolean;
  active?: boolean;
  reducedMotion?: boolean;
  scrubbing?: boolean;
  onFrame?: (time: number) => void;
  houses?: PlanetariumHouses;
};

const DEFAULT_TRANSFORM: ViewTransform = { zoom: 1, panX: 0, panY: 0, rotation: 0 };
function canvasPalette(): CanvasPalette {
  const styles = getComputedStyle(document.documentElement);
  const value = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    background: dark ? "#070b16" : "#172338",
    backgroundDeep: dark ? "#172238" : "#263d5f",
    text: dark ? "#edf3ff" : "#f7faff",
    muted: dark ? "#9ba8bf" : "#b9c8e0",
    line: dark ? "rgba(158,177,211,.23)" : "rgba(213,226,247,.25)",
    accent: value("--accent", "#7ea8ff"),
  };
}

export function PlanetariumCanvas({ snapshot, mode, preferences, selectedId = null, onSelect, preview = false, active = true, reducedMotion = false, scrubbing = false, onFrame, houses }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef(snapshot);
  const onFrameRef = useRef(onFrame);
  const hitTargets = useRef<PlanetHitTarget[]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ distance?: number; start?: { x: number; y: number }; moved: boolean; pinching?: boolean }>({ moved: false });
  const lastTap = useRef(0);
  const pendingTap = useRef<number | null>(null);
  const usingDefaultTransform = useRef(true);
  const [transform, setTransform] = useState(DEFAULT_TRANSFORM);
  const [size, setSize] = useState({ width: 1, height: 1, dpr: 1 });
  const [renderCache] = useState(createPlanetariumRenderCache);
  useEffect(() => () => { if (pendingTap.current !== null) window.clearTimeout(pendingTap.current); }, []);

  useEffect(() => { snapshotRef.current = snapshot; }, [snapshot]);
  useEffect(() => { onFrameRef.current = onFrame; }, [onFrame]);
  useEffect(() => {
    if (usingDefaultTransform.current) setTransform(responsiveDefaultView(mode, size.width, size.height, preview));
  }, [mode, preview, size.height, size.width]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const resize = () => {
      const rect = wrapper.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const next = { width: Math.max(1, rect.width), height: Math.max(1, rect.height), dpr };
      setSize((current) => current.width === next.width && current.height === next.height && current.dpr === next.dpr ? current : next);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    canvas.width = Math.round(size.width * size.dpr);
    canvas.height = Math.round(size.height * size.dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const staticCanvas = document.createElement("canvas");
    staticCanvas.width = canvas.width;
    staticCanvas.height = canvas.height;
    const staticContext = staticCanvas.getContext("2d");
    if (!staticContext) return;
    staticContext.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    const options: RenderOptions = { mode, preferences, transform, palette: canvasPalette(), selectedId, preview, reducedMotion, houses };
    drawStaticLayer(staticContext, size.width, size.height, options);
    let frame = 0;
    let lastDraw = 0;
    const fps = preferences.lowPower || reducedMotion ? (preview ? 6 : 15) : preview ? 12 : scrubbing ? 60 : 30;
    const interval = 1000 / fps;
    const draw = (time: number) => {
      // rAF timestamps may round just below 16.667/33.333ms; don't lose a whole frame.
      if (document.visibilityState === "visible" && time - lastDraw >= interval - 0.5) {
        lastDraw = time;
        onFrameRef.current?.(time);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(staticCanvas, 0, 0);
        ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
        ctx.translate(transform.panX, transform.panY);
        hitTargets.current = drawPlanetarium(ctx, snapshotRef.current, size.width, size.height, options, time, renderCache).map((target) => ({ ...target, x: target.x + transform.panX, y: target.y + transform.panY, labelRect: target.labelRect ? { ...target.labelRect, x: target.labelRect.x + transform.panX, y: target.labelRect.y + transform.panY } : undefined }));
        const diagnostics = renderCache.layout;
        canvas.dataset.layoutRevision = String(renderCache.revision);
        canvas.dataset.visibleLabels = String(diagnostics?.placements.filter((item) => !item.hidden).length ?? 0);
        canvas.dataset.hiddenLabels = String(diagnostics?.hiddenCount ?? 0);
        canvas.dataset.labelOverlaps = String(diagnostics?.overlapCount ?? 0);
        canvas.dataset.radialLanes = String(renderCache.radialLaneCount);
        canvas.dataset.hitTargets = JSON.stringify(hitTargets.current);
        canvas.dataset.houseLabelOverlaps = String(renderCache.houseLayout?.overlapCount ?? 0);
        canvas.dataset.houseLabels = JSON.stringify(renderCache.houseLayout?.placements.map(({ text, rect }) => ({ text, rect })) ?? []);
      }
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [active, mode, preferences, preview, reducedMotion, scrubbing, renderCache, selectedId, size, transform, houses]);

  function localPoint(event: React.PointerEvent) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function pointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (preview) return;
    if (pendingTap.current !== null) { window.clearTimeout(pendingTap.current); pendingTap.current = null; }
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = localPoint(event);
    pointers.current.set(event.pointerId, point);
    gesture.current = { start: point, moved: false };
    if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()];
      gesture.current.distance = Math.hypot(second.x - first.x, second.y - first.y);
      gesture.current.pinching = true;
    }
  }

  function pointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (preview || !pointers.current.has(event.pointerId)) return;
    const previous = pointers.current.get(event.pointerId)!;
    const point = localPoint(event);
    pointers.current.set(event.pointerId, point);
    const start = gesture.current.start ?? previous;
    if (Math.hypot(point.x - start.x, point.y - start.y) > 6) gesture.current.moved = true;
    if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()];
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      const previousDistance = gesture.current.distance ?? distance;
      usingDefaultTransform.current = false;
      setTransform((current) => zoomPlanetariumView(current, distance / Math.max(1, previousDistance), mode));
      gesture.current.distance = distance;
    } else if (!gesture.current.pinching) {
      const deltaX = point.x - previous.x;
      if (Math.abs(deltaX) > 0.01) {
        usingDefaultTransform.current = false;
        setTransform((current) => ({ ...current, panX: 0, panY: 0, rotation: rotatePlanetariumView(current.rotation, deltaX) }));
      }
    }
  }

  function finishPointer(event: React.PointerEvent<HTMLCanvasElement>, allowTap: boolean) {
    if (preview) return;
    const point = localPoint(event);
    const wasSingle = pointers.current.size === 1;
    pointers.current.delete(event.pointerId);
    if (allowTap && wasSingle && !gesture.current.moved && !gesture.current.pinching) {
      const now = performance.now();
      if (lastTap.current > 0 && now - lastTap.current < 280) {
        usingDefaultTransform.current = true;
        setTransform(responsiveDefaultView(mode, size.width, size.height, preview));
        lastTap.current = 0;
      } else {
        lastTap.current = now;
        const target = hitTestPlanetarium(hitTargets.current, point);
        if (target) pendingTap.current = window.setTimeout(() => { pendingTap.current = null; onSelect?.(target.id); }, 280);
      }
    }
    if (pointers.current.size < 2) {
      gesture.current.distance = undefined;
    }
    if (pointers.current.size === 0) gesture.current.pinching = false;
  }

  return <div className={`planetarium-canvas-wrap${preview ? " preview" : ""}`} ref={wrapperRef}>
    <canvas
      ref={canvasRef}
      className="planetarium-canvas"
      data-render-loop="single-raf"
      data-zoom={transform.zoom.toFixed(3)}
      data-pan-x={transform.panX}
      data-pan-y={transform.panY}
      data-rotation={transform.rotation}
      data-selected-id={selectedId ?? ""}
      data-snapshot-time={snapshot.calculatedAt.toISOString()}
      data-house-time={houses?.calculatedAt.toISOString()}
      data-house-count={houses?.cusps.length ?? 0}
      data-house-cusps={JSON.stringify(houses?.cusps ?? [])}
      data-house-asc={houses?.ascendant}
      data-house-mc={houses?.midheaven}
      role="img"
      aria-label={mode === "orbit" ? "Güneş merkezli şematik gezegen yörüngeleri" : "Dünya merkezli tropikal zodyak halkası"}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={(event) => finishPointer(event, true)}
      onPointerCancel={(event) => finishPointer(event, false)}
    />
  </div>;
}
