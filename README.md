# Dia

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-goatstudio2025-spec-dia-b2c2cb05/badge.svg)](https://www.tensorblock.co/mcp/servers/github-goatstudio2025-spec-dia-b2c2cb05)

**A fast, offline desktop builder for flowcharts and data charts — mouse-first, JSON-friendly, and AI-agent ready.**

[![License: MIT](https://img.shields.io/badge/license-MIT-22d3ee.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/goatstudio2025-spec/dia?color=8b5cf6)](../../releases/latest)
[![Downloads](https://img.shields.io/github/downloads/goatstudio2025-spec/dia/total?color=22d3ee)](../../releases/latest)
[![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-8b5cf6.svg)](#download)
[![Electron 45](https://img.shields.io/badge/Electron-45-47848f.svg)](https://www.electronjs.org/)
[![Tests: 109 app · 33 MCP](https://img.shields.io/badge/tests-109%20app%20%C2%B7%2033%20MCP-34d399.svg)](#testing)
[![Languages: 8](https://img.shields.io/badge/languages-8-fbbf24.svg)](#languages)
[![Offline](https://img.shields.io/badge/works-offline-fb7185.svg)](#)

Русская версия: [README.ru.md](README.ru.md)

![Dia — flowchart editor](screenshots/01-flow-dark.png)

![Dia in action — charts, donut, radar, flowchart editor and history diff](screenshots/demo.gif)

## Why Dia

- **One app for two jobs.** Draw flowcharts with ports, arrows and inline text, or build seven chart types from the same data.
- **Beautiful by default.** Animated transitions, dark/light themes, six palettes, four fonts, gradient canvas backgrounds and clean SVG output.
- **JSON as a first-class citizen.** Paste a full document, a short chart spec, or Chart.js `datasets` — get a live diagram back, with warnings for unknown fields.
- **Made for sharing.** Export PNG (2×), SVG, CSV; copy PNG/SVG straight to the clipboard; present charts full-screen with Zen mode.
- **Speaks your language.** 8 interface languages with live switching, localized templates and number formatting.
- **AI-agent native.** Ships with a stdio MCP server and skill so Claude/FreePi/other agents can create, update, render and diff diagrams.

## Download

Windows 10/11 x64:

- **Installer (one click):** [Dia-Setup-1.0.0.exe](../../releases/latest) — per-user install, desktop + Start menu shortcuts, no admin rights required.
- **Portable:** [Dia-Portable-1.0.0.exe](../../releases/latest) — single executable, nothing to install, run it from anywhere.

> The builds are unsigned, so Windows SmartScreen may show “Unknown publisher” on first launch. Choose **More info → Run anyway**.

## Features

### Flowchart mode

- 9 block shapes: rounded, rectangle, terminator, decision diamond, ellipse, hexagon, data, database, document.
- Add blocks from the toolbar, double-click the canvas, or edit text inline. Drag, resize, snap to grid, marquee-select (**Shift + drag**), multi-select (**Shift + click**), duplicate (**Ctrl+D**), delete (**Delete**).
- Connect blocks by dragging the blue port; choose curve / straight / elbow lines, arrow ends, solid / dashed / dotted strokes, labels, animated flowing dots and explicit connection ports.
- Pan with empty space or middle mouse button, zoom with the wheel or **Ctrl += / Ctrl -**, fit everything with **Ctrl + 0**.
- Auto-arrange blocks by level, fixed dotted grid, snap to a fixed 10 px grid, default style for new links.
- Per-block styling: fill, gradient, stroke, text color and size, bold, corner radius, shadow, opacity, size.

### Chart mode

- 7 chart types: columns, horizontal bars, line, area, pie, donut, radar.
- Categories and series edited in the side panel; colors follow the active palette unless overridden.
- Options: title and subtitle, smooth lines, donut thickness, bar corner radius, line width, points. Grid, legend and value / percentage labels are always on; axis ticks are calculated automatically.
- **Series difference (Δ)** for bar charts — always shown and not switchable off: a 50% translucent stripe with rounded corners chains the differences from the first series to the next, then to each following series up to the last, all along the same stripe with plain difference numbers (no signs, no badges).
- **On-chart series switcher** for pie and donut: buttons right on the canvas (dropdown for 5+ series); the selected series is labelled in the donut center.
- Click legend items to hide/show series; hover for smart tooltips; replay animations from the toolbar.

### History & diff

- A version is saved only when you save the document (**Ctrl+S**); ordinary edits stay in the undo/redo stack without creating versions.
- Up to 150 saved versions with timestamps, mode and summary; click any version to see a grouped diff with the current document: blocks, links, text, colors, ports, labels, series, values and chart options.
- Restore any saved version with one click; **Ctrl+Z** undoes the restore.

### JSON editor

The **JSON** tab always mirrors the current document. Paste JSON and press **Apply** (or **Ctrl + Enter**). Three shapes are accepted:

1. **Full document** — the canonical format shown in the editor.
2. **Short chart spec** — `{ "type": "bar", "labels": [...], "series": [...] }`.
3. **Chart.js style** — `{ "type": "line", "data": { "labels": [...], "datasets": [...] } }`.

See [skill/dia/references/json-format.md](skill/dia/references/json-format.md) for the complete reference.

### Languages

Русский · English · Español · Deutsch · Français · Português · 中文 · Türkçe

Pick the language from the globe button in the header.

![Language switcher](screenshots/14-languages.png)
 The choice is remembered; templates, chart UI, messages and number formatting update instantly. Russian is the source language, so Russian UI is shown on Russian systems and English is used for other locales by default.

### Presentation & export

- **Settings window** (`Ctrl+,` or the gear button): interface style, theme, palette, diagram and UI fonts, animations and sounds live in a dedicated modal — not in the properties panel. Appearance is global and stays the same when switching templates or projects.
- **First launch:** a welcome screen greets you, English is selected by default; pick a language and confirm with **Continue**, then Settings opens; press **Done** to enter the editor.
- **Scalable workspace:** drag the divider (or Ctrl + wheel over the sidebar) to resize the properties panel; zoom the chart with the wheel and zoom buttons, and the flowchart with the wheel, buttons or Ctrl +/-.
- **Three interface styles**: Glass (soft translucent panels), Minimal (clean flat surfaces) and Neon (bright outlines and glow), each working in dark and light themes.
- **Interface sounds**: short, soft Web Audio feedback on button clicks, block drags, drops and connections — synthesized locally, no audio files or network; two sound themes, volume and an on/off switch.
- **Zen mode** (`F5` or header button) hides every panel and gives the diagram the whole window; exit with the floating **Exit** button or `Esc` (works even from an input field).
- Export **PNG** (2×), **SVG**, **CSV table**; **copy PNG or SVG to the clipboard** for quick sharing.
- Dark/light theme with smooth transition, 6 palettes (Aurora, Ocean, Sunset, Emerald, Candy, Graphite), 4 diagram fonts.
- Windows installer is one-click and trimmed down by keeping only the needed Electron locales; a portable single-exe build is also provided.

## Keyboard shortcuts

| Action | Keys |
|---|---|
| Undo / redo | `Ctrl+Z` / `Ctrl+Y` or `Ctrl+Shift+Z` |
| Save / open JSON | `Ctrl+S` / `Ctrl+O` |
| Apply JSON from editor | `Ctrl+Enter` |
| Duplicate block | `Ctrl+D` |
| Delete selection | `Delete` / `Backspace` |
| Nudge block | arrow keys, with `Shift` — 10 px |
| Zoom | wheel, `Ctrl+=` / `Ctrl+-`, `Ctrl+0` — fit |
| Flowchart / chart mode | `Ctrl+1` / `Ctrl+2` |
| Presentation mode | `F5` on, `Esc` off |
| Clear selection / close menu | `Esc` |

## MCP server & AI skill

The repository includes a stdio MCP server (`mcp/server.mjs`) and a skill (`skill/dia/`) for FreePi/pi-style agents. Install them into your agent config with:

```bash
npm run install:mcp
```

The installer writes the `dia` entry into your agent's `mcp.json` (with a backup) and copies the skill. Tools exposed:

| Tool | Purpose |
|---|---|
| `list_templates` | 12 ready-made flowchart and chart templates |
| `get_examples` | JSON examples: flowchart, short chart, Chart.js datasets |
| `validate_json` | Validate and normalize JSON, report warnings |
| `create_diagram` | Create a diagram from template / JSON, save `.json` |
| `update_diagram` | Partially update a saved diagram |
| `list_diagrams` / `get_diagram` | List / read saved diagrams |
| `render_diagram` | Render **PNG** or **SVG** using the app's real export engine |
| `diff_diagrams` | Compare two diagrams and describe changes |
| `open_in_app` | Open a `.json` file in the desktop app |
| `delete_diagram` | Delete a saved `.json` (irreversible) |

Rendering runs in a background Electron worker (`render-worker.js`) over localhost, so MCP output matches in-app export exactly and works even when the main window is closed.

Example using `codemode`:

```js
const created = await tools.mcp__dia__create_diagram({
  title: "Sales",
  json: { type: "bar", labels: ["Jan", "Feb", "Mar"], series: [{ name: "Plan", values: [12, 19, 14] }] },
});
const img = await tools.mcp__dia__render_diagram({ name: created.structuredContent.name, format: "png" });
const block = img.content.find((c) => c.type === "image");
if (block) image(block);
```

## Project structure

```
Dia/
├─ main.js               Electron main process (window, file dialogs, clipboard, single instance)
├─ preload.js            secure bridge for save/open and clipboard
├─ renderer/
│  ├─ index.html         app markup
│  ├─ css/styles.css     styles, themes, animations, Zen mode, language menu
│  └─ js/
│     ├─ icons.js        SVG icon set
│     ├─ util.js         DOM/color/easing/number-format helpers
│     ├─ i18n.js         localization engine (live switching, persistence)
│     ├─ locales/        7 translation dictionaries (en, es, de, fr, pt, zh, tr)
│     ├─ schema.js       palettes, shapes, JSON normalization, templates
│     ├─ flow.js         SVG flowchart editor (blocks, links, ports, zoom, export)
│     ├─ chart.js        SVG renderer for 7 chart types with animations
│     ├─ diff.js         document snapshot diff and descriptions
│     └─ app.js          state, history/diff panel, props, JSON, export, Zen, shortcuts
├─ render-worker.js      background Electron render worker for MCP
├─ mcp/
│  ├─ server.mjs         stdio MCP server (11 tools)
│  ├─ install.mjs        installs server entry + skill into agent config
│  └─ smoke-test.mjs     33 MCP checks (npm run test:mcp)
├─ skill/dia/   agent skill + JSON format reference
├─ dev-test.js           109 app checks (npm test)
├─ dev-shots.js          screenshot generator (npm run shots)
├─ screenshots/          product screenshots
├─ docs/index.html       landing page for GitHub Pages
├─ .github/workflows/    Windows release build on tags / manual dispatch
├─ tools/make-icon.py    icon generator (PNG + multi-frame ICO)
├─ assets/               app icons
├─ install-shortcut.ps1  desktop shortcut helper (legacy dev helper)
├─ Dia.vbs       silent launcher for the dev checkout
├─ LICENSE               MIT
├─ MARKETING.md          launch kit (positioning, copy, channels)
└─ CHANGELOG.md
```

## Development

Requirements: Node.js 20+ (tested on 22), npm, Windows 10/11 for packaging.

```bash
npm install          # install Electron + electron-builder
npm start            # run the app from source
npm test             # 109 app checks in a real Electron window
npm run test:mcp     # 33 MCP server checks via SDK client
npm run shots        # regenerate screenshots/
npm run install:mcp  # install MCP server + skill into your agent config
npm run dist         # build installer + portable exe into dist/
npm run dist:unpacked # build only dist/win-unpacked/
python tools/make-icon.py  # regenerate app icon (PNG 256, ICO 16–256, preview)
```

No bundler and no runtime UI libraries: plain JavaScript, SVG rendering, Web Animations API and `requestAnimationFrame`. Everything works fully offline.

## Testing

- `npm test` launches the real Electron window and verifies loading, properties, mouse interactions, links and ports, templates, JSON editor, history and diff, series difference, pie/donut series switcher, all 8 languages, Zen mode, CSV export, themes, compact 1100×700 layout and console cleanliness.
- `npm run test:mcp` exercises all 11 MCP tools through the official SDK client, including PNG/SVG rendering with the app's export engine.

## Release & GitHub Actions

Push a tag like `v1.0.0` (or run the workflow manually) to build `Dia-Setup-1.0.0.exe` and `Dia-Portable-1.0.0.exe` on Windows and attach them to a GitHub Release. See [.github/workflows/release.yml](.github/workflows/release.yml).

## Contributing

Issues and pull requests are welcome! Please run `npm test` and `npm run test:mcp` before opening a PR. For translations, add keys to `renderer/js/locales/<lang>.js` and run the app with `?lang=<lang>` or switch via the globe menu.

## Help Dia grow

Dia is free, offline and has no ads, accounts or telemetry. If it saves you time:

- ⭐ **Star the repository** — stars are the main way other people discover free tools on GitHub.
- 🔗 **Share the release link** with a teammate who still draws flowcharts in PowerPoint or spreadsheets.
- 💬 **Post your diagram** in [Discussions](../../discussions) or with `#DiaApp` — real examples convince people better than feature lists.
- 🐛 **[Report issues](../../issues)** or suggest an integration — feedback makes the next release better.

## License

MIT © Dia contributors. See [LICENSE](LICENSE).
