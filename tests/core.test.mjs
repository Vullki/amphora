import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const x = require('../src/core.js');

// Shapes copied from ChatGPT's own replies (2026-12-05), with made-up text.
const API = {
  memories: [
    { id: 'b', content: 'Prefers tea over coffee.', updated_at: '2026-06-11', status: 'warm', conversation_id: 'conv-b', created_timestamp: 1781170521.14, last_updated: null, labels: [], gizmo_id: null },
    { id: 'a', content: 'يحب "القهوة" العربية\nوالتمر', updated_at: '2026-05-26', status: 'warm', conversation_id: null, created_timestamp: 1779817750.99, last_updated: null, labels: [], gizmo_id: null },
  ],
};
const DONE = {
  emptyStateMessage: null, generatedAtIso: '2026-12-04T23:59:38.981213+00:00', sourceChecksum: 'x',
  sections: [
    { id: 'overview', title: 'Overview', description: 'You bake bread.' },
    { id: 'dive-deeper', title: 'Dive Deeper', description: '', followUps: [{ title: 'Ask', action: 'fill_composer' }] },
  ],
};
const stream = (done) => 'event: started\ndata: {"generatedAtIso": "2026-12-04T23:59:38+00:00"}\n\n'
  + 'event: section\ndata: {"section": {"id": "overview", "title": "Overview", "description": "You bake"}}\n\n'
  + (done ? `event: done\ndata: ${JSON.stringify(done)}\n\ndata: [DONE]\n\n` : '');

// Every Markdown file ends with the credit.
const FOOTER = '\n---\n\n*Exported with Amphora by VULLKI · [vullki.com](https://vullki.com/)*\n';

const data = () => ({
  exportedAt: '2026-12-05T10:00:00.000Z',
  saved: x.readMemories(API),
  summary: x.readSummary(stream(DONE)),
  problems: [],
});

test('reads saved memories with their dates and source chats', () => {
  assert.deepEqual(x.readMemories(API)[0], {
    id: 'b', content: 'Prefers tea over coffee.', date: '2026-06-11', status: 'warm', chat: 'https://chatgpt.com/c/conv-b',
  });
  assert.equal(x.readMemories(API)[1].chat, '');
});

test('a memories reply in an unknown shape is an error, not an empty export', () => {
  assert.throws(() => x.readMemories({ items: [] }), /unexpected/i);
});

test('reads the finished summary and leaves out suggested prompts', () => {
  assert.deepEqual(x.readSummary(stream(DONE)), {
    generatedAt: '2026-12-04T23:59:38.981213+00:00',
    sections: [{ title: 'Overview', text: 'You bake bread.' }],
  });
});

test('a summary cut off before the end is an error', () => {
  assert.throws(() => x.readSummary(stream(null)), /unfinished/i);
});

test('an empty summary is no summary', () => {
  assert.equal(x.readSummary(stream({ ...DONE, sections: [] })), null);
});

test('Markdown holds the summary, every memory and its source chat', () => {
  assert.equal(x.toMarkdown(data()), `# ChatGPT memory

Exported 2026-12-05

## Memory summary

### Overview

You bake bread.

## Saved memories (2)

- Prefers tea over coffee. (2026-06-11, [chat](https://chatgpt.com/c/conv-b))
- يحب "القهوة" العربية
  والتمر (2026-05-26)
${FOOTER}`);
});

