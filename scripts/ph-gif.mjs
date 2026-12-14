// Makes the Product Hunt gallery GIF from the promo video (run `npm run promo` first).
// Product Hunt takes a video only as a link, but its gallery takes GIFs: PNG, JPEG, WebP
// or GIF up to 10 MB (its own launch connector, checked 2026-12-14).
//
// It skips the intro card and opens on the popup (the main job first), then plays the
// export and ends on the end card before it loops. 1270x760 (Product Hunt's recommended
// gallery size), 15 fps, 64 colours: the popup is silver and grey, so 64 hold it, and
// that keeps the file near 8.5 MB, under the 10 MB limit.
//
//   node scripts/ph-gif.mjs [promo.mp4] [out.gif]
// Defaults: design/art/amphora-promo-1080p.mp4 → design/art/amphora-ph-1270x760.gif
// (design/art/ is not in git). Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const art = (name) => fileURLToPath(new URL(`../design/art/${name}`, import.meta.url));
const [promo = art('amphora-promo-1080p.mp4'), out = art('amphora-ph-1270x760.gif')] = process.argv.slice(2);

const FROM = 3.6; // just past the intro card and its fade
const LENGTH = 14.4; // to the last frame of the end card
const LIMIT = 10 * 1024 * 1024;

// The promo is 1920x1080 with the 1780-wide recording in the middle: keep the recording,
// scale it to 1270 wide, then trim 5 px off the top and bottom to make 760.
const look = [
  'fps=15',
  'crop=1780:1080:70:0',
  // Convert to RGB here, exactly: left to ffmpeg's quick default, every grey came out with
  // its green 2 lower than red and blue, a purple cast on the dark page.
  'scale=1270:-2:flags=lanczos+accurate_rnd+full_chroma_int',
  'format=rgb24',
  'crop=1270:760',
  'split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
].join(',');

execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(FROM), '-t', String(LENGTH), '-i', promo,
  '-vf', look, '-loop', '0', out], { stdio: 'inherit' });

const size = statSync(out).size;
console.log(`${out}: ${(size / 1048576).toFixed(1)} MB`);
if (size > LIMIT) throw new Error('over Product Hunt\'s 10 MB: lower the colours or the frame rate');
