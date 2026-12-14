// Draws the glyph: VULLKI's amphora (design #4) as a bare silver vase, no tile, measured
// off design/icon-source.jpg (1536 px; the coordinates below are that image's). It is the
// icon wherever Chrome shows it small: the toolbar (16-32), the extensions page (48) and
// the userscript. The full art stays in icons/icon-128 (Web Store, install dialog), big
// enough for its texture and strands, which turn to noise at these sizes.
//
// Each size has its own weights, like any icon family. At 16 px a detail thinner than a
// pixel disappears, so the handles get heavier and sit lower (the neck must rise clear
// of them, or the vase reads as a shield). The art's window is left out: with the two
// handle holes it reads as a face at 16 px. Compared on 2026-12-14, solid won over the
// diamond window and a slim Λ slit; both are still here as options.
//   node scripts/glyph.mjs            writes extension/icons/glyph-16/24/32/48.png
//   node scripts/glyph.mjs --preview  also writes the outline over the art to dist/
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const C = 768; // the vase's centre line
const TOP = 390; // the rim
const FOOT = 1296;

// handle: stroke width. drop: how far below the art's handles they sit. rim: lip height.
// window: 'diamond' (the art's opening), 'slit' (a slim Λ) or 'none'. edge: the dark
// hairline that keeps the glyph's shape on a light toolbar or page.
export const WEIGHTS = {
  16: { handle: 74, drop: 70, rim: 64, window: 'none', slitTop: 640, slitHalf: 66, edge: 40 },
  24: { handle: 54, drop: 45, rim: 50, window: 'none', slitTop: 560, slitHalf: 62, edge: 30 },
  32: { handle: 42, drop: 25, rim: 42, window: 'none', slitTop: 520, slitHalf: 58, edge: 24 },
  48: { handle: 34, drop: 12, rim: 36, window: 'none', slitTop: 480, slitHalf: 54, edge: 18 },
};

export function svg(size, w) {
  const x = (v, m) => (m ? 2 * C - v : v);
  // Body: rim lip, neck, the panels sweeping out to the shoulders, the kink where the
  // V frame starts, the foot.
  const outline = `M640,${TOP} L896,${TOP} L${x(690, 1)},${TOP + w.rim}
    C${x(702, 1)},470 ${x(702, 1)},540 ${x(700, 1)},575
    C${x(690, 1)},660 ${x(560, 1)},740 ${x(461, 1)},835
    L${x(560, 1)},1092 L788,${FOOT} L748,${FOOT} L560,1092 L461,835
    C560,740 690,660 700,575 C702,540 702,470 690,${TOP + w.rim} Z`;

  let opening = '';
  if (w.window === 'diamond') {
    const k = w.inset;
    const pts = [[C, w.windowTop], [C + 176 * k, 1050 + 54 * k], [C, 1050 + 206 * k], [C - 176 * k, 1050 + 54 * k]];
    opening = `M${pts.map((p) => p.join(',')).join(' L')}Z`;
  } else if (w.window === 'slit') {
    opening = `M${C},${w.slitTop} L${C + w.slitHalf},1176 L${C - w.slitHalf},1176Z`;
  }

  // Handles: from the neck, rising out to a rounded corner, down to the shoulder.
  const d = w.drop;
  const handle = (m) => `M${x(690, m)},${464 + d} L${x(518, m)},${430 + d} Q${x(474, m)},${421 + d} ${x(474, m)},${466 + d}
    L${x(480, m)},${704 + d * 0.4} Q${x(484, m)},${752 + d * 0.4} ${x(536, m)},${782 + d * 0.4}`;
  const handles = handle(false) + handle(true);

  // A square view around the vase, its full height filling the icon.
  const side = FOOT - TOP + w.edge * 2 + 6;
  const view = [C - side / 2, TOP - w.edge - 3, side, side];
  const fill = `<linearGradient id="s" x1="0" y1="${TOP}" x2="0" y2="${FOOT}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f0f0f0"/><stop offset="0.45" stop-color="#c8c8c8"/><stop offset="1" stop-color="#7e7e7e"/>
    </linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${view.join(' ')}">
  <defs>${fill}</defs>
  <g stroke="rgba(0,0,0,0.55)" stroke-linejoin="round" stroke-linecap="round" fill="none">
    <path d="${outline} ${opening}" stroke-width="${w.edge * 2}"/>
    <path d="${handles}" stroke-width="${w.handle + w.edge * 2}"/>
  </g>
  <path d="${outline} ${opening}" fill="url(#s)" fill-rule="evenodd"/>
  <path d="${handles}" fill="none" stroke="url(#s)" stroke-width="${w.handle}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
}

export async function render(page, markup, size) {
  return page.evaluate(async ({ markup, size }) => {
    const img = await new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.src = `data:image/svg+xml;base64,${btoa(markup)}`; });
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(img, 0, 0, size, size);
    return c.toDataURL('image/png').split(',')[1];
  }, { markup, size });
}

if (process.argv[1].endsWith('glyph.mjs')) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [size, weights] of Object.entries(WEIGHTS)) {
    const png = await render(page, svg(+size, weights), +size);
    writeFileSync(new URL(`../extension/icons/glyph-${size}.png`, import.meta.url), Buffer.from(png, 'base64'));
    console.log(`extension/icons/glyph-${size}.png`);
  }

  if (process.argv.includes('--preview')) {
    // The 32 px shape drawn over the art at full size, to check the fit.
    const art = `data:image/jpeg;base64,${readFileSync(new URL('../design/icon-source.jpg', import.meta.url)).toString('base64')}`;
    const shape = svg(1536, WEIGHTS[32]).replace(/viewBox="[^"]+"/, 'viewBox="0 0 1536 1536"')
      .replace(/fill="url\(#s\)"/g, 'fill="rgba(255,60,60,0.28)"').replace(/stroke="url\(#s\)"/, 'stroke="rgba(255,60,60,0.55)"');
    await page.setViewportSize({ width: 1536, height: 1536 });
    await page.setContent(`<body style="margin:0;background:#000"><img src="${art}" style="position:absolute;inset:0;filter:brightness(1.6)">
      <div style="position:absolute;inset:0">${shape}</div></body>`);
    mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
    await page.screenshot({ path: new URL('../dist/glyph-fit.png', import.meta.url).pathname.slice(1), clip: { x: 400, y: 340, width: 740, height: 990 } });
    console.log('dist/glyph-fit.png');
  }
  await browser.close();
}
