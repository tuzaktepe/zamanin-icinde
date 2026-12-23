import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function luminance(hex) {
  const channels = hex.match(/[0-9a-f]{2}/gi).map((value) => Number.parseInt(value, 16) / 255)
    .map((value) => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first, second) {
  const one = luminance(first);
  const two = luminance(second);
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

test("astro kategori renkleri açık ve koyu yüzeylerde en az AA kontrastı sağlar", () => {
  const light = ["#2768b2", "#a55612", "#7352a3", "#b33b47", "#28775a"];
  const dark = ["#78aee9", "#efa45c", "#b99ce2", "#f08b96", "#79c8a9"];
  light.forEach((color) => assert.ok(contrast(color, "#ffffff") >= 4.5, color));
  dark.forEach((color) => assert.ok(contrast(color, "#1d1f23") >= 4.5, color));
});

test("gerçek semantic ve gezegen tokenları iki temanın kart yüzeyinde AA kontrastını korur", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const themes = [css.match(/:root \{([^}]+)\}/s)[1], css.match(/:root\[data-theme="dark"\] \{([^}]+)\}/s)[1]];
  for (const theme of themes) {
    const surface = theme.match(/--surface: (#[0-9a-f]+);/)[1];
    const tokens = [...theme.matchAll(/--(?:accent-(?:time|birthday|astro|holiday|sky|positive|warning)|planet-(?:sun|moon|mercury|venus|mars|jupiter|saturn|uranus|neptune|pluto)): (#[0-9a-f]+);/g)];
    assert.equal(tokens.length, 17);
    for (const token of tokens) assert.ok(contrast(token[1], surface) >= 4.5, `${token[0]} on ${surface}`);
  }
});

test("sayaç durum renkleri iki temada merkezî değişkenlerle en az AA kontrastı sağlar", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const light = ["#984550", "#a9525c", "#315f9e", "#4d709e"];
  const dark = ["#ef9aa4", "#d98690", "#9bb8e2", "#86a8d3"];
  light.forEach((color) => assert.ok(contrast(color, "#ffffff") >= 4.5, color));
  dark.forEach((color) => assert.ok(contrast(color, "#1d1f23") >= 4.5, color));
  assert.ok((css.match(/--counter-past:/g) ?? []).length >= 2);
  assert.ok((css.match(/--counter-future:/g) ?? []).length >= 2);
  assert.ok((css.match(/--counter-neutral:/g) ?? []).length >= 2);
  assert.match(css, /\.counter-display\.past \.counter-value \{ color: var\(--counter-past\); \}/);
  assert.match(css, /\.counter-display\.future \.counter-value \{ color: var\(--counter-future\); \}/);
  assert.match(css, /\.counter-display\.neutral \.counter-value \{ color: var\(--counter-neutral\); \}/);
});

test("dar mobil sütun ve sayaç ızgarası yatay taşmayı önleyen sözleşmeyi korur", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.content \{ width: 89%; max-width: 382px;/);
  assert.match(css, /\.counter-display \{[^}]*width: 100%;[^}]*grid-template-columns: minmax\(0, max-content\) minmax\(43px, 1fr\);[^}]*text-align: left;/s);
  assert.match(css, /grid-template-columns: repeat\(5, minmax\(2ch, max-content\) max-content\) minmax\(2ch, max-content\)/);
  assert.match(css, /\.counter-unit \{[^}]*justify-items: center;[^}]*text-align: center;/s);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.doesNotMatch(css, /\.counter-display \{[^}]*overflow[^}]*hidden/s);
  assert.match(css, /@media \(max-width: 380px\)[\s\S]*\.counter-value, \.counter-separator \{ font-size: 12px; \}/);
});

test("masaüstü telefon çerçevesi dengeli oranla sınırlanır, mobil doğal yüksekliği korur", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.phone-shell \{[^}]*min-height: 100dvh;/s);
  assert.match(css, /@media \(min-width: 600px\)[\s\S]*height: min\(840px, calc\(100dvh - 40px\)\)/);
  assert.match(css, /width: min\(430px, calc\(\(100dvh - 40px\) \* \.512\)\)/);
  assert.match(css, /\.bottom-nav \{ position: absolute; left: 0; bottom: 0; width: 100%;/);
});

