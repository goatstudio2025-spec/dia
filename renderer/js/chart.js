/* Диа — рендерер графиков (SVG): bar, hbar, line, area, pie, donut, radar */
(function () {
  const { svg, el, clamp, round, escapeXml, fmtNum, mixHex, withAlpha } = U;
  const T = (s, v) => I18n.t(s, v);

  function chartTheme(theme) {
    const dark = theme !== 'light';
    return {
      dark,
      bg: dark ? '#0c1124' : '#ffffff',
      text: dark ? '#eef2ff' : '#0f172a',
      muted: dark ? '#93a1c4' : '#64748b',
      grid: dark ? 'rgba(148,163,184,0.16)' : 'rgba(100,116,139,0.16)',
      axis: dark ? 'rgba(148,163,184,0.42)' : 'rgba(100,116,139,0.45)',
      ring: dark ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.3)',
    };
  }

  function niceScale(min, max, targetTicks) {
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) {
      if (min === 0) max = 1;
      else if (min > 0) { min = 0; max = max * 1.15; }
      else { max = 0; min = min * 1.15; }
    }
    const range = max - min;
    const rough = range / (targetTicks || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / mag;
    let step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    step *= mag;
    const nmin = Math.floor(min / step + 1e-9) * step;
    let nmax = Math.ceil(max / step - 1e-9) * step;
    if (nmax === nmin) nmax = nmin + step;
    const ticks = [];
    const count = Math.round((nmax - nmin) / step);
    for (let i = 0; i <= count; i++) ticks.push(round(nmin + i * step, 10));
    return { min: nmin, max: nmax, step, ticks };
  }

  function barPathUp(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h));
    return `M ${round(x)} ${round(y + h)} V ${round(y + r)} Q ${round(x)} ${round(y)} ${round(x + r)} ${round(y)} H ${round(x + w - r)} Q ${round(x + w)} ${round(y)} ${round(x + w)} ${round(y + r)} V ${round(y + h)} Z`;
  }
  function barPathDown(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h));
    return `M ${round(x)} ${round(y)} V ${round(y + h - r)} Q ${round(x)} ${round(y + h)} ${round(x + r)} ${round(y + h)} H ${round(x + w - r)} Q ${round(x + w)} ${round(y + h)} ${round(x + w)} ${round(y + h - r)} V ${round(y)} Z`;
  }
  function barPathRight(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, h / 2, w));
    return `M ${round(x)} ${round(y)} H ${round(x + w - r)} Q ${round(x + w)} ${round(y)} ${round(x + w)} ${round(y + r)} V ${round(y + h - r)} Q ${round(x + w)} ${round(y + h)} ${round(x + w - r)} ${round(y + h)} H ${round(x)} Z`;
  }
  function barPathLeft(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, h / 2, w));
    return `M ${round(x + w)} ${round(y)} H ${round(x + r)} Q ${round(x)} ${round(y)} ${round(x)} ${round(y + r)} V ${round(y + h - r)} Q ${round(x)} ${round(y + h)} ${round(x + r)} ${round(y + h)} H ${round(x + w)} Z`;
  }
  // прямоугольник со скруглёнными всеми четырьмя углами — для полосок разницы
  function roundedRectPath(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    if (r <= 0.01) return `M ${round(x)} ${round(y)} H ${round(x + w)} V ${round(y + h)} H ${round(x)} Z`;
    return `M ${round(x + r)} ${round(y)} H ${round(x + w - r)} Q ${round(x + w)} ${round(y)} ${round(x + w)} ${round(y + r)} V ${round(y + h - r)} Q ${round(x + w)} ${round(y + h)} ${round(x + w - r)} ${round(y + h)} H ${round(x + r)} Q ${round(x)} ${round(y + h)} ${round(x)} ${round(y + h - r)} V ${round(y + r)} Q ${round(x)} ${round(y)} ${round(x + r)} ${round(y)} Z`;
  }

  function smoothPath(pts, minY, maxY) {
    if (!pts.length) return '';
    const cl = (v) => (minY !== undefined ? clamp(v, minY, maxY) : v);
    if (pts.length === 1) return `M ${round(pts[0].x)} ${round(pts[0].y)}`;
    if (pts.length === 2) return `M ${round(pts[0].x)} ${round(pts[0].y)} L ${round(pts[1].x)} ${round(pts[1].y)}`;
    let d = `M ${round(pts[0].x)} ${round(pts[0].y)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1x = p1.x + (p2.x - p0.x) / 6, c1y = cl(p1.y + (p2.y - p0.y) / 6);
      const c2x = p2.x - (p3.x - p1.x) / 6, c2y = cl(p2.y - (p3.y - p1.y) / 6);
      d += ` C ${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ${round(p2.x)} ${round(p2.y)}`;
    }
    return d;
  }
  function linePath(pts) {
    if (!pts.length) return '';
    return 'M ' + pts.map((p) => `${round(p.x)} ${round(p.y)}`).join(' L ');
  }

  function arcSlice(cx, cy, rO, rI, a0, a1) {
    const sweep = a1 - a0;
    if (sweep <= 0.0002) return '';
    if (sweep >= Math.PI * 2 - 0.0002) {
      if (rI > 0.5) {
        return `M ${cx + rO} ${cy} A ${rO} ${rO} 0 1 1 ${cx - rO} ${cy} A ${rO} ${rO} 0 1 1 ${cx + rO} ${cy} Z ` +
          `M ${cx + rI} ${cy} A ${rI} ${rI} 0 1 0 ${cx - rI} ${cy} A ${rI} ${rI} 0 1 0 ${cx + rI} ${cy} Z`;
      }
      return `M ${cx - rO} ${cy} A ${rO} ${rO} 0 1 1 ${cx + rO} ${cy} A ${rO} ${rO} 0 1 1 ${cx - rO} ${cy} Z`;
    }
    const px = (r, a) => `${round(cx + r * Math.cos(a), 2)} ${round(cy + r * Math.sin(a), 2)}`;
    const large = sweep > Math.PI ? 1 : 0;
    if (rI > 0.5) {
      return `M ${px(rO, a0)} A ${rO} ${rO} 0 ${large} 1 ${px(rO, a1)} L ${px(rI, a1)} A ${rI} ${rI} 0 ${large} 0 ${px(rI, a0)} Z`;
    }
    return `M ${cx} ${cy} L ${px(rO, a0)} A ${rO} ${rO} 0 ${large} 1 ${px(rO, a1)} Z`;
  }

  class ChartRenderer {
    constructor(opts) {
      this.container = opts.container;
      this.getDoc = opts.getDoc;
      this.on = opts.on || {};
      this.hidden = new Set();
      this.view = { k: 1, x: 0, y: 0 };
      this.pan = null;
      this.container.innerHTML = '';
      this.host = el('div', { class: 'chart-svg-host' });
      this.tipEl = el('div', { class: 'chart-tip' });
      this.container.append(this.host, this.tipEl);
      this._bindView();
    }

    _bindView() {
      this.container.addEventListener('wheel', (e) => {
        const d = this.getDoc && this.getDoc();
        if (!d || d.mode !== 'chart') return;
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0014);
        this.zoomBy(factor, true);
      }, { passive: false });
      this.container.addEventListener('pointerdown', (e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        this.pan = { sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
        this.container.classList.add('panning');
      });
      window.addEventListener('pointermove', (e) => {
        if (!this.pan) return;
        this.view.x = this.pan.vx + (e.clientX - this.pan.sx);
        this.view.y = this.pan.vy + (e.clientY - this.pan.sy);
        this._applyView();
      });
      const endPan = () => {
        if (!this.pan) return;
        this.pan = null;
        this.container.classList.remove('panning');
      };
      window.addEventListener('pointerup', endPan);
      window.addEventListener('pointercancel', endPan);
    }

    _applyView() {
      const v = this.view;
      const t = `translate(${round(v.x, 2)}px, ${round(v.y, 2)}px) scale(${round(v.k, 4)})`;
      if (t !== this._viewT) {
        this._viewT = t;
        this.host.style.transform = t;
      }
      if (this.on.zoom) this.on.zoom(v.k);
    }

    _setView(target, animate) {
      if (!animate) {
        this.view = { ...target };
        this._applyView();
        return;
      }
      const from = { ...this.view };
      U.tween('chart-view', {
        duration: 280, easeFn: U.ease.outQuart,
        onUpdate: (t) => {
          this.view = { k: from.k + (target.k - from.k) * t, x: from.x + (target.x - from.x) * t, y: from.y + (target.y - from.y) * t };
          this._applyView();
        },
      });
    }

    resetView(animate) { this._setView({ k: 1, x: 0, y: 0 }, animate); }
    zoomTo(k, animate) {
      const nk = clamp(k, 0.4, 3);
      const ratio = nk / (this.view.k || 1);
      this._setView({ k: nk, x: this.view.x * ratio, y: this.view.y * ratio }, animate);
    }
    zoomBy(f, animate) { this.zoomTo(this.view.k * f, animate); }
    fit(animate) { this.resetView(animate); }

    resetHidden() { this.hidden = new Set(); }

    render(opts = {}) {
      this.hideTip();
      this._build({ animate: opts.animate === true, host: this.host, static: false });
      this._applyView();
      if (this.on.empty) this.on.empty(this._emptyState);
    }

    buildExportSVG() {
      const temp = el('div');
      temp.style.cssText = 'position:fixed;left:-99999px;top:0;width:1400px;height:868px;';
      document.body.appendChild(temp);
      try {
        const root = this._build({ animate: false, host: temp, static: true });
        const clone = root.cloneNode(true);
        clone.setAttribute('width', 1400);
        clone.setAttribute('height', 868);
        const str = new XMLSerializer().serializeToString(clone);
        return { svg: str, width: 1400, height: 868, background: this.colors.bg };
      } finally {
        temp.remove();
      }
    }

    /* ---------------- Подсказки ---------------- */

    _bindTip(el, infoFn) {
      el.addEventListener('pointerenter', (e) => this._showTip(infoFn(), e));
      el.addEventListener('pointermove', (e) => this._moveTip(e));
      el.addEventListener('pointerleave', () => this.hideTip());
    }
    _showTip(info, e) {
      this._tipRect = this.container.getBoundingClientRect();
      this.tipEl.innerHTML = '';
      const dot = el('span', { class: 'chart-tip-dot' });
      dot.style.background = info.color || '#8b5cf6';
      const box = el('div', { class: 'chart-tip-box' },
        el('div', { class: 'chart-tip-title', text: info.title || '' }),
        el('div', { class: 'chart-tip-value', text: info.value || '' })
      );
      this.tipEl.append(dot, box);
      this.tipEl.classList.add('show');
      if (e) this._moveTip(e);
    }
    _moveTip(e) {
      const r = this._tipRect || (this._tipRect = this.container.getBoundingClientRect());
      this.tipEl.style.left = (e.clientX - r.left) + 'px';
      this.tipEl.style.top = (e.clientY - r.top) + 'px';
    }
    hideTip() { this.tipEl.classList.remove('show'); this._tipRect = null; }

    /* ---------------- Сборка SVG ---------------- */

    _build(opts) {
      const doc = this.getDoc();
      const chart = doc.chart;
      const palette = Schema.PALETTES[doc.settings.palette] || Schema.PALETTES.aurora;
      const theme = doc.settings.theme === 'light' ? 'light' : 'dark';
      const C = chartTheme(theme);
      this.theme = theme;
      this.colors = C;
      this.palette = palette;
      this.chart = chart;

      const host = opts.host;
      this._emptyState = null;
      host.innerHTML = '';
      const root = svg('svg', {
        class: 'chart-svg', xmlns: 'http://www.w3.org/2000/svg',
        viewBox: '0 0 1000 620', preserveAspectRatio: 'xMidYMid meet',
        'font-family': Schema.fontCss(doc.settings && doc.settings.font),
      });
      const defs = svg('defs');
      root.appendChild(defs);
      // В приложении фон графика прозрачный — сквозь него виден общий фон сцены,
      // как у схемы. Непрозрачная подложка нужна только для экспорта SVG/PNG.
      if (opts.static) root.appendChild(svg('rect', { class: 'chart-bg', x: 0, y: 0, width: 1000, height: 620, fill: C.bg }));
      host.appendChild(root);

      const animate = !!opts.animate && doc.settings.animate !== false;
      const duration = clamp(doc.settings.speed || 900, 150, 4000);

      // заголовок
      let top = 46;
      if (chart.title) {
        root.appendChild(svg('text', { x: 40, y: 48, 'font-size': 25, 'font-weight': 700, fill: C.text, text: chart.title }));
        top += 32;
      }
      if (chart.subtitle) {
        root.appendChild(svg('text', { x: 40, y: top + 4, 'font-size': 14.5, fill: C.muted, text: chart.subtitle }));
        top += 24;
      }
      top += 8;

      const kind = chart.kind;
      const seriesAll = chart.series.map((s, i) => ({
        name: s.name, values: s.values, color: s.color || palette.colors[i % palette.colors.length], idx: i,
      }));
      const visible = seriesAll.filter((s) => !this.hidden.has(s.idx));
      const labels = chart.labels;

      const isEmpty = !labels.length || !seriesAll.length || !chart.series.some((s) => s.values.some((v) => v !== 0));
      if (isEmpty) {
        this._drawEmpty(root, C, opts);
        return root;
      }
      if ((kind === 'pie' || kind === 'donut') && !visible.length) {
        this._drawEmpty(root, C, opts);
        return root;
      }
      if (!visible.length) {
        this._drawEmpty(root, C, opts, T('Все ряды скрыты'), '');
        return root;
      }

      const ctx = { root, defs, chart, palette, C, visible, seriesAll, labels, top, animate, duration, static: !!opts.static, opts };
      this._bindLegend = [];
      switch (kind) {
        case 'hbar': this._renderBar(ctx, true); break;
        case 'line':
        case 'area': this._renderLine(ctx, kind === 'area'); break;
        case 'pie':
        case 'donut': this._renderPie(ctx, kind === 'donut'); break;
        case 'radar': this._renderRadar(ctx); break;
        default: this._renderBar(ctx, false);
      }
      return root;
    }

    _drawEmpty(root, C, opts, titleText, hintText) {
      const title = titleText || T('Пока нет данных');
      const sub = hintText === undefined ? T('Добавьте ряды в панели справа или вставьте JSON') : hintText;
      this._emptyState = { empty: true, title, hint: sub };
      // На экране пустое состояние показывает HTML-карточка поверх сцены
      // (не двигается при панораме/масштабе). В SVG оно нужно только для экспорта.
      if (!opts.static) return;
      const g = svg('g', { class: 'chart-empty' });
      g.appendChild(svg('rect', { x: 290, y: 205, width: 420, height: 210, rx: 26, fill: 'none', stroke: C.axis, 'stroke-width': 1.5, 'stroke-dasharray': '8 8' }));
      g.appendChild(svg('path', {
        d: 'M 462 305 V 275 M 500 305 V 252 M 538 305 V 288 M 448 320 H 552',
        fill: 'none', stroke: C.muted, 'stroke-width': 4, 'stroke-linecap': 'round',
      }));
      g.appendChild(svg('text', { x: 500, y: 356, 'text-anchor': 'middle', 'font-size': 19, 'font-weight': 600, fill: C.text, text: title }));
      if (sub) g.appendChild(svg('text', { x: 500, y: 384, 'text-anchor': 'middle', 'font-size': 13.5, fill: C.muted, text: sub }));
      root.appendChild(g);
    }

    _legend(ctx, items, opts = {}) {
      // items: [{name, color, idx, off}] — горизонтальная легенда внизу
      if (!items.length) return;
      const { root, C } = ctx;
      const y = 594;
      const g = svg('g', { class: 'chart-legend' });
      const widths = items.map((it) => 18 + String(it.name).length * 7.4 + 20);
      let total = widths.reduce((a, b) => a + b, 0);
      let scaleX = 1;
      let cursor = 0;
      if (total > 920) { scaleX = 920 / total; total = 920; }
      const startX = (1000 - total) / 2;
      items.forEach((it, i) => {
        const w = widths[i] * scaleX;
        const x = startX + cursor;
        cursor += w;
        if (scaleX < 0.6 && i % 2 === 1) return;
        const item = svg('g', { class: 'legend-item' + (it.off ? ' off' : ''), transform: `translate(${round(x)} ${y})` });
        item.appendChild(svg('rect', { x: 0, y: -6, width: 12, height: 12, rx: 4, fill: it.color }));
        item.appendChild(svg('text', { x: 19, y: 0.5, 'font-size': 13.5, 'font-weight': 500, fill: it.off ? C.muted : C.text, 'dominant-baseline': 'central', text: it.name }));
        if (opts.clickable && !ctx.static) {
          item.style.cursor = 'pointer';
          item.addEventListener('click', () => {
            if (this.hidden.has(it.idx)) this.hidden.delete(it.idx); else this.hidden.add(it.idx);
            this.render({ animate: false });
          });
        }
        g.appendChild(item);
      });
      root.appendChild(g);
    }

    /* ---------------- Столбцы (вертикальные и горизонтальные) ---------------- */

    _renderBar(ctx, horizontal) {
      const { root, chart, C, visible, labels, animate, duration } = ctx;
      const n = labels.length;
      const showLegend = true;
      const showGrid = true;
      const showValues = true;
      const showDiff = visible.length >= 2;

      // пределы
      let maxV = -Infinity, minV = Infinity;
      const tops = [];
      visible.forEach((s) => {
        const t = [];
        for (let i = 0; i < n; i++) {
          const v = s.values[i] || 0;
          t.push(v);
          maxV = Math.max(maxV, v);
          minV = Math.min(minV, v);
        }
        tops.push(t);
      });
      // Деления оси всегда рассчитываются автоматически.
      const barR = clamp(chart.options.barRadius !== undefined ? chart.options.barRadius : 7, 0, 24);
      const scale = niceScale(Math.min(0, minV), Math.max(0, maxV), 5);

      const legendItems = ctx.seriesAll.map((s) => ({ name: s.name, color: s.color, idx: s.idx, off: this.hidden.has(s.idx) }));
      const legendH = 48;
      const leftPad = horizontal ? clamp(Math.max(...labels.map((l) => String(l).length)) * 7.4 + 26, 90, 230) : 72;
      const plot = { x: leftPad, y: ctx.top + 6, w: 1000 - leftPad - 38, h: 620 - (ctx.top + 6) - legendH - (horizontal ? 40 : 36) };

      // сетка и оси
      const gridG = svg('g', { class: 'chart-grid' });
      root.appendChild(gridG);
      if (horizontal) {
        const xOf = (v) => plot.x + plot.w * (v - scale.min) / (scale.max - scale.min);
        scale.ticks.forEach((tk) => {
          const x = xOf(tk);
          if (showGrid) gridG.appendChild(svg('line', { x1: round(x), y1: plot.y, x2: round(x), y2: plot.y + plot.h, stroke: C.grid, 'stroke-width': 1 }));
          gridG.appendChild(svg('text', { x: round(x), y: plot.y + plot.h + 22, 'text-anchor': 'middle', 'font-size': 12.5, fill: C.muted, text: fmtNum(tk, true) }));
        });
        gridG.appendChild(svg('line', { x1: round(xOf(0)), y1: plot.y, x2: round(xOf(0)), y2: plot.y + plot.h, stroke: C.axis, 'stroke-width': 1.3 }));
      } else {
        const yOf = (v) => plot.y + plot.h * (scale.max - v) / (scale.max - scale.min);
        scale.ticks.forEach((tk) => {
          const y = yOf(tk);
          if (showGrid) gridG.appendChild(svg('line', { x1: plot.x, y1: round(y), x2: plot.x + plot.w, y2: round(y), stroke: C.grid, 'stroke-width': 1 }));
          gridG.appendChild(svg('text', { x: plot.x - 12, y: round(y), 'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': 12.5, fill: C.muted, text: fmtNum(tk, true) }));
        });
        gridG.appendChild(svg('line', { x1: plot.x, y1: round(yOf(0)), x2: plot.x + plot.w, y2: round(yOf(0)), stroke: C.axis, 'stroke-width': 1.3 }));
      }

      // подписи категорий
      const labelsG = svg('g', { class: 'chart-labels' });
      root.appendChild(labelsG);
      const band = horizontal ? plot.h / n : plot.w / n;
      const labelEvery = Math.max(1, Math.ceil(n / (horizontal ? 40 : 22)));
      labels.forEach((lb, i) => {
        if (i % labelEvery !== 0) return;
        if (horizontal) {
          const y = plot.y + band * (i + 0.5);
          labelsG.appendChild(svg('text', {
            x: plot.x - 14, y: round(y), 'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': 13,
            fill: C.text, opacity: 0.9, text: U.truncate(lb, 26),
          }));
        } else {
          const x = plot.x + band * (i + 0.5);
          const maxCh = Math.max(3, Math.floor((band * labelEvery - 6) / 7));
          labelsG.appendChild(svg('text', {
            x: round(x), y: plot.y + plot.h + 22, 'text-anchor': 'middle', 'font-size': 12.5,
            fill: C.muted, text: U.truncate(lb, maxCh),
          }));
        }
      });

      const barsG = svg('g', { class: 'chart-bars' });
      root.appendChild(barsG);
      const items = [];

      // Разница всегда включена и строится цепочкой: от первого ряда к следующему,
      // затем от следующего к последующему и так до последнего — на одной и той же полоске.
      const diffSegs = [];
      const capped = new Set();
      if (showDiff) {
        for (let i = 0; i < n; i++) {
          let any = false;
          for (let k = 1; k < visible.length; k++) {
            const prev = visible[k - 1], cur = visible[k];
            const v0 = prev.values[i] || 0;
            const v1 = cur.values[i] || 0;
            const diff = Math.abs(v1 - v0);
            if (diff <= 1e-9) continue;
            any = true;
            const highColor = v1 >= v0 ? cur.color : prev.color;
            diffSegs.push({ i, k, v0, v1, diff, highColor, prev, cur });
          }
          if (any) capped.add('0:' + i);
        }
      }

      if (horizontal) {
        const xOf = (v) => plot.x + plot.w * (v - scale.min) / (scale.max - scale.min);
        const x0 = xOf(0);
        const groupH = band * 0.68;
        const gap = visible.length > 1 ? Math.min(5, groupH * 0.08) : 0;
        const barH = (groupH - gap * (visible.length - 1)) / visible.length;
        visible.forEach((s, si) => {
          for (let i = 0; i < n; i++) {
            const v = tops[si][i];
            if (v === 0) continue;
            const y = plot.y + band * i + (band - groupH) / 2 + si * (barH + gap);
            const path = svg('path', { class: 'bar-shape', fill: s.color, d: '' });
            path.style.cursor = 'pointer';
            barsG.appendChild(path);
            const draw = (t) => {
              const cur = v * t;
              const xb = xOf(cur);
              const x = Math.min(x0, xb), w = Math.abs(xb - x0);
              path.setAttribute('d', v >= 0 ? barPathRight(x, y, w, barH, barR) : barPathLeft(x, y, w, barH, barR));
            };
            const delay = i * Math.min(44, (duration * 0.36) / Math.max(1, n)) + si * 34;
            items.push({ draw, delay, dur: duration * 0.8, flat: t => t });
            if (showValues && barH >= 13) {
              const isCapped = capped.has(si + ':' + i);
              const lbl = svg('text', {
                class: 'bar-value', 'data-series': si, 'data-i': i,
                x: 0, y: round(y + barH / 2 + 0.5), 'dominant-baseline': 'central', 'font-size': 12.5, 'font-weight': 600,
                fill: isCapped ? U.readableOn(s.color) : C.text, text: fmtNum(v, true), opacity: animate ? 0 : 1,
              });
              barsG.appendChild(lbl);
              items[items.length - 1].label = { el: lbl, place: () => {
                const xv = xOf(v);
                if (isCapped) {
                  const insideLeft = v < 0;
                  lbl.setAttribute('text-anchor', insideLeft ? 'start' : 'end');
                  lbl.setAttribute('x', round(insideLeft ? xv + 8 : xv - 8));
                } else {
                  const anchorEnd = v < 0 || xv > plot.x + plot.w - 46;
                  lbl.setAttribute('text-anchor', anchorEnd ? 'end' : 'start');
                  lbl.setAttribute('x', round(anchorEnd ? xv - 8 : xv + 8));
                }
              } };
            }
            this._bindTip(path, () => ({ title: `${s.name} · ${labels[i]}`, value: fmtNum(v, true), color: s.color }));
          }
        });
        // полоски разницы: цепочка соседних видимых рядов на одной полоске
        for (const p of diffSegs) {
          const { i, k, v0, v1, diff, highColor, prev, cur } = p;
          const y = plot.y + band * i + (band - groupH) / 2;
          const xa = xOf(v0), xb = xOf(v1);
          const path = svg('path', {
            class: 'bar-diff', d: '', fill: withAlpha(highColor, 0.5),
            'data-series': k, 'data-i': i, 'data-delta': round(diff, 2), 'data-from': k - 1, 'data-to': k,
          });
          path.style.cursor = 'pointer';
          barsG.appendChild(path);
          const draw = (t) => {
            const xc = xa + (xb - xa) * t;
            path.setAttribute('d', roundedRectPath(Math.min(xa, xc), y, Math.max(0, Math.abs(xc - xa)), barH, barR));
          };
          const delay = i * Math.min(44, (duration * 0.36) / Math.max(1, n)) + 140 + (k - 1) * 34;
          items.push({ draw, delay, dur: duration * 0.6 });
          const diffLbl = svg('text', {
            class: 'bar-diff-label', 'data-series': k, 'data-i': i,
            x: round((xa + xb) / 2), y: round(y + barH / 2 + 0.5), 'text-anchor': 'middle', 'dominant-baseline': 'central',
            'font-size': 10.5, 'font-weight': 400, fill: C.text,
            'pointer-events': 'none', text: fmtNum(diff, true), opacity: animate ? 0 : 1,
          });
          barsG.appendChild(diffLbl);
          items[items.length - 1].label = { el: diffLbl, place: () => {} };
          this._bindTip(path, () => ({
            title: T('Разница · {label}', { label: labels[i] }),
            value: T('{a} {v0} → {b} {v1} (разница {diff})', { a: prev.name, v0: fmtNum(v0, true), b: cur.name, v1: fmtNum(v1, true), diff: fmtNum(diff, true) }),
            color: highColor,
          }));
        }
      } else {
        const yOf = (v) => plot.y + plot.h * (scale.max - v) / (scale.max - scale.min);
        const y0 = yOf(0);
        const groupW = band * 0.68;
        const gap = visible.length > 1 ? Math.min(6, groupW * 0.07) : 0;
        const barW = (groupW - gap * (visible.length - 1)) / visible.length;
        visible.forEach((s, si) => {
          for (let i = 0; i < n; i++) {
            const v = tops[si][i];
            if (v === 0) continue;
            const x = plot.x + band * i + (band - groupW) / 2 + si * (barW + gap);
            const path = svg('path', { class: 'bar-shape', fill: s.color, d: '' });
            path.style.cursor = 'pointer';
            barsG.appendChild(path);
            const draw = (t) => {
              const cur = v * t;
              const yb = yOf(cur);
              const y = Math.min(y0, yb), h = Math.abs(yb - y0);
              path.setAttribute('d', v >= 0 ? barPathUp(x, y, barW, h, barR) : barPathDown(x, y, barW, h, barR));
            };
            const delay = i * Math.min(44, (duration * 0.36) / Math.max(1, n)) + si * 34;
            items.push({ draw, delay, dur: duration * 0.8 });
            if (showValues && barW >= 20) {
              const isCapped = capped.has(si + ':' + i);
              const lbl = svg('text', {
                class: 'bar-value', 'data-series': si, 'data-i': i,
                x: round(x + barW / 2), y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 12.5, 'font-weight': 600,
                fill: isCapped ? U.readableOn(s.color) : C.text, text: fmtNum(v, true), opacity: animate ? 0 : 1,
              });
              barsG.appendChild(lbl);
              items[items.length - 1].label = { el: lbl, place: () => {
                const yt = yOf(v);
                if (isCapped) {
                  lbl.setAttribute('y', round(v >= 0 ? yt + 16 : yt - 16));
                } else {
                  lbl.setAttribute('y', round(v >= 0 ? yt - 8 : yt + 16));
                }
              } };
            }
            this._bindTip(path, () => ({ title: `${s.name} · ${labels[i]}`, value: fmtNum(v, true), color: s.color }));
          }
        });
        // полоски разницы: цепочка соседних видимых рядов на одной полоске
        for (const p of diffSegs) {
          const { i, k, v0, v1, diff, highColor, prev, cur } = p;
          const x = plot.x + band * i + (band - groupW) / 2;
          const ya = yOf(v0), yb = yOf(v1);
          const path = svg('path', {
            class: 'bar-diff', d: '', fill: withAlpha(highColor, 0.5),
            'data-series': k, 'data-i': i, 'data-delta': round(diff, 2), 'data-from': k - 1, 'data-to': k,
          });
          path.style.cursor = 'pointer';
          barsG.appendChild(path);
          const draw = (t) => {
            const yc = ya + (yb - ya) * t;
            path.setAttribute('d', roundedRectPath(x, Math.min(ya, yc), barW, Math.max(0, Math.abs(yc - ya)), barR));
          };
          const delay = i * Math.min(44, (duration * 0.36) / Math.max(1, n)) + 140 + (k - 1) * 34;
          items.push({ draw, delay, dur: duration * 0.6 });
          const diffLbl = svg('text', {
            class: 'bar-diff-label', 'data-series': k, 'data-i': i,
            x: round(x + barW / 2), y: round((ya + yb) / 2), 'text-anchor': 'middle', 'dominant-baseline': 'central',
            'font-size': 10.5, 'font-weight': 400, fill: C.text,
            'pointer-events': 'none', text: fmtNum(diff, true), opacity: animate ? 0 : 1,
          });
          barsG.appendChild(diffLbl);
          items[items.length - 1].label = { el: diffLbl, place: () => {} };
          this._bindTip(path, () => ({
            title: T('Разница · {label}', { label: labels[i] }),
            value: T('{a} {v0} → {b} {v1} (разница {diff})', { a: prev.name, v0: fmtNum(v0, true), b: cur.name, v1: fmtNum(v1, true), diff: fmtNum(diff, true) }),
            color: highColor,
          }));
        }
      }

      const apply = (raw, animateMode) => {
        const elapsed = raw * duration;
        for (const it of items) {
          const local = animateMode ? clamp((elapsed - it.delay) / it.dur, 0, 1) : 1;
          const t = U.ease.outQuart(local);
          it.draw(t);
          if (it.label) {
            it.label.place();
            if (animateMode) it.label.el.setAttribute('opacity', U.ease.smooth(clamp((local - 0.32) / 0.68, 0, 1)));
          }
        }
      };
      if (animate) U.tween('chart-anim', { duration, easeFn: U.ease.linear, onUpdate: (_, raw) => apply(raw, true), onDone: () => apply(1, false) });
      else apply(1, false);

      if (legendItems.length && showLegend) this._legend(ctx, legendItems, { clickable: true });
    }

    /* ---------------- Линии и область ---------------- */

    _renderLine(ctx, area) {
      const { root, defs, chart, C, visible, labels, animate, duration } = ctx;
      const n = labels.length;
      const smooth = chart.options.smooth !== false;
      const showLegend = true;
      const showGrid = true;
      const showValues = true;
      const showPoints = chart.options.showPoints !== false;
      const lineW = clamp(chart.options.lineWidth !== undefined ? chart.options.lineWidth : 3, 0.5, 10);
      const stacked = false;

      let maxV = -Infinity, minV = Infinity;
      const tops = [], bases = [];
      visible.forEach((s) => {
        const t = [], b = [];
        for (let i = 0; i < n; i++) {
          const v = s.values[i] || 0;
          b[i] = 0; t[i] = v;
          maxV = Math.max(maxV, v);
          minV = Math.min(minV, v);
        }
        tops.push(t); bases.push(b);
      });
      // Деления оси всегда рассчитываются автоматически.
      const scale = niceScale(Math.min(0, minV), Math.max(0, maxV), 5);

      const legendItems = ctx.seriesAll.map((s) => ({ name: s.name, color: s.color, idx: s.idx, off: this.hidden.has(s.idx) }));
      const legendH = 48;
      const plot = { x: 72, y: ctx.top + 6, w: 1000 - 72 - 38, h: 620 - (ctx.top + 6) - legendH - 36 };
      const band = plot.w / n;
      const xOf = (i) => plot.x + band * (i + 0.5);
      const yOf = (v) => plot.y + plot.h * (scale.max - v) / (scale.max - scale.min);

      const gridG = svg('g', { class: 'chart-grid' });
      root.appendChild(gridG);
      scale.ticks.forEach((tk) => {
        const y = yOf(tk);
        if (showGrid) gridG.appendChild(svg('line', { x1: plot.x, y1: round(y), x2: plot.x + plot.w, y2: round(y), stroke: C.grid, 'stroke-width': 1 }));
        gridG.appendChild(svg('text', { x: plot.x - 12, y: round(y), 'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': 12.5, fill: C.muted, text: fmtNum(tk, true) }));
      });
      gridG.appendChild(svg('line', { x1: plot.x, y1: round(yOf(0)), x2: plot.x + plot.w, y2: round(yOf(0)), stroke: C.axis, 'stroke-width': 1.3 }));

      const labelsG = svg('g', { class: 'chart-labels' });
      root.appendChild(labelsG);
      const labelEvery = Math.max(1, Math.ceil(n / 22));
      labels.forEach((lb, i) => {
        if (i % labelEvery !== 0) return;
        const maxCh = Math.max(3, Math.floor((band * labelEvery - 6) / 7));
        labelsG.appendChild(svg('text', { x: round(xOf(i)), y: plot.y + plot.h + 22, 'text-anchor': 'middle', 'font-size': 12.5, fill: C.muted, text: U.truncate(lb, maxCh) }));
      });

      const areaG = svg('g', { class: 'chart-areas' });
      const lineG = svg('g', { class: 'chart-lines' });
      const pointsG = svg('g', { class: 'chart-points' });
      root.append(areaG, lineG, pointsG);

      visible.forEach((s, si) => {
        const pts = [];
        for (let i = 0; i < n; i++) pts.push({ x: xOf(i), y: yOf(tops[si][i]) });
        const basePts = [];
        for (let i = 0; i < n; i++) basePts.push(stacked ? yOf(bases[si][i]) : yOf(0));
        const dLine = smooth ? smoothPath(pts, plot.y - 4, plot.y + plot.h + 4) : linePath(pts);

        if (area) {
          const gid = `ag${si}`;
          const gr = svg('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
          gr.appendChild(svg('stop', { offset: '0', 'stop-color': s.color, 'stop-opacity': stacked ? 0.5 : 0.42 }));
          gr.appendChild(svg('stop', { offset: '1', 'stop-color': s.color, 'stop-opacity': 0.03 }));
          defs.appendChild(gr);
          let dArea = dLine;
          if (stacked) {
            for (let i = n - 1; i >= 0; i--) dArea += ` L ${round(pts[i].x)} ${round(basePts[i])}`;
          } else {
            dArea += ` L ${round(pts[n - 1].x)} ${round(basePts[n - 1])} L ${round(pts[0].x)} ${round(basePts[0])}`;
          }
          dArea += ' Z';
          const areaEl = svg('path', { class: 'area-fill', d: dArea, fill: `url(#${gid})`, stroke: 'none' });
          areaG.appendChild(areaEl);
          if (animate) {
            try {
              areaEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * 0.75, delay: 70 + si * 120, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
            } catch (e) { areaEl.setAttribute('opacity', 1); }
          }
        }

        const lineEl = svg('path', {
          class: 'line-path', d: dLine, fill: 'none', stroke: s.color, 'stroke-width': lineW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        });
        lineG.appendChild(lineEl);
        if (animate) {
          try {
            const len = lineEl.getTotalLength();
            const drawDelay = 50 + si * 130;
            const drawDur = duration * 0.85;
            lineEl.setAttribute('stroke-dasharray', `${len} ${len}`);
            lineEl.setAttribute('stroke-dashoffset', len);
            const anim = lineEl.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
              duration: drawDur, delay: drawDelay, easing: 'cubic-bezier(0.25, 1, 0.5, 1)', fill: 'forwards',
            });
            let done = false;
            const cleanup = () => {
              if (done) return;
              done = true;
              lineEl.removeAttribute('stroke-dasharray');
              lineEl.removeAttribute('stroke-dashoffset');
              try { anim.cancel(); } catch (e) { /* ignore */ }
            };
            anim.onfinish = cleanup;
            setTimeout(cleanup, drawDelay + drawDur + 150);
          } catch (e) { /* ignore */ }
        }

        // точки (если включены) и подписи значений
        const pg = svg('g', { class: 'line-points' });
        const dotEls = [];
        for (let i = 0; i < n; i++) {
          const p = pts[i];
          const v = tops[si][i] - bases[si][i];
          if (showPoints) {
            const dot = svg('circle', { cx: round(p.x), cy: round(p.y), r: 4.6, fill: s.color, stroke: C.bg, 'stroke-width': 2.2 });
            pg.appendChild(dot);
            dotEls.push(dot);
          }
          if (showValues && n <= 30) {
            pg.appendChild(svg('text', {
              x: round(p.x), y: round(clamp(p.y - 13, plot.y + 4, plot.y + plot.h)), 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 600,
              fill: C.text, text: fmtNum(v, true),
            }));
          }
        }
        pointsG.appendChild(pg);
        if (animate) {
          try {
            pg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 90 + si * 130 + duration * 0.55, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
          } catch (e) { pg.setAttribute('opacity', 1); }
        }
        // зоны наведения (после отрисовки всех, чтобы были поверх)
        for (let i = 0; i < n; i++) {
          const p = pts[i];
          const v = tops[si][i] - bases[si][i];
          const hit = svg('circle', { cx: round(p.x), cy: round(p.y), r: 15, fill: 'transparent' });
          hit.style.cursor = 'pointer';
          hit.addEventListener('pointerenter', () => { const d = dotEls[i]; if (d) d.setAttribute('r', 7); });
          hit.addEventListener('pointerleave', () => { const d = dotEls[i]; if (d) d.setAttribute('r', 4.6); });
          this._bindTip(hit, () => ({ title: `${s.name} · ${labels[i]}`, value: fmtNum(v, true), color: s.color }));
          pointsG.appendChild(hit);
        }
      });

      if (legendItems.length && showLegend) this._legend(ctx, legendItems, { clickable: true });
    }

    /* ---------------- Круговая / кольцевая ---------------- */

    _renderPie(ctx, donut) {
      const { root, chart, C, labels, palette, animate, duration } = ctx;
      if (!chart.series.length) return;
      const selIdx = clamp(Math.round(chart.options.seriesIndex || 0), 0, chart.series.length - 1);
      const s = chart.series[selIdx];
      if (!s) return;
      const vals = s.values.map((v) => Math.max(0, v || 0));
      const total = vals.reduce((a, b) => a + b, 0);
      if (total <= 0) { this._drawEmpty(root, C, ctx.opts); return; }
      const showLegend = true;
      const showValues = true;

      const areaTop = ctx.top + 8;
      const areaBottom = 602;
      const areaH = areaBottom - areaTop;
      const cy = areaTop + areaH / 2;
      const cx = showLegend ? 320 : 500;
      const R = Math.min(areaH / 2 - 8, showLegend ? 200 : 215);
      const innerR = donut ? R * clamp(chart.options.donut || 0.62, 0.2, 0.9) : 0;
      const colors = labels.map((_, i) => palette.colors[i % palette.colors.length]);

      const slicesG = svg('g', { class: 'pie-slices' });
      root.appendChild(slicesG);
      const slices = [];
      let angle = -Math.PI / 2;
      labels.forEach((lb, i) => {
        const frac = vals[i] / total;
        const sweep = frac * Math.PI * 2;
        const a0 = angle;
        angle += sweep;
        if (sweep < 0.0005) return;
        const color = colors[i];
        const g = svg('g', { class: 'pie-slice' });
        const path = svg('path', { d: '', fill: color, stroke: C.bg, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'fill-rule': 'evenodd' });
        g.appendChild(path);
        slicesG.appendChild(g);
        // подпись внутри
        let pctText = null;
        if (showValues && frac >= 0.045) {
          const mid = a0 + sweep / 2;
          const rr = innerR > 0 ? (R + innerR) / 2 : R * 0.64;
          pctText = svg('text', {
            x: round(cx + Math.cos(mid) * rr), y: round(cy + Math.sin(mid) * rr), 'text-anchor': 'middle', 'dominant-baseline': 'central',
            'font-size': 14, 'font-weight': 700, fill: '#ffffff', 'pointer-events': 'none', text: Math.round(frac * 100) + '%',
          });
          pctText.setAttribute('opacity', animate ? 0 : 1);
          slicesG.appendChild(pctText);
        }
        const midFinal = a0 + sweep / 2;
        const delay = i * ((duration * 0.18) / Math.max(1, labels.length));
        slices.push({ path, g, a0, sweep, delay, pctText, mid: midFinal, color, cx, cy });
        if (!ctx.static) {
          g.addEventListener('pointerenter', (e) => {
            g.style.transform = `translate(${round(Math.cos(midFinal) * 9)}px, ${round(Math.sin(midFinal) * 9)}px)`;
            this._showTip({ title: lb, value: `${fmtNum(vals[i], true)} · ${(frac * 100).toFixed(1)}%`, color }, e);
          });
          g.addEventListener('pointermove', (e) => this._moveTip(e));
          g.addEventListener('pointerleave', () => { g.style.transform = ''; this.hideTip(); });
        }
      });

      const apply = (raw, animateMode) => {
        const elapsed = raw * duration;
        for (const sl of slices) {
          const local = animateMode ? clamp((elapsed - sl.delay) / (duration * 0.78), 0, 1) : 1;
          const t = U.ease.outQuart(local);
          sl.path.setAttribute('d', arcSlice(cx, cy, R, innerR, sl.a0, sl.a0 + sl.sweep * t));
          if (sl.pctText) sl.pctText.setAttribute('opacity', animateMode ? U.ease.smooth(clamp((local - 0.5) / 0.5, 0, 1)) : 1);
        }
      };
      if (animate) U.tween('chart-anim', { duration, easeFn: U.ease.linear, onUpdate: (_, raw) => apply(raw, true), onDone: () => apply(1, false) });
      else apply(1, false);

      // центральная подпись для кольцевой
      if (donut && innerR > 44) {
        const centerG = svg('g', { class: 'pie-center', 'pointer-events': 'none' });
        centerG.appendChild(svg('text', { x: cx, y: cy - 4, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': clamp(innerR * 0.38, 18, 34), 'font-weight': 700, fill: C.text, text: fmtNum(total, true) }));
        centerG.appendChild(svg('text', { x: cx, y: cy + clamp(innerR * 0.38, 18, 34) * 0.72 + 6, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 13, fill: C.muted, text: s.name || T('Всего') }));
        root.appendChild(centerG);
        if (animate) {
          try { centerG.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, delay: duration * 0.5, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }); } catch (e) { centerG.setAttribute('opacity', 1); }
        }
      }

      if (showLegend) {
        const legendG = svg('g', { class: 'pie-legend' });
        const n = labels.length;
        const twoCol = n > 8;
        const colX = twoCol ? [570, 775] : [575];
        const colW = twoCol ? 190 : 380;
        const perCol = twoCol ? Math.ceil(n / 2) : n;
        const availH = areaH - 10;
        const rowH = clamp(availH / Math.max(perCol, 1), 24, 42);
        const startY = cy - ((perCol - 1) * rowH) / 2;
        labels.forEach((lb, i) => {
          const col = twoCol ? Math.floor(i / perCol) : 0;
          const row = twoCol ? i % perCol : i;
          const x = colX[col], y = startY + row * rowH;
          const pct = (vals[i] / total) * 100;
          const rowG = svg('g', { class: 'pie-legend-row' });
          rowG.appendChild(svg('circle', { cx: x + 7, cy: round(y), r: 6, fill: colors[i] }));
          rowG.appendChild(svg('text', { x: x + 22, y: round(y + 0.5), 'dominant-baseline': 'central', 'font-size': 14, 'font-weight': 500, fill: C.text, text: U.truncate(lb, twoCol ? 15 : 26) }));
          rowG.appendChild(svg('text', { x: x + colW - 14, y: round(y + 0.5), 'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': 13, 'font-weight': 600, fill: C.muted, text: pct.toFixed(pct >= 10 ? 0 : 1).replace('.', ',') + '%' }));
          legendG.appendChild(rowG);
          if (!ctx.static) {
            rowG.style.cursor = 'default';
            rowG.addEventListener('pointerenter', (e) => this._showTip({ title: lb, value: `${fmtNum(vals[i], true)} · ${pct.toFixed(1)}%`, color: colors[i] }, e));
            rowG.addEventListener('pointermove', (e) => this._moveTip(e));
            rowG.addEventListener('pointerleave', () => this.hideTip());
          }
        });
        root.appendChild(legendG);
      }
    }

    /* ---------------- Радар ---------------- */

    _renderRadar(ctx) {
      const { root, chart, C, visible, labels, animate, duration } = ctx;
      const n = labels.length;
      if (n < 3) {
        this._drawEmpty(root, C, ctx.opts, T('Нужно минимум 3 категории'), T('Добавьте подписи в поле «Категории» — радар строится по трём и более осям'));
        return;
      }
      const showLegend = true;
      const showValues = true;
      let maxV = 0;
      visible.forEach((s) => s.values.forEach((v) => { if (isFinite(v)) maxV = Math.max(maxV, v); }));
      if (maxV <= 0) maxV = 1;
      const niceMax = U.niceMax(maxV);

      const legendH = showLegend && chart.series.length ? 52 : 14;
      const areaTop = ctx.top + 20;
      const areaH = 620 - legendH - 14 - areaTop;
      const cx = 500, cy = areaTop + areaH / 2;
      const R = Math.min(areaH / 2 - 34, 192);
      const angleOf = (i) => -Math.PI / 2 + (i * Math.PI * 2) / n;
      const ptAt = (i, r) => ({ x: cx + Math.cos(angleOf(i)) * r, y: cy + Math.sin(angleOf(i)) * r });

      const gridG = svg('g', { class: 'radar-grid' });
      root.appendChild(gridG);
      const rings = 5;
      for (let lv = 1; lv <= rings; lv++) {
        const r = (R * lv) / rings;
        const pts = labels.map((_, i) => ptAt(i, r));
        gridG.appendChild(svg('polygon', {
          points: pts.map((p) => `${round(p.x)},${round(p.y)}`).join(' '),
          fill: lv === rings ? withAlpha(C.axis, 0.05) : 'none', stroke: C.ring, 'stroke-width': lv === rings ? 1.4 : 1,
        }));
      }
      labels.forEach((_, i) => {
        const p = ptAt(i, R);
        gridG.appendChild(svg('line', { x1: cx, y1: cy, x2: round(p.x), y2: round(p.y), stroke: C.ring, 'stroke-width': 1 }));
      });
      // деления шкалы
      for (let lv = 1; lv <= rings; lv++) {
        gridG.appendChild(svg('text', {
          x: cx + 6, y: round(cy - (R * lv) / rings), 'font-size': 10.5, fill: C.muted, 'dominant-baseline': 'central',
          text: fmtNum((niceMax * lv) / rings, true),
        }));
      }
      // подписи осей
      labels.forEach((lb, i) => {
        const ang = angleOf(i);
        const p = ptAt(i, R + 26);
        const cos = Math.cos(ang);
        const anchor = Math.abs(cos) < 0.25 ? 'middle' : (cos > 0 ? 'start' : 'end');
        const dy = Math.abs(Math.sin(ang)) < 0.25 ? 4 : 0;
        gridG.appendChild(svg('text', {
          x: round(p.x), y: round(p.y + dy), 'text-anchor': anchor, 'dominant-baseline': 'central',
          'font-size': 13, 'font-weight': 600, fill: C.text, text: U.truncate(lb, 18),
        }));
      });

      const seriesG = svg('g', { class: 'radar-series' });
      root.appendChild(seriesG);
      const animGroups = [];
      visible.forEach((s, si) => {
        const pts = labels.map((_, i) => ptAt(i, (clamp(s.values[i] || 0, 0, niceMax) / niceMax) * R));
        const g = svg('g', { class: 'radar-shape' });
        const poly = svg('polygon', {
          points: pts.map((p) => `${round(p.x)},${round(p.y)}`).join(' '),
          fill: withAlpha(s.color, 0.2), stroke: s.color, 'stroke-width': 2.5, 'stroke-linejoin': 'round',
        });
        g.appendChild(poly);
        const dots = [];
        pts.forEach((p, i) => {
          g.appendChild(svg('circle', { cx: round(p.x), cy: round(p.y), r: 4.3, fill: s.color, stroke: C.bg, 'stroke-width': 2 }));
          if (showValues) {
            g.appendChild(svg('text', {
              x: round(p.x), y: round(p.y - 11), 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600,
              fill: C.text, stroke: C.bg, 'stroke-width': 3, 'paint-order': 'stroke', text: fmtNum(s.values[i] || 0, true),
            }));
          }
          if (!ctx.static) {
            const hit = svg('circle', { cx: round(p.x), cy: round(p.y), r: 14, fill: 'transparent' });
            hit.style.cursor = 'pointer';
            this._bindTip(hit, () => ({ title: `${s.name} · ${labels[i]}`, value: fmtNum(s.values[i] || 0, true), color: s.color }));
            g.appendChild(hit);
          }
          dots.push(p);
        });
        seriesG.appendChild(g);
        animGroups.push({ g, delay: si * 120 });
      });

      const apply = (raw, animateMode) => {
        const elapsed = raw * duration;
        for (const ag of animGroups) {
          const local = animateMode ? clamp((elapsed - ag.delay) / (duration * 0.85), 0, 1) : 1;
          const t = U.ease.outCubic(local);
          const sc = 0.7 + 0.3 * t;
          ag.g.setAttribute('transform', `translate(${cx} ${cy}) scale(${round(sc, 4)}) translate(${-cx} ${-cy})`);
          ag.g.setAttribute('opacity', animateMode ? U.ease.smooth(clamp(local * 1.7, 0, 1)) : 1);
        }
      };
      if (animate) U.tween('chart-anim', { duration, easeFn: U.ease.linear, onUpdate: (_, raw) => apply(raw, true), onDone: () => apply(1, false) });
      else apply(1, false);

      if (showLegend && chart.series.length) {
        this._legend(ctx, ctx.seriesAll.map((s) => ({ name: s.name, color: s.color, idx: s.idx, off: this.hidden.has(s.idx) })), { clickable: true });
      }
    }
  }

  function seriesAllCount(chart) { return chart.series.length; }

  window.ChartRenderer = ChartRenderer;
})();