test('Markdown says when a part could not be read', () => {
  const md = x.toMarkdown({ ...data(), summary: null, problems: ['The memory summary could not be read (HTTP 500).'] });
  assert.match(md, /> The memory summary could not be read \(HTTP 500\)\./);
  assert.doesNotMatch(md, /## Memory summary/);
});

test('Markdown leaves out saved memories that could not be read', () => {
  assert.doesNotMatch(x.toMarkdown({ ...data(), saved: null }), /Saved memories/);
});

test('CSV opens correctly in Excel: BOM, quotes, new lines', () => {
  assert.equal(x.toCsv(data()), '﻿'
    + 'Type,Date,Title,Text,Chat\r\n'
    + 'Summary,2026-12-04,Overview,You bake bread.,\r\n'
    + 'Saved memory,2026-06-11,,Prefers tea over coffee.,https://chatgpt.com/c/conv-b\r\n'
    + 'Saved memory,2026-05-26,,"يحب ""القهوة"" العربية\nوالتمر",\r\n');
});

test('CSV text that looks like a formula stays text', () => {
  const d = { ...data(), summary: null, saved: [{ date: '', content: '=HYPERLINK("http://x")', chat: '' }] };
  assert.match(x.toCsv(d), /"'=HYPERLINK\(""http:\/\/x""\)"/);
});

test('CSV guards every column, and formulas behind leading spaces', () => {
  const d = { ...data(), summary: null, saved: [{ date: '=1+1', content: '  =2+2', chat: '@SUM(A1)' }] };
  assert.equal(x.toCsv(d).split('\r\n')[1], "Saved memory,'=1+1,,'  =2+2,'@SUM(A1)");
});

test('JSON keeps everything, and says what made it', () => {
  const json = JSON.parse(x.toJson({ platform: 'chatgpt', ...data() }));
  assert.deepEqual(json, { platform: 'chatgpt', ...data(), exportedBy: `Amphora ${x.VERSION} by VULLKI (https://vullki.com/)` });
  assert.deepEqual(Object.keys(json).slice(0, 3), ['platform', 'exportedAt', 'exportedBy']);
});

test('the credit: last in Markdown, never in CSV', () => {
  assert.ok(x.toMarkdown(data()).endsWith(FOOTER));
  assert.doesNotMatch(x.toCsv(data()), /Amphora|VULLKI/);
});

test('file names carry the local date', () => {
  assert.equal(x.fileName(new Date(2026, 11, 5, 1, 0), 'md'), 'chatgpt-memory-2026-12-05.md');
});

test('the button belongs to the memory screens only', () => {
  for (const url of [
    'https://chatgpt.com/settings/personalization',
    'https://chatgpt.com/settings/personalization?modal=memories',
    'https://chatgpt.com/#settings/Personalization',
    'https://chatgpt.com/c/abc#settings/Personalization',
    'https://chatgpt.com/?about_you=summary',
  ]) assert.equal(x.isMemoryScreen(url), true, url);
  for (const url of [
    'https://chatgpt.com/',
    'https://chatgpt.com/c/abc',
    'https://chatgpt.com/settings/general',
    'https://chatgpt.com/?modal=other',
  ]) assert.equal(x.isMemoryScreen(url), false, url);
});

// A stand-in for ChatGPT's server: `replies` maps a path to [status, body].
// A stand-in site. A reply is [status, body], or a function of the request that returns
// one (for POSTs whose answer depends on the body). Any other address answers 404.
const server = (replies) => {
  const calls = [];
  const fetch = async (url, options = {}) => {
    const { pathname: path, search } = new URL(url);
    const body = options.body ? JSON.parse(options.body) : undefined;
    const call = { path, search, method: options.method || 'GET', headers: options.headers || {}, body };
    calls.push(call);
    const reply = replies[path] ?? [404, { error: 'not found' }];
    const [status, answer] = typeof reply === 'function' ? reply(call) : reply;
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status });
  };
  return { fetch, calls };
};
const SESSION = '/api/auth/session';
const SAVED = '/backend-api/memories';
const SUMMARY = '/backend-api/memories/about_you/summary/stream';
const signedIn = [200, { accessToken: 'T', account: { id: 'acc' } }];

test('collects both parts for the signed-in account', async () => {
  const s = server({ [SESSION]: signedIn, [SAVED]: [200, API], [SUMMARY]: [200, stream(DONE)] });
  const d = await x.collect(s.fetch);
  assert.equal(d.saved.length, 2);
  assert.equal(d.summary.sections.length, 1);
  assert.deepEqual(d.problems, []);
  assert.deepEqual(s.calls.find((c) => c.path === SAVED).headers, { Authorization: 'Bearer T', 'chatgpt-account-id': 'acc' });
  assert.equal(s.calls.find((c) => c.path === SUMMARY).method, 'POST');
});

