---
name: dia
description: Create, edit, validate and render flowcharts and data charts with the desktop app «Диа» (Dia) through MCP tools (mcp__dia__*). Use when the user asks to draw or build a diagram, flowchart, scheme, org chart, bar/line/area/pie/donut/radar chart, to turn data or JSON into a diagram, or to save/render diagrams as PNG or SVG (схема, блок-схема, диаграмма, график, инфографика, визуализировать данные, нарисовать схему).
---

# Диа (Dia)

«Диа» — настольное приложение и MCP-сервер для двух видов диаграмм:

- **схема (`flow`)** — блоки разных форм и связи-стрелки (блок-схемы, структуры, архитектура);
- **график (`chart`)** — `bar`, `hbar`, `line`, `area`, `pie`, `donut`, `radar`.

Сервер хранит `.json`-диаграммы в папке `Документы\Диа` (`%USERPROFILE%\Documents\Диа`), проверяет и нормализует JSON, рендерит **PNG/SVG** настоящим движком приложения и умеет открывать файл в окне «Диа».

## Инструменты MCP

Все инструменты доступны из `codemode` как `mcp__dia__<tool>`. Если сомневаетесь в именах — `await describeNamespace("mcp__dia")`.

| Инструмент | Назначение |
|---|---|
| `list_templates` | готовые шаблоны: `order`, `team`, `arch`, `empty-flow`, `bar-sales`, `area-traffic`, `donut-share`, `radar-team`, `hbar-budget`, `channels-sales`, `pie-simple`, `line-simple` |
| `get_examples` | примеры JSON: полная схема, сокращённый график, формат Chart.js |
| `list_diagrams` | что уже сохранено в папке диаграмм |
| `get_diagram({name})` | прочитать сохранённую диаграмму (JSON-документ) |
| `validate_json({json})` | проверить пользовательский JSON → `{ok, warnings, doc, summary}` |
| `create_diagram({title?, name?, template?, json?, mode?, settings?, layout?, save?})` | создать диаграмму и сохранить `.json` |
| `update_diagram({name, json?, title?, settings?, layout?})` | изменить сохранённую диаграмму (частичный JSON накладывается на текущую) |
| `render_diagram({name? \| json?, format?, output?, scale?, return_image?, layout?})` | рендер в `png` (по умолчанию, с картинкой в ответе) или `svg` |
| `diff_diagrams({left, right})` | сравнить две диаграммы (имя/путь или JSON): что добавлено, удалено и изменено |
| `open_in_app({name})` | открыть `.json` в окне «Диа» |
| `delete_diagram({name})` | удалить `.json` (необратимо — только по явной просьбе) |

Ответы содержат `structuredContent` (`ok`, `name`, `path`, `mode`, `title`, `summary`, `warnings`, `doc`) и текст. При ошибке приходит `isError: true` и понятное сообщение в `content[0].text`.

### Пример вызова из codemode

```js
// 1. Создать график из данных
const created = await tools.mcp__dia__create_diagram({
  title: "Продажи по месяцам",
  json: {
    type: "bar",
    title: "Продажи по месяцам",
    subtitle: "тыс. ₽",
    labels: ["Янв", "Фев", "Мар", "Апр"],
    series: [{ name: "План", values: [12, 19, 14, 22] }]
  }
});
const name = created.structuredContent.name;

// 2. Отрендерить PNG и показать пользователю
const img = await tools.mcp__dia__render_diagram({ name, format: "png", scale: 2 });
// в ответе: content[0] — текст с путём, content[1] — image/png
return { file: created.structuredContent.path, png: img.structuredContent.path };
```

Чтобы показать картинку пользователю из codemode, верните её блок:
`const block = img.content.find(c => c.type === "image"); if (block) image(block);`

## Что выбрать

