// Makes the store's promo video from a screen recording of the Claude flow:
//   intro card (the vase and the wordmark) → the recording, trimmed, at real speed → end card.
// 1920x1080, 60 fps, H.264, no sound (the recording's track is silent; add music on YouTube or here).
// The recording (2026-12-16, with 1.0.2's toolbar icon) is 1186x720, shown 1780x1080: the sides
// are filled with a blur of the frame itself.
//
//   node scripts/promo-video.mjs <recording.mp4> [out.mp4]
// Default out: design/art/amphora-promo-1080p.mp4 (design/art/ is not in git). Needs ffmpeg.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [recording, out = fileURLToPath(new URL('../design/art/amphora-promo-1080p.mp4', import.meta.url))] = process.argv.slice(2);
if (!recording) throw new Error('usage: node scripts/promo-video.mjs <recording.mp4> [out.mp4]');

// Where the recording is trimmed: from the cursor heading to the toolbar icon (the click is at
// 2.55 s) to the receipt and Chrome's download bubble, before the popup closes.
const CLIP = { from: 0.9, to: 13.5 };
const INTRO = 2.4; // seconds on screen, fades included
const OUTRO = 3.6;
const FADE = 0.5;

const file = (path) => new URL(`../${path}`, import.meta.url);
const b64 = (path) => readFileSync(file(path)).toString('base64');
const work = mkdtempSync(join(tmpdir(), 'amphora-promo-'));

// The cards, drawn in the popup's own type: the silver wordmark in Inter Display Light.
const browser = await chromium.launch();
async function card(name, inner) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.setContent(`<!doctype html><style>
    @font-face { font-family: "Amphora Display"; src: url(data:font/woff2;base64,${b64('extension/fonts/inter-display-light.woff2')}) format("woff2"); font-weight: 300; }
    * { margin: 0; box-sizing: border-box; }
    body { width: 1920px; height: 1080px; overflow: hidden; display: grid; place-items: center; color: #e6e4df;
      font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
      background: radial-gradient(1100px 760px at 50% 46%, #17171a 0%, #070708 62%, #000 100%); }
    .stack { display: grid; justify-items: center; text-align: center; }
    .vase { width: 300px; height: 433px; background: url(data:image/jpeg;base64,${b64('design/icon-source.jpg')}) no-repeat;
      background-size: ${1536 * 300 / 640}px auto; background-position: -${446 * 300 / 640}px -${372 * 300 / 640}px;
      mix-blend-mode: lighten; /* the art's black ground melts into the card, the whole vase stays */ }
    h1 { font: 300 76px/1 "Amphora Display"; letter-spacing: .32em; margin-right: -.32em;
      background: linear-gradient(180deg, #f4f4f4 0%, #dcdcdc 22%, #c2c2c2 42%, #808080 72%, #9a9a9a 100%);
      -webkit-background-clip: text; background-clip: text; color: transparent; }
    .label { font: 500 20px/1 "Cascadia Mono", Consolas, monospace; letter-spacing: .3em; text-transform: uppercase; color: #8a8a8e; margin-top: 22px; }
    .line { font: 300 44px/1.25 "Amphora Display"; color: #e6e4df; margin-top: 54px; }
    .soft { font-size: 24px; color: #b9b8b4; margin-top: 20px; }
    .by { font: 500 18px/1 "Cascadia Mono", Consolas, monospace; letter-spacing: .3em; color: #8a8a8e; margin-top: 64px; }
  </style><div class="stack">${inner}</div>`);
  await page.evaluate(() => document.fonts.ready);
  const path = join(work, `${name}.png`);
  await page.screenshot({ path });
  await page.close();
  return path;
}
const intro = await card('intro', `<div class="vase"></div><h1 style="margin-top:36px">ΛMPHORΛ</h1><p class="label">AI memory exporter</p>`);
const outro = await card('outro', `<h1>ΛMPHORΛ</h1>
  <p class="line">Your ChatGPT and Claude memory, in one click.</p>
  <p class="soft">Markdown, CSV or JSON. Runs in your browser. Nothing sent anywhere.</p>
  <p class="by">VULLKI · VULLKI.COM</p>`);
await browser.close();

const clipLength = CLIP.to - CLIP.from;
const still = (input, seconds) => `[${input}:v]loop=loop=-1:size=1:start=0,trim=duration=${seconds},fps=60,format=yuv420p,setsar=1`;
const filter = [
  // The recording, trimmed, filled to 16:9 with a blur of itself behind it.
  `[0:v]trim=${CLIP.from}:${CLIP.to},setpts=PTS-STARTPTS,fps=60,split[a][b]`,
  `[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=24:2,eq=brightness=-0.06[back]`,
  `[b]scale=-2:1080[front]`,
  `[back][front]overlay=(W-w)/2:0,format=yuv420p,setsar=1[clip]`,
  `${still(1, INTRO)},fade=in:st=0:d=${FADE}[intro]`,
  `${still(2, OUTRO)},fade=out:st=${OUTRO - FADE}:d=${FADE}[outro]`,
  `[intro][clip]xfade=transition=fade:duration=${FADE}:offset=${INTRO - FADE}[ab]`,
  `[ab][outro]xfade=transition=fade:duration=${FADE}:offset=${INTRO + clipLength - 2 * FADE}[v]`,
].join(';');

execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', recording, '-i', intro, '-i', outro,
  '-filter_complex', filter, '-map', '[v]', '-an',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', '60', '-movflags', '+faststart', out],
{ stdio: 'inherit' });
rmSync(work, { recursive: true, force: true });
console.log(`${out}: ${(INTRO + clipLength + OUTRO - 2 * FADE).toFixed(1)} s`);