test('one failing part does not lose the other', async () => {
  const s = server({ [SESSION]: signedIn, [SAVED]: [200, API], [SUMMARY]: [500, 'oops'] });
  const d = await x.collect(s.fetch);
  assert.equal(d.saved.length, 2);
  assert.equal(d.summary, null);
  assert.deepEqual(d.problems, ['The memory summary could not be read (HTTP 500).']);
});

test('both parts failing is an error', async () => {
  const s = server({ [SESSION]: signedIn, [SAVED]: [403, ''], [SUMMARY]: [500, ''] });
  await assert.rejects(x.collect(s.fetch), /HTTP 403.*HTTP 500/);
});

test('signed out is said plainly', async () => {
  await assert.rejects(x.collect(server({ [SESSION]: [200, {}] }).fetch), /sign in/i);
});

test('nothing to export is said plainly', async () => {
  const s = server({ [SESSION]: signedIn, [SAVED]: [200, { memories: [] }], [SUMMARY]: [200, stream({ ...DONE, sections: [] })] });
  await assert.rejects(x.collect(s.fetch), /no memories/i);
});

test('a quick look counts saved memories without asking for the summary', async () => {
  const s = server({ [SESSION]: signedIn, [SAVED]: [200, API] });
  assert.deepEqual(await x.peek(s.fetch), { saved: 2 });
  assert.equal(s.calls.some((c) => c.path === SUMMARY), false);
});

test('a quick look while signed out says so', async () => {
  await assert.rejects(x.peek(server({ [SESSION]: [200, {}] }).fetch), /sign in/i);
});

test('the result line names what was exported and what was missed', () => {
  const d = data();
  assert.equal(x.describe('Downloaded', d), 'Downloaded 2 saved memories and the summary.');
  assert.equal(x.describe('Copied', { ...d, saved: d.saved.slice(0, 1), summary: null }), 'Copied 1 saved memory.');
  assert.equal(x.describe('Downloaded', { ...d, saved: [], problems: ['The saved memories could not be read (HTTP 500).'] }),
    'Downloaded the summary. The saved memories could not be read (HTTP 500).');
});

test('knows which AI a page belongs to', () => {
  for (const url of ['https://chatgpt.com/', 'https://chatgpt.com/c/abc']) assert.equal(x.platformOf(url), 'chatgpt', url);
  for (const url of ['https://claude.ai/new', 'https://claude.ai/chat/abc']) assert.equal(x.platformOf(url), 'claude', url);
  for (const url of [undefined, '', 'chrome://newtab/', 'https://chatgpt.com.evil.com/', 'https://notchatgpt.com/',
    'https://claude.ai.evil.com/', 'https://www.claude.com/', 'https://console.anthropic.com/']) assert.equal(x.platformOf(url), null, url);
});

test('an export says which AI it came from', async () => {
  const s = server({ [SESSION]: signedIn, [SAVED]: [200, API], [SUMMARY]: [200, stream(DONE)] });
  assert.equal((await x.collect(s.fetch)).platform, 'chatgpt');
});

// ---------- Claude ----------
// Shape copied from claude.ai's own reply (2026-12-07), with made-up text and ids.

const ORG = '11111111-2222-4333-8444-555555555555';
const CONSOLE_ORG = '99999999-2222-4333-8444-555555555555';
const CLAUDE_API = {
  memory: '**Work context**\nRuns a small bakery.\n\n**Personal context**\nLikes "hiking", weekends.',
  controls: ['Prefers short answers.', 'يكتب بالعربية أحيانًا', '  '],
  controls_version: 'v1:x',
  updated_at: '2026-11-29T23:58:35.712956+00:00',
  project_import: null,
  project_memory_mode: null,
};
const ORGS = '/api/organizations';
const MEMORY = `/api/organizations/${ORG}/memory`;
const SETTINGS = `/api/organizations/${ORG}/memory/settings`;
const orgList = [200, [
  { uuid: CONSOLE_ORG, name: 'Console', capabilities: ['api'] },
  { uuid: ORG, name: 'Personal', capabilities: ['chat', 'claude_pro'] },
]];
const claudeData = () => ({ platform: 'claude', exportedAt: '2026-12-07T10:00:00.000Z', ...x.readClaudeMemory(CLAUDE_API), problems: [] });

