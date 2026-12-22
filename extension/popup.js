// Amphora popup. Reading runs inside the AI's tab (see inPage); the file is saved
// from here, because Chrome lets a page start only one download without a click on
// that page, and the clicks happen in this popup, not in that tab.

const $ = (id) => document.getElementById(id);
const formatButtons = [...document.querySelectorAll('[data-format]')];
let tabId;
let platform; // 'chatgpt' or 'claude', from the tab's address

// Runs in the AI's tab, next to core.js. Must stay self-contained.
async function inPage(action, format, platform) {
  const core = globalThis.AmphoraCore;
  const fetchHere = (...args) => fetch(...args);
  const env = { cookie: document.cookie };
  try {
    if (action === 'peek') return { ok: true, ...(await core.peek(fetchHere, platform, env)) };
    const data = await core.collect(fetchHere, platform, env);
    if (format === 'copy') return { ok: true, text: core.toMarkdown(data), message: core.describe('Copied', data) };
    const { make, mime } = core.FORMATS[format];
    return {
      ok: true,
      file: { text: make(data), mime, name: core.fileName(new Date(), format, platform) },
      message: core.describe('Downloaded', data),
    };
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

async function run(action, format) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['core.js'] });
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: inPage, args: [action, format ?? null, platform] });
  return result;
}

function say(element, message, bad = false) {
  element.textContent = message;
  element.classList.toggle('bad', bad);
  element.hidden = false;
}

function save({ text, mime, name }) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// The popup's own words for each platform, matching the core's. Claude counts its
// memory files, or on an account still on the classic memory, its memory edits.
const WORDS = {
  chatgpt: { name: 'ChatGPT', one: 'saved memory', many: 'saved memories' },
  claude: { name: 'Claude', one: 'memory edit', many: 'memory edits' },
  claudeFiles: { name: 'Claude', one: 'memory', many: 'memories' },
};

// The count, in the vessel: it counts up as the threads arrive. data-settled marks the
// final number.
function showCount(saved, kind) {
  const { one, many } = WORDS[kind === 'memories' ? 'claudeFiles' : platform];
  const number = Object.assign(document.createElement('span'), { className: 'num' });
  const unit = Object.assign(document.createElement('span'), { className: 'unit', textContent: saved === 1 ? one : many });
  $('count').replaceChildren(number, unit);
  AmphoraVessel.fill(saved, number).then(() => { $('count').dataset.settled = ''; });
}

// Each format button carries its hint; after a save it shows a receipt instead.
function hint(button, text) {
  const small = button.querySelector('small');
  small.textContent = text ?? small.dataset.hint;
  button.classList.toggle('receipt', text != null);
}

function receipt(button, format, result) {
  if (format === 'copy') return hint(button, '✓ Copied');
  const { name } = result.file;
  button.title = name;
  hint(button, format === 'md' ? `✓ ${name}` : `✓ .${name.split('.').pop()}`);
}

// What the first look found, in a sentence.
function lookNote(result) {
  if (platform === 'chatgpt') return 'Your memory summary is included when ChatGPT has one.';
  if (result.kind === 'memories') {
    const { projects } = result;
    return projects ? `From your account and ${projects} ${projects === 1 ? 'project' : 'projects'}, each in full.` : 'Each one in full, with its details.';
  }
  if (result.summary) return 'Your Claude memory is included.';
  return 'Claude has not written a memory yet; your edits are included.';
}

async function exportAs(button) {
  const format = button.dataset.format;
  formatButtons.forEach((b) => { b.disabled = true; b.removeAttribute('title'); hint(b); });
  button.classList.add('working');
  const poured = AmphoraVessel.pour(button);
  say($('status'), `Reading your ${WORDS[platform].name} memory…`);
  try {
    const result = await run('export', format);
    if (result.ok && result.text) await navigator.clipboard.writeText(result.text);
    if (result.ok && result.file) save(result.file);
    if (result.ok) receipt(button, format, result);
    say($('status'), result.message, !result.ok);
  } catch (error) {
    say($('status'), `Something went wrong: ${error.message}. Reload the ${WORDS[platform].name} tab and try again.`, true);
  } finally {
    poured();
    button.classList.remove('working');
    formatButtons.forEach((b) => { b.disabled = false; });
  }
}

async function start() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // The same hosts as AmphoraCore.platformOf; the core is not loaded in the popup.
  try { platform = { 'chatgpt.com': 'chatgpt', 'claude.ai': 'claude' }[new URL(tab?.url).hostname]; } catch { /* no URL */ }

  if (!platform) {
    say($('note'), 'Open ChatGPT or Claude and sign in, then click Amphora again.');
    $('open').hidden = false;
    return;
  }

  tabId = tab.id;
  say($('source'), WORDS[platform].name);
  try {
    const result = await run('peek');
    if (!result.ok) return say($('note'), result.message, true);
    if (platform === 'claude' && !result.saved && !result.summary) {
      return say($('note'), 'Claude has no memory for this account yet.');
    }
    showCount(result.saved, result.kind);
    say($('note'), lookNote(result));
    $('formats').hidden = false;
  } catch (error) {
    say($('note'), `Amphora can't read this tab (${error.message}). Reload ${WORDS[platform].name} and try again.`, true);
  }
}

for (const button of document.querySelectorAll('[data-open]')) {
  button.addEventListener('click', async () => {
    await chrome.tabs.create({ url: button.dataset.open });
    window.close();
  });
}
formatButtons.forEach((button) => button.addEventListener('click', () => exportAs(button)));
// The feedback page opens knowing which app and version sent the person, and nothing else.
$('feedback').href += `&v=${chrome.runtime.getManifest().version}`;
start();
