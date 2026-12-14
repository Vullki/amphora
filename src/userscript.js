// Amphora userscript page: the Export memory button on ChatGPT's memory settings.
// The build puts the shared core (src/core.js) right above this file.
(function () {
  'use strict';

  const { collect, toMarkdown, toCsv, toJson, fileName, describe, isMemoryScreen } = AmphoraCore;

  const STYLE = `
    :host { all: initial; color-scheme: inherit; position: fixed; right: 20px; bottom: 20px; z-index: 2147483000;
      font: 14px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    [hidden] { display: none !important; }
    button { font: inherit; color: inherit; border: 0; background: none; cursor: pointer; }
    button:focus-visible { outline: 2px solid light-dark(#0d0d0d, #fff); outline-offset: 2px; }
    .open, .panel { color: light-dark(#0d0d0d, #ececec); background: light-dark(#fff, #353535);
      border: 1px solid light-dark(#0002, #fff2); box-shadow: 0 8px 24px #0003; }
    .open { display: block; margin-left: auto; padding: 9px 16px; border-radius: 999px; font-weight: 500; }
    .open:hover, .panel button:hover { background: light-dark(#f0f0f0, #454545); }
    .panel { width: 250px; margin-bottom: 8px; padding: 6px; border-radius: 16px; }
    .panel button { display: block; width: 100%; padding: 9px 10px; border-radius: 10px; text-align: start; }
    .panel button:disabled { opacity: .45; cursor: default; background: none; }
    .panel small { display: block; font-size: 12px; opacity: .65; }
    .status { margin: 0; padding: 8px 10px; font-size: 13px; overflow-wrap: anywhere; }
    .status.bad { color: light-dark(#b3261e, #ff9b93); }
  `;

  function init() {
    const el = (tag, props, ...children) => {
      const node = Object.assign(document.createElement(tag), props);
      node.append(...children);
      return node;
    };

    const choices = [
      ['Markdown', 'Easy to read, or to paste into another AI', (d) => save(toMarkdown(d), 'md', 'text/markdown')],
      ['CSV', 'Excel and Google Sheets', (d) => save(toCsv(d), 'csv', 'text/csv')],
      ['JSON', 'Backup, for other programs', (d) => save(toJson(d), 'json', 'application/json')],
      ['Copy as text', 'Goes to your clipboard', copy],
    ];
    const buttons = choices.map(([label, hint, finish]) =>
      el('button', { type: 'button', onclick: () => run(finish) }, label, el('small', { textContent: hint })));
    const status = el('p', { className: 'status', hidden: true, role: 'status' });
    const panel = el('div', { className: 'panel', hidden: true }, ...buttons, status);
    const open = el('button', { type: 'button', className: 'open', textContent: 'Export memory', ariaExpanded: 'false', onclick: () => toggle(panel.hidden) });

    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    root.append(panel, open);

    let called = false; // opened from the userscript menu, so shown on any page
    let busy = false;

    function toggle(show) {
      panel.hidden = !show;
      open.ariaExpanded = String(show);
      if (!show && !busy) {
        status.hidden = true;
        called = false;
      }
      place();
    }

    function say(message, bad = false) {
      status.textContent = message;
      status.classList.toggle('bad', bad);
      status.hidden = false;
    }

    async function run(finish) {
      busy = true;
      buttons.forEach((b) => { b.disabled = true; });
      say('Reading your memory…');
      try {
        const data = await collect((...args) => window.fetch(...args));
        const done = await finish(data);
        say(describe(done, data), data.problems.length > 0);
      } catch (error) {
        say(error.message, true);
      } finally {
        busy = false;
        buttons.forEach((b) => { b.disabled = false; });
      }
    }

    function save(text, type, mime) {
      const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
      el('a', { href: url, download: fileName(new Date(), type) }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return 'Downloaded';
    }

    async function copy(data) {
      const text = toMarkdown(data);
      if (typeof GM_setClipboard === 'function') GM_setClipboard(text);
      else await navigator.clipboard.writeText(text);
      return 'Copied';
    }

    // On <html>, not <body>: ChatGPT's dialogs switch off clicks for everything in <body>.
    function place() {
      const wanted = called || busy || isMemoryScreen(location.href);
      if (wanted && !host.isConnected) document.documentElement.append(host);
      if (!wanted && host.isConnected) {
        host.remove();
        panel.hidden = true;
        status.hidden = true;
      }
    }

    // A click here must not count as a click outside ChatGPT's dialog, which would close it.
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'focusin']) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }
    host.addEventListener('mousedown', (event) => event.preventDefault());
    document.addEventListener('pointerdown', (event) => {
      if (!panel.hidden && event.target !== host) toggle(false);
    }, true);
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || panel.hidden) return;
      event.stopPropagation();
      toggle(false);
    }, true);

    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('Export memory', () => { called = true; toggle(true); });
    }
    place();
    setInterval(place, 500); // ChatGPT changes screens without loading a new page
  }

  init();
})();