test('reads Claude memory: the written memory and the edits, without blank ones', () => {
  const { saved, summary } = x.readClaudeMemory(CLAUDE_API);
  assert.deepEqual(saved.map((m) => m.content), ['Prefers short answers.', 'يكتب بالعربية أحيانًا']);
  assert.equal(summary.generatedAt, CLAUDE_API.updated_at);
  assert.deepEqual(summary.sections, [{ title: '', text: CLAUDE_API.memory }]);
});

test('Claude with no written memory still has its edits', () => {
  assert.equal(x.readClaudeMemory({ ...CLAUDE_API, memory: '' }).summary, null);
  assert.equal(x.readClaudeMemory({ ...CLAUDE_API, memory: null, controls: null }).saved.length, 0);
});

test('a Claude reply in an unknown shape is an error, not an empty export', () => {
  for (const reply of [null, [], { detail: 'x' }]) assert.throws(() => x.readClaudeMemory(reply), /unexpected/i);
});

test('Claude Markdown: the memory as written, then the edits', () => {
  assert.equal(x.toMarkdown(claudeData()), `# Claude memory

Exported 2026-12-07

## Memory

${CLAUDE_API.memory}

## Memory edits (2)

- Prefers short answers.
- يكتب بالعربية أحيانًا
${FOOTER}`);
});

test('Claude CSV names its rows', () => {
  const rows = x.toCsv(claudeData()).split('\r\n');
  assert.ok(rows[1].startsWith('Memory,2026-11-29,,"**Work context**'));
  assert.equal(rows.at(-3), 'Memory edit,,,Prefers short answers.,');
});

test('Claude file names and result lines', () => {
  assert.equal(x.fileName(new Date(2026, 11, 7), 'csv', 'claude'), 'claude-memory-2026-12-07.csv');
  assert.equal(x.describe('Downloaded', claudeData()), 'Downloaded 2 memory edits and the memory.');
  assert.equal(x.describe('Copied', { ...claudeData(), saved: [] }), 'Copied the memory.');
});

test('Claude classic memory: reads the organization Claude last had open, with plain GETs', async () => {
  const s = server({ [ORGS]: orgList, [SETTINGS]: [200, { memory_mode: 'classic' }], [MEMORY]: [200, CLAUDE_API], [`/api/organizations/${CONSOLE_ORG}/memory`]: [200, {}] });
  const d = await x.collect(s.fetch, 'claude', { cookie: `theme=dark; lastActiveOrg=${ORG}; x=1` });
  assert.equal(d.platform, 'claude');
  assert.equal(d.saved.length, 2);
  assert.deepEqual(s.calls.map((c) => `${c.method} ${c.path}`), [`GET ${ORGS}`, `GET ${SETTINGS}`, `GET ${MEMORY}`]);
});

test('Claude: settings that cannot be read mean the classic memory', async () => {
  const s = server({ [ORGS]: orgList, [SETTINGS]: [500, 'oops'], [MEMORY]: [200, CLAUDE_API] });
  assert.equal((await x.collect(s.fetch, 'claude', {})).saved.length, 2);
});

test('Claude: without the cookie, picks the organization that can chat, not the Console one', async () => {
  const s = server({ [ORGS]: orgList, [MEMORY]: [200, CLAUDE_API] });
  assert.equal((await x.collect(s.fetch, 'claude', {})).saved.length, 2);
});

test('Claude: a cookie that is not one of my organizations is ignored', async () => {
  const s = server({ [ORGS]: orgList, [MEMORY]: [200, CLAUDE_API] });
  await x.collect(s.fetch, 'claude', { cookie: 'lastActiveOrg=../../evil' });
  assert.equal(s.calls.at(-1).path, MEMORY);
  assert.ok(s.calls.every((c) => c.path.startsWith('/api/organizations')));
});

test('Claude: signed out is said plainly', async () => {
  await assert.rejects(x.collect(server({ [ORGS]: [403, { error: 'x' }] }).fetch, 'claude'), /sign in to claude/i);
  await assert.rejects(x.collect(server({ [ORGS]: [200, []] }).fetch, 'claude'), /sign in to claude/i);
});