- **Числа/данные → график.** Передайте `json` с `type` (или `kind`), `labels` и `series: [{name, values}]`. Типы: `bar`, `hbar`, `line`, `area`, `pie`, `donut`, `radar`. Для `pie`/`donut` берётся первый ряд, цвета секторов — из палитры.
- **Процесс/иерархия → схема.** `nodes: [{id, text, shape?, fill?, x?, y?, w?, h?}]`, `edges: [{from, to, label?, style?, arrow?, dash?}]`. Если не задать `x`/`y`, сервер сам расставит блоки по уровням (автораскладка включена по умолчанию) — для блок-схем и оргструктур это лучший старт. Для нестандартной компоновки задайте координаты вручную (`x`, `y` — левый верхний угол блока, `w`≈180, `h`≈68; для `diamond` удобно `190×110`).
- **Точные точки привязки.** У связи можно задать `fromPort` / `toPort`: `auto` (по умолчанию), `t` (сверху), `r` (справа), `b` (снизу), `l` (слева) — например `{ from: "a", to: "b", fromPort: "b", toPort: "t" }` для строго вертикальной стрелки.
- **Быстрый старт с шаблона.** `create_diagram({ template: "order", title: "Мой процесс" })`, затем `update_diagram({ name, json: { nodes: [...], edges: [...] } })`.
- **Проверить правки.** `diff_diagrams({ left: "имя", right: { …новый JSON… } })` — вернёт текст «что добавилось/удалось/изменилось» и `structuredContent` с группами и элементами (`type: add|del|chg`, `label`, `detail`).
- **Пользователь дал JSON** (полный документ, `{nodes, edges}`, `{type, labels, series}` или конфиг Chart.js с `data.datasets`): сначала `validate_json`, покажите замечания, затем `create_diagram({ json })` и `render_diagram({ name })`.
- **Итог показать.** После создания/обновления рендерьте PNG (`format: "png"`) — пользователь увидит картинку, а путь к файлу можно назвать в ответе. Для печати/встраивания — `format: "svg"`.
- **«Открой в приложении».** `open_in_app({ name })` запустит «Диа» или передаст файл уже открытому окну (в окне можно двигать блоки мышью, затем «Сохранить»).

## Оформление

`settings` (в `create_diagram` и `update_diagram`): `theme: "dark" | "light"`, `palette: "aurora" | "ocean" | "sunset" | "emerald" | "candy" | "mono"`, `font: "system" | "arial" | "georgia" | "mono"`, `animate: boolean`, `speed: 100–5000` (мс). В приложении тема, палитра, шрифт и анимации глобальные и не зависят от проекта/шаблона; headless-рендер MCP учитывает `settings` из JSON. Если цвета не указаны у блоков/рядов — берутся из палитры.

Дополнительно:

- **Холст схемы:** свой фон убран; `flow.background` и `flow.background2` всегда пустые, сетка из точек включена, привязка к сетке включена, `flow.snapStep` всегда 10 — эти поля не меняют вид схемы.
- **Новые связи в приложении:** `flow.newEdgeStyle: "bezier" | "straight" | "step"`, `flow.newEdgeAnimated: boolean`.
- **Опции графиков** (`chart.options`): `smooth`, `donut` (0.2–0.9), `barRadius` (0–24; в настольном приложении скругление столбцов глобальное и задаётся в настройках, в MCP-рендере значение из JSON учитывается), `lineWidth` (0.5–10), `showPoints` (boolean), `seriesIndex` (0-based номер ряда для `pie`/`donut`; алиасы `activeSeries`, `viewSeries`). Сетка, легенда, значения/проценты и разница между рядами всегда включены; `stacked` и `ticks` убраны (деления оси считаются автоматически). Разница на `bar`/`hbar` рисуется цепочкой от ряда к следующему и так до последнего на одной полупрозрачной полоске 50% со скруглёнными углами, числа разницы — обычным текстом без знаков.
- **Шрифт** задаётся в `settings.font` и попадает в экспорт SVG/PNG.

## Частичные изменения (`update_diagram`)

`json` накладывается на текущий документ, как вкладка «JSON» в приложении:

- сменить тип графика — `{ chart: { kind: "area" } }` (ряды, подписи и заголовок сохраняются);
- заменить данные — `{ chart: { labels: [...], series: [...] } }`;
- заменить схему — `{ flow: { nodes: [...], edges: [...] } }` или `{ nodes, edges }`;
- сменить режим — `{ mode: "chart" }` / `{ mode: "flow" }`;
- настроить график — `{ chart: { options: { barRadius: 14, lineWidth: 4, showPoints: false } } }`;
- сменить форму/точки привязки связей — `{ flow: { newEdgeStyle: "step" } }`, `{ flow: { edges: [{ id: "e1", fromPort: "b", toPort: "t" }] } }`;
- заголовок и настройки — параметры `title`, `settings` (`font`, `theme`, `palette`, `animate`, `speed`).

## Правила

- Используйте `name` из `structuredContent` (или из `list_diagrams`) для последующих вызовов.
- Ошибка (`isError: true`) — покажите пользователю текст и исправьте JSON; типичные причины: нет данных (`nodes`/`edges` или `labels`/`series`), связь на несуществующий блок (пропускается с предупреждением), ошибка синтаксиса.
- `delete_diagram` — только по явной просьбе пользователя.
- Полный справочник полей JSON, форм, стилей и опций — в `references/json-format.md`.
