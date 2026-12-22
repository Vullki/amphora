import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const manifest = JSON.parse(read('extension/manifest.json'));

before(() => execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root }));

test('every file the extension names is in the package', () => {
  // Everything popup.html loads, read from the page itself, plus the core and the icons.
  const page = read('extension/popup.html').toString();
  const loaded = [...page.matchAll(/(?:src|href)="(?!https?:)([^"]+)"/g)].map((m) => m[1]);
  const css = read('extension/popup.css').toString();
  const fromCss = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  const named = ['popup.html', 'core.js', 'fonts/OFL.txt', ...loaded, ...fromCss, ...Object.values(manifest.icons)];
  assert.ok(loaded.includes('vessel.js') && loaded.includes('vessel.webp') && fromCss.length, 'the page names its own files');
  for (const file of named) assert.ok(existsSync(new URL(`dist/extension/${file}`, root)), file);
});

test('each icon is the size the manifest says', () => {
  for (const icons of [manifest.icons, manifest.action.default_icon]) {
    for (const [size, file] of Object.entries(icons)) {
      const png = read(`dist/extension/${file}`);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [+size, +size], file);
    }
  }
});

test('every icon is the rounded tile, and the 128 keeps the store\'s clear space', () => {
  // Every size is the tile with rounded (clear) corners. The 128 (Web Store, install dialog)
  // is a 96 px tile inside 16 px of clear space; every smaller size fills its square.
  const files = [...new Set([...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)])];
  assert.equal(files.length, 5, 'icons 16, 24, 32, 48 and 128');
  for (const file of files) {
    const [corner, box] = execFileSync('python', ['-c', `from PIL import Image; im = Image.open(r'dist/extension/${file}').convert('RGBA'); w, h = im.size; print(max(im.getpixel(p)[3] for p in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)])); print(im.split()[3].getbbox())`], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/);
    assert.equal(corner, '0', `${file}: clear corners`);
    const size = +file.match(/(\d+)\.png$/)[1];
    assert.equal(box, size === 128 ? '(16, 16, 112, 112)' : `(0, 0, ${size}, ${size})`, `${file}: tile area`);
  }
});

test('the store zip holds the package with the manifest at its root', () => {
  const zip = `dist/amphora-${manifest.version}.zip`;
  const list = execFileSync('C:/Windows/System32/tar.exe', ['-tf', zip], { cwd: root, encoding: 'utf8' }).split(/\r?\n/);
  assert.ok(list.includes('manifest.json'));
  assert.ok(list.includes('core.js'));
  assert.ok(!list.some((name) => /(^|\/)\.|\.map$|\.md$/.test(name)), 'no hidden files, maps or notes');
});

test('the userscript is one valid file with the same version', () => {
  const script = read('userscript/amphora.user.js').toString();
  new vm.Script(script);
  const line = script.split('\n').find((l) => l.startsWith('// @version'));
  assert.equal(line?.split(/\s+/).pop(), manifest.version);
  assert.ok(script.includes(read('src/core.js').toString().trim()), 'carries the shared core unchanged');
});

test('the version in the files\' credit is the manifest\'s', async () => {
  const { createRequire } = await import('node:module');
  assert.equal(createRequire(import.meta.url)('../src/core.js').VERSION, manifest.version);
});

test('the feedback button carries the app\'s id, and the popup adds the version', () => {
  const page = read('dist/extension/popup.html').toString();
  assert.match(page, /id="feedback"[^>]*href="https:\/\/vullki\.com\/feedback\/\?tool=amphora"/);
  assert.match(read('dist/extension/popup.js').toString(), /\$\('feedback'\)\.href \+= `&v=\$\{chrome\.runtime\.getManifest\(\)\.version\}`/);
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting'], 'a link needs no permission');
});

test('the userscript keeps the core out of the page (no AmphoraCore global)', () => {
  const page = {};
  vm.createContext(page);
  try { vm.runInContext(read('userscript/amphora.user.js').toString(), page); } catch { /* no DOM here; only the global matters */ }
  assert.equal(page.AmphoraCore, undefined);
});

test('nothing published carries a personal name', (t) => {
  // The names come from a list kept outside the repository, tests/private-names.txt (one
  // word per line). Without that file there is nothing to check against, so the test skips.
  const list = 'tests/private-names.txt';
  if (!existsSync(new URL(list, root))) return t.skip(`no ${list} here`);
  const names = new Set(read(list).toString().toLowerCase().match(/[a-z]+/g) ?? []);
  // Every text file, in every folder; images and fonts are compressed bytes, not words.
  const text = /\.(js|html|css|json|txt)$/;
  const files = ['userscript/amphora.user.js', ...readdirSync(new URL('dist/extension/', root), { recursive: true })
    .map((f) => f.replaceAll('\\', '/')).filter((f) => text.test(f)).map((f) => `dist/extension/${f}`)];
  assert.ok(files.includes('dist/extension/vessel.js') && files.includes('dist/extension/fonts/OFL.txt'), 'looks inside folders');
  // Every word is checked, and every two neighbouring words written together.
  for (const file of files) {
    const words = read(file).toString().toLowerCase().match(/[a-z]+/g) ?? [];
    words.forEach((word, i) => {
      for (const candidate of [word, word + (words[i + 1] ?? '')]) assert.ok(!names.has(candidate), `${file}: a personal name`);
    });
  }
});
