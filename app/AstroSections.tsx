"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_ASTRO_SECTION_ORDER, moveAstroSection, normalizeAstroSectionOrder, type AstroSectionId } from "./preferences.ts";

const NAMES: Record<AstroSectionId, string> = { solar: "Canlı Güneş Sistemi", visual: "Görsel Gökyüzü", current: "Anlık Gökyüzü" };
export function AstroSections({ order, onChange, sections }: { order: readonly AstroSectionId[]; onChange: (order: AstroSectionId[]) => void; sections: Record<AstroSectionId, ReactNode> }) {
  const ids = normalizeAstroSectionOrder(order);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; id: AstroSectionId; target: AstroSectionId; startY: number; y: number; moved: boolean } | null>(null);
  const frame = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const [target, setTarget] = useState<AstroSectionId | null>(null);
  const [controls, setControls] = useState<AstroSectionId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);

  function move(id: AstroSectionId, to: AstroSectionId) {
    onChange(moveAstroSection(ids, id, to));
    setAnnouncement(`${NAMES[id]}, ${ids.indexOf(to) + 1}. sıraya taşındı.`);
  }
  function updateTarget() {
    const current = drag.current;
    if (!current || !root.current) return;
    const sections = [...root.current.querySelectorAll<HTMLElement>("[data-astro-section]")];
    const destination = sections.find((section) => { const box = section.getBoundingClientRect(); return current.y >= box.top && current.y <= box.bottom; });
    if (destination) { current.target = destination.dataset.astroSection as AstroSectionId; setTarget(current.target); }
  }
  function scrollFrame() {
    const current = drag.current;
    if (!current) return;
    if (current.moved) {
      const scroller = root.current?.closest(".content");
      const box = scroller?.getBoundingClientRect();
      const top = Math.max(0, box?.top ?? 0), bottom = Math.min(window.innerHeight, box?.bottom ?? window.innerHeight) - 72;
      const amount = current.y < top + 64 ? -7 : current.y > bottom - 64 ? 7 : 0;
      if (amount) {
        if (scroller && scroller.scrollHeight > scroller.clientHeight) scroller.scrollTop += amount;
        else window.scrollBy(0, amount);
        updateTarget();
      }
    }
    frame.current = requestAnimationFrame(scrollFrame);
  }
  function finish(event: React.PointerEvent<HTMLButtonElement>, commit: boolean) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    drag.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    setTarget(null);
    suppressClick.current = current.moved;
    if (commit && current.moved && current.id !== current.target) move(current.id, current.target);
  }

  return <div className="astro-sections" ref={root}>
    <div className="astro-order-tools"><span className="sr-only" id="astro-reorder-help">Tutamacı sürükleyin veya ok tuşlarını kullanın. Sıralama düğmeleri için dokunun.</span><button type="button" onClick={() => { onChange([...DEFAULT_ASTRO_SECTION_ORDER]); setAnnouncement("Varsayılan bölüm sırası geri yüklendi."); }}>Varsayılan sıraya dön</button></div>
    <span className="sr-only" role="status">{announcement}</span>
    {ids.map((id, index) => <div className="astro-section" data-astro-section={id} data-drop-target={target === id} key={id}>
      <div className="astro-section-tools">
        {controls === id && <><span>{NAMES[id]}</span><button type="button" disabled={index === 0} aria-label={`${NAMES[id]}: yukarı taşı`} onClick={() => move(id, ids[index - 1])}>↑</button><button type="button" disabled={index === ids.length - 1} aria-label={`${NAMES[id]}: aşağı taşı`} onClick={() => move(id, ids[index + 1])}>↓</button></>}
        <button type="button" className="astro-drag-handle" aria-label={`${NAMES[id]} sırasını değiştir`} aria-describedby="astro-reorder-help" aria-expanded={controls === id}
          onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } setControls(controls === id ? null : id); }}
          onKeyDown={(event) => { const delta = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0; if (delta) { event.preventDefault(); const to = ids[index + delta]; if (to) move(id, to); } }}
          onPointerDown={(event) => { if (!event.isPrimary || event.button !== 0) return; event.stopPropagation(); suppressClick.current = false; event.currentTarget.setPointerCapture(event.pointerId); drag.current = { pointer: event.pointerId, id, target: id, startY: event.clientY, y: event.clientY, moved: false }; frame.current = requestAnimationFrame(scrollFrame); }}
          onPointerMove={(event) => { if (drag.current?.pointer !== event.pointerId) return; drag.current.y = event.clientY; drag.current.moved ||= Math.abs(event.clientY - drag.current.startY) > 6; if (drag.current.moved) { event.preventDefault(); updateTarget(); } }}
          onPointerUp={(event) => finish(event, true)} onPointerCancel={(event) => finish(event, false)} onLostPointerCapture={(event) => finish(event, false)}><span aria-hidden="true">⠿</span></button>
      </div>
      {sections[id]}
    </div>)}
  </div>;
}
