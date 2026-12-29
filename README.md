<p align="center">
  <img src="assets/screenshots/free-board-1.1.png" alt="Free Board: three sticky notes around the Today card, a hand-drawn arrow, a connector, a sun and a smile" width="100%">
</p>

<h1 align="center">Paper Isle</h1>
<p align="center">Jot down ideas, sketch in the margins and connect sticky notes inside DSH.</p>
<p align="center"><a href="README.zh.md">中文</a></p>

> v1.1.0 · Free Board

<p align="center">
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%E2%89%A522-339933" alt="Node.js 22 or newer"></a>
  <a href="https://developer.mozilla.org/docs/Web/JavaScript"><img src="https://img.shields.io/badge/JavaScript-ES2022-f7df1e" alt="JavaScript ES2022"></a>
  <a href="https://developer.mozilla.org/docs/Web/API/IndexedDB_API"><img src="https://img.shields.io/badge/IndexedDB-local%20cache-4f7cac" alt="IndexedDB local cache"></a>
  <a href="https://www.python.org/"><img src="https://img.shields.io/badge/Python-3.12-3776AB" alt="Python 3.12"></a>
</p>

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

<p align="center">
  <a href="https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/actions/workflows/ci.yml"><img src="https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/releases"><img src="https://img.shields.io/github/v/release/HaoyanZhang123/dsh-plugin-control-your-schedule" alt="Latest release"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-control-your-schedule"><img src="https://img.shields.io/npm/v/dsh-plugin-control-your-schedule" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

## Overview

Paper Isle opens on sticky notes in DeepSeek Harness. Use the bottom dock to switch between sticky notes, paper pages, calendar tasks, drawings and prompts. Each view fills the same desk, with settings and save status in the dock.

It stays quiet on purpose: no floating toasts, no empty status rows, a theme that follows DSH, and a dark mode rebuilt for paper. It is for people who want a local, offline, exportable workspace without leaving DSH.

## Features

### Two skins, one product

Since 0.6.0 there are two skins with identical features, only the look differs: **Paper Isle Classic** (`classic`, the default for existing workspaces — paper surface, handwriting and freely placed notes) and **Native Glow** (`modern` — no tape, stamp or paper grain; a very light blue-violet / teal ambience; DSH-native tokens; sticky notes remain freely draggable and can overlap).

Switch in Settings → Appearance → "Desk look" without reloading the page. A fresh install asks once, each upgrade asks once more, and "Don't remind me again" stops it for good.

### Free Board

Select the **Desk pen** to the left of the dock (`B`) to draw behind the notes. The drawing booklet stays separate. Press `Esc` to leave drawing mode, or choose Select to move or delete strokes.

- **Lines**: hold `Shift` for a straight line. Freehand ink stays put. Choose Connect, then tap two notes or drag between them to create a line that follows the notes. Select a line to change its colour, arrowheads or endpoints under More tools.
- **Navigation**: drag empty space, hold Space and drag, or use the middle mouse button to pan. Use `Alt + wheel`, pinch or the zoom buttons for 25%–300%. Click the percentage to reset or Fit all to centre the content. Positions and the view are saved with the workspace.
- **Undo**: with the palette open, `Ctrl/Cmd + Z` and `Ctrl/Cmd + Shift + Z` undo and redo strokes and connections. Text editing keeps native undo. The board allows up to 2,000 strokes, 100,000 sampled points and 2,000 connections.

- Short thoughts, saved automatically; **the whole sheet can be dragged** (except the body text, scrollbar, colour swatches and delete button), and the one you touched last stays on top.
- The body uses the bundled **LXGW WenKai** handwriting face; you can switch to a system face or a paper serif in Settings.
- **The trash keeps notes for 7 days**. Empty notes are discarded immediately. Double-click an empty spot to add a note, or search by text and linked name.
- **Checklists**: the list icon turns a note into a checklist and back. Each line gets a checkbox and the footer shows progress. Plain-note mode displays clean text, while switching back to the checklist restores the checked state. Legacy Markdown checklist data remains readable and export-compatible.

