<p align="center">
  <img src="design/store/marquee-1400x560.jpg" alt="Amphora: your AI memory, preserved" width="100%">
</p>

<h1 align="center">Amphora</h1>

<p align="center">
  <b>Export your ChatGPT and Claude memory to a file you keep.</b><br>
  Markdown, CSV or JSON, or copied as text. One click, in your browser, nothing sent anywhere.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/pciiejdpahgjghkfmajgcapfjlminikm"><img src="https://img.shields.io/badge/Chrome_Web_Store-Install-0D0D0D?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install from the Chrome Web Store"></a>
  <a href="https://github.com/Vullki/amphora/releases/latest"><img src="https://img.shields.io/badge/Version-1.1.0-0D0D0D?style=for-the-badge" alt="Version 1.1.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0D0D0D?style=for-the-badge" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/demo.gif" alt="Amphora counting 50 Claude memories and exporting them as Markdown" width="800">
</p>

Your AI assistants keep notes about you: your work, your projects, how you like your answers. Amphora puts all of it in one file, so you can read it, back it up, or give it to another AI.

## What you get

**On ChatGPT**
- Every saved memory, with its last-updated date and a link to the chat it came from (when ChatGPT recorded one).
- The memory summary, ChatGPT's own write-up of what it knows about you, section by section (when your account has one).

**On Claude**
- Every memory in full: its name, summary, last-updated date and details, grouped the way Claude groups them.
- Project memories, under each project's name.
- On accounts with Claude's earlier memory: the written memory and your memory edits.

**In every format**

| Format | What it is for |
| --- | --- |
| Markdown | Easy to read, and ready to give to another AI assistant. |
| CSV | Opens in Excel and Google Sheets, with Arabic, Russian and other scripts shown correctly. |
| JSON | A complete backup of everything Amphora read. |
| Copy | The same text as the Markdown file, on your clipboard. |

If one part can't be read, Amphora tells you which part and why, and the file says so too.

## Install

**Chrome extension** (ChatGPT and Claude): [install from the Chrome Web Store](https://chromewebstore.google.com/detail/pciiejdpahgjghkfmajgcapfjlminikm).

**Userscript** (ChatGPT only): with [Tampermonkey](https://www.tampermonkey.net/) installed, open [`amphora.user.js`](https://github.com/Vullki/amphora/releases/latest/download/amphora.user.js) from the latest release. It adds an "Export memory" button to ChatGPT's memory settings.

## How to use

1. Open chatgpt.com or claude.ai and sign in.
2. Click the Amphora icon in the Chrome toolbar. It shows how many memories your account has.
3. Choose Markdown, CSV, JSON or Copy. Chrome saves the file like any other download, named `chatgpt-memory-<date>` or `claude-memory-<date>`. Keep the Amphora window open until the file is saved; a large Claude memory takes a few seconds.

On any other page, Amphora offers to open ChatGPT or Claude for you.

## Privacy

- Amphora runs entirely in your browser, inside your ChatGPT or Claude tab, with the sign-in you already have. It talks only to the site you are on, and only when you click it.
- Nothing is sent to VULLKI or anyone else. No analytics, no account to create, and the extension stores nothing.
- It only reads. It never adds, edits or deletes a memory.
- Two permissions: `activeTab` and `scripting`. No standing access to any website.
- The Feedback button opens a page on vullki.com with only Amphora's name and version in the link. What you write there is sent only when you press Send.

Full policy: [PRIVACY.md](PRIVACY.md), also at [vullki.com/tools/amphora/privacy](https://vullki.com/tools/amphora/privacy/).

## Build from source

You need Node.js 20 or newer. The build script and the tests currently run on Windows: the store ZIP is made with Windows' built-in `tar`.

```
npm run build
```

This writes:
- `dist/extension/`: load it in Chrome at `chrome://extensions` with **Load unpacked** (Developer mode on).
- `dist/amphora-1.1.0.zip`: the package for the Chrome Web Store.
- `userscript/amphora.user.js`: the userscript.

Tests:

```
npm test        # unit and build tests (the icon test needs Python with Pillow)
npm install                        # once, for the end-to-end test
npx playwright install chromium    # once, the browser it drives
npm run e2e                        # the real popup in Chromium, against stand-in sites with made-up memory
```

The extension and the userscript share one core, `src/core.js`. The popup lives in `extension/`, the userscript's button in `src/userscript.js`.

## Known limits

- Not tested yet: accounts with several Claude organizations, Claude with memory turned off, and Copy on Claude.
- The userscript covers ChatGPT only. The extension covers both.
- Amphora reads the same requests the ChatGPT and Claude settings pages use. If either site changes them, an export can stop working until Amphora is updated.

## Support

Questions, problems or ideas: press **Feedback** in the popup (it opens [vullki.com/feedback](https://vullki.com/feedback/?tool=amphora)), [open an issue](https://github.com/Vullki/amphora/issues), or write to contact@vullki.com.

## License

[MIT](LICENSE) © VULLKI. The popup's display font is Inter, under the SIL Open Font License ([`extension/fonts/OFL.txt`](extension/fonts/OFL.txt)).

Not made by or affiliated with OpenAI or Anthropic. ChatGPT is a trademark of OpenAI. Claude is a trademark of Anthropic.

<p align="center"><a href="https://vullki.com/">VULLKI</a> · local, private, honest tools</p>
