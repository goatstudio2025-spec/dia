/* Диа — сравнение версий документа и описание снимков */
(function () {
  const T = (s, v) => (typeof I18n !== 'undefined' && I18n.t ? I18n.t(s, v) : (v ? String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] != null ? String(v[k]) : '')) : s));
  const esc = (v) => U.escapeXml(String(v == null ? '' : v));
  const clip = (v, n) => {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };
  const q = (v) => '«' + clip(v || T('без текста'), 32) + '»';

  function norm(v) {
    if (typeof v === 'number') return Math.round(v * 100) / 100;
    if (typeof v === 'boolean') return v;
    if (v == null) return '';
    return String(v);
  }
  function same(a, b) { return norm(a) === norm(b); }

  function fmt(v, n) {
    const len = n || 34;
    if (v === true) return T('вкл');
    if (v === false) return T('выкл');
    if (v == null || v === '') return '—';
    if (Array.isArray(v)) return clip(v.join(', '), len);
    return clip(v, len);
  }
  function pair(a, b, n) {
    const len = n || 34;
    return `<span class="diff-old">${esc(fmt(a, len))}</span> → <span class="diff-new">${esc(fmt(b, len))}</span>`;
  }

  const item = (type, label, detail) => ({ type, label, detail: detail || '' });
  const add = (label, detail) => item('add', label, detail);
  const del = (label, detail) => item('del', label, detail);
  const chg = (label, detail) => item('chg', label, detail);

  function shapeName(id) {
    const s = (Schema.SHAPES || []).find((x) => x.id === id);
    return s ? T(s.name) : String(id || '—');
  }
  function kindName(id) {
    const k = (Schema.CHART_KINDS || []).find((x) => x.id === id);
    return k ? T(k.name) : String(id || '—');
  }
  function palName(id) {
    const p = (Schema.PALETTES || {})[id];
    return p ? T(p.name) : String(id || '—');
  }
  function fontName(id) {
    const f = (Schema.FONTS || {})[id];
    return f ? T(f.name) : String(id || '—');
  }
  const PORT_NAMES = { auto: 'Авто', t: 'Сверху', r: 'Справа', b: 'Снизу', l: 'Слева' };
  const STYLE_NAMES = { bezier: 'Кривая', straight: 'Прямая', step: 'Угол' };
  const ARROW_NAMES = { none: 'Нет', end: 'К концу', both: 'С двух сторон', start: 'К началу' };
  const DASH_NAMES = { none: 'Сплошная', dash: 'Штрих', dot: 'Точки' };
  const portName = (p) => (PORT_NAMES[p] ? T(PORT_NAMES[p]) : String(p || '—'));
  const styleName = (s) => (STYLE_NAMES[s] ? T(STYLE_NAMES[s]) : String(s || '—'));
  const arrowName = (a) => (ARROW_NAMES[a] ? T(ARROW_NAMES[a]) : String(a || '—'));
  const dashName = (d) => (DASH_NAMES[d] ? T(DASH_NAMES[d]) : String(d || '—'));

  /* ---------- Группы ---------- */

  function diffCommon(a, b, items) {
    if (!same(a.title, b.title)) items.push(chg(T('Название'), pair(a.title, b.title)));
    if (a.mode !== b.mode) {
      items.push(chg(T('Режим'), pair(a.mode === 'chart' ? T('График') : T('Схема'), b.mode === 'chart' ? T('График') : T('Схема'))));
    }
    const sa = a.settings || {}, sb = b.settings || {};
    if (sa.theme !== sb.theme) items.push(chg(T('Тема'), pair(sa.theme === 'light' ? T('Светлая') : T('Тёмная'), sb.theme === 'light' ? T('Светлая') : T('Тёмная'))));
    if (sa.palette !== sb.palette) items.push(chg(T('Палитра'), pair(palName(sa.palette), palName(sb.palette))));
    if (sa.font !== sb.font) items.push(chg(T('Шрифт'), pair(fontName(sa.font), fontName(sb.font))));
    if (!same(sa.animate !== false, sb.animate !== false)) items.push(chg(T('Анимации'), pair(sa.animate !== false, sb.animate !== false)));
    if (!same(sa.speed, sb.speed)) items.push(chg(T('Скорость анимации'), pair(T('{v} мс', { v: sa.speed || 0 }), T('{v} мс', { v: sb.speed || 0 }))));
  }

  function diffCanvas(a, b, items) {
    const fa = a.flow || {}, fb = b.flow || {};
    const fld = (key, label, fmtFn) => {
      if (same(fa[key], fb[key])) return;
      items.push(chg(label, fmtFn ? fmtFn(fa[key], fb[key]) : pair(fa[key], fb[key])));
    };
    const colorFmt = (x, y) => {
      const sw = (c) => /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? `<span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${esc(c)};vertical-align:middle;margin-right:4px"></span>` : '';
      return `${sw(x)}<span class="diff-old">${esc(fmt(x))}</span> → ${sw(y)}<span class="diff-new">${esc(fmt(y))}</span>`;
    };
    fld('background', T('Фон холста'), colorFmt);
    fld('background2', T('Второй цвет фона'), colorFmt);
    fld('grid', T('Сетка из точек'));
    fld('snap', T('Привязка к сетке'));
    fld('snapStep', T('Шаг сетки'), (x, y) => pair(x + ' px', y + ' px'));
    fld('newEdgeStyle', T('Форма новых связей'), (x, y) => pair(styleName(x), styleName(y)));
    fld('newEdgeAnimated', T('Бегущие точки у новых связей'));
  }

  function nodeTitle(node) {
    return T('Блок {name}', { name: q(node && node.text) });
  }

  function diffNodes(a, b, items) {
    const na = (a.flow && a.flow.nodes) || [];
    const nb = (b.flow && b.flow.nodes) || [];
    const mapA = new Map(na.map((n) => [n.id, n]));
    const mapB = new Map(nb.map((n) => [n.id, n]));
    nb.forEach((n) => {
      if (!mapA.has(n.id)) {
        items.push(add(nodeTitle(n), T('форма: {shape} · размер {w}×{h}', { shape: esc(shapeName(n.shape)), w: Math.round(n.w), h: Math.round(n.h) })));
      }
    });
    na.forEach((n) => {
      if (!mapB.has(n.id)) {
        items.push(del(nodeTitle(n), T('был в позиции {x}, {y}', { x: Math.round(n.x), y: Math.round(n.y) })));
      }
    });
    nb.forEach((n) => {
      const o = mapA.get(n.id);
      if (!o) return;
      const fields = [];
      if (o.text !== n.text) fields.push(chg(T('Текст'), pair(o.text, n.text, 60)));
      if (o.shape !== n.shape) fields.push(chg(T('Форма'), pair(shapeName(o.shape), shapeName(n.shape))));
      if (!same(o.x, n.x) || !same(o.y, n.y)) fields.push(chg(T('Позиция'), pair(`${Math.round(o.x)}, ${Math.round(o.y)}`, `${Math.round(n.x)}, ${Math.round(n.y)}`)));
      if (!same(o.w, n.w) || !same(o.h, n.h)) fields.push(chg(T('Размер'), pair(`${Math.round(o.w)}×${Math.round(o.h)}`, `${Math.round(n.w)}×${Math.round(n.h)}`)));
      if (o.fill !== n.fill) fields.push(chg(T('Заливка'), pair(o.fill || T('авто'), n.fill || T('авто'))));
      if (o.fill2 !== n.fill2) fields.push(chg(T('Второй цвет градиента'), pair(o.fill2 || T('авто'), n.fill2 || T('авто'))));
      if (!same(o.gradient !== false, n.gradient !== false)) fields.push(chg(T('Градиент'), pair(o.gradient !== false, n.gradient !== false)));
      if (o.stroke !== n.stroke) fields.push(chg(T('Обводка'), pair(o.stroke || T('авто'), n.stroke || T('авто'))));
      if (!same(o.strokeWidth, n.strokeWidth)) fields.push(chg(T('Толщина обводки'), pair(o.strokeWidth + ' px', n.strokeWidth + ' px')));
      if (o.textColor !== n.textColor) fields.push(chg(T('Цвет текста'), pair(o.textColor || T('авто'), n.textColor || T('авто'))));
      if (!same(o.fontSize, n.fontSize)) fields.push(chg(T('Размер шрифта'), pair(o.fontSize + ' px', n.fontSize + ' px')));
      if (!same(o.bold !== false, n.bold !== false)) fields.push(chg(T('Жирный шрифт'), pair(o.bold !== false, n.bold !== false)));
      if (!same(o.radius, n.radius)) fields.push(chg(T('Скругление'), pair(o.radius + ' px', n.radius + ' px')));
      if (!same(o.shadow !== false, n.shadow !== false)) fields.push(chg(T('Тень'), pair(o.shadow !== false, n.shadow !== false)));
      if (!same(o.opacity, n.opacity)) fields.push(chg(T('Прозрачность'), pair(Math.round(o.opacity * 100) + '%', Math.round(n.opacity * 100) + '%')));
      if (fields.length) {
        // блок изменился — показываем одной записью с перечислением полей
        items.push(chg(nodeTitle(n), fields.map((f) => `<b>${esc(f.label)}:</b> ${f.detail}`).join('<br>')));
      }
    });
  }

  function diffEdges(a, b, items) {
    const ea = (a.flow && a.flow.edges) || [];
    const eb = (b.flow && b.flow.edges) || [];
    const nameOf = (doc, id) => {
      const n = ((doc.flow && doc.flow.nodes) || []).find((x) => x.id === id);
      return n ? q(n.text) : '?';
    };
    const mapA = new Map(ea.map((e) => [e.id, e]));
    const mapB = new Map(eb.map((e) => [e.id, e]));
    eb.forEach((e) => {
      if (mapA.has(e.id)) return;
      items.push(add(T('Связь {from} → {to}', { from: nameOf(b, e.from), to: nameOf(b, e.to) }), e.label ? T('подпись: {label}', { label: esc(q(e.label)) }) : ''));
    });
    ea.forEach((e) => {
      if (mapB.has(e.id)) return;
      items.push(del(T('Связь {from} → {to}', { from: nameOf(a, e.from), to: nameOf(a, e.to) }), e.label ? T('подпись: {label}', { label: esc(q(e.label)) }) : ''));
    });
    eb.forEach((e) => {
      const o = mapA.get(e.id);
      if (!o) return;
      const fields = [];
      if (o.label !== e.label) fields.push(chg(T('Подпись'), pair(o.label, e.label, 50)));
      if (o.from !== e.from) fields.push(chg(T('Начало'), pair(nameOf(a, o.from), nameOf(b, e.from))));
      if (o.to !== e.to) fields.push(chg(T('Конец'), pair(nameOf(a, o.to), nameOf(b, e.to))));
      if (o.fromPort !== e.fromPort) fields.push(chg(T('Выход из блока'), pair(portName(o.fromPort), portName(e.fromPort))));
      if (o.toPort !== e.toPort) fields.push(chg(T('Вход в блок'), pair(portName(o.toPort), portName(e.toPort))));
      if (o.style !== e.style) fields.push(chg(T('Форма линии'), pair(styleName(o.style), styleName(e.style))));
      if (o.arrow !== e.arrow) fields.push(chg(T('Стрелки'), pair(arrowName(o.arrow), arrowName(e.arrow))));
      if (o.dash !== e.dash) fields.push(chg(T('Штрих'), pair(dashName(o.dash), dashName(e.dash))));
      if (!same(o.width, e.width)) fields.push(chg(T('Толщина'), pair(o.width + ' px', e.width + ' px')));
      if (o.color !== e.color) fields.push(chg(T('Цвет'), pair(o.color || T('авто'), e.color || T('авто'))));
      if (!same(o.animated !== false, e.animated !== false)) fields.push(chg(T('Бегущие точки'), pair(o.animated !== false, e.animated !== false)));
      if (!same(o.opacity, e.opacity)) fields.push(chg(T('Прозрачность'), pair(Math.round(o.opacity * 100) + '%', Math.round(e.opacity * 100) + '%')));
      if (fields.length) {
        const base = T('Связь {from} → {to}', { from: nameOf(b, e.from), to: nameOf(b, e.to) });
        items.push(chg(base, fields.map((f) => `<b>${esc(f.label)}:</b> ${f.detail}`).join('<br>')));
      }
    });
  }

  function diffChartMain(a, b, items) {
    const ca = a.chart || {}, cb = b.chart || {};
    if (ca.kind !== cb.kind) items.push(chg(T('Тип графика'), pair(kindName(ca.kind), kindName(cb.kind))));
    if ((ca.title || '') !== (cb.title || '')) items.push(chg(T('Заголовок графика'), pair(ca.title, cb.title, 50)));
    if ((ca.subtitle || '') !== (cb.subtitle || '')) items.push(chg(T('Подзаголовок'), pair(ca.subtitle, cb.subtitle, 50)));
  }

  function diffLabels(a, b, items) {
    const la = (a.chart && a.chart.labels) || [];
    const lb = (b.chart && b.chart.labels) || [];
    const n = Math.max(la.length, lb.length);
    for (let i = 0; i < n; i++) {
      if (i < la.length && i >= lb.length) items.push(del(T('Категория {n}', { n: i + 1 }), esc(q(la[i]))));
      else if (i >= la.length && i < lb.length) items.push(add(T('Категория {n}', { n: i + 1 }), esc(q(lb[i]))));
      else if (la[i] !== lb[i]) items.push(chg(T('Категория {n}', { n: i + 1 }), pair(la[i], lb[i], 40)));
    }
  }

  function diffSeries(a, b, items) {
    const sa = (a.chart && a.chart.series) || [];
    const sb = (b.chart && b.chart.series) || [];
    const labels = (b.chart && b.chart.labels) || (a.chart && a.chart.labels) || [];
    const n = Math.max(sa.length, sb.length);
    for (let i = 0; i < n; i++) {
      const x = sa[i], y = sb[i];
      if (!x && y) {
        items.push(add(T('Ряд {name}', { name: q(y.name) }), T('значения: {vals}', { vals: esc(clip((y.values || []).join(', '), 70)) })));
        continue;
      }
      if (x && !y) {
        items.push(del(T('Ряд {name}', { name: q(x.name) }), T('значения: {vals}', { vals: esc(clip((x.values || []).join(', '), 70)) })));
        continue;
      }
      if (!x || !y) continue;
      const fields = [];
      if ((x.name || '') !== (y.name || '')) fields.push(chg(T('Название'), pair(x.name, y.name, 40)));
      if ((x.color || '') !== (y.color || '')) fields.push(chg(T('Цвет'), pair(x.color || T('авто'), y.color || T('авто'))));
      const va = x.values || [], vb = y.values || [];
      const vlen = Math.max(va.length, vb.length);
      const valParts = [];
      for (let k = 0; k < vlen; k++) {
        const hasA = k < va.length, hasB = k < vb.length;
        const cat = labels[k] ? q(labels[k]) : `#${k + 1}`;
        if (hasA && !hasB) valParts.push(`<span class="diff-old">${esc(cat + ': ' + va[k])}</span>`);
        else if (!hasA && hasB) valParts.push(`<span class="diff-new">${esc(cat + ': ' + vb[k])}</span>`);
        else if (!same(va[k], vb[k])) valParts.push(`${esc(cat)}: <span class="diff-old">${esc(va[k])}</span> → <span class="diff-new">${esc(vb[k])}</span>`);
      }
      if (valParts.length) {
        const shown = valParts.slice(0, 6);
        const rest = valParts.length - shown.length;
        fields.push(chg(T('Значения'), shown.join(' · ') + (rest > 0 ? ` <b>${T('и ещё {n}', { n: rest })}</b>` : '')));
      }
      if (fields.length) {
        items.push(chg(T('Ряд {name}', { name: q(y.name || x.name) }), fields.map((f) => `<b>${esc(f.label)}:</b> ${f.detail}`).join('<br>')));
      }
    }
  }

  function diffChartOptions(a, b, items) {
    const oa = (a.chart && a.chart.options) || {};
    const ob = (b.chart && b.chart.options) || {};
    const defs = [
      ['showGrid', T('Сетка')], ['showLegend', T('Легенда')], ['showValues', T('Подписи значений')],
      ['smooth', T('Плавные линии')], ['stacked', T('Накопительные')], ['donut', T('Толщина кольца'), (v) => Math.round(v * 100) + '%'],
      ['ticks', T('Деления оси')], ['barRadius', T('Скругление столбцов'), (v) => v + ' px'],
      ['lineWidth', T('Толщина линий'), (v) => v + ' px'], ['showPoints', T('Точки на линиях')],
      ['showDiff', T('Разница между рядами (Δ)')],
      ['seriesIndex', T('Показываемый ряд'), (v) => T('№{n}', { n: (Number(v) || 0) + 1 })],
    ];
    defs.forEach(([key, label, f]) => {
      let x = oa[key], y = ob[key];
      if (key === 'donut') { x = x === undefined ? 0.62 : x; y = y === undefined ? 0.62 : y; }
      if (same(x, y)) return;
      items.push(chg(label, pair(f ? f(x) : x, f ? f(y) : y)));
    });
  }

  /* ---------- Публичное API ---------- */

  function diffDocs(a, b) {
    const groups = [];
    const pushGroup = (id, title, items) => {
      if (items.length) groups.push({ id, title, items });
    };

    const common = [];
    diffCommon(a, b, common);
    pushGroup('common', T('Общее'), common);

    if (a.mode === 'flow' && b.mode === 'flow') {
      const canvas = [];
      diffCanvas(a, b, canvas);
      pushGroup('canvas', T('Холст схемы'), canvas);
      const nodes = [];
      diffNodes(a, b, nodes);
      pushGroup('nodes', T('Блоки'), nodes);
      const edges = [];
      diffEdges(a, b, edges);
      pushGroup('edges', T('Связи'), edges);
    }

    if (a.mode === 'chart' && b.mode === 'chart') {
      const main = [];
      diffChartMain(a, b, main);
      pushGroup('chart', T('График'), main);
      const labels = [];
      diffLabels(a, b, labels);
      pushGroup('labels', T('Категории'), labels);
      const series = [];
      diffSeries(a, b, series);
      pushGroup('series', T('Ряды данных'), series);
      const opts = [];
      diffChartOptions(a, b, opts);
      pushGroup('options', T('Оформление графика'), opts);
    }

    let addCount = 0, delCount = 0, chgCount = 0;
    groups.forEach((g) => g.items.forEach((it) => {
      if (it.type === 'add') addCount++;
      else if (it.type === 'del') delCount++;
      else chgCount++;
    }));
    return {
      equal: groups.length === 0,
      summary: { add: addCount, del: delCount, chg: chgCount, total: addCount + delCount + chgCount },
      groups,
    };
  }

  function describe(doc) {
    if (!doc) return { mode: 'flow', title: T('Диаграмма'), detail: '' };
    if (doc.mode === 'chart') {
      const ch = doc.chart || {};
      return {
        mode: 'chart', title: doc.title || ch.title || T('График'),
        detail: T('{kind} · {cat} кат. · {series} ряд.', { kind: kindName(ch.kind), cat: (ch.labels || []).length, series: (ch.series || []).length }),
      };
    }
    const fl = doc.flow || {};
    return {
      mode: 'flow', title: doc.title || T('Схема'),
      detail: T('{blocks} блок. · {edges} связ.', { blocks: (fl.nodes || []).length, edges: (fl.edges || []).length }),
    };
  }

  window.DocDiff = { diffDocs, describe };
})();
