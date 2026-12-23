import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

function pngSize(buffer) {
  assert.equal(buffer.subarray(1, 4).toString("ascii"), "PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test("Android launcher yoğunlukları, adaptive icon ve themed icon kaynakları geçerlidir", async () => {
  const densities = [
    ["mdpi", 48, 108], ["hdpi", 72, 162], ["xhdpi", 96, 216], ["xxhdpi", 144, 324], ["xxxhdpi", 192, 432],
  ];
  for (const [density, legacy, foreground] of densities) {
    for (const [name, expected] of [["ic_launcher.png", legacy], ["ic_launcher_round.png", legacy], ["ic_launcher_foreground.png", foreground]]) {
      const buffer = await readFile(new URL(`../android/app/src/main/res/mipmap-${density}/${name}`, import.meta.url));
      assert.deepEqual(pngSize(buffer), { width: expected, height: expected });
    }
  }
  const [manifest, adaptive, themed, monochrome, background] = await Promise.all([
    readFile(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/res/mipmap-anydpi-v33/ic_launcher.xml", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/res/drawable/ic_launcher_monochrome.xml", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/res/values/ic_launcher_background.xml", import.meta.url), "utf8"),
  ]);
  assert.match(manifest, /android:icon="@mipmap\/ic_launcher"/);
  assert.match(manifest, /android:roundIcon="@mipmap\/ic_launcher_round"/);
  assert.match(adaptive, /@mipmap\/ic_launcher_foreground/);
  assert.match(themed, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome"/);
  assert.match(monochrome, /<vector/);
  assert.match(background, /#070B16/);
});

test("web ve PWA ikonları aynı kare marka kaynağını kullanır", async () => {
  for (const [file, expected] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180], ["favicon.png", 64]]) {
    const buffer = await readFile(new URL(`../public/${file}`, import.meta.url));
    assert.deepEqual(pngSize(buffer), { width: expected, height: expected });
  }
  const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  assert.equal(manifest.icons.length, 2);
  assert.ok(manifest.icons.every((icon) => icon.purpose.includes("maskable")));
});

