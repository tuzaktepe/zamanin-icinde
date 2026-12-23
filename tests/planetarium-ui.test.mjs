import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("Canlı Güneş Sistemi kartı ve tam ekran UI sözleşmesi korunur", async () => {
  const [page, component, canvas, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/planetarium/LiveSolarSystem.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/planetarium/PlanetariumCanvas.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  const renderer = await readFile(new URL("../app/planetarium/canvas-renderer.ts", import.meta.url), "utf8");
  assert.match(page, /<LiveSolarSystemCard now=\{now\} observerLocation=\{observerLocation\} \/>/);
  assert.match(component, /CANLI GÜNEŞ SİSTEMİ/);
  assert.match(component, />YÖRÜNGE</);
  assert.match(component, />ZODYAK</);
  assert.match(component, /Hızlandırılmış astronomik gösterim/);
  assert.match(component, /window\.history\.pushState/);
  assert.match(component, /window\.addEventListener\("popstate"/);
  assert.match(component, /PLANETARIUM_PREFERENCES_KEY/);
  assert.doesNotMatch(component, /simulatedDate:\s*simulatedDate/);
  assert.match(canvas, /new ResizeObserver/);
  assert.match(canvas, /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/);
  assert.match(canvas, /window\.requestAnimationFrame/);
  assert.equal((canvas.match(/frame = window\.requestAnimationFrame\(draw\)/g) ?? []).length, 2);
  assert.match(canvas, /data-render-loop="single-raf"/);
  assert.match(canvas, /data-pan-x=\{transform\.panX\}/);
  assert.match(canvas, /data-rotation=\{transform\.rotation\}/);
  assert.match(canvas, /document\.visibilityState === "visible"/);
  assert.match(canvas, /zoomPlanetariumView\(current, distance \/ Math\.max\(1, previousDistance\), mode\)/);
  assert.doesNotMatch(canvas, /panY: Math\.max|center\.x - previousCenter\.x/);
  assert.match(canvas, /panX: 0/);
  assert.match(canvas, /rotation: 0/);
  assert.match(canvas, /rotatePlanetariumView\(current\.rotation, deltaX\)/);
  assert.match(canvas, /responsiveDefaultView\(mode, size\.width, size\.height, preview\)/);
  assert.match(canvas, /usingDefaultTransform\.current = true/);
  assert.match(component, /Sürükleyerek döndür · İki parmakla yakınlaştır · Çift dokunarak sıfırla/);
  assert.match(renderer, /ZODIAC_NAMES/);
  assert.match(renderer, /zodiacLabelRects/);
  assert.match(renderer, /createZodiacDegreeTicks\(\)/);
  assert.match(renderer, /activeZodiacTicks\(snapshot\)/);
  assert.match(renderer, /activeZodiacDegreeLabels\(snapshot\)/);
  assert.match(renderer, /signLabelRadius = ringRadius -/);
  assert.match(renderer, /if \(width < 80 \|\| height < 80\) return;/);
  assert.match(renderer, /assignRadialLanes/);
  assert.match(renderer, /resolveLabelLayout/);
  assert.doesNotMatch(renderer, /filter\(\(point\) => options\.preferences\.showLabels/);
  assert.match(renderer, /softRects: options\.mode === "zodiac"/);
  assert.match(renderer, /fixedRects: \[\.\.\.badges\.map/);
  assert.doesNotMatch(component, /Gezegen isimlerini göster/);
  assert.match(renderer, /selected\) drawPlanetSurface/);
  assert.match(css, /\.planetarium-dialog \{[^}]*position: fixed;/s);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /touch-action: none/);
  assert.match(css, /@media \(orientation: landscape\) and \(max-height: 500px\)/);
  assert.match(css, /\.planetarium-dialog \{ grid-template-rows: 50px minmax\(0, 1fr\) max\(54px, calc\(30dvh - 50px\)\); \}/);
  assert.match(css, /@media \(max-width: 380px\) and \(orientation: portrait\)/);
});

test("pointer cancel planetaryumda seçim veya çift dokunma üretmez", async () => {
  const canvas = await readFile(new URL("../app/planetarium/PlanetariumCanvas.tsx", import.meta.url), "utf8");
  assert.match(canvas, /function finishPointer\(event:[^,]+, allowTap: boolean\)/);
  assert.match(canvas, /onPointerCancel=\{\(event\) => finishPointer\(event, false\)\}/);
});
