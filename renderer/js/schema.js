/* Диа — палитры, схема документа, валидация JSON и шаблоны */
(function () {
  const T = (s, vars) => {
    if (typeof I18n !== 'undefined' && I18n.t) return I18n.t(s, vars);
    if (!vars) return s;
    return String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
  };
  const L = (ru, en) => ((typeof I18n !== 'undefined' && I18n.getLang && I18n.getLang() !== 'ru') ? en : ru);
  const PALETTES = {
    aurora: { name: 'Аврора', a: '#8b5cf6', b: '#22d3ee', colors: ['#8b5cf6', '#22d3ee', '#f472b6', '#34d399', '#fbbf24', '#60a5fa', '#fb7185', '#a3e635'] },
    ocean: { name: 'Океан', a: '#3b82f6', b: '#2dd4bf', colors: ['#3b82f6', '#2dd4bf', '#6366f1', '#38bdf8', '#10b981', '#818cf8', '#06b6d4', '#a5b4fc'] },
    sunset: { name: 'Закат', a: '#fb7185', b: '#fbbf24', colors: ['#fb7185', '#fbbf24', '#fb923c', '#e879f9', '#f43f5e', '#fdba74', '#c084fc', '#fde047'] },
    emerald: { name: 'Изумруд', a: '#10b981', b: '#a3e635', colors: ['#10b981', '#a3e635', '#14b8a6', '#84cc16', '#22c55e', '#5eead4', '#bef264', '#0ea5e9'] },
    candy: { name: 'Карамель', a: '#ec4899', b: '#a855f7', colors: ['#ec4899', '#a855f7', '#f472b6', '#8b5cf6', '#fb7185', '#c084fc', '#f9a8d4', '#d946ef'] },
    mono: { name: 'Графит', a: '#94a3b8', b: '#e2e8f0', colors: ['#94a3b8', '#cbd5e1', '#64748b', '#e2e8f0', '#7c8ba1', '#a8b3c4', '#475569', '#d7dee8'] },
  };

  const SHAPES = [
    { id: 'rounded', name: 'Скруглённый', icon: 'rect' },
    { id: 'rect', name: 'Прямоугольник', icon: 'rect' },
    { id: 'pill', name: 'Терминатор', icon: 'pill' },
    { id: 'diamond', name: 'Решение', icon: 'diamond' },
    { id: 'ellipse', name: 'Эллипс', icon: 'circle' },
    { id: 'hexagon', name: 'Шестиугольник', icon: 'hex' },
    { id: 'parallelogram', name: 'Данные', icon: 'parallelogram' },
    { id: 'cylinder', name: 'База данных', icon: 'cylinder' },
    { id: 'document', name: 'Документ', icon: 'document' },
  ];

  const CHART_KINDS = [
    { id: 'bar', name: 'Столбцы' },
    { id: 'hbar', name: 'Горизонтальные' },
    { id: 'line', name: 'Линии' },
    { id: 'area', name: 'Область' },
    { id: 'pie', name: 'Круговая' },
    { id: 'donut', name: 'Кольцевая' },
    { id: 'radar', name: 'Радар' },
  ];

  const FONTS = {
    system: { name: 'Системный', css: "'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, sans-serif" },
    arial: { name: 'Arial', css: "Arial, 'Helvetica Neue', Helvetica, sans-serif" },
    georgia: { name: 'С засечками', css: "Georgia, 'Times New Roman', serif" },
    mono: { name: 'Моноширинный', css: "'Cascadia Mono', Consolas, 'Courier New', monospace" },
  };
  function fontCss(id) { return (FONTS[id] || FONTS.system).css; }

  const SHAPE_ALIASES = {
    rounded: 'rounded', rect: 'rect', rectangle: 'rect', box: 'rect', square: 'rect',
    pill: 'pill', terminator: 'pill', start: 'pill', end: 'pill', stadium: 'pill',
    diamond: 'diamond', decision: 'diamond', rhombus: 'diamond', condition: 'diamond',
    ellipse: 'ellipse', oval: 'ellipse', circle: 'ellipse',
    hexagon: 'hexagon', hex: 'hexagon', preparation: 'hexagon',
    parallelogram: 'parallelogram', data: 'parallelogram', input: 'parallelogram', output: 'parallelogram',
    cylinder: 'cylinder', database: 'cylinder', db: 'cylinder', storage: 'cylinder',
    document: 'document', doc: 'document', file: 'document',
  };

  const KIND_ALIASES = {
    bar: 'bar', bars: 'bar', column: 'bar', columns: 'bar', barchart: 'bar',
    hbar: 'hbar', horizontalbar: 'hbar', horizontal_bar: 'hbar',
    line: 'line', lines: 'line', linechart: 'line',
    area: 'area', areas: 'area', areachart: 'area',
    pie: 'pie', piechart: 'pie',
    donut: 'donut', doughnut: 'donut',
    radar: 'radar', radarchart: 'radar', spider: 'radar',
  };

  function defaultDoc() {
    return {
      app: 'Диа',
      version: 1,
      mode: 'flow',
      title: T('Новая диаграмма'),
      settings: { theme: 'dark', palette: 'aurora', animate: true, speed: 900, font: 'system' },
      flow: {
        background: '',
        background2: '',
        grid: true,
        snap: true,
        snapStep: 10,
        newEdgeStyle: 'bezier',
        newEdgeAnimated: true,
        nodes: [],
        edges: [],
      },
      chart: {
        kind: 'bar',
        title: '',
        subtitle: '',
        labels: [],
        series: [],
        options: {
          showGrid: true, showLegend: true, showValues: false,
          smooth: true, stacked: false, donut: 0.62,
          ticks: 5, barRadius: 7, lineWidth: 3, showPoints: true, showDiff: false, seriesIndex: 0,
        },
      },
    };
  }

  function num(v, fallback) {
    const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  }
  function bool(v, fallback) {
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === '1' || v === 1) return true;
    if (v === 'false' || v === '0' || v === 0) return false;
    return fallback;
  }
  function str(v, fallback) {
    if (v === undefined || v === null) return fallback === undefined ? '' : fallback;
    return String(v);
  }
  function colorStr(v) {
    if (Array.isArray(v)) v = v[0];
    if (v === undefined || v === null) return '';
    const s = String(v).trim();
    if (!s) return '';
    return s;
  }

  function toHexColor(c, fallback) {
    if (typeof c !== 'string' || !c.trim()) return fallback || '#8b5cf6';
    let s = c.trim();
    if (/^#([0-9a-f]{3})$/i.test(s)) { s = '#' + s.slice(1).split('').map((x) => x + x).join(''); }
    if (/^#([0-9a-f]{6})$/i.test(s)) return s.toLowerCase();
    try {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.fillStyle = '#010203';
      ctx.fillStyle = s;
      const out = ctx.fillStyle;
      if (/^#([0-9a-f]{6})$/i.test(out)) return out.toLowerCase();
      const m = out.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
      if (m) return U.rgbToHex(+m[1], +m[2], +m[3]);
    } catch (e) { /* ignore */ }
    return fallback || '#8b5cf6';
  }

  /* ---------------- Нормализация схемы (flow) ---------------- */

  function normalizeFlow(raw, base) {
    const warnings = [];
    const flow = base ? U.deepClone(base) : defaultDoc().flow;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(T('Раздел "flow" должен быть объектом со списками nodes и edges.'));
    }
    if (flow.background2 === undefined) flow.background2 = '';
    if (!['bezier', 'straight', 'step'].includes(flow.newEdgeStyle)) flow.newEdgeStyle = 'bezier';
    if (flow.newEdgeAnimated === undefined) flow.newEdgeAnimated = true;
    if (raw.background !== undefined) flow.background = colorStr(raw.background);
    if (raw.background2 !== undefined) flow.background2 = colorStr(raw.background2);
    if (raw.grid !== undefined) flow.grid = bool(raw.grid, flow.grid);
    if (raw.snap !== undefined) flow.snap = bool(raw.snap, flow.snap);
    if (raw.snapStep !== undefined) flow.snapStep = U.clamp(num(raw.snapStep, flow.snapStep), 2, 100);
    if (raw.newEdgeStyle !== undefined) {
      const nes = String(raw.newEdgeStyle).toLowerCase();
      flow.newEdgeStyle = ['bezier', 'straight', 'step'].includes(nes) ? nes : 'bezier';
    }
    if (raw.newEdgeAnimated !== undefined) flow.newEdgeAnimated = bool(raw.newEdgeAnimated, flow.newEdgeAnimated);
    if (raw.edgeDefaults && typeof raw.edgeDefaults === 'object') {
      const ed = raw.edgeDefaults;
      if (ed.style !== undefined) flow.newEdgeStyle = ['bezier', 'straight', 'step'].includes(String(ed.style)) ? String(ed.style) : flow.newEdgeStyle;
      if (ed.animated !== undefined) flow.newEdgeAnimated = bool(ed.animated, flow.newEdgeAnimated);
    }

    const rawNodes = raw.nodes;
    const rawEdges = raw.edges !== undefined ? raw.edges : (raw.connections !== undefined ? raw.connections : raw.links);
    if (rawNodes !== undefined && !Array.isArray(rawNodes)) throw new Error(T('"flow.nodes" должен быть массивом блоков: [ { "id": "a", "text": "..." }, ... ]'));
    if (rawEdges !== undefined && !Array.isArray(rawEdges)) throw new Error(T('"flow.edges" должен быть массивом связей: [ { "from": "a", "to": "b" }, ... ]'));

    const nodes = [];
    const ids = new Set();
    const list = rawNodes || [];
    list.forEach((n, i) => {
      if (!n || typeof n !== 'object' || Array.isArray(n)) {
        warnings.push(T('Блок №{n} пропущен: ожидался объект.', { n: i + 1 }));
        return;
      }
      let id = str(n.id !== undefined ? n.id : (n.key !== undefined ? n.key : `n${i + 1}`)).trim() || `n${i + 1}`;
      if (ids.has(id)) {
        let k = 2;
        while (ids.has(`${id}-${k}`)) k++;
        warnings.push(T('Повторяющийся id блока "{id}" переименован в "{newId}".', { id, newId: id + '-' + k }));
        id = `${id}-${k}`;
      }
      ids.add(id);
      const shapeRaw = str(n.shape || n.type || 'rounded').toLowerCase();
      const shape = SHAPE_ALIASES[shapeRaw] || 'rounded';
      if (!SHAPE_ALIASES[shapeRaw]) warnings.push(T('Блок "{id}": неизвестная форма "{shape}", использована скруглённая.', { id, shape: shapeRaw }));
      const w = U.clamp(num(n.w !== undefined ? n.w : n.width, 180), 40, 2000);
      const h = U.clamp(num(n.h !== undefined ? n.h : n.height, shape === 'diamond' ? 110 : 68), 32, 2000);
      const node = {
        id,
        text: str(n.text !== undefined ? n.text : (n.label !== undefined ? n.label : (n.title !== undefined ? n.title : n.name)), ''),
        x: num(n.x, 60 + (i % 4) * 220),
        y: num(n.y, 60 + Math.floor(i / 4) * 140),
        w, h, shape,
        fill: colorStr(n.fill !== undefined ? n.fill : n.color),
        fill2: colorStr(n.fill2 !== undefined ? n.fill2 : n.gradientEnd),
        gradient: bool(n.gradient, true),
        stroke: colorStr(n.stroke !== undefined ? n.stroke : n.border),
        strokeWidth: U.clamp(num(n.strokeWidth !== undefined ? n.strokeWidth : n.borderWidth, 1.5), 0, 12),
        textColor: colorStr(n.textColor !== undefined ? n.textColor : n.fontColor),
        fontSize: U.clamp(num(n.fontSize !== undefined ? n.fontSize : n.font, 15), 8, 72),
        bold: bool(n.bold, true),
        radius: U.clamp(num(n.radius !== undefined ? n.radius : n.rx, 16), 0, 200),
        shadow: bool(n.shadow, true),
        opacity: U.clamp(num(n.opacity, 1), 0.05, 1),
      };
      nodes.push(node);
    });

    const edges = [];
    const edgeIds = new Set();
    const refToId = (ref) => {
      if (ref === undefined || ref === null) return null;
      const s = String(ref);
      if (ids.has(s)) return s;
      if (/^\d+$/.test(s) && nodes[+s]) return nodes[+s].id;
      return null;
    };
    (rawEdges || []).forEach((e, i) => {
      if (!e || typeof e !== 'object' || Array.isArray(e)) {
        warnings.push(T('Связь №{n} пропущена: ожидался объект.', { n: i + 1 }));
        return;
      }
      const from = refToId(e.from !== undefined ? e.from : (e.source !== undefined ? e.source : e.fromNode));
      const to = refToId(e.to !== undefined ? e.to : (e.target !== undefined ? e.target : e.toNode));
      if (!from || !to) {
        warnings.push(T('Связь №{n} пропущена: не найден блок "{id}".', { n: i + 1, id: !from ? str(e.from !== undefined ? e.from : e.source) : str(e.to !== undefined ? e.to : e.target) }));
        return;
      }
      let id = str(e.id, `e${i + 1}`);
      if (edgeIds.has(id)) id = `${id}-${i + 1}`;
      edgeIds.add(id);
      const styleRaw = str(e.style || e.type || 'bezier').toLowerCase();
      const style = ['bezier', 'straight', 'step'].includes(styleRaw) ? styleRaw : (styleRaw === 'curved' || styleRaw === 'curve' || styleRaw === 'smooth' ? 'bezier' : (styleRaw === 'orthogonal' || styleRaw === 'elbow' || styleRaw === 'ortho' ? 'step' : 'bezier'));
      let dashRaw = str(e.dash !== undefined ? e.dash : e.lineStyle, 'none').toLowerCase();
      const dash = ['dash', 'dashed'].includes(dashRaw) ? 'dash' : (['dot', 'dotted'].includes(dashRaw) ? 'dot' : 'none');
      let arrowRaw = e.arrow === undefined ? 'end' : String(e.arrow).toLowerCase();
      if (e.arrow === true) arrowRaw = 'end';
      if (e.arrow === false) arrowRaw = 'none';
      const arrow = ['none', 'end', 'both', 'start'].includes(arrowRaw) ? arrowRaw : 'end';
      edges.push({
        id, from, to,
        fromPort: ['t', 'r', 'b', 'l'].includes(e.fromPort) ? e.fromPort : 'auto',
        toPort: ['t', 'r', 'b', 'l'].includes(e.toPort) ? e.toPort : 'auto',
        label: str(e.label),
        style,
        color: colorStr(e.color !== undefined ? e.color : e.stroke),
        width: U.clamp(num(e.width, 2), 0.5, 16),
        dash,
        arrow,
        animated: bool(e.animated !== undefined ? e.animated : e.flow, true),
        opacity: U.clamp(num(e.opacity, 1), 0.1, 1),
      });
    });

    flow.nodes = nodes;
    flow.edges = edges;
    return { flow, warnings };
  }

  /* ---------------- Нормализация графика (chart) ---------------- */

  function isChartKind(t) {
    return typeof t === 'string' && !!KIND_ALIASES[t.toLowerCase().replace(/\s+/g, '')];
  }
  function isChartLike(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
    if (isChartKind(input.type) || isChartKind(input.kind) || isChartKind(input.chartType)) return true;
    if (Array.isArray(input.datasets) || Array.isArray(input.series)) return true;
    if (input.data && typeof input.data === 'object') return true;
    if (Array.isArray(input.labels) && (Array.isArray(input.values) || Array.isArray(input.data) || typeof input.values === 'object')) return true;
    if (Array.isArray(input.values) && !Array.isArray(input.nodes)) return true;
    return false;
  }

  function normalizeChart(raw, base) {
    const warnings = [];
    const chart = base ? U.deepClone(base) : defaultDoc().chart;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(T('Раздел "chart" должен быть объектом с полями kind, labels, series.'));
    }
    const src = raw;
    // Chart.js-подобная обёртка: { type, data: { labels, datasets }, options }
    const dataObj = (src.data && typeof src.data === 'object' && !Array.isArray(src.data)) ? src.data : null;

    const kindRaw = str(src.kind !== undefined ? src.kind : (src.type !== undefined ? src.type : (src.chartType !== undefined ? src.chartType : chart.kind))).toLowerCase().replace(/[\s_-]+/g, '');
    const kind = KIND_ALIASES[kindRaw] || chart.kind || 'bar';
    if (src.kind !== undefined || src.type !== undefined) {
      if (!KIND_ALIASES[kindRaw] && kindRaw !== 'chart') warnings.push(T('Неизвестный тип графика "{kind}", использован "{used}".', { kind: kindRaw, used: chart.kind }));
    }

    let labels = src.labels !== undefined ? src.labels : (dataObj && dataObj.labels !== undefined ? dataObj.labels : (src.categories !== undefined ? src.categories : chart.labels));
    if (labels !== undefined && !Array.isArray(labels)) throw new Error(T('"labels" должен быть массивом строк, например: ["Янв", "Фев", "Мар"].'));
    labels = (labels || []).map((l) => String(l));

    let rawSeries = [];
    if (Array.isArray(src.series)) rawSeries = src.series;
    else if (Array.isArray(src.datasets)) rawSeries = src.datasets;
    else if (dataObj && Array.isArray(dataObj.datasets)) rawSeries = dataObj.datasets;
    else if (Array.isArray(src.values)) rawSeries = [{ name: str(src.name, T('Значение')), values: src.values, color: src.color }];
    else if (Array.isArray(src.data)) rawSeries = [{ name: str(src.name, T('Значение')), values: src.data, color: src.color }];
    else if (dataObj && Array.isArray(dataObj.values)) rawSeries = [{ name: str(dataObj.name, T('Значение')), values: dataObj.values, color: dataObj.color }];
    else rawSeries = Array.isArray(chart.series) ? chart.series : [];

    const series = [];
    rawSeries.forEach((s, i) => {
      if (!s || typeof s !== 'object') return;
      let vals = s.values !== undefined ? s.values : s.data;
      if (vals === undefined && Array.isArray(s)) vals = s;
      if (!Array.isArray(vals)) {
        if (typeof vals === 'object' && vals) {
          // серия задана объектом { "Янв": 10, "Фев": 20 }
          const keys = Object.keys(vals);
          if (!labels.length) labels = keys;
          vals = keys.map((k) => vals[k]);
        } else {
          warnings.push(T('Ряд №{n} пропущен: "values" должен быть массивом чисел.', { n: i + 1 }));
          return;
        }
      }
      vals = vals.map((v) => {
        const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
        return Number.isFinite(n) ? n : 0;
      });
      let color = s.color !== undefined ? s.color : (s.backgroundColor !== undefined ? s.backgroundColor : (s.borderColor !== undefined ? s.borderColor : ''));
      if (Array.isArray(color)) color = color[0] || '';
      color = str(color);
      const defName = T('Ряд {n}', { n: i + 1 });
      const name = str(s.name !== undefined ? s.name : (s.label !== undefined ? s.label : defName), defName);
      series.push({ name, values: vals, color });
    });

    if (!labels.length && series.length) {
      const maxLen = Math.max(...series.map((s) => s.values.length), 0);
      labels = Array.from({ length: maxLen }, (_, i) => String(i + 1));
    }
    if (labels.length && series.length) {
      const maxLen = Math.max(labels.length, ...series.map((s) => s.values.length));
      while (labels.length < maxLen) labels.push(String(labels.length + 1));
      series.forEach((s) => { while (s.values.length < maxLen) s.values.push(0); if (s.values.length > maxLen) s.values.length = maxLen; });
      if (maxLen > labels.length) labels.length = maxLen;
    }

    const optSrc = {};
    const OPT_KEYS = ['showGrid', 'showLegend', 'showValues', 'smooth', 'stacked', 'donut', 'innerRadius', 'cutout', 'legend', 'grid', 'ticks', 'barRadius', 'lineWidth', 'showPoints', 'points', 'showDiff', 'diff', 'difference', 'seriesIndex', 'activeSeries', 'viewSeries', 'seriesView'];
    const copyOpts = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      for (const k of OPT_KEYS) {
        if (obj[k] !== undefined) optSrc[k] = obj[k];
      }
    };
    copyOpts(src.options);
    copyOpts(dataObj && dataObj.options);
    for (const k of OPT_KEYS) {
      if (src[k] !== undefined) optSrc[k] = src[k];
    }

    const opts = Object.assign({}, defaultDoc().chart.options, chart.options || {});
    if (optSrc.showGrid !== undefined) opts.showGrid = bool(optSrc.showGrid, opts.showGrid);
    if (optSrc.grid !== undefined) opts.showGrid = bool(optSrc.grid, opts.showGrid);
    if (optSrc.showLegend !== undefined) opts.showLegend = bool(optSrc.showLegend, opts.showLegend);
    if (optSrc.legend !== undefined) opts.showLegend = bool(optSrc.legend, opts.showLegend);
    if (optSrc.showValues !== undefined) opts.showValues = bool(optSrc.showValues, opts.showValues);
    if (optSrc.smooth !== undefined) opts.smooth = bool(optSrc.smooth, opts.smooth);
    if (optSrc.stacked !== undefined) opts.stacked = bool(optSrc.stacked, opts.stacked);
    if (optSrc.ticks !== undefined) opts.ticks = Math.round(U.clamp(num(optSrc.ticks, opts.ticks), 3, 10));
    if (optSrc.barRadius !== undefined) opts.barRadius = U.clamp(num(optSrc.barRadius, opts.barRadius), 0, 24);
    if (optSrc.lineWidth !== undefined) opts.lineWidth = U.clamp(num(optSrc.lineWidth, opts.lineWidth), 0.5, 10);
    if (optSrc.showPoints !== undefined) opts.showPoints = bool(optSrc.showPoints, opts.showPoints);
    if (optSrc.points !== undefined) opts.showPoints = bool(optSrc.points, opts.showPoints);
    if (optSrc.showDiff !== undefined) opts.showDiff = bool(optSrc.showDiff, opts.showDiff);
    if (optSrc.diff !== undefined) opts.showDiff = bool(optSrc.diff, opts.showDiff);
    if (optSrc.difference !== undefined) opts.showDiff = bool(optSrc.difference, opts.showDiff);
    if (optSrc.seriesIndex !== undefined) opts.seriesIndex = Math.max(0, Math.round(num(optSrc.seriesIndex, opts.seriesIndex)));
    if (optSrc.activeSeries !== undefined) opts.seriesIndex = Math.max(0, Math.round(num(optSrc.activeSeries, opts.seriesIndex)));
    if (optSrc.viewSeries !== undefined) opts.seriesIndex = Math.max(0, Math.round(num(optSrc.viewSeries, opts.seriesIndex)));
    if (optSrc.seriesView !== undefined) opts.seriesIndex = Math.max(0, Math.round(num(optSrc.seriesView, opts.seriesIndex)));
    if (!Number.isFinite(opts.ticks)) opts.ticks = 5;
    if (!Number.isFinite(opts.barRadius)) opts.barRadius = 7;
    if (!Number.isFinite(opts.lineWidth)) opts.lineWidth = 3;
    if (opts.showPoints === undefined) opts.showPoints = true;
    if (opts.showDiff === undefined) opts.showDiff = false;
    if (!Number.isFinite(opts.seriesIndex) || opts.seriesIndex < 0) opts.seriesIndex = 0;
    let donutSrc = optSrc.donut !== undefined ? optSrc.donut : (optSrc.innerRadius !== undefined ? optSrc.innerRadius : optSrc.cutout);
    if (donutSrc !== undefined) {
      let d = donutSrc;
      if (typeof d === 'string' && d.trim().endsWith('%')) d = parseFloat(d) / 100;
      else d = num(d, opts.donut);
      if (d > 1) d = d / 100;
      opts.donut = U.clamp(d, 0.2, 0.9);
    }

    chart.kind = kind;
    chart.title = src.title !== undefined ? str(src.title) : (chart.title || '');
    chart.subtitle = src.subtitle !== undefined ? str(src.subtitle) : (chart.subtitle || '');
    chart.labels = labels;
    chart.series = series;
    chart.options = opts;
    return { chart, warnings };
  }

  /**
   * Приводит любой пользовательский JSON к полному документу.
   * currentDoc — текущий документ (для сохранения второй вкладки и настроек).
   */
  function normalizeInput(input, currentDoc) {
    if (Array.isArray(input)) {
      throw new Error(T('Корень JSON должен быть объектом. Для схемы используйте { "nodes": [...], "edges": [...] }, для графика — { "type": "bar", "labels": [...], "series": [...] }.'));
    }
    if (!input || typeof input !== 'object') throw new Error(T('Ожидался JSON-объект с описанием диаграммы.'));

    const cur = currentDoc ? U.deepClone(currentDoc) : defaultDoc();
    const doc = defaultDoc();
    // сохраняем текущие настройки и вторую вкладку
    if (currentDoc) {
      doc.mode = cur.mode;
      doc.title = cur.title;
      doc.settings = cur.settings;
      doc.flow = cur.flow;
      doc.chart = cur.chart;
    }
    const warnings = [];

    const hasFlow = (input.flow !== undefined) || (input.nodes !== undefined) || (input.edges !== undefined);
    const hasChartExplicit = input.chart !== undefined;
    const hasChartTop = !hasChartExplicit && !hasFlow && input.mode !== undefined ? false : (!hasFlow && isChartLike(input)) || (input.chart === undefined && input.mode !== 'flow' && input.nodes === undefined && input.edges === undefined && isChartLike(input));
    // если указан mode:"chart" и есть chart-поля верхнего уровня — тоже график
    const chartAtRoot = hasChartExplicit || (isChartLike(input) && input.nodes === undefined && input.edges === undefined);

    if (input.title !== undefined) doc.title = str(input.title, doc.title) || T('Без названия');
    if (input.settings && typeof input.settings === 'object') {
      const s = input.settings;
      if (s.theme === 'dark' || s.theme === 'light') doc.settings.theme = s.theme;
      if (typeof s.palette === 'string' && PALETTES[s.palette]) doc.settings.palette = s.palette;
      if (s.animate !== undefined) doc.settings.animate = bool(s.animate, doc.settings.animate);
      if (s.speed !== undefined) doc.settings.speed = U.clamp(num(s.speed, 900), 100, 5000);
      if (typeof s.font === 'string' && FONTS[s.font]) doc.settings.font = s.font;
    }
    if (!doc.settings.font || !FONTS[doc.settings.font]) doc.settings.font = 'system';

    if (hasFlow) {
      let flowSrc = input.flow;
      if (flowSrc === undefined) flowSrc = { nodes: input.nodes, edges: input.edges };
      const res = normalizeFlow(flowSrc, currentDoc ? cur.flow : null);
      doc.flow = res.flow;
      warnings.push(...res.warnings);
    }
    if (chartAtRoot || hasChartExplicit) {
      const chartSrc = hasChartExplicit ? input.chart : input;
      const res = normalizeChart(chartSrc, (currentDoc && !hasChartExplicit) ? null : (currentDoc ? cur.chart : null));
      // если chart передан целиком — заменяем; если сокращённый формат — тоже заменяем данные
      doc.chart = res.chart;
      warnings.push(...res.warnings);
    }

    if (!hasFlow && !chartAtRoot && !hasChartExplicit) {
      if (input.mode === 'flow' || input.mode === 'chart') {
        // просто смена режима/настроек без данных — допустимо
      } else {
        throw new Error(T('Не найдены данные диаграммы. Нужен раздел "flow" (nodes, edges) или "chart" (kind, labels, series), либо поля "type"/"labels"/"series" на верхнем уровне.'));
      }
    }

    if (input.mode === 'flow' || input.mode === 'chart') doc.mode = input.mode;
    else if (hasFlow && !chartAtRoot && !hasChartExplicit) doc.mode = 'flow';
    else if ((chartAtRoot || hasChartExplicit) && !hasFlow) doc.mode = 'chart';

    if (doc.mode === 'flow' && !doc.flow.nodes.length && !hasFlow && !currentDoc) doc.flow.nodes = [];

    return { doc, warnings };
  }

  /* ---------------- Шаблоны ---------------- */

  const n = (id, text, x, y, w, h, shape, fill, extra) => Object.assign({ id, text, x, y, w, h, shape, fill, gradient: true, textColor: '#ffffff', fontSize: 15, bold: true }, extra || {});
  const e = (from, to, label, extra) => Object.assign({ from, to, label: label || '' }, extra || {});

  function flowOrder() {
    return {
      mode: 'flow', title: L('Обработка заказа', 'Order processing'),
      settings: { palette: 'aurora' },
      flow: {
        grid: true, snap: true, snapStep: 10,
        nodes: [
          n('start', L('Начало', 'Start'), 430, 40, 160, 56, 'pill', '#8b5cf6'),
          n('order', L('Клиент оформил заказ', 'Customer placed an order'), 415, 150, 190, 68, 'rounded', '#6366f1'),
          n('check', L('Товар в наличии?', 'Item in stock?'), 410, 280, 200, 120, 'diamond', '#0ea5e9', { fontSize: 14, radius: 10 }),
          n('pack', L('Собрать и отправить', 'Pack and ship'), 130, 480, 200, 70, 'rounded', '#10b981'),
          n('alt', L('Предложить аналог', 'Offer alternative'), 690, 480, 190, 70, 'rounded', '#f43f5e'),
          n('done', L('Готово', 'Done'), 150, 640, 160, 56, 'pill', '#7c3aed'),
          n('notify', L('Уведомить клиента', 'Notify customer'), 690, 640, 190, 70, 'document', '#f59e0b'),
        ],
        edges: [
          e('start', 'order', '', { style: 'straight' }),
          e('order', 'check', '', { style: 'straight' }),
          e('check', 'pack', L('да', 'yes'), { style: 'step', color: '#34d399' }),
          e('check', 'alt', L('нет', 'no'), { style: 'step', color: '#fb7185' }),
          e('pack', 'done', '', { style: 'straight' }),
          e('alt', 'notify', '', { style: 'straight' }),
          e('notify', 'pack', L('клиент согласен', 'customer agrees'), { dash: 'dash', animated: true, color: '#fbbf24' }),
        ],
      },
    };
  }

  function flowTeam() {
    return {
      mode: 'flow', title: L('Структура команды', 'Team structure'),
      settings: { palette: 'ocean' },
      flow: {
        grid: true, snap: true, snapStep: 10,
        nodes: [
          n('root', L('Проект «Диа»', 'Dia project'), 380, 40, 250, 64, 'pill', '#6366f1'),
          n('prod', L('Продукт', 'Product'), 110, 190, 180, 64, 'hexagon', '#3b82f6', { fontSize: 15 }),
          n('design', L('Дизайн', 'Design'), 415, 190, 180, 64, 'hexagon', '#ec4899', { fontSize: 15 }),
          n('dev', L('Разработка', 'Engineering'), 720, 190, 180, 64, 'hexagon', '#10b981', { fontSize: 15 }),
          n('analytics', L('Аналитика', 'Analytics'), 40, 350, 140, 56, 'rounded', '#60a5fa', { fontSize: 14 }),
          n('research', L('Исследования', 'Research'), 200, 350, 150, 56, 'rounded', '#818cf8', { fontSize: 14 }),
          n('ux', 'UI/UX', 430, 350, 150, 56, 'rounded', '#f472b6', { fontSize: 14 }),
          n('motion', L('Анимации', 'Motion'), 430, 450, 150, 56, 'rounded', '#f9a8d4', { fontSize: 14, textColor: '#831843' }),
          n('front', 'Frontend', 650, 350, 140, 56, 'rounded', '#34d399', { fontSize: 14 }),
          n('back', 'Backend', 810, 350, 140, 56, 'rounded', '#14b8a6', { fontSize: 14 }),
          n('qa', L('Тестирование', 'QA'), 730, 450, 160, 56, 'rounded', '#a3e635', { fontSize: 14, textColor: '#365314' }),
        ],
        edges: [
          e('root', 'prod', '', { style: 'step', fromPort: 'b' }),
          e('root', 'design', '', { style: 'step', fromPort: 'b' }),
          e('root', 'dev', '', { style: 'step', fromPort: 'b' }),
          e('prod', 'analytics', '', { style: 'step', fromPort: 'b' }),
          e('prod', 'research', '', { style: 'step', fromPort: 'b' }),
          e('design', 'ux', '', { style: 'step', fromPort: 'b' }),
          e('ux', 'motion', '', { style: 'straight', fromPort: 'b' }),
          e('dev', 'front', '', { style: 'step', fromPort: 'b' }),
          e('dev', 'back', '', { style: 'step', fromPort: 'b' }),
          e('dev', 'qa', '', { style: 'step', fromPort: 'b' }),
        ],
      },
    };
  }

  function flowArch() {
    return {
      mode: 'flow', title: L('Архитектура приложения', 'Application architecture'),
      settings: { palette: 'aurora' },
      flow: {
        grid: true, snap: true, snapStep: 10,
        nodes: [
          n('user', L('Пользователь', 'User'), 60, 280, 150, 72, 'ellipse', '#8b5cf6'),
          n('client', L('Клиент\n(Electron)', 'Client\n(Electron)'), 300, 280, 180, 72, 'rounded', '#6366f1'),
          n('gateway', L('API-шлюз', 'API gateway'), 580, 280, 170, 72, 'hexagon', '#0ea5e9'),
          n('diagram', L('Сервис диаграмм', 'Diagram service'), 580, 110, 190, 64, 'rounded', '#14b8a6'),
          n('export', L('Сервис экспорта', 'Export service'), 580, 450, 190, 64, 'rounded', '#f59e0b'),
          n('db', 'PostgreSQL', 870, 100, 170, 84, 'cylinder', '#10b981'),
          n('files', L('Хранилище\nфайлов', 'File\nstorage'), 870, 440, 170, 84, 'cylinder', '#f43f5e'),
        ],
        edges: [
          e('user', 'client', '', { animated: true }),
          e('client', 'gateway', 'HTTPS / JSON', { animated: true }),
          e('gateway', 'diagram', 'gRPC', { style: 'step' }),
          e('gateway', 'export', 'gRPC', { style: 'step' }),
          e('diagram', 'db', '', { style: 'step' }),
          e('export', 'files', '', { style: 'step' }),
        ],
      },
    };
  }

  function emptyFlow() {
    return {
      mode: 'flow', title: L('Новая схема', 'New diagram'),
      flow: { grid: true, snap: true, snapStep: 10, nodes: [], edges: [] },
    };
  }

  function buildChartTemplates() {
    return [
      {
        id: 'bar-sales', name: 'Продажи по месяцам', desc: 'Столбцы: два ряда данных',
        doc: {
          mode: 'chart', title: L('Продажи по месяцам', 'Monthly sales'),
          chart: {
            kind: 'bar', title: L('Продажи по месяцам', 'Monthly sales'), subtitle: L('тыс. ₽', 'K ₽'),
            labels: L(['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug']),
            series: [
              { name: '2025', values: [120, 145, 132, 168, 190, 176, 205, 228], color: '' },
              { name: '2026', values: [140, 172, 165, 198, 232, 218, 260, 284], color: '' },
            ],
            options: { showGrid: true, showLegend: true, showValues: false, smooth: true, stacked: false, donut: 0.62 },
          },
        },
      },
      {
        id: 'area-traffic', name: 'Трафик сайта', desc: 'Плавная диаграмма области',
        doc: {
          mode: 'chart', title: L('Трафик сайта', 'Website traffic'),
          settings: { palette: 'ocean' },
          chart: {
            kind: 'area', title: L('Трафик сайта за неделю', 'Website traffic this week'), subtitle: L('визиты', 'visits'),
            labels: L(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
            series: [
              { name: L('Визиты', 'Visits'), values: [1420, 1680, 1540, 1890, 2100, 1760, 1520], color: '' },
              { name: L('Уникальные', 'Unique'), values: [920, 1100, 1010, 1250, 1380, 1180, 990], color: '' },
            ],
            options: { showGrid: true, showLegend: true, showValues: false, smooth: true, stacked: false, donut: 0.62 },
          },
        },
      },
      {
        id: 'donut-share', name: 'Доли рынка', desc: 'Кольцевая: выбор периода',
        doc: {
          mode: 'chart', title: L('Доли рынка', 'Market share'),
          settings: { palette: 'candy' },
          chart: {
            kind: 'donut', title: L('Доли рынка', 'Market share'), subtitle: L('по итогам года, %', 'yearly results, %'),
            labels: L(['Аврора', 'Океан', 'Закат', 'Изумруд', 'Прочие'], ['Aurora', 'Ocean', 'Sunset', 'Emerald', 'Others']),
            series: [
              { name: L('2025 год', '2025'), values: [34, 26, 18, 12, 10], color: '' },
              { name: L('2026 год', '2026'), values: [31, 27, 20, 13, 9], color: '' },
            ],
            options: { showGrid: false, showLegend: true, showValues: true, smooth: true, stacked: false, donut: 0.64, seriesIndex: 0 },
          },
        },
      },
      {
        id: 'radar-team', name: 'Навыки команды', desc: 'Радарная диаграмма',
        doc: {
          mode: 'chart', title: L('Навыки команды', 'Team skills'),
          settings: { palette: 'aurora' },
          chart: {
            kind: 'radar', title: L('Навыки команды', 'Team skills'), subtitle: L('оценка 0–100', 'score 0–100'),
            labels: L(['Дизайн', 'Код', 'Тесты', 'Документация', 'Скорость', 'UX'], ['Design', 'Code', 'Testing', 'Docs', 'Speed', 'UX']),
            series: [
              { name: L('Команда А', 'Team A'), values: [85, 78, 65, 70, 90, 82], color: '' },
              { name: L('Команда Б', 'Team B'), values: [70, 88, 80, 62, 74, 68], color: '' },
            ],
            options: { showGrid: true, showLegend: true, showValues: false, smooth: true, stacked: false, donut: 0.62 },
          },
        },
      },
      {
        id: 'hbar-budget', name: 'Бюджет проекта', desc: 'Горизонтальные столбцы',
        doc: {
          mode: 'chart', title: L('Бюджет проекта', 'Project budget'),
          settings: { palette: 'emerald' },
          chart: {
            kind: 'hbar', title: L('Бюджет проекта', 'Project budget'), subtitle: L('тыс. ₽', 'K ₽'),
            labels: L(['Команда', 'Маркетинг', 'Инфраструктура', 'Инструменты', 'Прочее'], ['Team', 'Marketing', 'Infrastructure', 'Tools', 'Other']),
            series: [{ name: L('Бюджет', 'Budget'), values: [420, 180, 120, 60, 40], color: '' }],
            options: { showGrid: true, showLegend: false, showValues: true, smooth: true, stacked: false, donut: 0.62 },
          },
        },
      },
      {
        id: 'stacked-channels', name: 'Каналы продаж', desc: 'Накопительные столбцы',
        doc: {
          mode: 'chart', title: L('Каналы продаж', 'Sales channels'),
          settings: { palette: 'sunset' },
          chart: {
            kind: 'bar', title: L('Каналы продаж', 'Sales channels'), subtitle: L('по кварталам', 'by quarter'),
            labels: L(['Кв 1', 'Кв 2', 'Кв 3', 'Кв 4'], ['Q1', 'Q2', 'Q3', 'Q4']),
            series: [
              { name: L('Онлайн', 'Online'), values: [42, 48, 55, 63], color: '' },
              { name: L('Розница', 'Retail'), values: [30, 34, 31, 38], color: '' },
              { name: L('Партнёры', 'Partners'), values: [18, 22, 26, 30], color: '' },
            ],
            options: { showGrid: true, showLegend: true, showValues: false, smooth: true, stacked: true, donut: 0.62 },
          },
        },
      },
      {
        id: 'pie-simple', name: 'Круговая диаграмма', desc: 'Круговая: выбор ряда',
        doc: {
          mode: 'chart', title: L('Структура расходов', 'Expense breakdown'),
          settings: { palette: 'sunset' },
          chart: {
            kind: 'pie', title: L('Структура расходов', 'Expense breakdown'), subtitle: '',
            labels: L(['Жильё', 'Еда', 'Транспорт', 'Развлечения', 'Накопления'], ['Housing', 'Food', 'Transport', 'Leisure', 'Savings']),
            series: [
              { name: L('План', 'Plan'), values: [35, 25, 12, 13, 15], color: '' },
              { name: L('Факт', 'Actual'), values: [30, 27, 14, 12, 17], color: '' },
            ],
            options: { showGrid: false, showLegend: true, showValues: true, smooth: true, stacked: false, donut: 0.62, seriesIndex: 0 },
          },
        },
      },
      {
        id: 'line-simple', name: 'Линейный график', desc: 'Линия: один ряд и точки',
        doc: {
          mode: 'chart', title: L('Температура', 'Temperature'),
          chart: {
            kind: 'line', title: L('Температура в июле', 'July temperature'), subtitle: '°C',
            labels: ['1', '5', '10', '15', '20', '25', '30'],
            series: [{ name: L('Днём', 'Daytime'), values: [21, 23, 25, 24, 27, 26, 22], color: '' }],
            options: { showGrid: true, showLegend: true, showValues: true, smooth: true, stacked: false, donut: 0.62 },
          },
        },
      },
    ];
  }

  function buildFlowTemplates() {
    return [
      { id: 'order', name: 'Обработка заказа', desc: 'Блок-схема с условием', doc: flowOrder() },
      { id: 'team', name: 'Структура команды', desc: 'Иерархия отделов', doc: flowTeam() },
      { id: 'arch', name: 'Архитектура приложения', desc: 'Схема сервисов', doc: flowArch() },
      { id: 'empty-flow', name: 'Пустая схема', desc: 'Чистый холст', doc: emptyFlow() },
    ];
  }

  const JSON_SOURCE = {
    flow: {
      mode: 'flow',
      flow: {
        nodes: [
          { id: 'a', text: L('Идея', 'Idea'), x: 120, y: 120, shape: 'pill', fill: '#8b5cf6' },
          { id: 'b', text: L('Проверка гипотезы', 'Hypothesis test'), x: 360, y: 120, shape: 'diamond', fill: '#0ea5e9', w: 200, h: 110 },
          { id: 'c', text: L('Запуск', 'Launch'), x: 640, y: 120, shape: 'rounded', fill: '#10b981' },
        ],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'c', label: L('да', 'yes'), style: 'step' },
        ],
      },
    },
    chartShorthand: {
      type: 'bar',
      title: L('Мой график', 'My chart'),
      labels: L(['Янв', 'Фев', 'Мар', 'Апр'], ['Jan', 'Feb', 'Mar', 'Apr']),
      series: [{ name: L('План', 'Plan'), values: [12, 19, 14, 22] }],
      showLegend: true,
    },
    chartDatasets: {
      type: 'line',
      data: {
        labels: L(['Пн', 'Вт', 'Ср', 'Чт', 'Пт'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
        datasets: [{ label: L('Посещения', 'Visits'), data: [120, 190, 150, 240, 210] }],
      },
    },
  };

  const api = {
    PALETTES, FONTS, fontCss, SHAPES, CHART_KINDS, defaultDoc, normalizeInput, normalizeFlow, normalizeChart,
    toHexColor, isChartLike, JSON_EXAMPLES: JSON_SOURCE,
  };
  Object.defineProperty(api, 'FLOW_TEMPLATES', { get: buildFlowTemplates, enumerable: true });
  Object.defineProperty(api, 'CHART_TEMPLATES', { get: buildChartTemplates, enumerable: true });
  window.Schema = api;
})();