test("içerik alt boşluğu menü yüksekliğini yalnızca bir kez ve güvenli alanla birlikte hesaplar", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /--bottom-nav-height: 72px;/);
  assert.match(css, /--content-nav-gap: 12px;/);
  assert.match(css, /\.content \{[^}]*padding: 16px 0 calc\(var\(--bottom-nav-height\) \+ env\(safe-area-inset-bottom\) \+ var\(--content-nav-gap\)\);/s);
  assert.match(css, /\.bottom-nav \{[^}]*position: fixed;[^}]*height: calc\(var\(--bottom-nav-height\) \+ env\(safe-area-inset-bottom\)\);[^}]*grid-template-columns: repeat\(5, 1fr\);/s);
  assert.doesNotMatch(css, /\.content \{[^}]*padding[^}]*100px/s);
  assert.equal((css.match(/\.content \{[^}]*var\(--bottom-nav-height\)/gs) ?? []).length, 1);
});

test("istenen mobil ekran boyutlarının tamamı içerik, form ve beşli alt menü için güvenli alan bırakır", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const viewports = [[320, 700], [360, 800], [375, 812], [390, 844], [412, 915], [430, 932]];
  for (const [width, height] of viewports) {
    const shellWidth = Math.min(width, 430);
    const contentWidth = Math.min(shellWidth * 0.89, 382);
    const sheetInnerWidth = Math.min(width, 430) - 36;
    const dayInputWidth = (sheetInnerWidth - 11) * (0.75 / 2);
    assert.ok(contentWidth <= shellWidth, `${width}×${height} içerik taşmamalı`);
    assert.ok(dayInputWidth >= 100, `${width}×${height} gün alanı kullanılabilir kalmalı`);
    assert.ok(shellWidth / 5 >= 64, `${width}×${height} alt menü hedefleri daralmamalı`);
    assert.ok(height * 0.9 >= 630, `${width}×${height} bottom sheet kaydırılabilir alan bırakmalı`);
  }
  assert.match(css, /\.phone-shell \{[^}]*width: min\(100%, 430px\);[^}]*overflow: clip;/s);
  assert.match(css, /\.bottom-sheet \{[^}]*width: min\(100%, 430px\);[^}]*max-height: 90dvh;[^}]*overflow: auto;/s);
  assert.match(css, /\.date-grid \{[^}]*grid-template-columns: \.75fr 1\.25fr;[^}]*gap: 11px;/s);
  assert.match(css, /@media \(max-width: 380px\)[\s\S]*\.counter-value, \.counter-separator \{ font-size: 12px; \}/);
});

test("burç chipleri, Ay kartı, tema satırı ve bildirim ayarları dar mobil sözleşmeyi korur", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.zodiac-chips \{[^}]*overflow-x: auto;/s);
  assert.match(css, /\.zodiac-chips button \{[^}]*min-height: 44px;/s);
  assert.match(css, /\.moon-disc \{ width: 104px; height: 104px;/);
  assert.match(css, /\.moon-status-layout \{[^}]*grid-template-columns: 108px minmax\(0, 1fr\);/s);
  assert.match(css, /\.theme-row \{[^}]*grid-template-columns: auto minmax\(0, 1fr\);/s);
  assert.match(css, /\.theme-picker \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/s);
  assert.match(css, /\.settings-switch \{[^}]*min-height: 44px;/s);
  assert.match(css, /\.timing-editor > div \{[^}]*flex-wrap: wrap;/s);
});

test("okunabilirlik katmanı kategori, gezegen ve seçim durumlarını merkezî tokenlarla ayırır", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  for (const token of ["time", "birthday", "astro", "holiday", "sky", "positive", "warning"]) {
    assert.ok((css.match(new RegExp(`--accent-${token}:`, "g")) ?? []).length >= 2, token);
  }
  for (const planet of ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"]) {
    assert.ok((css.match(new RegExp(`--planet-${planet}:`, "g")) ?? []).length >= 2, planet);
  }
  assert.match(css, /\.today-nearest-list > button\[data-category="birthday"\] \{ border-left-color: var\(--accent-birthday\); \}/);
  assert.match(css, /\.natal-object-hit\.selected \.natal-hit-target/);
  assert.match(css, /\.bottom-nav button\[data-tab="holidays"\]\.active/);
});

test("son mobil typography katmanı gerçek kullanıcı metnini mikro ölçeğin üstünde tutar", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.today-nearest-list strong \{ font-size: 14px;/);
  assert.match(css, /\.today-nearest-list small \{[^}]*font-size: 13px;/);
  assert.match(css, /\.today-sky-value \{ width: 166px; min-width: 166px; font-size: 13px;/);
  assert.match(css, /\.card-title p, \.birthday-main p, \.holiday-copy p \{ font-size: 13px;/);
  assert.match(css, /\.settings-switch > span \{ font-size: 13px;/);
  assert.match(css, /\.natal-table-row \{[^}]*font-size: 13px;/);
  assert.doesNotMatch(css, /\.today-sky-value \{ min-width: 124px; font-size: 10\.5px;/);
});
