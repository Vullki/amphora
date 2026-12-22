// End-to-end check of the built extension in Chromium, against stand-in chatgpt.com
// and claude.ai sites with made-up memory. Real downloads, real clipboard, real chrome.scripting.
//
// One test-only change: the test copy gets host access to both sites, because the
// popup is opened as a tab here instead of from the toolbar, so Chrome never grants
// activeTab. The real activeTab grant is checked by hand in Chrome.
import { chromium } from 'playwright';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const shots = new URL('dist/screens/', root);
const work = mkdtempSync(join(tmpdir(), 'amphora-e2e-'));
const ext = join(work, 'extension');
cpSync(new URL('dist/extension', root), ext, { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
writeFileSync(join(ext, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['https://chatgpt.com/*', 'https://claude.ai/*'] }));

const state = { signedIn: true, summaryStatus: 200, slow: 0, claudeMode: 'melange', calls: [] };
const done = { generatedAtIso: '2026-12-06T10:00:00Z', sections: [
  { id: 'overview', title: 'Overview', description: 'You bake bread on weekends and plan trips to the mountains.' },
  { id: 'dive-deeper', title: 'Dive Deeper', description: '', followUps: [{ title: 'Ask' }] },
] };
const memories = [
  { id: '1', content: 'Prefers tea over coffee.', updated_at: '2026-11-20', conversation_id: 'c1', status: 'warm' },
  { id: '2', content: 'يحب القهوة العربية', updated_at: '2026-10-02', conversation_id: null, status: 'warm' },
  { id: '3', content: '=SUM(A1:A9) is a formula they use.', updated_at: '2026-09-15', conversation_id: 'c3', status: 'warm' },
];

const ORG = '11111111-2222-4333-8444-555555555555';
const claudeMemory = {
  memory: '**Work context**\nRuns a small bakery.',
  controls: ['Prefers short answers.', 'يكتب بالعربية أحيانًا'],
  controls_version: 'v1:x', updated_at: '2026-11-29T23:58:35+00:00', project_import: null, project_memory_mode: null,
};
// Claude's memory files, in the shapes claude.ai sends (2026-12-14), made-up content.
const TRIPS = '77777777-2222-4333-8444-555555555555';
const file = (path, name, category, segments, description, project = null) => ({
  path, size_bytes: 300, updated_at: '2026-12-10T07:35:00.269460Z', memory_id: 'mem_x', version: 'v1',
  display_name: name, category_id: category, display_path_segments: segments, description, project_uuid: project,
});
const claudeIndex = {
  data: [
    file('/areas/bakery.md', 'Bakery', 'areas', ['Areas', 'Bakery'], 'The small bakery they run'),
    file('/projects/trips/index.md', 'Trips', 'projects', ['Projects', '77777777 2222 4333 8444 555555555555', 'Trips'] /* claude.ai names project folders by id */, 'Mountain trips', TRIPS),
    file('/preferences.md', 'Preferences', 'you', ['You', 'Preferences'], 'How they like answers'),
  ],
  categories: [
    { id: 'you', display_name: 'You', sort_order: 0, behavior_hint: 'profile' },
    { id: 'areas', display_name: 'Areas', sort_order: 2, behavior_hint: null },
    { id: 'projects', display_name: 'Projects', sort_order: 4, behavior_hint: null },
    { id: null, display_name: 'Other', sort_order: 5, behavior_hint: null },
  ],
};
const claudeFiles = {
  '/areas/bakery.md': '---\nname: bakery\ndescription: The small bakery they run\naliases: [Bakery, the shop]\n---\n\n- [stated] Bakes sourdough on Fridays\n',
  '/projects/trips/index.md': '---\nname: Trips\ndescription: Mountain trips\n---\n\n- Plans a trip every spring\n',
  '/preferences.md': '---\nname: preferences\ndescription: How they like answers\n---\n\n- [stated] يفضّل الإجابات القصيرة\n',
};

const context = await chromium.launchPersistentContext(join(work, 'profile'), {
  channel: 'chromium',
  acceptDownloads: true,
  deviceScaleFactor: 2, // sharp screenshots for review and the store
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const errors = [];
await context.route('https://chatgpt.com/**', async (route) => {
  const url = new URL(route.request().url());
  state.calls.push(`${route.request().method()} ${url.pathname}`);
  const json = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  if (url.pathname === '/api/auth/session') return json(state.signedIn ? { accessToken: 'TEST', account: { id: 'acct' } } : {});
  if (url.pathname === '/backend-api/memories') {
    if (state.slow) await new Promise((done) => setTimeout(done, state.slow));
    return json({ memories });
  }
  if (url.pathname.endsWith('/summary/stream')) {
    return route.fulfill({ status: state.summaryStatus, contentType: 'text/event-stream', body: `event: done\ndata: ${JSON.stringify(done)}\n\ndata: [DONE]\n\n` });
  }
  return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>ChatGPT</title><body style="background:#212121;color:#fff">chat</body>' });
});

await context.route('https://claude.ai/**', (route) => {
  const url = new URL(route.request().url());
  state.calls.push(`${route.request().method()} claude ${url.pathname}`);
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.pathname === '/api/organizations') return state.signedIn ? json([{ uuid: ORG, capabilities: ['chat'] }]) : json({ error: 'x' }, 403);
  if (url.pathname === `/api/organizations/${ORG}/memory`) return json(claudeMemory);
  if (url.pathname === `/api/organizations/${ORG}/memory/settings`) return json({ memory_mode: state.claudeMode });
  const post = route.request().method() === 'POST';
  if (url.pathname === `/api/organizations/${ORG}/melange/list`) return post ? json(claudeIndex) : json({ detail: 'Method Not Allowed' }, 405);
  if (url.pathname === `/api/organizations/${ORG}/melange/read`) {
    const path = post && route.request().postDataJSON()?.path;
    const entry = claudeIndex.data.find((f) => f.path === path);
    return entry ? json({ ...entry, content: claudeFiles[path], parsed: {} }) : json({ detail: 'not found' }, 404);
  }
  return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Claude</title><body>chat</body>' });
});

// The feedback page, stood in: the button's link is what is under test.
await context.route('https://vullki.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Feedback</title>' }));

