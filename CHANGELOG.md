# Changelog

All notable changes to Amphora. Newest first.

## 1.1.0 (2026-12-22)

A way to answer back. The exports are as in 1.0.2.

### Added
- **A Feedback button** at the bottom of the popup, on every screen. It opens [vullki.com/feedback](https://vullki.com/feedback/?tool=amphora)
  in a new tab for praise, a bug, an idea or a concern; no GitHub account needed. The link carries Amphora's name and
  version, and nothing from your memory, your account or your tab.

### Changed
- The privacy policy has a short section on the button.

No new permission: Amphora still asks for `activeTab` and `scripting` only.

## 1.0.2 (2026-12-16)

The toolbar icon, redrawn. Everything else is as in 1.0.1: the same code, permissions and exports.

### Changed
- **The toolbar icon:** the vase as a plain silhouette on the carbon tile, drawn pixel by pixel by VULLKI at 16, 24
  and 32 px. In 1.0.1 it was the full icon scaled down, and at 16 px its vase blurred into a pale shield. The full
  icon stays everywhere else: the extensions page, the install dialog and the Chrome Web Store.
- The userscript's icon is the new 32 px silhouette.
- The Chrome Web Store screenshots and the README's demo show the new icon.

## 1.0.1 (2026-12-15)

Released on GitHub only: 1.0.2 replaced it before it reached the Chrome Web Store.

A new icon. Everything else is as in 1.0.0: the same code, permissions and exports.

### Changed
- **The icon:** a silver amphora with the Λ window and smoke rising from its lip, on a carbon tile, drawn by VULLKI.
  It is now the icon everywhere: the toolbar, the extensions page, the install dialog, the Chrome Web Store and the
  userscript. In the toolbar the vase is drawn larger with slightly heavier lines, so it stays clear at 16 px.
- The icons are cut from one vector file, `design/amphora-icon.svg`, by `npm run icons`.

## 1.0.0 (2026-12-15)

First public release: a Chrome extension and a userscript, built from one shared core. Published on the [Chrome Web Store](https://chromewebstore.google.com/detail/pciiejdpahgjghkfmajgcapfjlminikm) on 2026-12-15.

### ChatGPT
- Exports your saved memories, each with its date and the chat it came from.
- Exports the memory summary ChatGPT keeps about you.

### Claude
- Exports every memory file in Claude's memory, in Claude's own groups and order. Project memories appear under the project's name.
- Each memory comes out in full: title, summary, date, other names, and every line of its details as Claude wrote them.
- Accounts still on Claude's earlier memory get the written memory and the memory edits.

### Formats
- **Markdown**: one readable file. Headings follow Claude's groups and projects, or ChatGPT's memories and summary.
- **CSV**: one row per memory, for spreadsheets. Every cell is guarded against spreadsheet formulas. The file starts with a byte-order mark, so Excel shows Arabic, Russian and other scripts correctly.
- **JSON**: everything in a structured form, including the raw file of each Claude memory.
- **Copy**: the Markdown, straight to your clipboard.
- Markdown and JSON end with a short "Exported with Amphora by VULLKI" line. CSV gets none, so the file holds only your memories.
- Files are named by platform and date, for example `claude-memory-2026-12-14.md`.

### The popup
- One silver thread for each memory (up to 24) drifts into the vase, while the count climbs to the number found.
- Markdown is the main button. CSV, JSON and Copy sit in one row under it.
- When an export finishes, its button shows the file name or "Copied".
- After about ten seconds the scene settles to a still picture. With reduced motion turned on, it opens on that still picture.
- On any other site, the popup offers to open ChatGPT or Claude.

### Privacy and permissions
- Asks for two permissions only: `activeTab` and `scripting`. No access to any site until you click the toolbar icon, and no background worker.
- Reads your memory with the sign-in your browser already has, through requests sent only to chatgpt.com or claude.ai.
- Never adds, edits or deletes a memory, on ChatGPT or on Claude.
- No analytics, no account, no server: the files are made in your browser and saved to your computer.

### Userscript
- The same core as a Tampermonkey userscript, for ChatGPT only: an "Export memory" button on ChatGPT's memory settings and a menu command.

### Known limits
- Not tested yet: accounts with several Claude organizations, Claude with memory turned off, and Copy on Claude.
- The userscript covers ChatGPT only. The extension covers both.