### Paper pages

- Long-form writing with a searchable page list on the left and auto-save.
- A new page's title is a placeholder, not a line of literal "Untitled page".
- **Pinning**: the editor toolbar has Pin / Unpin with `aria-pressed`; pinned pages sort first, the rest stay newest-first. Pinning survives reload, export/import and migration.
- **Pictures inline** (0.7.0): a page body is a block editor, so images can sit between any two paragraphs. Paste a screenshot with `Ctrl/Cmd + V`, drop a file onto the page, or use **Insert a picture** in the editor footer. Drag an image block to reorder it; click the eye to open it full size (`Esc` closes).
- **How pictures are stored**: the bytes live next to the workspace under `$DSH_HOME/control-your-schedule/assets/`, and the workspace only keeps an id. Every picture is downscaled to a 2560 px long edge and re-encoded (WebP for transparency, JPEG otherwise) with a 1.5 MB target and a 4 MB hard cap; anything that cannot fit is refused with a reason instead of being silently degraded.
- **Export stays self-contained**: exporting reads the bytes back and inlines them, so a JSON taken to another machine still has its pictures. **The workspace backups** (`workspace.prev.json`, `workspace.v*.backup.json`) only cover the text, exactly like the snapshot itself.
- Pasting formatted text from elsewhere keeps the words and drops the formatting; nothing foreign is written into a page.

<img width="1594" alt="Paper Isle v1.0.0 paper page editor" src="assets/screenshots/v1-modern-notes.png">

### Calendar and tasks

- Every task has **four urgency levels** (urgent and important / important / urgent / none), switched **in place** on the task row without opening a detail dialog.
- **Calendar dots**: unfinished dots sit under the day number and take the level colour; finished dots sink to the bottom of the cell and turn neutral.
- **Persistent tasks**: a "daily" task reappears once a day from its anchor date; checking in today grows a new unfinished instance tomorrow, while the calendar only shows days you actually checked in. Future dates are never pre-filled. Finishing the run shows "this one is done", stops new instances and can be restored at any time.

<img width="1600" alt="Paper Isle v1.0.0 calendar and task view" src="assets/screenshots/v1-modern-calendar.png">

### Prompt library and composer entry

- **Library**: the fifth dock app, with 21 built-in read-only prompts that ship with the plugin and are never written to your workspace. Search from the list; the order is your pinned prompts → built-ins (fixed order) → your other prompts. Your own prompts can be edited and auto-saved on the right; built-ins are read-only, can be duplicated into an editable personal copy, and are not removed by "Clear sample content". Body limit 20,000 characters, up to 300 of your own prompts. New / duplicate / pin / delete, with confirmation on delete.
- **Use it while chatting**: every composer has a small "Prompts" button on the left of its tool row. It opens a list above the input; `↑↓` selects, `Enter` fills, `Esc` closes. **It only fills the draft**: an empty draft receives the whole prompt, a non-empty one gets an insert at the caret (single-step undo); a sending composer asks you to try again in a moment. It never writes the system prompt and never sends by itself.

<img width="1594" alt="Paper Isle v1.0.0 prompt library on the flat desk" src="assets/screenshots/v1-modern-prompts.png">

### Drawing paper

- Freehand drawing with undo/redo, eraser, brush colours and four tip sizes, clear page, delete whole page and export to PNG; the booklet flips left/right and remembers the current page.

<img width="1623" alt="Paper Isle v1.0.0 drawing paper" src="assets/screenshots/v1-modern-draw.png">

### Desk and dock

