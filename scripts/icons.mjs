// Cuts every icon from design/amphora-icon.svg, VULLKI's Amphora icon: a silver amphora
// with the Λ window and rising smoke, on a carbon tile.
//   128  the full icon at 96 px inside 16 px of clear space, the Web Store's rule; it is
//        the store icon and the install dialog's
//   48   the full icon, edge to edge (the extensions page): VULLKI's own export,
//        design/amphora-icon-48.png, copied as it is
//   16, 24, 32  the toolbar cut: the same tile and vase, the vase enlarged to fill the tile,
//        its lines a little heavier, and at 16 without the tall wisp of smoke (a one-pixel line
//        is noise; the small curl at the lip stays).
//        At its own size the full icon's vase is six pixels wide there and blurs.
// Each size is drawn at 8x and halved three times, which keeps thin silver lines clean.
//   node scripts/icons.mjs   writes extension/icons/icon-16/24/32/48/128.png
import { chromium } from 'playwright';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const master = readFileSync(new URL('../design/amphora-icon.svg', import.meta.url), 'utf8');

// scale: the vase's size against the full icon. cy: the point of the vase put at the tile's
// centre (in the 1024 px drawing). stroke: the vase's line weight in its own units (6.65 in
// the master). smoke: whether the wisp above the lip stays.
const TOOLBAR = {
  16: { scale: 1.6, cy: 600, stroke: 120, smoke: false },
  24: { scale: 1.25, cy: 512, stroke: 40, smoke: true },
  32: { scale: 1.22, cy: 512, stroke: 20, smoke: true },
};

// Each edit must find its spot in the master exactly once, or the script stops: a quiet miss
// would ship icons with the old weight or the smoke still in.
function swap(svg, find, replace) {
  const hits = svg.split(find).length - 1;
  if (hits !== 1) throw new Error(`design/amphora-icon.svg changed (${find.slice(0, 40)}: ${hits} matches): update scripts/icons.mjs`);
  return svg.replace(find, () => replace);
}

function toolbarCut({ scale, cy, stroke, smoke }) {
  let svg = swap(master, '<g filter="url(#chrome)">',
    `<g filter="url(#chrome)" transform="translate(512 512) scale(${scale}) translate(-512 ${-cy})">`);
  svg = swap(svg, 'stroke-width="6.65"', `stroke-width="${stroke}"`);
  if (!smoke) svg = swap(svg, svg.match(/<path d="M 1375\.18 209\.174[^>]*>/)?.[0] ?? '<the smoke path>', '');
  return svg;
}

const jobs = [
  ...Object.entries(TOOLBAR).map(([size, cut]) => ({ size: +size, art: +size, svg: toolbarCut(cut) })),
  { size: 128, art: 96, svg: master },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { size, art, svg } of jobs) {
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
  }, { svg, size, art });
  writeFileSync(new URL(`../extension/icons/icon-${size}.png`, import.meta.url), Buffer.from(b64, 'base64'));
  console.log(`extension/icons/icon-${size}.png`);
}
await browser.close();
copyFileSync(new URL('../design/amphora-icon-48.png', import.meta.url), new URL('../extension/icons/icon-48.png', import.meta.url));
console.log('extension/icons/icon-48.png');
