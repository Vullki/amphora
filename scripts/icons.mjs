// Makes every icon from VULLKI's Amphora icon: a silver amphora with the Λ window and
// rising smoke, on a carbon tile.
//   128  cut from design/amphora-icon.svg, the full icon at 96 px inside 16 px of clear
//        space, the Web Store's rule; it is the store icon and the install dialog's. It is
//        drawn at 8x and halved three times, which keeps thin silver lines clean.
//   48   the full icon, edge to edge (the extensions page): design/amphora-icon-48.png
//   16, 24, 32  the toolbar: the vase as a plain silhouette on the same tile, drawn pixel by
//        pixel at each size (design/amphora-icon-16/24/32.png). Scaled down, the full icon's
//        vase is six pixels wide at 16 and blurs into a pale shield.
// The PNGs in design/ are VULLKI's own exports and are copied as they are.
//   node scripts/icons.mjs   writes extension/icons/icon-16/24/32/48/128.png
import { chromium } from 'playwright';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const file = (path) => new URL(`../${path}`, import.meta.url);

for (const size of [16, 24, 32, 48]) {
  copyFileSync(file(`design/amphora-icon-${size}.png`), file(`extension/icons/icon-${size}.png`));
  console.log(`extension/icons/icon-${size}.png`);
}

const svg = readFileSync(file('design/amphora-icon.svg'), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
const b64 = await page.evaluate(async ({ svg, size, art }) => {
  const img = new Image();
  img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
  await img.decode();
  let c = new OffscreenCanvas(art * 8, art * 8);
  c.getContext('2d').drawImage(img, 0, 0, art * 8, art * 8);
  for (let cur = art * 8; cur > art; cur /= 2) {
    const next = new OffscreenCanvas(cur / 2, cur / 2);
    const g = next.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, cur / 2, cur / 2);
    c = next;
  }
  const out = document.createElement('canvas');
  out.width = out.height = size;
  out.getContext('2d').drawImage(c, (size - art) / 2, (size - art) / 2);
  return out.toDataURL('image/png').split(',')[1];
}, { svg, size: 128, art: 96 });
await browser.close();
writeFileSync(file('extension/icons/icon-128.png'), Buffer.from(b64, 'base64'));
console.log('extension/icons/icon-128.png');