test('Claude: nothing to export is said plainly', async () => {
  const s = server({ [ORGS]: orgList, [MEMORY]: [200, { ...CLAUDE_API, memory: '', controls: [] }] });
  await assert.rejects(x.collect(s.fetch, 'claude'), /no memory/i);
});

test('Claude: the quick look says what is there', async () => {
  const s = server({ [ORGS]: orgList, [MEMORY]: [200, CLAUDE_API] });
  assert.deepEqual(await x.peek(s.fetch, 'claude'), { kind: 'edits', saved: 2, summary: true });
});

// ---------- Claude's memory files ("melange") ----------
// Shapes copied from claude.ai's own replies (2026-12-14), with made-up text and ids.

const PROJECT = 'abcdef77-2222-4333-8444-55555555cafe';
const FOLDER = 'Abcdef77 2222 4333 8444 55555555cafe'; // how claude.ai's index names a project's folder
const LIST = `/api/organizations/${ORG}/melange/list`;
const READ = `/api/organizations/${ORG}/melange/read`;
const PROJECTS = `/api/organizations/${ORG}/projects`;
const entry = (path, name, category, segments, description, updated, project = null) => ({
  path, size_bytes: 500, updated_at: `${updated}T07:35:00.269460Z`, memory_id: 'mem_01x', version: 'abc123',
  display_name: name, category_id: category, display_path_segments: segments, description, project_uuid: project,
});
const INDEX = {
  data: [
    entry('/areas/garden.md', 'Garden', 'areas', ['Areas', 'Garden'], 'Garden — the balcony herb garden', '2026-12-07'),
    entry('/projects/bakery/overview.md', 'Overview', 'projects', ['Projects', FOLDER, 'Overview'], 'The bakery plan', '2026-09-14', PROJECT),
    entry('/preferences.md', 'Preferences', 'you', ['You', 'Preferences'], 'How answers should look', '2026-12-05'),
    entry('/projects/bakery/index.md', 'Bakery Opening', 'projects', ['Projects', FOLDER, 'Bakery Opening'], 'Bakery Opening — the project', '2026-09-14', PROJECT),
    entry('/topics/cooking.md', 'Cooking', 'topics', ['Topics', 'Cooking'], 'Favourite dishes', '2026-11-05'),
  ],
  categories: [
    { id: 'you', display_name: 'You', sort_order: 0, behavior_hint: 'profile' },
    { id: 'topics', display_name: 'Topics', sort_order: 1, behavior_hint: null },
    { id: 'areas', display_name: 'Areas', sort_order: 2, behavior_hint: null },
    { id: 'projects', display_name: 'Projects', sort_order: 4, behavior_hint: null },
    { id: null, display_name: 'Other', sort_order: 5, behavior_hint: null },
  ],
};
const FILES = {
  '/areas/garden.md': '---\nname: garden\ndescription: Garden — the balcony herb garden\naliases: [Garden, balcony-herbs, ΚΗΠΟΣ]\n---\n\n- [stated] Grows basil and mint\n- [stated] Waters them every morning\n',
  '/projects/bakery/overview.md': '---\nname: overview\ndescription: The bakery plan\n---\n\n# Plan\n\n- Open in spring\n',
  '/preferences.md': '---\nname: preferences\ndescription: How answers should look\n---\n\n- [stated] Short, clear answers\n',
  '/projects/bakery/index.md': '---\nname: Bakery Opening\ndescription: Bakery Opening — the project\n---\n\n- Menu and suppliers\n',
  '/topics/cooking.md': '---\nname: cooking\ndescription: Favourite dishes\n---\n\n- يحب الخبز الطازج\n',
};
const readFile = ({ method, body }) => (method === 'POST' && FILES[body?.path]
  ? [200, { ...INDEX.data.find((f) => f.path === body.path), description: '', content: FILES[body.path], parsed: { name: 'x' } }]
  : [404, { error: 'not found' }]);
const melange = (extra = {}) => server({
  [ORGS]: orgList, [SETTINGS]: [200, { memory_mode: 'melange', classic_mode_available: false }],
  [LIST]: ({ method }) => (method === 'POST' ? [200, INDEX] : [405, 'Method Not Allowed']), [READ]: readFile, ...extra,
});