- **Today card**: in Select mode, drag the date to move the card beside your notes. Use More tools to pin it to the screen, unpin it or reset its position. Checking a calendar task never changes a sticky checklist.
- **Dock**: click to switch views. Clicking again keeps the current view open. Drag icons or press `Alt + ←/→` to reorder them. The transition follows the dock order and respects reduced motion.
- **Commands and apps**: the first item in Settings, reachable with `Ctrl/Cmd + K`; search apps, pages or actions, `↑↓` to select, `Enter` to run.
- **First-run tour**: nine hands-on steps demonstrate dock switching, double-click creation, checklists, `@` links, session navigation, returning to the source, manual task completion, backup and reduced motion. Exercises do not write real records.

### DSH workspace and session links

Type `@` or use the `@` button in a sticky, page or calendar task. Search for a session directly, or choose a workspace to browse its sessions or link just that workspace. Use `↑↓`, `Enter` and `Esc` to select, confirm or cancel. Unselected mentions stay plain text.

A session link opens that conversation. Workspace links prefer the latest available conversation and ask before opening a workspace with none. In a linked conversation, use the Paper Isle header action to return to the source, check off a calendar task or undo the check. Daily tasks record only that day and never end automatically. Links store IDs and display names, not chat history. Exports include those identifiers; check before sharing. Remove and relink unavailable targets.

### Theme and appearance

- **Colours follow DSH**: desk, windows, popovers and insets take the host's own colours and the DSH label scale; Follow DSH (default, live) / Light / Dark. The plugin only reads the host theme signal and never writes the host DOM.
- **Dark mode was rebuilt**: paper grain is removed in dark mode and desk, windows and popovers sit on a real brightness ladder.
- **Paper grain can be turned off**; paper grain and the hand-written sticky font are classic-only — hidden in Native Glow, values kept, restored on switch back.

### Data and upgrades

- **Back up before upgrading**: schema v8 adds board data and retains existing notes and drawings. Older builds cannot read v8. Avoid switching between writers. Copy the whole `control-your-schedule` directory, including images: `workspace.prev.json` and versioned backups contain snapshots but not the image bytes.
- **Conflicts**: the host checks revisions before writing. If the workspace changed elsewhere, export your edits before reopening it. Startup does not automatically delete unreferenced images.

## Installation

The plugin is installed into DSH itself. DSH does not auto-update installed plugins: upgrading means uninstalling and reinstalling.

### From npm

DSH → Plugins → Add plugin, then enter:

```text
dsh-plugin-control-your-schedule
```

The package name installs the latest version on npm. If it is older than 1.1.0, use the GitHub repository below for Free Board.

### From GitHub

```text
https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule
```

### From a local checkout

Point Add plugin at the absolute path of this directory:

```text
<your checkout>/dsh-plugin-control-your-schedule
```

After installing, "便签 / Notes" appears in the left sidebar under Plugins. If it does not, refresh the page; replacing an installed package requires restarting DSH.

## Usage

| Goal | How |
|---|---|
| Open an app | Click a dock icon, or press `Ctrl/Cmd + K` and search |
| Cycle in dock order | `Ctrl/Cmd + Alt + ←/→` |
| Return to stickies | House button or `Ctrl/Cmd + Alt + H` |
| Leave Settings | `Esc` or click the gear again |
| Reorder the dock | Drag an icon, or focus it and press `Alt + ←/→` |
| New page / sticky / drawing / calendar | `Ctrl/Cmd + Alt + N / B / D / C` |
| Save now | `Ctrl/Cmd + S` |
| Replay the tour | Settings → Tutorial |
| Back up data | Settings → Data → Export workspace |

State is kept per app, so switching back to DSH and returning puts you where you left off.

## Configuration

### Where the data lives

- **DSH data directory (primary)**: `$DSH_HOME/control-your-schedule/workspace.json` — on Windows that defaults to `%USERPROFILE%\.dsh\control-your-schedule\workspace.json`.
- **Browser storage (fallback)**: IndexedDB / localStorage for a fast first paint.
- Moving machines: export the workspace as JSON in Settings and import it on the other side.

