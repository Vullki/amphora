// Makes the Chrome Web Store images in design/store/ (JPEG, no alpha):
//   marquee-1400x560.jpg      from design/art/banner-wide.png (VULLKI's banner art)
//   promo-440x280.jpg         from design/art/banner.png
//   screenshot-1-1280x800.jpg from design/art/banner.png
//   screenshot-2-1280x800.jpg Claude: the real popup (50 memories, 4 projects) with copy
//   screenshot-3-1280x800.jpg the pour on claude.ai: a frame of the screen recording (design/art/claude-pour.png,
//                             9.4 s into the recording)
//   screenshot-4-1280x800.jpg ChatGPT: the real popup (127 saved memories) with copy
//   screenshot-5-1280x800.jpg what you get: the popup's receipt beside a Markdown file (made-up memories)
// design/art/ holds the source art and is not in git.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const file = (path) => new URL(`../${path}`, import.meta.url);
const dataUrl = (path, type) => `data:${type};base64,${readFileSync(file(path)).toString('base64')}`;
const browser = await chromium.launch();

// Cover-crops an image to the target size (centre crop) and returns JPEG bytes.
async function cut(src, width, height) {
  const page = await browser.newPage();
  const b64 = await page.evaluate(async ({ src, width, height }) => {
    const img = await new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.src = src; });
    const scale = Math.max(width / img.width, height / img.height);
    const w = width / scale; const h = height / scale;
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, width, height);
    return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  }, { src, width, height });
  await page.close();
  return Buffer.from(b64, 'base64');
}

// The real popup page, with Chrome's APIs stood in by made-up answers. `done` clicks
// Markdown and shows the receipt.
async function popupShot({ url, peek, done }) {
  const page = await browser.newPage({ viewport: { width: 340, height: 560 }, deviceScaleFactor: 2 });
  await page.addInitScript(({ url, peek, done }) => {
    window.chrome = {
      runtime: { getManifest: () => ({ version: '0.0.0' }) },
      tabs: { query: async () => [{ id: 1, url }], create: async () => {} },
      scripting: {
        executeScript: async ({ files, args }) => {
          if (files) return [{}];
          const result = args[0] === 'peek'
            ? { ok: true, ...peek }
            : { ok: true, file: { text: '#', mime: 'text/markdown', name: done?.name || 'x.md' }, message: done?.message || '' };
          return [{ result }];
        },
      },
    };
    URL.createObjectURL = () => 'about:blank';
    HTMLAnchorElement.prototype.click = () => {};
  }, { url, peek, done });
  await page.goto(file('extension/popup.html').href);
  await page.locator('#count[data-settled]').waitFor();
  if (done) {
    await page.getByRole('button', { name: /^Markdown/ }).click();
    await page.getByText(/^Downloaded/).waitFor();
  }
  await page.waitForTimeout(900); // threads still drifting in, as people see it
  const height = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().bottom
    + parseFloat(getComputedStyle(document.body).marginBottom || '0')));
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 340, height } });
  await page.close();
  return `data:image/png;base64,${png.toString('base64')}`;
}

const icon = dataUrl('extension/icons/icon-128.png', 'image/png');
const bullets = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

