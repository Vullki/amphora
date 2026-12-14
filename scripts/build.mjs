// Builds both products from the same core:
//   dist/extension/            load this folder unpacked in Chrome
//   dist/amphora-<version>.zip upload this to the Chrome Web Store
//   userscript/amphora.user.js install this in Tampermonkey
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const file = (path) => new URL(path, root);
const { version } = JSON.parse(readFileSync(file('extension/manifest.json'), 'utf8'));
// The userscript covers ChatGPT only for now, so it keeps its own description.
const description = 'Export your ChatGPT memory: saved memories and the memory summary, as Markdown, CSV or JSON, or copy it as text.';
const core = readFileSync(file('src/core.js'), 'utf8').trim();

rmSync(file('dist'), { recursive: true, force: true });
mkdirSync(file('dist/extension'), { recursive: true });
cpSync(file('extension'), file('dist/extension'), { recursive: true });
writeFileSync(file('dist/extension/core.js'), `${core}\n`);
const zip = `amphora-${version}.zip`;
execFileSync('C:/Windows/System32/tar.exe', ['-a', '-cf', `../${zip}`, '*'], { cwd: file('dist/extension') });

const icon = `data:image/png;base64,${readFileSync(file('extension/icons/glyph-48.png')).toString('base64')}`;
const header = `// ==UserScript==
// @name         Amphora: Memory Exporter for ChatGPT
// @namespace    https://vullki.com/
// @version      ${version}
// @description  ${description}
// @author       VULLKI
// @license      MIT
// @homepageURL  https://vullki.com/
// @icon         ${icon}
// @match        https://chatgpt.com/*
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// @noframes
// ==/UserScript==
`;
mkdirSync(file('userscript'), { recursive: true });
// The core sees a local `module`, so it exports into this scope instead of making a
// page global that ChatGPT's own scripts could read or replace.
const page = readFileSync(file('src/userscript.js'), 'utf8').trim();
writeFileSync(file('userscript/amphora.user.js'), `${header}
(function () {
const module = { exports: {} };
${core}
const AmphoraCore = module.exports;

${page}
})();
`);
console.log(`Built ${version}: dist/extension, dist/${zip}, userscript/amphora.user.js`);
