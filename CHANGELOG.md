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

- Appearance (theme, palette, diagram/UI fonts, animations, sounds) is now global in Settings and no longer tied to templates or projects.
- First launch shows a welcome greeting and language chooser (English selected by default); the language must be confirmed with **Continue**, then Settings opens and **Done** returns to the editor.
- Desktop shortcut is now named **Dia** (matching the app name).
- Animation replay buttons were removed from both toolbars and Settings; animation on/off and speed remain in Settings.
- Flowchart canvas: custom background removed; dotted grid, snap-to-grid and 10 px step are fixed. Properties panel no longer shows hints, shortcut lists or settings links.
- Charts: stacked mode removed; grid, legend, value/percentage labels and series difference are always on and cannot be disabled; axis ticks are calculated automatically; bar corner radius stays configurable.
- Series difference is drawn as a chain from each series to the next one, up to the last, along the same stripe.
- History versions are created only on save (Ctrl+S); undo/redo remains separate from saved versions.
- The properties panel is resizable (drag divider or Ctrl+wheel); the chart can be zoomed with the wheel, zoom buttons and panned with the middle mouse button.
- Interface sounds are five times quieter; performance improved (CSS containment, global preference application without rerendering, no dead property code).
- Rebranded to **Dia** / **Диа**: window, shortcuts, installers, tool namespace (`mcp__dia__*`), skill folder, repository and docs.
- New app icon: the branching-block mark now spells **d · i · a**, one large lowercase letter cut out of each block.
- English is the default README language; Russian is available in `README.ru.md`.

### Fixed

- Legend labels no longer jump away on hover (removed conflicting CSS transform).
- Rectangle blocks no longer produce NaN text coordinates.
- Exported SVG no longer keeps unfinished edge animation state.
- Window resizing no longer makes chart/properties text overlap panels (safe top inset, wrapping and containment).
- Zen/fullscreen mode can always be exited: a floating **Exit** button is shown, and Esc now works even when an input or text area has focus.
- Status-bar instructional hints (legend clicks, chart hover) were removed.
- Empty chart state now uses the same card as the empty flow canvas and stays fixed on screen while panning or zooming; it can add a first series or open templates.
- Chart canvas background is transparent in the app (same stage background as flow diagrams); opaque background is kept only for SVG/PNG export.
- Chart panning is disabled (zoom still works); the chart stays centered.
- Sidebar tab highlight is positioned from the active tab's real geometry and snaps instantly, so «Свойства / JSON / История» always match the highlight.
- Chart series values in Properties are edited per category instead of a comma-separated string; changing categories updates fields in place and trims values.
- Fullscreen/Zen mode re-fits the flow diagram and centers the chart across the whole window; exiting restores the previous view; normal window resizing keeps the diagram centered.
- Fixed the animation speed slider not being persisted to preferences.
- Bar corner radius moved from Properties to the Settings window and now applies globally (templates and JSON cannot override it).
- Performance: batched pointer moves with requestAnimationFrame, partial edge updates instead of full edge rebuilds, cached theme/series-switch DOM updates, lazy JSON/Properties rendering, lighter backdrop blur.
- Templates popover painting under the chart canvas; equal template columns with no horizontal overflow.
- Chart series difference label rendered as plain text (no signs, outline or pill); pie/donut switcher lives on the chart canvas.
- CI test accepts compact Windows runner screens.