// Copy on the left, the popup on the right: the layout of every product screenshot.
async function productShot(left, popup) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(`<!doctype html><style>
    * { margin: 0; box-sizing: border-box; }
    body { width: 1280px; height: 800px; overflow: hidden; color: #e8e8ea;
      font-family: "Segoe UI", system-ui, sans-serif;
      background: radial-gradient(900px 600px at 78% 50%, #1b1b1e 0%, #070708 60%, #030303 100%); }
    .copy { position: absolute; left: 96px; top: 50%; transform: translateY(-50%); width: 600px; }
    .brand { display: flex; align-items: center; gap: 16px; margin-bottom: 40px; }
    .brand img { width: 56px; height: 56px; }
    .brand span { font-size: 22px; letter-spacing: .42em; color: #d6d6da; }
    h1 { font-size: 54px; line-height: 1.08; font-weight: 600; letter-spacing: -.01em; color: #f4f4f5; }
    ul { list-style: none; padding: 0; margin-top: 36px; display: grid; gap: 16px; }
    li { font-size: 22px; color: #b9b9bf; padding-left: 26px; position: relative; }
    li::before { content: ""; position: absolute; left: 0; top: 12px; width: 10px; height: 2px; background: #c7c7cc; }
    .file { margin-top: 28px; width: 560px; border-radius: 14px; background: #0c0c0e; padding: 18px 22px;
      box-shadow: 0 0 0 1px rgba(255,255,255,.12), 0 30px 80px rgba(0,0,0,.7); }
    .file .name { font: 600 13px "Segoe UI", sans-serif; color: #8d8d94; letter-spacing: .04em; margin-bottom: 10px; }
    .file pre { font: 13.5px/1.42 Consolas, "Cascadia Mono", monospace; color: #d4d4d8; white-space: pre-wrap; }
    .file pre b { color: #f4f4f5; font-weight: 600; }
    .file pre i { color: #8d8d94; font-style: normal; }
    .popup { position: absolute; right: 120px; top: 50%; transform: translateY(-50%); width: 340px; border-radius: 18px;
      box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 40px 120px rgba(0,0,0,.8), 0 0 80px rgba(200,200,215,.06); }
  </style>
  <div class="copy"><div class="brand"><img src="${icon}" alt=""><span>AMPHORA</span></div>${left}</div>
  <img class="popup" src="${popup}" alt="">`);
  await page.waitForLoadState('networkidle');
  const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
  await page.close();
  return jpg;
}

const claudeShot = async () => productShot(
  `<h1>Your Claude memory,<br>all of it.</h1>${bullets([
    'Every memory, grouped the way Claude groups it',
    'Projects by name, each memory in full',
    'Runs in your browser. Nothing sent anywhere.',
  ])}`,
  await popupShot({ url: 'https://claude.ai/new', peek: { kind: 'memories', saved: 50, projects: 4 } }),
);

const chatgptShot = async () => productShot(
  `<h1>Your ChatGPT memory,<br>in one click.</h1>${bullets([
    'Saved memories and the memory summary',
    'Markdown, CSV, JSON, or copy as text',
    'Runs in your browser. Nothing sent anywhere.',
  ])}`,
  await popupShot({ url: 'https://chatgpt.com/', peek: { saved: 127 } }),
);

// The file is made up: what an export looks like, never anyone's real memory.
const fileShot = async () => productShot(
  `<h1>One click. One file.</h1>
  <div class="file"><div class="name">claude-memory-2026-12-14.md</div><pre><b># Claude memory</b>

<i>Exported 2026-12-14 · 50 memories</i>

<b>## You</b>

<b>### Preferences</b>

How they like answers

<i>Updated 2026-12-10</i>

- [stated] Short answers, code first
- [stated] Writes in English and Arabic

<i>…</i>

<i>---</i>

<i>*Exported with Amphora by VULLKI · [vullki.com](https://vullki.com/)*</i></pre></div>`,
  await popupShot({
    url: 'https://claude.ai/new',
    peek: { kind: 'memories', saved: 50, projects: 4 },
    done: { name: 'claude-memory-2026-12-14.md', message: 'Downloaded 50 memories.' },
  }),
);

const out = {
  'marquee-1400x560.jpg': await cut(dataUrl('design/art/banner-wide.png', 'image/png'), 1400, 560),
  'promo-440x280.jpg': await cut(dataUrl('design/art/banner.png', 'image/png'), 440, 280),
  'screenshot-1-1280x800.jpg': await cut(dataUrl('design/art/banner.png', 'image/png'), 1280, 800),
  'screenshot-2-1280x800.jpg': await claudeShot(),
  'screenshot-3-1280x800.jpg': await cut(dataUrl('design/art/claude-pour.png', 'image/png'), 1280, 800),
  'screenshot-4-1280x800.jpg': await chatgptShot(),
  'screenshot-5-1280x800.jpg': await fileShot(),
};
await browser.close();
for (const [name, bytes] of Object.entries(out)) {
  writeFileSync(file(`design/store/${name}`), bytes);
  console.log(`design/store/${name} ${(bytes.length / 1024) | 0} KB`);
}