test('Claude memory files: every file read in full, in Claude\'s groups and order', async () => {
  const s = melange();
  const d = await x.collect(s.fetch, 'claude', { cookie: `lastActiveOrg=${ORG}` });
  assert.deepEqual(d.memories.map((m) => `${m.group}/${m.project || '-'}/${m.title}`), [
    'You/-/Preferences', 'Topics/-/Cooking', 'Areas/-/Garden', 'Projects/Bakery Opening/Bakery Opening', 'Projects/Bakery Opening/Overview',
  ]);
  const garden = d.memories.find((m) => m.title === 'Garden');
  assert.equal(garden.summary, 'Garden — the balcony herb garden');
  assert.deepEqual(garden.aliases, ['Garden', 'balcony-herbs', 'ΚΗΠΟΣ']);
  assert.equal(garden.details, '- [stated] Grows basil and mint\n- [stated] Waters them every morning');
  assert.equal(garden.updated, '2026-12-07');
  assert.equal(garden.file, FILES['/areas/garden.md']);
  assert.ok(!('order' in garden));
  assert.deepEqual(d.problems, []);
  // The project's name comes from its own index file, not the id-named folder, with no extra request.
  assert.ok(!s.calls.some((c) => c.path === PROJECTS));
});

test('Claude memory files: only reads, and the only POSTs are the list and the reads', async () => {
  const s = melange();
  await x.collect(s.fetch, 'claude', {});
  const posts = s.calls.filter((c) => c.method !== 'GET');
  assert.ok(posts.every((c) => c.method === 'POST' && (c.path === LIST || c.path === READ)), JSON.stringify(posts.map((c) => c.path)));
  assert.equal(posts.filter((c) => c.path === READ).length, 5);
  assert.deepEqual(posts.find((c) => c.path === LIST).body, {});
  assert.deepEqual(new Set(posts.filter((c) => c.path === READ).map((c) => c.body.path)), new Set(Object.keys(FILES)));
  assert.ok(!s.calls.some((c) => /edit|delete|reset|write|cleanup/.test(c.path)));
});

test('Claude memory files: the quick look reads the index, never the files', async () => {
  const s = melange();
  assert.deepEqual(await x.peek(s.fetch, 'claude', {}), { kind: 'memories', saved: 5, projects: 1 });
  assert.ok(!s.calls.some((c) => c.path === READ));
});

