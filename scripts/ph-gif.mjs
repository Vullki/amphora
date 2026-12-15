// Makes the GIFs from the promo video (run `npm run promo` first):
//   the Product Hunt gallery GIF, 1270x760 (Product Hunt's recommended gallery size), 15 fps.
//     Product Hunt takes a video only as a link, but its gallery takes PNG, JPEG, WebP or GIF
//     up to 10 MB (its own launch connector, checked 2026-12-14).
//   the README's GIF, docs/demo.gif, 800x480, 12 fps.
// Both skip the intro card and open as the popup opens (the main job first), then play the
// export and end on the end card before they loop. 64 colours: the popup is silver and grey,
// so 64 hold it, and that keeps the Product Hunt GIF under its 10 MB.
//
//   node scripts/ph-gif.mjs [promo.mp4] [product-hunt.gif]
// Defaults: design/art/amphora-promo-1080p.mp4 → design/art/amphora-ph-1270x760.gif
// (design/art/ is not in git) and docs/demo.gif. Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const [promo = path('design/art/amphora-promo-1080p.mp4'), out = path('design/art/amphora-ph-1270x760.gif')] = process.argv.slice(2);

const FROM = 3.6; // just past the intro card and its fade: the popup opening under the cursor
const duration = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', promo]).toString();
const LENGTH = duration - FROM - 1.5; // stop on the end card, 1.5 s before the video's last frame
const LIMIT = 10 * 1024 * 1024;

// The promo is 1920x1080 with the 1780-wide recording in the middle: keep the recording,
// scale it to the GIF's width, then trim the top and bottom to its height.
function gif(target, { width, height, fps }) {
  const look = [
    `fps=${fps}`,
    'crop=1780:1080:70:0',
    // Convert to RGB here, exactly: left to ffmpeg's quick default, every grey came out with
    // its green 2 lower than red and blue, a purple cast on the dark page.
    `scale=${width}:-2:flags=lanczos+accurate_rnd+full_chroma_int`,
    'format=rgb24',
    `crop=${width}:${height}`,
    'split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
  ].join(',');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(FROM), '-t', LENGTH.toFixed(2), '-i', promo,
    '-vf', look, '-loop', '0', target], { stdio: 'inherit' });
  const size = statSync(target).size;
  console.log(`${target}: ${LENGTH.toFixed(1)} s, ${(size / 1048576).toFixed(1)} MB`);
  return size;
}

if (gif(out, { width: 1270, height: 760, fps: 15 }) > LIMIT) {
  throw new Error('over Product Hunt\'s 10 MB: lower the colours or the frame rate');
}
gif(path('docs/demo.gif'), { width: 800, height: 480, fps: 12 });
