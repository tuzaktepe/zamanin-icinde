import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
const natal = await readFile(new URL("../app/natal/NatalScreens.tsx", import.meta.url), "utf8");
const today = await readFile(new URL("../app/TodayScreen.tsx", import.meta.url), "utf8");
const renderer = await readFile(new URL("../app/sky/sky-share-renderer.ts", import.meta.url), "utf8");

test("Doğum Gökyüzü yalnız ortak natal readiness kuralıyla açılır", () => {
  assert.match(page, /onOpenBirthSky=\{isNatalReady\(birthdayViewPerson\)/);
  assert.match(natal, /Doğum Gökyüzü/);
  assert.match(page, /birthdayView\?\.kind === "birth-sky"/);
});

test("natal kısa tap registry hedefi, drag eşiği, pinch ve pointercancel ayrımı taşır", () => {
  assert.match(natal, /data-natal-object=\{object\.id\}/);
  assert.match(natal, /Math\.hypot\(event\.clientX - start\.x, event\.clientY - start\.y\) < 10/);
  assert.match(natal, /!pinchingRef\.current/);
  assert.match(natal, /onPointerCancel=\{\(event\) => finishPointer\(event, false\)\}/);
  assert.match(natal, /onDoubleClick=\{resetGestureView\}/);
  assert.match(natal, /tapTimerRef\.current = null;[\s\S]*setSelectedObjectId\(null\);[\s\S]*resetTransform\(\)/);
  assert.match(natal, /name: "ASC"/);
  assert.match(natal, /name: "MC"/);
});

test("Bugün özel olay kartını yalnız event verisi varsa render eder", () => {
  assert.match(today, /\{visualSkyEvent && <section className="today-visual-event"/);
  assert.doesNotMatch(today, /Bugün özel olay yok/);
});

test("Doğum ve olay share renderer ortak 1080x1920 ile footer kullanır", () => {
  assert.match(renderer, /SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH/);
  assert.match(renderer, /drawShareFooter\(context\)/);
  assert.match(renderer, /highlightedIds/);
});
