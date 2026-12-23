"use client";

import { useEffect, useRef, useState } from "react";
import { ModalLayer } from "../ModalLayer";
import { saveSkyPng, shareSkyPng } from "../native-sky-share.ts";
import { renderSkyVisualShareCard, type SkyVisualShareInput } from "./sky-share-renderer.ts";

export function SkyVisualShareSheet({ input, onClose, onMessage }: { input: SkyVisualShareInput; onClose: () => void; onMessage: (message: string) => void }) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState<"save" | "share" | null>(null);
  useEffect(() => { if (previewRef.current) renderSkyVisualShareCard(previewRef.current, input, { width: 360, height: 640 }); }, [input]);
  async function output(action: "save" | "share") {
    setBusy(action);
    try {
      const canvas = document.createElement("canvas");
      renderSkyVisualShareCard(canvas, input);
      if (action === "save") await saveSkyPng(canvas); else await shareSkyPng(canvas);
      onMessage(action === "save" ? "Gökyüzü görseli galeriye kaydedildi." : "Paylaşım hazırlandı.");
    } catch (reason) { onMessage(reason instanceof Error ? reason.message : "Görsel oluşturulamadı."); }
    finally { setBusy(null); }
  }
  return <ModalLayer className="share-modal" onClose={onClose}><section className="share-sheet" role="dialog" aria-modal="true" aria-labelledby="sky-share-title"><div className="sheet-header"><div><h2 id="sky-share-title">{input.kind === "birth" ? "Doğum Gökyüzünü Paylaş" : "Gökyüzü Olayını Paylaş"}</h2><p>1080 × 1920 PNG</p></div><button type="button" onClick={onClose} aria-label="Paylaşımı kapat">×</button></div><div className="share-body"><div className="share-preview"><canvas ref={previewRef} aria-label="Gökyüzü paylaşım kartı önizlemesi" /></div></div><div className="share-actions"><button type="button" className="secondary-button" disabled={busy !== null} onClick={() => void output("save")}>{busy === "save" ? "Kaydediliyor…" : "Galeriye Kaydet"}</button><button type="button" className="primary-button" disabled={busy !== null} onClick={() => void output("share")}>{busy === "share" ? "Oluşturuluyor…" : "PNG Oluştur ve Paylaş"}</button></div></section></ModalLayer>;
}