try {
  // The extension's id, read from Chrome's own extensions page.
  const admin = await context.newPage();
  await admin.goto('chrome://extensions');
  const id = await admin.evaluate(async () => (await chrome.developerPrivate.getExtensionsInfo()).find((e) => e.name.startsWith('Amphora')).id);
  await admin.close();

  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/abc');

  // Opens the popup as a tab, pointed at the ChatGPT tab as if it were the active one.
  async function openPopup(target, { reducedMotion = false } = {}) {
    const popup = await context.newPage();
    if (reducedMotion) await popup.emulateMedia({ reducedMotion: 'reduce' });
    popup.on('pageerror', (e) => errors.push(e.message));
    // A missing font or image, or a blocked script, only shows up here.
    popup.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`console: ${m.text()}`); });
    popup.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
    await popup.addInitScript((url) => {
      const query = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = (info) => (info.active ? query({ url }) : query(info));
      const write = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = (text) => { window.copied = text; return write(text); };
    }, target);
    await popup.setViewportSize({ width: 340, height: 600 });
    await popup.goto(`chrome-extension://${id}/popup.html`);
    return popup;
  }

  // 1. On ChatGPT: count, then each format.
  let popup = await openPopup('https://chatgpt.com/*');
  await popup.getByText('saved memories').waitFor();
  await popup.locator('#count[data-settled]').waitFor();
  assert.equal((await popup.locator('#count').innerText()).replace(/\s+/g, ' '), '3 saved memories');
  assert.ok(!state.calls.some((c) => c.includes('summary')), 'opening the popup must not ask for the summary');
  await popup.screenshot({ path: new URL('popup-ready.png', shots).pathname.slice(1) });

  const files = {};
  for (const [format, label] of [['md', 'Markdown'], ['csv', 'CSV'], ['json', 'JSON']]) {
    const [download] = await Promise.all([popup.waitForEvent('download', { timeout: 8000 }), popup.getByRole('button', { name: label }).click()]);
    files[format] = { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
    await popup.getByText(/^Downloaded/).waitFor();
  }
  assert.match(files.md.name, /^chatgpt-memory-\d{4}-\d{2}-\d{2}\.md$/);
  assert.match(files.md.text, /### Overview\n\nYou bake bread/);
  assert.match(files.md.text, /- Prefers tea over coffee\. \(2026-11-20, \[chat\]\(https:\/\/chatgpt\.com\/c\/c1\)\)/);
  assert.ok(files.csv.text.startsWith('﻿Type,Date,Title,Text,Chat'));
  assert.match(files.csv.text, /'=SUM/);
  assert.equal(JSON.parse(files.json.text).saved.length, 3);
  assert.equal(await popup.locator('#status').innerText(), 'Downloaded 3 saved memories and the summary.');
  // The last button saved becomes its receipt; the others go back to their hints.
  assert.equal(await popup.locator('[data-format=json] small').innerText(), '✓ .json');
  assert.equal(await popup.locator('[data-format=md] small').innerText(), 'Read it, or give it to another AI');
  await popup.screenshot({ path: new URL('popup-done.png', shots).pathname.slice(1) });

  // While Amphora reads, the button carries the sweep and the vessel pours into it.
  state.slow = 1500;
  const slowDownload = popup.waitForEvent('download', { timeout: 8000 });
  await popup.getByRole('button', { name: 'CSV' }).click();
  await popup.waitForTimeout(700);
  assert.equal(await popup.locator('[data-format=csv].working').count(), 1);
  assert.equal(await popup.locator('[data-format=md]').isDisabled(), true);
  await popup.screenshot({ path: new URL('popup-pouring.png', shots).pathname.slice(1) });
  await slowDownload;
  await popup.locator('[data-format=csv]:not(.working)').waitFor();
  state.slow = 0;

  // 2. Copy puts the Markdown on the clipboard.
  await popup.bringToFront();
  await popup.getByRole('button', { name: 'Copy' }).click();
  await popup.getByText(/^Copied/).waitFor();
  assert.equal(await popup.evaluate(() => window.copied), files.md.text);
  assert.equal(await popup.locator('[data-format=copy] small').innerText(), '✓ Copied');

  // 3. The summary fails: the saved memories still export, and the message says what's missing.
  state.summaryStatus = 500;
  await Promise.all([popup.waitForEvent('download', { timeout: 8000 }), popup.getByRole('button', { name: 'Markdown' }).click()]);
  await popup.getByText(/HTTP 500/).waitFor();
  assert.equal(await popup.locator('#status').innerText(), 'Downloaded 3 saved memories. The memory summary could not be read (HTTP 500).');
  assert.equal(await popup.locator('[data-format=md] small').innerText(), `✓ ${files.md.name}`);
  await popup.close();

  // 4. Signed out.
  state.signedIn = false;
  popup = await openPopup('https://chatgpt.com/*');
  await popup.getByText('Sign in to ChatGPT first.').waitFor();
  assert.equal(await popup.locator('#formats').isHidden(), true);
  await popup.screenshot({ path: new URL('popup-signed-out.png', shots).pathname.slice(1) });
  await popup.close();

  // 5. Not on ChatGPT.
  const other = await context.newPage();
  await other.goto('about:blank');
  popup = await openPopup('about:blank');
  await popup.getByRole('button', { name: 'Open ChatGPT' }).waitFor();
  await popup.getByRole('button', { name: 'Open Claude' }).waitFor();
  // The blank tab opened just before can leave this one in the background, where
  // Chromium sometimes can't take the picture (seen 2 in 8 runs, 2026-12-14).
  await popup.bringToFront();
  await popup.screenshot({ path: new URL('popup-elsewhere.png', shots).pathname.slice(1) });

  // 5b. Feedback is there on every screen, and opens the page with the app and version only.
  const before = state.calls.length;
  const [feedback] = await Promise.all([context.waitForEvent('page'), popup.getByRole('link', { name: 'Feedback' }).click()]);
  await feedback.waitForLoadState();
  assert.equal(feedback.url(), `https://vullki.com/feedback/?tool=amphora&v=${manifest.version}`);
  assert.equal(await feedback.evaluate(() => document.referrer), '');
  assert.equal(state.calls.length, before, 'the button reads nothing from ChatGPT or Claude');
  await feedback.close();
  await popup.close();

  // 6. On Claude: every memory file, counted at once and read in full on export.
  state.signedIn = true;
  const claudeTab = await context.newPage();
  await claudeTab.goto('https://claude.ai/new');
  popup = await openPopup('https://claude.ai/*');
  await popup.locator('#count[data-settled]').waitFor();
  assert.equal(await popup.locator('#source').innerText(), 'CLAUDE');
  assert.equal((await popup.locator('#count').innerText()).replace(/\s+/g, ' '), '3 memories');
  assert.equal(await popup.locator('#note').innerText(), 'From your account and 1 project, each in full.');
  assert.ok(!state.calls.some((c) => c.includes('melange/read')), 'opening the popup must not read the files');
  await popup.screenshot({ path: new URL('popup-claude.png', shots).pathname.slice(1) });
  const [claudeDownload] = await Promise.all([popup.waitForEvent('download', { timeout: 8000 }), popup.getByRole('button', { name: 'Markdown' }).click()]);
  assert.match(claudeDownload.suggestedFilename(), /^claude-memory-\d{4}-\d{2}-\d{2}\.md$/);
  const claudeMd = readFileSync(await claudeDownload.path(), 'utf8');
  assert.match(claudeMd, /^# Claude memory\n\nExported \d{4}-\d{2}-\d{2} · 3 memories\n/);
  assert.ok(claudeMd.includes('## You\n\n### Preferences\n\nHow they like answers\n\nUpdated 2026-12-10\n\n- [stated] يفضّل الإجابات القصيرة\n'));
  assert.ok(claudeMd.includes('### Bakery\n\nThe small bakery they run\n\nUpdated 2026-12-10 · Also called the shop\n\n- [stated] Bakes sourdough on Fridays'));
  assert.ok(claudeMd.includes('## Projects\n\n### Trips\n\nMountain trips\n'));
  assert.ok(claudeMd.indexOf('## You') < claudeMd.indexOf('## Areas') && claudeMd.indexOf('## Areas') < claudeMd.indexOf('## Projects'));
  await popup.getByText(/^Downloaded/).waitFor();
  assert.equal(await popup.locator('#status').innerText(), 'Downloaded 3 memories.');
  const claudeCalls = state.calls.filter((c) => c.includes(' claude '));
  const writes = claudeCalls.filter((c) => !c.startsWith('GET ') && !/^POST claude \/api\/organizations\/[^/]+\/melange\/(list|read)$/.test(c));
  assert.deepEqual(writes, [], 'Claude is only read: the list and the reads are the only POSTs');
  assert.equal(claudeCalls.filter((c) => c.endsWith('/melange/read')).length, 3);
  // The threads slow to a still picture on their own: no pause button needed.
  await popup.locator('#threads[data-still]').waitFor({ state: 'attached', timeout: 20000 });
  await popup.screenshot({ path: new URL('popup-claude-still.png', shots).pathname.slice(1) });
  await popup.close();

  // 6b. Reduced motion: the final number and the still picture at once, nothing moves.
  popup = await openPopup('https://claude.ai/*', { reducedMotion: true });
  await popup.locator('#count[data-settled]').waitFor({ timeout: 3000 });
  assert.equal((await popup.locator('#count').innerText()).replace(/\s+/g, ' '), '3 memories');
  assert.equal(await popup.locator('#threads').evaluate((c) => c.hasAttribute('data-still')), true);
  await popup.close();

  // 6c. An account still on Claude's classic memory: the written memory and its edits.
  state.claudeMode = 'classic';
  popup = await openPopup('https://claude.ai/*');
  await popup.locator('#count[data-settled]').waitFor();
  assert.equal((await popup.locator('#count').innerText()).replace(/\s+/g, ' '), '2 memory edits');
  assert.equal(await popup.locator('#note').innerText(), 'Your Claude memory is included.');
  const [classicDownload] = await Promise.all([popup.waitForEvent('download', { timeout: 8000 }), popup.getByRole('button', { name: 'Markdown' }).click()]);
  const classicMd = readFileSync(await classicDownload.path(), 'utf8');
  assert.ok(classicMd.includes('## Memory\n\n**Work context**\nRuns a small bakery.'));
  assert.ok(classicMd.includes('## Memory edits (2)\n\n- Prefers short answers.\n- يكتب بالعربية أحيانًا\n'));
  await popup.getByText(/^Downloaded/).waitFor();
  assert.equal(await popup.locator('#status').innerText(), 'Downloaded 2 memory edits and the memory.');
  await popup.close();
  state.claudeMode = 'melange';

  // 7. Claude signed out.
  state.signedIn = false;
  popup = await openPopup('https://claude.ai/*');
  await popup.getByText('Sign in to Claude first.').waitFor();
  assert.equal(await popup.locator('#formats').isHidden(), true);
  await popup.close();

  // 8. The userscript, built from the same core, on ChatGPT's memory settings.
  state.signedIn = true;
  state.summaryStatus = 200;
  const settings = await context.newPage();
  settings.on('pageerror', (e) => errors.push(e.message));
  await settings.goto('https://chatgpt.com/settings/personalization');
  await settings.evaluate(() => { window.GM_registerMenuCommand = () => {}; window.GM_setClipboard = (t) => { window.copied = t; }; });
  await settings.evaluate(readFileSync(new URL('userscript/amphora.user.js', root), 'utf8'));
  await settings.getByRole('button', { name: 'Export memory' }).click();
  const [download] = await Promise.all([settings.waitForEvent('download'), settings.getByRole('button', { name: /^Markdown/ }).click()]);
  assert.equal(readFileSync(await download.path(), 'utf8'), files.md.text);
  await settings.getByText('Downloaded 3 saved memories and the summary.').waitFor();

  assert.deepEqual(errors, []);
  console.log('E2E passed: count, Markdown, CSV, JSON, Copy, receipts, pour, summary failure, signed out, not on ChatGPT, feedback, Claude (memory files: count, Markdown, reads only; classic memory; still, signed out), reduced motion, userscript.');
} finally {
  await context.close();
  rmSync(work, { recursive: true, force: true });
}
