import { Capacitor, registerPlugin } from "@capacitor/core";

const SkyShare = registerPlugin<{
  share(options: { dataUrl: string; filename: string; title: string }): Promise<void>;
  save(options: { dataUrl: string; filename: string }): Promise<void>;
}>("SkyShare");

function pngPayload(canvas: HTMLCanvasElement) {
  return { dataUrl: canvas.toDataURL("image/png", 1), filename: `zamanin-icinde-${new Date().toISOString().slice(0, 10)}.png` };
}

export async function shareSkyPng(canvas: HTMLCanvasElement) {
  const { dataUrl, filename } = pngPayload(canvas);
  if (Capacitor.getPlatform() === "android") {
    await SkyShare.share({ dataUrl, filename, title: "Gökyüzünü paylaş" });
    return;
  }
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  link.click();
}

export async function saveSkyPng(canvas: HTMLCanvasElement) {
  const { dataUrl, filename } = pngPayload(canvas);
  if (Capacitor.getPlatform() === "android") {
    await SkyShare.save({ dataUrl, filename });
    return;
  }
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  link.click();
}
