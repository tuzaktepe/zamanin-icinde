import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const screens = fs.readFileSync(new URL("../app/natal/NatalScreens.tsx", import.meta.url), "utf8");
const settings = fs.readFileSync(new URL("../app/natal/NatalSettingsPanel.tsx", import.meta.url), "utf8");

test("birthday rows expose natal navigation only through the shared readiness rule", () => {
  assert.match(page, /onNatal=\{isNatalReady\(item\)/);
  assert.match(page, /event\.stopPropagation\(\)/);
  assert.match(page, /kind: "detail"/);
  assert.match(page, /kind: "natal"/);
});

test("natal screen has only chart/table views and the compact table columns", () => {
  assert.match(screens, />Harita<\/button>/);
  assert.match(screens, />Tablo<\/button>/);
  assert.match(screens, /GEZEGEN<\/span><span>BURÇ<\/span><span>DERECE<\/span><span>EV/);
  assert.doesNotMatch(screens, />Hız</);
  assert.doesNotMatch(screens, />Deklinasyon</);
  assert.match(screens, /AÇI NOKTALARI/);
});

test("natal V2 wheel derece ringi, major aspects ve gerçek görünürlük ayarını kullanır", () => {
  assert.match(screens, /Array\.from\(\{ length: 360 \}/);
  assert.match(screens, /calculateMajorAspects\(visibleObjects\)/);
  assert.match(screens, /className=\{`aspect-line \$\{aspect\.type\}`\}/);
  assert.match(screens, /layoutNatalMarkers/);
  assert.match(screens, /formatDegreeMinute\(object\.signDegree, object\.signMinute\)/);
  assert.match(screens, /settings\.visible\.ascendant/);
  assert.match(screens, /settings\.visible\.midheaven/);
  assert.match(settings, /Doğum Haritası/);
  assert.match(settings, /Varsayılana Dön/);
  assert.match(settings, /entry\.calculable/);
});

test("natal chart görüntüleme katmanı 1–4x zoom, pan, çift dokunma ve manuel kontroller sunar", () => {
  assert.match(screens, /Math\.min\(4, Math\.max\(1, next\.scale\)\)/);
  assert.match(screens, /onPointerDown=\{handlePointerDown\}/);
  assert.match(screens, /onPointerMove=\{handlePointerMove\}/);
  assert.match(screens, /onDoubleClick=\{resetGestureView\}/);
  assert.match(screens, /aria-label="Yakınlaştır"/);
  assert.match(screens, /aria-label="Uzaklaştır"/);
  assert.match(screens, />Reset<\/button>/);
  assert.match(screens, /className="natal-wheel-canvas"/);
});

test("natal seçim vurgusu koordinat ve hitbox katmanını değiştirmeden semantik durum taşır", () => {
  assert.match(screens, /selectedObjectId === object\.id \? " selected"/);
  assert.match(screens, /className="natal-hit-target"/);
  assert.match(screens, /data-natal-object=\{object\.id\}/);
  assert.match(screens, /id="birthday-detail-title" dir="auto"/);
  assert.match(screens, /className="planet-glyph"/);
  assert.match(screens, /data-natal-object=\{object\.id\} role="row"/);
});
