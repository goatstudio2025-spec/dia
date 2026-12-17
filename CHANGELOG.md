# Changelog

## 1.0.0 — 2026

First public release of **Dia** (Russian: **Диа**).

### Added

- **Flowchart editor**: 9 block shapes, ports, curved / straight / elbow links, arrows, dashes, link labels, animated flowing dots, drag, resize, snap, marquee and multi-select, auto-layout, inline text, gradient canvas backgrounds.
- **7 animated chart types**: columns, horizontal bars, line, area, pie, donut, radar — with title/subtitle, grid, legend, value and percentage labels, stacking, smooth lines, donut thickness, axis ticks, bar radius, line width, points, series difference (Δ) stripes and an on-chart series switcher for pie/donut.
- **JSON editor** with two-way sync, validation and quick examples: full document, short chart spec and Chart.js `datasets` input.
- **History & diff**: up to 150 snapshots, grouped visual diff and one-click restore/redo.
- **8 interface languages** — Русский, English, Español, Deutsch, Français, Português, 中文, Türkçe — with live switching from the globe menu, localized templates, diff labels, messages and number formatting.
- **Settings window** (`Ctrl+,`): a dedicated modal for interface style, theme, palette, diagram/UI fonts, animations and sounds; appearance controls moved out of the properties panel.
- **Three interface styles** — Glass, Minimal and Neon — in dark and light themes, plus four UI font choices.
- **Interface sounds** synthesized with Web Audio (no files, no network): click, drag, drop, connect and pop feedback with two sound themes, volume, on/off switch and test buttons.
- **Export & sharing**: PNG (2×), SVG, CSV; copy PNG/SVG straight to the clipboard; Zen presentation mode (`F5`, exit with `Esc`).
- **Windows builds**: one-click per-user installer (`Dia-Setup-1.0.0.exe`) and portable single executable (`Dia-Portable-1.0.0.exe`); trimmed Electron locales keep the app light.
- **AI-agent integration**: stdio MCP server (`mcp/server.mjs`, version 1.0.0) and `dia` skill with 11 tools to create, update, validate, render, diff and open diagrams; default diagrams folder `Документы\Диа`.
- MIT license, English and Russian READMEs, landing page (`docs/`), GitHub Actions CI and release workflows, launch kit (`MARKETING.md`).

### Changed

- Rebranded to **Dia** / **Диа**: window, shortcuts, installers, tool namespace (`mcp__dia__*`), skill folder, repository and docs.
- New app icon: the branching-block mark now spells **d · i · a**, one large lowercase letter cut out of each block.
- `npm run install:mcp` removes the legacy `dia` entry and skill folder automatically.
- English is the default README language; Russian is available in `README.ru.md`.

### Fixed

- Templates popover painting under the chart canvas; equal template columns with no horizontal overflow.
- Chart series difference label rendered as plain text (no signs, outline or pill); pie/donut switcher lives on the chart canvas.
- CI test accepts compact Windows runner screens.
