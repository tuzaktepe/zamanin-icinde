import { useEffect, useRef, useState } from "react";
import { ModalLayer } from "./ModalLayer";
import type { DailySnapshot } from "./daily-snapshot";
import { saveSkyPng, shareSkyPng } from "./native-sky-share";
import { renderShareCard, SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH } from "./share-card-renderer";
import { DEFAULT_SHARE_PREFERENCES, readSharePreferences, SHARE_PREFERENCES_KEY, writeSharePreferences, type SharePreferences, type ShareStyle, type ShareToggles } from "./share-preferences";

const STYLES: Array<{ id: ShareStyle; label: string }> = [
  { id: "zodiac", label: "Zodyak" },
  { id: "minimal", label: "Minimal" },
];
const TOGGLES: Array<{ id: keyof ShareToggles; label: string }> = [
  { id: "moonPhase", label: "Ay fazı" },
  { id: "retrogrades", label: "Retrolar" },
  { id: "moonEvents", label: "Yeniay / Dolunay" },
  { id: "eclipses", label: "Tutulmalar" },
];

export function ShareSkySheet({ snapshot, onClose, onMessage }: {
  snapshot: DailySnapshot;
  onClose: () => void;
  onMessage: (message: string) => void;
}) {
  const [preferences, setPreferences] = useState<SharePreferences>(() => typeof window === "undefined" ? DEFAULT_SHARE_PREFERENCES : readSharePreferences(localStorage.getItem(SHARE_PREFERENCES_KEY)));
  const [busy, setBusy] = useState<"save" | "share" | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => { writeSharePreferences(localStorage, preferences); }, [preferences]);
  useEffect(() => {
    if (!previewRef.current) return;
    renderShareCard(previewRef.current, { snapshot, preferences, theme: document.documentElement.dataset.theme === "light" ? "light" : "dark" }, { width: 270, height: 480 });
  }, [preferences, snapshot]);

  function toggle(id: keyof ShareToggles, checked: boolean) {
    setPreferences((current) => ({ ...current, toggles: { ...current.toggles, [id]: checked } }));
  }

  function createPng() {
    const canvas = document.createElement("canvas");
    renderShareCard(canvas, { snapshot, preferences, theme: document.documentElement.dataset.theme === "light" ? "light" : "dark" });
    if (canvas.width !== SHARE_CARD_WIDTH || canvas.height !== SHARE_CARD_HEIGHT) throw new Error("Paylaşım boyutu oluşturulamadı.");
    return canvas;
  }

  async function output(action: "save" | "share") {
    setBusy(action);
    try {
      const canvas = createPng();
      if (action === "save") {
        await saveSkyPng(canvas);
        onMessage("Görsel galeriye kaydedildi.");
      } else {
        await shareSkyPng(canvas);
        onMessage("Paylaşım menüsü açıldı.");
      }
    } catch (reason) {
      onMessage(reason instanceof Error ? reason.message : action === "save" ? "Görsel galeriye kaydedilemedi." : "Paylaşım görseli oluşturulamadı.");
    } finally { setBusy(null); }
  }

  return <ModalLayer className="share-modal" onClose={onClose}><section className="share-sheet" role="dialog" aria-modal="true" aria-labelledby="share-title">
    <div className="sheet-header"><div><h2 id="share-title">Gökyüzünü Paylaş</h2><p>Özel oluşturulan 9:16 PNG</p></div><button type="button" onClick={onClose} aria-label="Paylaşımı kapat">×</button></div>
    <div className="share-body">
      <div className="share-preview"><canvas ref={previewRef} aria-label="Paylaşım kartı önizlemesi" /></div>
      <div className="share-customize">
        <div className="share-styles" role="radiogroup" aria-label="Paylaşım stili">{STYLES.map((style) => <button type="button" role="radio" aria-checked={preferences.style === style.id} className={preferences.style === style.id ? "selected" : ""} onClick={() => setPreferences((current) => ({ ...current, style: style.id }))} key={style.id}>{style.label}</button>)}</div>
        <div className="share-toggles">{TOGGLES.map((item) => <label key={item.id}><span>{item.label}</span><input type="checkbox" checked={preferences.toggles[item.id]} onChange={(event) => toggle(item.id, event.target.checked)} /><i /></label>)}</div>
      </div>
    </div>
    <div className="share-actions"><button type="button" className="secondary-button" disabled={busy !== null} onClick={() => void output("save")}>{busy === "save" ? "Kaydediliyor…" : "Galeriye Kaydet"}</button><button type="button" className="primary-button" disabled={busy !== null} onClick={() => void output("share")}>{busy === "share" ? "Oluşturuluyor…" : "PNG Oluştur ve Paylaş"}</button></div>
  </section></ModalLayer>;
}
