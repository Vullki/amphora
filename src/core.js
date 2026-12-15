// Amphora core: reads your AI memory and turns it into files.
// Shared by the extension and the userscript. Runs inside the AI's own page
// (chatgpt.com or claude.ai), so every request goes to that site with the sign-in
// the browser already has.
(function (root, make) {
  const core = make();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.AmphoraCore = core;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  // Every request: the site's own address, a time limit, and an error for anything but 2xx.
  const requester = (fetch, site) => async (path, options) => {
    const response = await fetch(site + path, { ...options, signal: AbortSignal.timeout(90000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  };

  // ---------- ChatGPT ----------

  const CHATGPT = 'https://chatgpt.com';
  const SAVED_PATH = '/backend-api/memories?include_memory_entries=true';
  const SUMMARY_PATH = '/backend-api/memories/about_you/summary/stream?source=personalization-setting';

  function readMemories(reply) {
    if (!Array.isArray(reply?.memories)) throw new Error('unexpected reply');
    return reply.memories.map((m) => ({
      id: m.id,
      content: m.content || '',
      date: (m.updated_at || '').slice(0, 10),
      status: m.status,
      chat: m.conversation_id ? `${CHATGPT}/c/${m.conversation_id}` : '',
    }));
  }

  // The summary arrives as a stream of events; the last one, "done", holds all of it.
  function readSummary(stream) {
    const done = stream.match(/^event: done\r?\ndata: (.*)$/m);
    if (!done) throw new Error('unfinished reply');
    const { generatedAtIso, sections } = JSON.parse(done[1]);
    const written = (sections || [])
      .filter((s) => s.description)
      .map((s) => ({ title: s.title, text: s.description }));
    return written.length ? { generatedAt: generatedAtIso, sections: written } : null;
  }

  async function chatgptSignIn(fetch) {
    const request = requester(fetch, CHATGPT);
    const session = await (await request('/api/auth/session')).json();
    if (!session?.accessToken) throw new Error('Sign in to ChatGPT first.');
    const headers = { Authorization: `Bearer ${session.accessToken}` };
    if (session.account?.id) headers['chatgpt-account-id'] = session.account.id;
    return { request, headers };
  }

  const chatgpt = {
    // A quick look for the popup: counts saved memories, never asks for the summary.
    async peek(fetch) {
      const { request, headers } = await chatgptSignIn(fetch);
      return { saved: readMemories(await (await request(SAVED_PATH, { headers })).json()).length };
    },

    // Two requests, read apart, so one failing part does not lose the other.
    async collect(fetch) {
      const { request, headers } = await chatgptSignIn(fetch);
      const problems = [];
      const part = async (name, read) => {
        try {
          return await read();
        } catch (error) {
          problems.push(`The ${name} could not be read (${error.message}).`);
          return null;
        }
      };
      const saved = await part('saved memories', async () =>
        readMemories(await (await request(SAVED_PATH, { headers })).json()));
      const summary = await part('memory summary', async () =>
        readSummary(await (await request(SUMMARY_PATH, { method: 'POST', headers })).text()));

      if (!saved?.length && !summary) {
        throw new Error(problems.join(' ') || 'ChatGPT has no memories for this account.');
      }
      return { saved, summary, problems };
    },
  };

  // ---------- Claude ----------
  // Claude keeps memory in one of two ways, and memory/settings says which.
  // Today's memory (memory_mode "melange": Settings > Your Claude > Claude's memory) is a
  // tree of small Markdown files. POST melange/list gives the index (name, summary, date,
  // group, project); POST melange/read {path} gives one whole file. The same two requests
  // Claude's own panel sends. Accounts still on the classic memory get one plain GET:
  // { memory: the written memory, controls: the edits the person asked for, updated_at }.
  // Amphora only reads: those two POSTs are the only ones it sends to Claude.

  const CLAUDE = 'https://claude.ai';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const READS_AT_ONCE = 4; // files read side by side, so 50 take seconds, not a minute
  const asked = (body) => ({
    method: 'POST',
    headers: { 'content-type': 'application/json', 'anthropic-client-platform': 'web_claude_ai' },
    body: JSON.stringify(body),
  });

  // The index: one entry per file, in Claude's own groups (You, Topics, Areas, People,
  // Projects, Other), with the project's name when the file belongs to one.
  function readClaudeIndex(reply) {
    if (!Array.isArray(reply?.data)) throw new Error('unexpected reply');
    const groups = new Map((Array.isArray(reply.categories) ? reply.categories : []).map((c) => [c?.id ?? null, c]));
    return reply.data.filter((f) => typeof f?.path === 'string' && f.path).map((f) => {
      const group = groups.get(f.category_id ?? null) || groups.get(null);
      const groupName = group?.display_name || 'Other';
      const segments = Array.isArray(f.display_path_segments) ? f.display_path_segments.filter((s) => typeof s === 'string') : [];
      const parent = segments.length >= 2 ? segments.at(-2) : '';
      // Claude names a project's folder by the project's id ("0190abcd Ef12 7345 …"), not its name.
      const isId = f.project_uuid && parent.trim().toLowerCase().replace(/\s+/g, '-') === String(f.project_uuid).toLowerCase();
      return {
        group: groupName,
        order: Number.isFinite(group?.sort_order) ? group.sort_order : 99,
        projectId: f.project_uuid || null,
        project: f.project_uuid && parent !== groupName && !isId ? parent : '',
        title: f.display_name || segments.at(-1) || f.path.split('/').pop().replace(/\.md$/i, ''),
        summary: f.description || '',
        updated: (f.updated_at || '').slice(0, 10),
        path: f.path,
      };
    });
  }

  // A file is a YAML header (name, description, aliases) and then the memory itself.
  function splitFile(content) {
    const text = typeof content === 'string' ? content : '';
    const head = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    const fields = {};
    for (const line of head ? head[1].split(/\r?\n/) : []) {
      const field = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
      if (field) fields[field[1]] = field[2].trim();
    }
    return { fields, body: (head ? text.slice(head[0].length) : text).trim() };
  }

  const unquote = (s) => s.replace(/^(["'])(.*)\1$/, '$2');

  function readClaudeFile(reply) {
    if (typeof reply?.content !== 'string') throw new Error('unexpected reply');
    const { fields, body } = splitFile(reply.content);
    const parsed = reply.parsed && typeof reply.parsed === 'object' ? reply.parsed : {};
    const aliases = Array.isArray(parsed.aliases) ? parsed.aliases
      : (fields.aliases || '').replace(/^\[|\]$/g, '').split(',').map((a) => unquote(a.trim())).filter(Boolean);
    return {
      summary: parsed.description || unquote(fields.description || ''),
      aliases: aliases.filter((a) => typeof a === 'string' && a.trim()),
      details: body,
      file: reply.content,
    };
  }

  // Groups in Claude's order, projects by name, a project's own index first, then by title.
  function sortMemories(list) {
    const key = (m) => [m.order, m.projectId ? 1 : 0, m.project, /\/index\.md$/i.test(m.path) ? 0 : 1];
    return [...list].sort((a, b) => {
      const [x, y] = [key(a), key(b)];
      for (let i = 0; i < x.length; i++) {
        if (x[i] !== y[i]) return typeof x[i] === 'number' ? x[i] - y[i] : String(x[i]).localeCompare(String(y[i]));
      }
      return a.title.localeCompare(b.title);
    });
  }

  // Runs work on every item, at most `limit` at a time, keeping the order.
  async function atMost(limit, items, work) {
    const results = new Array(items.length);
    let next = 0;
    const lane = async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await work(items[i]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
    return results;
  }

  function readClaudeMemory(reply) {
    if (!reply || typeof reply !== 'object' || !('memory' in reply)) throw new Error('unexpected reply');
    const text = typeof reply.memory === 'string' ? reply.memory.trim() : '';
    const edits = (Array.isArray(reply.controls) ? reply.controls : [])
      .filter((c) => typeof c === 'string' && c.trim())
      .map((content) => ({ content, date: '', chat: '' }));
    return {
      saved: edits,
      summary: text ? { generatedAt: reply.updated_at || '', sections: [{ title: '', text }] } : null,
    };
  }

  // The organization whose memory this is: the one Claude last had open, else the
  // first one that can chat (a Console organization has no chat and no memory).
  async function claudeOrganization(request, cookie) {
    let orgs;
    try {
      orgs = await (await request('/api/organizations')).json();
    } catch (error) {
      if (/HTTP 40[13]/.test(error.message)) throw new Error('Sign in to Claude first.');
      throw error;
    }
    if (!Array.isArray(orgs)) throw new Error('Sign in to Claude first.');
    const last = /(?:^|;\s*)lastActiveOrg=([^;]+)/.exec(cookie || '')?.[1];
    const chats = orgs.filter((o) => !Array.isArray(o?.capabilities) || o.capabilities.includes('chat'));
    const pick = orgs.find((o) => o?.uuid && o.uuid === last) || chats[0];
    // Checked before it goes into a request path.
    if (!UUID.test(pick?.uuid || '')) throw new Error('Sign in to Claude first.');
    return pick.uuid;
  }

  // The organization, and which memory it keeps. If the settings can't be read, the
  // classic memory is the safe guess: it is the one plain GET that always answered.
  async function claudeAccount(fetch, cookie) {
    const request = requester(fetch, CLAUDE);
    const org = await claudeOrganization(request, cookie);
    let files = false;
    try {
      files = (await (await request(`/api/organizations/${org}/memory/settings`)).json())?.memory_mode === 'melange';
    } catch { /* classic */ }
    return { request, org, files };
  }

  const claudeIndex = async ({ request, org }) =>
    readClaudeIndex(await (await request(`/api/organizations/${org}/melange/list`, asked({}))).json());

  const classicMemory = async ({ request, org }) =>
    readClaudeMemory(await (await request(`/api/organizations/${org}/memory`)).json());

  // Every file in full. A file that can't be read keeps its name and summary from the
  // index, and the export says how many lost their details.
  // A project's name is the title of its own index file (Claude titles it with the name).
  // A project without one gets its name the way Claude's panel asks for it; failing that,
  // "Project" stands in.
  async function nameProjects(account, list) {
    const own = new Map(list.filter((m) => m.projectId && /\/index\.md$/i.test(m.path)).map((m) => [m.projectId, m.title]));
    const index = list.map((m) => (m.projectId && !m.project && own.has(m.projectId) ? { ...m, project: own.get(m.projectId) } : m));
    const missing = [...new Set(index.filter((m) => m.projectId && !m.project).map((m) => m.projectId))].filter((id) => UUID.test(id));
    if (!missing.length) return index;
    const names = new Map();
    try {
      const query = missing.map((id) => `uuids=${id}`).join('&');
      const reply = await (await account.request(`/api/organizations/${account.org}/projects?include_harmony_projects=true&limit=100&${query}`)).json();
      const list = Array.isArray(reply) ? reply : reply?.data || reply?.projects || [];
      for (const p of list) if (p?.uuid && typeof p.name === 'string') names.set(p.uuid, p.name);
    } catch { /* the stand-in name below */ }
    return index.map((m) => (m.projectId && !m.project ? { ...m, project: names.get(m.projectId) || 'Project' } : m));
  }

  async function claudeFiles(account) {
    const index = sortMemories(await nameProjects(account, await claudeIndex(account)));
    const failed = [];
    const memories = await atMost(READS_AT_ONCE, index, async (entry) => {
      const { order, ...memory } = entry;
      try {
        const file = readClaudeFile(await (await account.request(`/api/organizations/${account.org}/melange/read`, asked({ path: entry.path }))).json());
        return { ...memory, summary: memory.summary || file.summary, aliases: file.aliases, details: file.details, file: file.file };
      } catch (error) {
        failed.push(error.message);
        return { ...memory, aliases: [], details: null, file: null };
      }
    });
    const problems = failed.length
      ? [`${failed.length} ${failed.length === 1 ? 'memory' : 'memories'} could not be read in full (${failed[0]}); ${failed.length === 1 ? 'its name and summary are' : 'their names and summaries are'} included.`]
      : [];
    return { memories, problems };
  }

  const claude = {
    // A quick look for the popup: the index alone, never the files.
    async peek(fetch, { cookie } = {}) {
      const account = await claudeAccount(fetch, cookie);
      if (account.files) {
        const index = await claudeIndex(account);
        return { kind: 'memories', saved: index.length, projects: new Set(index.map((m) => m.projectId).filter(Boolean)).size };
      }
      const { saved, summary } = await classicMemory(account);
      return { kind: 'edits', saved: saved.length, summary: Boolean(summary) };
    },

    async collect(fetch, { cookie } = {}) {
      const account = await claudeAccount(fetch, cookie);
      if (account.files) {
        const { memories, problems } = await claudeFiles(account);
        if (!memories.length) throw new Error('Claude has no memory for this account.');
        return { memories, problems };
      }
      const { saved, summary } = await classicMemory(account);
      if (!saved.length && !summary) throw new Error('Claude has no memory for this account.');
      return { saved, summary, problems: [] };
    },
  };

  // ---------- Platforms ----------

  const PLATFORMS = {
    chatgpt: {
      ...chatgpt,
      name: 'ChatGPT',
      site: CHATGPT,
      words: {
        title: 'ChatGPT memory', summary: 'Memory summary', theSummary: 'the summary', saved: 'Saved memories',
        one: 'saved memory', many: 'saved memories', summaryRow: 'Summary', savedRow: 'Saved memory', file: 'chatgpt-memory',
      },
    },
    claude: {
      ...claude,
      name: 'Claude',
      site: CLAUDE,
      words: {
        title: 'Claude memory', summary: 'Memory', theSummary: 'the memory', saved: 'Memory edits',
        one: 'memory edit', many: 'memory edits', summaryRow: 'Memory', savedRow: 'Memory edit', file: 'claude-memory',
      },
    },
  };
  const HOSTS = { 'chatgpt.com': 'chatgpt', 'claude.ai': 'claude' };

  // 'chatgpt', 'claude', or null for any other page.
  function platformOf(href) {
    try {
      return HOSTS[new URL(href).hostname] || null;
    } catch {
      return null;
    }
  }

  const platform = (id) => PLATFORMS[id] || PLATFORMS.chatgpt;
  const words = (data) => platform(data.platform).words;

  const peek = (fetch, id = 'chatgpt', env) => platform(id).peek(fetch, env);

  async function collect(fetch, id = 'chatgpt', env) {
    const read = await platform(id).collect(fetch, env);
    return { platform: PLATFORMS[id] ? id : 'chatgpt', exportedAt: new Date().toISOString(), ...read };
  }

  // ---------- Writing files ----------

  // Every file says how it was made: a credit, not a copyright (the memories are the
  // person's own). Markdown and Copy end with one line; JSON carries a field; CSV gets
  // nothing, because an extra row would turn into a fake memory in every sheet.
  const VERSION = '1.0.2'; // kept in step with extension/manifest.json by tests/build.test.mjs
  const SITE = 'https://vullki.com/';
  const CREDIT = '*Exported with Amphora by VULLKI · [vullki.com](https://vullki.com/)*';

  function localDate(date) {
    const two = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  }

  const fileName = (date, type, id = 'chatgpt') => `${platform(id).words.file}-${localDate(date)}.${type}`;

  // A memory's own headings move under the heading Amphora gives it: its top level
  // sits one below `under`, and the rest keep their steps. Code blocks are left alone.
  function nest(text, under) {
    const lines = text.split('\n');
    let fenced = false;
    const levels = lines.map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      return !fenced && /^(#{1,6})\s/.exec(line)?.[1].length;
    });
    const top = Math.min(...levels.filter(Boolean));
    if (!Number.isFinite(top)) return text;
    return lines.map((line, i) => (levels[i]
      ? `${'#'.repeat(Math.min(6, levels[i] - top + under + 1))}${line.slice(levels[i])}`
      : line)).join('\n');
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const otherNames = (m) => m.aliases.filter((a) => a.trim().toLowerCase() !== m.title.trim().toLowerCase());

  // Claude's memory files: grouped as Claude groups them, each with its summary, date and
  // every line of its details, as written (the [stated] tags say what the person said).
  function memoriesMarkdown(data) {
    const { exportedAt, memories, problems } = data;
    const blocks = ['# Claude memory', `Exported ${localDate(new Date(exportedAt))} · ${plural(memories.length, 'memory', 'memories')}`];
    for (const problem of problems) blocks.push(`> ${problem}`);
    let group;
    let project;
    for (const m of memories) {
      if (m.group !== group) {
        [group, project] = [m.group, undefined];
        blocks.push(`## ${group}`);
      }
      if (m.projectId && m.project !== project) {
        project = m.project;
        blocks.push(`### ${project}`);
      }
      // A project's own index file is the project itself: it goes under the project's
      // heading instead of repeating the name.
      const projectItself = m.projectId && m.title === m.project;
      const level = projectItself ? 3 : m.projectId ? 4 : 3;
      if (!projectItself) blocks.push(`${'#'.repeat(level)} ${m.title}`);
      if (m.summary) blocks.push(m.summary);
      const also = otherNames(m);
      const meta = [m.updated && `Updated ${m.updated}`, also.length && `Also called ${also.join(', ')}`].filter(Boolean);
      if (meta.length) blocks.push(meta.join(' · '));
      blocks.push(m.details === null ? '(The details of this memory could not be read.)' : nest(m.details, level));
    }
    return `${blocks.filter((b) => b !== '').join('\n\n')}\n`;
  }

  const toMarkdown = (data) => `${markdownBody(data)}\n---\n\n${CREDIT}\n`;

  function markdownBody(data) {
    if (data.memories) return memoriesMarkdown(data);
    const { exportedAt, saved, summary, problems } = data;
    const w = words(data);
    const blocks = [`# ${w.title}`, `Exported ${localDate(new Date(exportedAt))}`];
    for (const problem of problems) blocks.push(`> ${problem}`);
    if (summary) {
      blocks.push(`## ${w.summary}`);
      for (const s of summary.sections) blocks.push(...(s.title ? [`### ${s.title}`] : []), s.text);
    }
    if (saved) {
      blocks.push(`## ${w.saved} (${saved.length})`);
      const items = saved.map((m) => {
        const source = [m.date, m.chat && `[chat](${m.chat})`].filter(Boolean).join(', ');
        return `- ${m.content.trim().replace(/\n/g, '\n  ')}${source && ` (${source})`}`;
      });
      if (items.length) blocks.push(items.join('\n'));
    }
    return `${blocks.join('\n\n')}\n`;
  }

  function toCsv(data) {
    const { saved, summary } = data;
    const w = words(data);
    // A leading ' stops spreadsheets from running text that starts like a formula,
    // in every column, even behind leading spaces.
    const cell = (raw = '') => {
      const value = /^\s*[=+\-@]|^[\t\r]/.test(raw) ? `'${raw}` : raw;
      return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
    };
    const rows = [];
    if (data.memories) {
      rows.push(['Group', 'Project', 'Title', 'Summary', 'Updated', 'Details', 'Also called', 'File']);
      for (const m of data.memories) {
        rows.push([m.group, m.project, m.title, m.summary, m.updated, m.details ?? '', otherNames(m).join(', '), m.path]);
      }
    } else {
      rows.push(['Type', 'Date', 'Title', 'Text', 'Chat']);
      for (const s of summary?.sections || []) {
        rows.push([w.summaryRow, (summary.generatedAt || '').slice(0, 10), s.title, s.text, '']);
      }
      for (const m of saved || []) rows.push([w.savedRow, m.date, '', m.content, m.chat]);
    }
    // The BOM makes Excel read Arabic, Russian and other scripts correctly.
    return `﻿${rows.map((row) => `${row.map(cell).join(',')}\r\n`).join('')}`;
  }

  function toJson(data) {
    const { platform, exportedAt, ...rest } = data;
    const exportedBy = `Amphora ${VERSION} by VULLKI (${SITE})`;
    return `${JSON.stringify({ platform, exportedAt, exportedBy, ...rest }, null, 2)}\n`;
  }

  const FORMATS = {
    md: { make: toMarkdown, mime: 'text/markdown' },
    csv: { make: toCsv, mime: 'text/csv' },
    json: { make: toJson, mime: 'application/json' },
  };

  // "Downloaded 7 saved memories and the summary." plus anything that went missing.
  function describe(verb, data) {
    if (data.memories) return [`${verb} ${plural(data.memories.length, 'memory', 'memories')}.`, ...data.problems].join(' ');
    const { saved, summary, problems } = data;
    const w = words(data);
    const count = saved?.length || 0;
    const parts = [count && `${count} ${count === 1 ? w.one : w.many}`, summary && w.theSummary];
    return [`${verb} ${parts.filter(Boolean).join(' and ')}.`, ...problems].join(' ');
  }

  // ---------- Pages (userscript, ChatGPT only for now) ----------

  function isMemoryScreen(href) {
    const url = new URL(href);
    return /^\/settings\/personalization\b/i.test(url.pathname)
      || /^#settings\/personalization\b/i.test(url.hash)
      || url.searchParams.get('modal') === 'memories'
      || url.searchParams.get('about_you') === 'summary';
  }

  return {
    VERSION, PLATFORMS, platformOf, peek, collect,
    readMemories, readSummary, readClaudeMemory, readClaudeIndex, readClaudeFile,
    toMarkdown, toCsv, toJson, FORMATS, fileName, describe,
    isMemoryScreen,
  };
});
