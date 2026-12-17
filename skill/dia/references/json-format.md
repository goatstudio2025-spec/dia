# Формат JSON «Диа»

Один `.json`-файл содержит весь документ: режим, заголовок, настройки оформления и обе части (схему и график). При вставке JSON можно передавать только нужную часть — недостающее дополняется значениями по умолчанию или сохраняется от текущего документа (в `update_diagram`).

## Полный документ

```json
{
  "app": "Диа",
  "version": 1,
  "mode": "flow",
  "title": "Моя диаграмма",
  "settings": { "theme": "dark", "palette": "aurora", "font": "system", "animate": true, "speed": 900 },
  "flow": {
    "background": "", "background2": "",
    "grid": true,
    "snap": true,
    "snapStep": 10,
    "newEdgeStyle": "bezier", "newEdgeAnimated": true,
    "nodes": [],
    "edges": []
  },
  "chart": {
    "kind": "bar",
    "title": "",
    "subtitle": "",
    "labels": [],
    "series": [],
    "options": {
      "showGrid": true, "showLegend": true, "showValues": false,
      "smooth": true, "stacked": false, "donut": 0.62
    }
  }
}
```

| Поле | Значения |
|---|---|
| `mode` | `"flow"` — схема, `"chart"` — график |
| `title` | название документа (заголовок окна, имя файла) |
| `settings.theme` | `"dark"` (по умолчанию) или `"light"` |
| `settings.palette` | `"aurora"`, `"ocean"`, `"sunset"`, `"emerald"`, `"candy"`, `"mono"` |
| `settings.font` | `"system"` (Segoe UI), `"arial"`, `"georgia"` (с засечками), `"mono"` (моноширинный) — шрифт подписей блоков, связей, осей и легенды |
| `settings.animate`, `settings.speed` | вкл/выкл анимации и их скорость в мс (по умолчанию 900) |
| `flow.background` | `""` — фон темы, или цвет (`"#0b1020"`) |
| `flow.background2` | второй цвет градиента фона холста (`""` — без градиента); работает вместе с `flow.background` |
| `flow.grid`, `flow.snap`, `flow.snapStep` | сетка из точек, привязка к сетке, шаг (5–40) |
| `flow.newEdgeStyle`, `flow.newEdgeAnimated` | форма и бегущие точки у связей, создаваемых в приложении мышью (`"bezier"`/`"straight"`/`"step"`, boolean) |

## Схема (`flow`)

### Блок (`nodes[]`)

```json
{
  "id": "n1", "text": "Проверка заказа", "x": 100, "y": 120,
  "w": 190, "h": 68, "shape": "rounded",
  "fill": "#8b5cf6", "fill2": "", "gradient": true,
  "stroke": "", "strokeWidth": 1.5, "textColor": "",
  "fontSize": 15, "bold": true, "radius": 16, "shadow": true, "opacity": 1
}
```

- `id` — строка, уникальный; на него ссылаются связи. Если не указан — `n1`, `n2`…
- `text` (алиасы `label`, `title`, `name`) — подпись; `\n` — перенос строки, длинный текст переносится сам.
- `x`, `y` — левый верхний угол в координатах холста. Если не заданы — раскладка по сетке/уровням.
- `w`, `h` — размеры (по умолчанию 180×68; для `diamond` — 180×110).
- `shape` — форма:

| shape | Вид | Синонимы |
|---|---|---|
| `rounded` | скруглённый прямоугольник (по умолчанию) | `process` |
| `rect` | прямоугольник | `rectangle`, `box`, `square` |
| `pill` | терминатор (капсула) | `start`, `end`, `terminator`, `stadium` |
| `diamond` | ромб-решение | `decision`, `rhombus`, `condition` |
| `ellipse` | эллипс | `circle`, `oval` |
| `hexagon` | шестиугольник | `hex`, `preparation` |
| `parallelogram` | данные (ввод/вывод) | `data`, `input`, `output` |
| `cylinder` | база данных | `database`, `db`, `storage` |
| `document` | документ (волнистый низ) | `doc`, `file` |