### Language, theme and motion

- The UI follows DSH's own language setting by default; Settings → Appearance → Language pins Chinese or English for the desk only. Switching rebuilds the desk and restores what you were looking at.
- Theme: Follow DSH (default) / Light / Dark. Motion: follow system or reduce animations.
- Paper grain, sticky font, desk grid and desk look live under Settings → Appearance.

## Compatibility

- Session links target the DSH **0.3.0-rc.5** API. Navigation in an installed development build has not yet been verified. Older releases may lack the required extension points.
- CI builds and runs the page contract, DOM nesting, host route and client syntax checks on **Windows, macOS and Ubuntu** runners.
- **Not yet exercised on a real macOS or Linux DSH**: the data path uses `DSH_HOME` or `~/.dsh` and there are no platform-specific binaries. Please open an issue if something breaks.
- Chinese and English pages are built from one source; sample content is generated in the language of first creation, built-in prompt titles and bodies follow the interface language, and your own text is never translated.

## Project structure

| Path | Purpose |
|---|---|
| `index.js` | Host half: `/api/control-your-schedule/workspace` read/write plus the bundled font route |
| `src/client.src.js` | Client half: sidebar entry, panel, iframe bridge, composer entry |
| `assets/paper-os.html` | The desk page — the single UI source |
| `client.js` | Build output, generated — never edit by hand |
| `tools/build_page.py` | Build: embeds the page into the client and injects the version |
| `smoke/run_all_checks.py` | Project gate (page contract, DOM nesting, build, migration, host route) |
| `smoke/page_e2e.mjs` | Real-browser checks (headless Edge/Chrome), both skins and the upgrade path |
| `smoke/k3_stickies_test.mjs` | Sticky data and pointer-drag contracts |
| `smoke/sticky_list_test.mjs` | Checklist parser / serialiser (round trip, caps, hostile input) |
| `smoke/note_blocks_test.mjs` | Page block model (text + image blocks, whitelist, caps) |
| `smoke/classic_visual_regression.mjs` | Pixel comparison before and after navigating away and back in Classic |
| `assets/i18n/en.json`, `en.templates.json` | English dictionary and parameterised templates (build inputs) |
| `assets/fonts/` | Bundled handwriting subset (LXGW WenKai, OFL) with its licence |

## Development

```bash
# Build client.js (embeds assets/paper-os.html into the client bundle)
python tools/build_page.py

# Verify the bundle matches its sources (used by CI)
python tools/build_page.py --check

# Project gate
python smoke/run_all_checks.py

# Add real-browser suites (needs Edge or Chrome; without it they are SKIP, not a pass)
python smoke/run_all_checks.py --cdp
```

### Design notes

- A same-origin iframe hosts the desk. The outer client handles DSH metadata, navigation, save acknowledgements and the session action.
- The desk keeps a browser cache and recovery journal. The host serialises revision checks. The session action sends only the targeted calendar task ID, date, completion state and base revision.
- A single load gate: host snapshot, IndexedDB, localStorage, recovery journal and imported files all go through `ingestWorkspace` (migration ladder + strict validation of the current version).
- Persistent tasks are a template plus a read-time projection, not materialised daily rows — crossing midnight only redraws.
- Themes are read-only: the plugin reads the host's `data-ds-dark-theme` and follows it live with a `MutationObserver`.
- Host colours are read at runtime from the parent document's `--dsw-alias-*` variables, because an iframe does not inherit the parent's custom properties.
- No third-party runtime dependencies; the host uses Node built-ins and the build uses the Python standard library.

## Releases

- Current version: [v1.1.0 · Free Board](https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/releases/tag/v1.1.0)
- [CHANGELOG.md](CHANGELOG.md) · [Releases](https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/releases) · [npm](https://www.npmjs.com/package/dsh-plugin-control-your-schedule)

## License

MIT, see [LICENSE](LICENSE).