test('Claude memory files: one file that fails keeps its name and summary, and says so', async () => {
  const s = melange({ [READ]: (call) => (call.body.path === '/topics/cooking.md' ? [500, 'oops'] : readFile(call)) });
  const d = await x.collect(s.fetch, 'claude', {});
  const cooking = d.memories.find((m) => m.title === 'Cooking');
  assert.equal(cooking.summary, 'Favourite dishes');
  assert.equal(cooking.details, null);
  assert.deepEqual(d.problems, ['1 memory could not be read in full (HTTP 500); its name and summary are included.']);
  assert.equal(x.describe('Downloaded', { platform: 'claude', ...d }), 'Downloaded 5 memories. 1 memory could not be read in full (HTTP 500); its name and summary are included.');
  assert.match(x.toMarkdown({ ...d, platform: 'claude', exportedAt: '2026-12-14T10:00:00Z' }), /### Cooking\n\nFavourite dishes\n\nUpdated 2026-11-05\n\n\(The details of this memory could not be read\.\)/);
});

test('Claude memory files: a project without an index file is named the way Claude\'s panel asks', async () => {
  const bare = { ...INDEX, data: INDEX.data.filter((f) => !f.path.endsWith('/index.md')) };
  const s = melange({ [LIST]: [200, bare], [PROJECTS]: [200, [{ uuid: PROJECT, name: 'Bakery Opening' }]] });
  const d = await x.collect(s.fetch, 'claude', {});
  assert.deepEqual([...new Set(d.memories.filter((m) => m.projectId).map((m) => m.project))], ['Bakery Opening']);
  assert.ok(!d.memories.some((m) => m.project === FOLDER));
  assert.match(s.calls.find((c) => c.path === PROJECTS).search, new RegExp(`uuids=${PROJECT}`));
  const lost = await x.collect(melange({ [LIST]: [200, bare] }).fetch, 'claude', {});
  assert.deepEqual([...new Set(lost.memories.filter((m) => m.projectId).map((m) => m.project))], ['Project']);
});

test('Claude memory files: an empty memory is said plainly', async () => {
  await assert.rejects(x.collect(melange({ [LIST]: [200, { data: [], categories: [] }] }).fetch, 'claude', {}), /no memory/i);
  await assert.rejects(x.collect(melange({ [LIST]: [200, { detail: 'x' }] }).fetch, 'claude', {}), /unexpected/i);
});

test('Claude memory files in Markdown: groups, projects, summaries, dates, other names, details', async () => {
  const d = await x.collect(melange().fetch, 'claude', {});
  assert.equal(x.toMarkdown({ ...d, platform: 'claude', exportedAt: '2026-12-14T10:00:00.000Z' }), `# Claude memory

Exported 2026-12-14 · 5 memories

## You

### Preferences

How answers should look

Updated 2026-12-05

- [stated] Short, clear answers

## Topics

### Cooking

Favourite dishes

Updated 2026-11-05

- يحب الخبز الطازج

## Areas

### Garden

Garden — the balcony herb garden

Updated 2026-12-07 · Also called balcony-herbs, ΚΗΠΟΣ

- [stated] Grows basil and mint
- [stated] Waters them every morning

## Projects

### Bakery Opening

Bakery Opening — the project

Updated 2026-09-14

- Menu and suppliers

#### Overview

The bakery plan

Updated 2026-09-14

##### Plan

- Open in spring
${FOOTER}`);
});

test('Claude memory files in CSV and JSON', async () => {
  const d = { ...(await x.collect(melange().fetch, 'claude', {})), platform: 'claude', exportedAt: '2026-12-14T10:00:00.000Z' };
  const rows = x.toCsv(d).split('\r\n');
  assert.equal(rows[0], '﻿Group,Project,Title,Summary,Updated,Details,Also called,File');
  // Details start with "- ", so they get the spreadsheet guard like any other cell.
  assert.equal(rows[3], 'Areas,,Garden,Garden — the balcony herb garden,2026-12-07,"\'- [stated] Grows basil and mint\n- [stated] Waters them every morning","balcony-herbs, ΚΗΠΟΣ",/areas/garden.md');
  const json = JSON.parse(x.toJson(d));
  assert.equal(json.memories.length, 5);
  assert.equal(json.memories[2].file, FILES['/areas/garden.md']);
  assert.equal(x.describe('Copied', d), 'Copied 5 memories.');
});

test('a file without a header is all details', () => {
  assert.deepEqual(x.readClaudeFile({ content: '- just a line\n' }), { summary: '', aliases: [], details: '- just a line', file: '- just a line\n' });
  assert.throws(() => x.readClaudeFile({ path: '/x.md' }), /unexpected/i);
});

test('in a browser page the core is one global, AmphoraCore', async () => {
  const vm = await import('node:vm');
  const { readFileSync } = await import('node:fs');
  const page = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../src/core.js', import.meta.url), 'utf8'), page);
  assert.equal(typeof page.AmphoraCore.collect, 'function');
});

test('a memory\'s own headings nest one step below its title, without skipping levels', async () => {
  const deep = { ...FILES, '/projects/bakery/overview.md': '---\nname: overview\n---\n\n## Who\n\n- one\n\n### Detail\n\n```\n# not a heading\n```\n' };
  const d = await x.collect(melange({ [READ]: (c) => (c.method === 'POST' && deep[c.body?.path]
    ? [200, { ...INDEX.data.find((f) => f.path === c.body.path), content: deep[c.body.path] }] : [404, {}]) }).fetch, 'claude', {});
  const md = x.toMarkdown({ ...d, platform: 'claude', exportedAt: '2026-12-14T10:00:00Z' });
  assert.match(md, /#### Overview\n\nThe bakery plan\n\nUpdated 2026-09-14\n\n##### Who\n\n- one\n\n###### Detail\n\n```\n# not a heading\n```\n\n---\n\n\*Exported with Amphora/);
});