- `fill` — цвет заливки (алиас `color`); `""` — авто из палитры (по индексу блока).
- `fill2` — второй цвет градиента (алиас `gradientEnd`); `""` — смесь заливки с акцентом палитры.
- `gradient` — включить градиент (по умолчанию `true`).
- `stroke` (алиас `border`), `strokeWidth` (алиас `borderWidth`) — обводка; `""` — полупрозрачная белая.
- `textColor` — цвет текста (`""` — авто: белый/тёмный по яркости заливки); `fontSize` 8–72; `bold`.
- `radius` — скругление для `rounded`; `shadow` — тень; `opacity` 0.05–1.

### Связь (`edges[]`)

```json
{ "id": "e1", "from": "n1", "to": "n2", "label": "да", "style": "step",
  "fromPort": "auto", "toPort": "auto", "color": "", "width": 2,
  "dash": "none", "arrow": "end", "animated": true, "opacity": 1 }
```

- `from`, `to` — id блоков (или их номера с нуля; алиасы `source`/`target`).
- `label` — подпись на середине линии.
- `style` — `"bezier"` (кривая), `"straight"` (прямая), `"step"` (ортогональный угол).
- `fromPort`, `toPort` — сторона блока для выхода/входа: `"auto"`, `"t"` (верх), `"r"` (право), `"b"` (низ), `"l"` (лево).
- `color` — `""` — авто по теме; `width` 0.5–16; `opacity` 0.1–1.
- `dash` — `"none"`, `"dash"`, `"dot"`.
- `arrow` — `"none"`, `"end"`, `"both"`, `"start"`.
- `animated` — бегущие точки вдоль линии (по умолчанию `true`).
- Самосвязь (`from === to`) рисуется петлёй.

Если связь ссылается на несуществующий блок — она пропускается, а в ответе появляется предупреждение (`warnings`).

### Сокращённая запись схемы

```json
{
  "mode": "flow",
  "title": "Мой процесс",
  "nodes": [
    { "id": "a", "text": "Старт", "shape": "pill" },
    { "id": "b", "text": "Проверка", "shape": "diamond" },
    { "id": "c", "text": "Готово", "fill": "#10b981" }
  ],
  "edges": [
    { "from": "a", "to": "b" },
    { "from": "b", "to": "c", "label": "да", "style": "step" }
  ]
}
```

## График (`chart`)

```json
{
  "mode": "chart",
  "title": "Продажи",
  "chart": {
    "kind": "bar",
    "title": "Продажи по месяцам",
    "subtitle": "тыс. ₽",
    "labels": ["Янв", "Фев", "Мар", "Апр"],
    "series": [
      { "name": "2025", "values": [120, 145, 132, 168], "color": "" },
      { "name": "2026", "values": [140, 172, 165, 198], "color": "" }
    ],
    "options": {
      "showGrid": true, "showLegend": true, "showValues": false,
      "smooth": true, "stacked": false, "donut": 0.62,
      "ticks": 5, "barRadius": 7, "lineWidth": 3, "showPoints": true,
      "showDiff": false, "seriesIndex": 0
    }
  }
}
```

- `kind` — `bar` (столбцы), `hbar` (горизонтальные), `line` (линии), `area` (область), `pie` (круговая), `donut` (кольцевая, алиас `doughnut`), `radar` (радар, нужно ≥3 категорий).
- `title`, `subtitle` — заголовок и подзаголовок, рисуются на самом графике.
- `labels` — категории (числа приводятся к строкам). Если не заданы — `1…N` по длине ряда.
- `series[]` — `name`, `values` (массив чисел, алиас `data`), `color` (`""` — авто из палитры; можно массив — берётся первый цвет).
- Значения короче `labels` дополняются нулями; если значений больше — категории продлеваются.
- Для `pie`/`donut` показывается один ряд — выбранный в `options.seriesIndex` (по умолчанию первый); цвета секторов берутся из палитры.

Опции `options`:

| Опция | Действие |
|---|---|
| `showGrid` | линии сетки и подписи оси значений (`bar`, `hbar`, `line`, `area`; у `radar` сетка всегда) |
| `showLegend` | легенда (у `bar`/`hbar`/`line`/`area`/`radar` кликабельна в приложении) |
| `showValues` | числа над элементами; у `pie`/`donut` — проценты на секторах |
| `smooth` | плавные кривые для `line`/`area` |
| `stacked` | накопительные столбцы/области (`bar`, `hbar`, `area`, при нескольких рядах) |
| `donut` | толщина кольца 0.2–0.9 (доля внешнего радиуса), для `donut`; принимается и `"60%"` / `60` |
| `ticks` | число делений оси значений, 3–10 (по умолчанию 5) |
| `barRadius` | скругление углов столбцов, 0–24 (по умолчанию 7) |
| `lineWidth` | толщина линий/областей, 0.5–10 (по умолчанию 3) |
| `showPoints` | точки на линиях/областях (алиас `points`; по умолчанию `true`) |
| `showDiff` | для `bar`/`hbar` без накопления: между рядами рисуется полупрозрачная (50%) полоска разницы со скруглёнными углами от меньшего столбца до большего; на полоске обычным шрифтом без знаков подписывается число разницы (напр. `0,2`), а число меньшего столбца показывается внутри него (алиасы `diff`, `difference`; по умолчанию `false`) |
| `seriesIndex` | для `pie`/`donut`: номер показываемого ряда (0-based); алиасы `activeSeries`, `viewSeries`, `seriesView`; по умолчанию `0` |

### Формат Chart.js (можно вставлять как есть)

```json
{
  "type": "line",
  "data": {
    "labels": ["Пн", "Вт", "Ср", "Чт"],
    "datasets": [
      { "label": "Визиты", "data": [12, 19, 15, 24], "borderColor": "#34d399" }
    ]
  },
  "options": { "cutout": "60%" }
}
```

Соответствия: `type` → `kind`, `data.labels` → `labels`, `datasets[].label` → `name`, `datasets[].data` → `values`, `backgroundColor`/`borderColor` → `color`, `cutout`/`innerRadius` → `donut`.

### Сокращённые формы графика

```json
{ "type": "bar", "title": "Продажи", "labels": ["Янв", "Фев"], "series": [{ "name": "План", "values": [12, 19] }] }
```
```json
{ "type": "pie", "labels": ["A", "B", "C"], "values": [50, 30, 20] }
```
```json
{ "type": "bar", "labels": ["A", "B"], "data": [3, 7] }
```

## Шаблоны

| id | Название | Режим |
|---|---|---|
| `order` | Обработка заказа | схема, блок-схема с условием |
| `team` | Структура команды | схема, иерархия |
| `arch` | Архитектура приложения | схема сервисов |
| `empty-flow` | Пустая схема | схема без блоков |
| `bar-sales` | Продажи по месяцам | `bar`, 2 ряда |
| `area-traffic` | Трафик сайта | `area`, 2 ряда |
| `donut-share` | Доли рынка | `donut` |
| `radar-team` | Навыки команды | `radar` |
| `hbar-budget` | Бюджет проекта | `hbar` |
| `stacked-channels` | Каналы продаж | `bar` накопительный |
| `pie-simple` | Круговая диаграмма | `pie` |
| `line-simple` | Линейный график | `line` со значениями |

## Сравнение версий

В приложении вкладка «История» хранит до 150 версий документа (снимки при каждом изменении) и показывает различия с выбранной версией, с кнопкой восстановления. В MCP для сравнения двух диаграмм используйте `diff_diagrams({ left, right })`.

## Ошибки и предупреждения

- `Ошибка синтаксиса JSON: …` — не удалось разобрать строку.
- `Не найдены данные диаграммы…` — в объекте нет ни `flow`/`nodes`/`edges`, ни признаков графика (`type`, `labels`, `series`, `datasets`, `data`).
- `"flow.nodes" должен быть массивом…`, `"labels" должен быть массивом строк…` — неверный тип поля.
- Предупреждения (не ошибки): неизвестная форма блока заменена на `rounded`, повторяющийся `id` переименован, связь на несуществующий блок пропущена, неизвестный тип графика заменён.
