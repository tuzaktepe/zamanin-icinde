import { useEffect, useRef, type ReactNode } from "react";

/** Dismiss only a short, stationary gesture that starts and ends on the backdrop. */
export function ModalLayer({ onClose, className = "", children }: { onClose: () => void; className?: string; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; at: number; ready: boolean } | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return <dialog ref={dialogRef} className={`modal-layer ${className}`.trim()} role="presentation"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onPointerDown={(event) => {
      gesture.current = event.target === event.currentTarget && event.isPrimary && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, ready: false } : null;
    }}
    onPointerMove={(event) => {
      const start = gesture.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) gesture.current = null;
    }}
    onPointerCancel={() => { gesture.current = null; }}
    onPointerUp={(event) => {
      const start = gesture.current;
      if (start && start.id === event.pointerId && event.target === event.currentTarget && event.timeStamp - start.at <= 600 && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 10) start.ready = true;
      else gesture.current = null;
    }}
    onClick={(event) => {
      // Consume the completed click before unmounting; never dismiss on pointerdown/up.
      event.stopPropagation();
      const dismiss = event.target === event.currentTarget && gesture.current?.ready;
      gesture.current = null;
      if (dismiss) { event.preventDefault(); onClose(); }
    }}
  >{children}</dialog>;
}
