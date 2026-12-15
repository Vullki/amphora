// Cuts the popup's vase (extension/vessel.webp) from design/icon-source.jpg, the first
// Amphora art (the icon has been design/amphora-icon.svg since 1.0.1). The crop starts at the rim, so the popup's own threads arrive
// where the art's single thread used to, and the art's strands carry on inside.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const CROP = [446, 372, 640, 924]; // x, y, width, height in the 1536 px source (rim to base)
const SIZE = [160, 230]; // drawn at 80 x 115 CSS px, so this is 2x
const LIFT = 'brightness(1.35) contrast(1.1)';
const source = `data:image/jpeg;base64,${readFileSync(new URL('../design/icon-source.jpg', import.meta.url)).toString('base64')}`;

const browser = await chromium.launch();
const page = await browser.newPage();
const webp = await page.evaluate(async ({ source, CROP, SIZE, LIFT }) => {
  const img = await new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.src = source; });
  const [sx, sy, sw, sh] = CROP;
  // Halve in steps from 4x so the thin strands stay clean.
  let src = new OffscreenCanvas(SIZE[0] * 4, SIZE[1] * 4);
  const g = src.getContext('2d');
  g.filter = LIFT;
  g.drawImage(img, sx, sy, sw, sh, 0, 0, src.width, src.height);
  for (let k = 0; k < 2; k += 1) {
    const next = new OffscreenCanvas(src.width / 2, src.height / 2);
    const ng = next.getContext('2d'); ng.imageSmoothingQuality = 'high'; ng.drawImage(src, 0, 0, next.width, next.height);
    src = next;
  }
  const c = document.createElement('canvas'); [c.width, c.height] = SIZE;
  c.getContext('2d').drawImage(src, 0, 0);
  return c.toDataURL('image/webp', 0.9).split(',')[1];
}, { source, CROP, SIZE, LIFT });
await browser.close();

writeFileSync(new URL('../extension/vessel.webp', import.meta.url), Buffer.from(webp, 'base64'));
console.log('extension/vessel.webp');
