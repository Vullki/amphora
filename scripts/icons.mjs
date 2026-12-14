// Cuts the store icon from design/icon-source.jpg (VULLKI's amphora, design #4): the
// full art, cropped tight, lifted a little, on a rounded black tile. 128 px keeps the Web
// Store's 16 px of clear space around a 96 px tile. Every smaller size (toolbar,
// extensions page, userscript) is the bare glyph from scripts/glyph.mjs.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const CROP = [355, 363, 830]; // x, y, side of the square around the vase in the source
const LIFT = 'brightness(1.7) contrast(1.15)';
const source = `data:image/jpeg;base64,${readFileSync(new URL('../design/icon-source.jpg', import.meta.url)).toString('base64')}`;

const browser = await chromium.launch();
const page = await browser.newPage();
const pngs = await page.evaluate(async ({ source, CROP, LIFT }) => {
  const img = await new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.src = source; });
  const [sx, sy, side] = CROP;
  // Shrink by halves from 1024 so small sizes stay clean.
  function shrink(size) {
    let src = new OffscreenCanvas(1024, 1024);
    const g = src.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
    g.filter = LIFT; g.drawImage(img, sx, sy, side, side, 0, 0, 1024, 1024);
    for (let cur = 1024; cur / 2 >= size; cur /= 2) {
      const next = new OffscreenCanvas(cur / 2, cur / 2);
      const ng = next.getContext('2d'); ng.imageSmoothingQuality = 'high'; ng.drawImage(src, 0, 0, cur / 2, cur / 2);
      src = next;
    }
    return src;
  }
  const out = {};
  for (const size of [128]) { // the smaller sizes are the glyph (scripts/glyph.mjs)
    const tile = size === 128 ? 96 : size;
    const pad = (size - tile) / 2;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    x.beginPath(); x.roundRect(pad, pad, tile, tile, tile * 0.22); x.clip();
    x.imageSmoothingQuality = 'high'; x.drawImage(shrink(tile), pad, pad, tile, tile);
    out[size] = c.toDataURL('image/png').split(',')[1];
  }
  return out;
}, { source, CROP, LIFT });
await browser.close();

for (const [size, b64] of Object.entries(pngs)) {
  writeFileSync(new URL(`../extension/icons/icon-${size}.png`, import.meta.url), Buffer.from(b64, 'base64'));
  console.log(`extension/icons/icon-${size}.png`);
}
