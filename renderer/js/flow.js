/* Диа — редактор схем (SVG): блоки, связи, порты, перетаскивание, зум, экспорт */
(function () {
  const { svg, clamp, withAlpha, mixHex, readableOn, wrapText, uid, round, escapeXml } = U;
  const DEFAULT_FONT = "'Segoe UI Variable Display', 'Segoe UI', 'Inter', system-ui, -apple-system, sans-serif";

  function themeColors(theme, palette) {
    const dark = theme !== 'light';
    return {
      dark,
      edge: dark ? '#8d99b8' : '#64748b',
      labelBg: dark ? '#111a30' : '#ffffff',
      labelText: dark ? '#e2e8f0' : '#1e293b',
      labelStroke: dark ? 'rgba(148,163,184,0.38)' : 'rgba(100,116,139,0.35)',
      gridDot: dark ? 'rgba(148,163,184,0.32)' : 'rgba(100,116,139,0.28)',
      accent: palette.a,
      accent2: palette.b,
      portStroke: dark ? '#0c1224' : '#ffffff',
    };
  }

  function roundedRectPath(w, h, r) {
    const rr = clamp(r, 0, Math.min(w, h) / 2);
    if (rr <= 0.01) return `M 0 0 H ${w} V ${h} H 0 Z`;
    return `M ${rr} 0 H ${w - rr} A ${rr} ${rr} 0 0 1 ${w} ${rr} V ${h - rr} A ${rr} ${rr} 0 0 1 ${w - rr} ${h} H ${rr} A ${rr} ${rr} 0 0 1 0 ${h - rr} V ${rr} A ${rr} ${rr} 0 0 1 ${rr} 0 Z`;
  }

  function shapeGeometry(shape, w, h, radius) {
    switch (shape) {
      case 'rect':
        return { d: roundedRectPath(w, h, 0), textBox: { w: w - 26, h: h - 14 }, centerY: h / 2 };
      case 'rounded':
        return { d: roundedRectPath(w, h, radius), textBox: { w: w - 26, h: h - 14 }, centerY: h / 2 };
      case 'pill':
        return { d: roundedRectPath(w, h, h / 2), textBox: { w: w - 30, h: h - 14 }, centerY: h / 2 };
      case 'diamond':
        return { d: `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`, textBox: { w: w * 0.56, h: h * 0.6 }, centerY: h / 2 };
      case 'ellipse':
        return { d: `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 1 0 ${h / 2} Z`, textBox: { w: w * 0.74, h: h * 0.72 }, centerY: h / 2 };
      case 'hexagon': {
        const inset = Math.min(h * 0.3, w * 0.22);
        return { d: `M ${inset} 0 H ${w - inset} L ${w} ${h / 2} L ${w - inset} ${h} H ${inset} L 0 ${h / 2} Z`, textBox: { w: w - 2 * inset - 18, h: h - 12 }, centerY: h / 2 };
      }
      case 'parallelogram': {
        const skew = Math.min(h * 0.32, w * 0.2);
        return { d: `M ${skew} 0 H ${w} L ${w - skew} ${h} H 0 Z`, textBox: { w: w - 2 * skew - 16, h: h - 12 }, centerY: h / 2 };
      }
      case 'cylinder': {
        const ry = Math.min(h * 0.18, 16);
        return {
          d: `M 0 ${ry} A ${w / 2} ${ry} 0 0 1 ${w} ${ry} V ${h - ry} A ${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`,
          deco: 'cylinder', ry,
          textBox: { w: w - 24, h: h - 2 * ry - 8 }, centerY: (h + ry) / 2,
        };
      }
      case 'document': {
        const a = Math.min(10, h * 0.12);
        return {
          d: `M 0 0 H ${w} V ${h - a} Q ${w * 0.75} ${h - 2 * a} ${w * 0.5} ${h - a} T 0 ${h - a} Z`,
          textBox: { w: w - 24, h: h - a - 10 }, centerY: (h - a) / 2,
        };
      }
      default:
        return { d: roundedRectPath(w, h, radius), textBox: { w: w - 26, h: h - 14 }, centerY: h / 2 };
    }
  }

  const NORMALS = { t: [0, -1], b: [0, 1], l: [-1, 0], r: [1, 0] };
  function anchorOf(n, side) {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    if (side === 't') return { x: cx, y: n.y, nx: 0, ny: -1 };
    if (side === 'b') return { x: cx, y: n.y + n.h, nx: 0, ny: 1 };
    if (side === 'l') return { x: n.x, y: cy, nx: -1, ny: 0 };
    return { x: n.x + n.w, y: cy, nx: 1, ny: 0 };
  }

  function roundedPolyline(pts, radius) {
    const p = [];
    for (const pt of pts) {
      const last = p[p.length - 1];
      if (!last || Math.hypot(last.x - pt.x, last.y - pt.y) > 0.6) p.push({ x: pt.x, y: pt.y });
    }
    if (p.length < 2) return '';
    let d = `M ${round(p[0].x)} ${round(p[0].y)}`;
    for (let i = 1; i < p.length - 1; i++) {
      const prev = p[i - 1], cur = p[i], next = p[i + 1];
      const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
      const rr = Math.min(radius, d1 / 2, d2 / 2);
      if (rr < 0.8) { d += ` L ${round(cur.x)} ${round(cur.y)}`; continue; }
      const bx = cur.x + ((prev.x - cur.x) / d1) * rr, by = cur.y + ((prev.y - cur.y) / d1) * rr;
      const ax = cur.x + ((next.x - cur.x) / d2) * rr, ay = cur.y + ((next.y - cur.y) / d2) * rr;
      d += ` L ${round(bx)} ${round(by)} Q ${round(cur.x)} ${round(cur.y)} ${round(ax)} ${round(ay)}`;
    }
    const last = p[p.length - 1];
    d += ` L ${round(last.x)} ${round(last.y)}`;
    return d;
  }

  class FlowEditor {
    constructor(opts) {
      this.container = opts.container;
      this.getDoc = opts.getDoc;
      this.on = opts.on || {};
      this.sel = { kind: 'none', ids: new Set(), edgeId: null };
      this.view = { x: 0, y: 0, k: 1 };
      this.drag = null;
      this.editorEl = null;
      this.editingId = null;
      this.nodeEls = new Map();
      this.edgeEls = new Map();
      this.edgeLabelEls = new Map();
      this._nodeGeos = new Map();
      this.nodeMap = new Map();
      this._moveRaf = 0;
      this._pendingMove = null;
      this._lastRect = null;
      this.theme = 'dark';
      this.fontCss = DEFAULT_FONT;
      this._entranceActive = false;
      this._animSpeed = 900;
      this.colors = themeColors('dark', Schema.PALETTES.aurora);
      this._build();
      this._bind();
    }

    _build() {
      this.svg = svg('svg', { class: 'flow-svg', xmlns: 'http://www.w3.org/2000/svg' });
      this.defs = svg('defs');
      this.bgRect = svg('rect', { class: 'flow-bg-rect', x: 0, y: 0, width: '100%', height: '100%', fill: 'none' });
      this.world = svg('g', { class: 'world' });
      this.gridRect = svg('rect', { class: 'flow-grid', x: -30000, y: -30000, width: 60000, height: 60000, fill: 'none' });
      this.edgesLayer = svg('g', { class: 'edges' });
      this.nodesLayer = svg('g', { class: 'nodes' });
      this.overlayLayer = svg('g', { class: 'overlay' });
      this.previewLayer = svg('g', { class: 'preview-layer' });
      this.world.append(this.gridRect, this.edgesLayer, this.nodesLayer, this.overlayLayer, this.previewLayer);
      this.svg.append(this.defs, this.bgRect, this.world);
      this.container.appendChild(this.svg);
    }

    _bind() {
      this.svg.addEventListener('pointerdown', (e) => this._onDown(e));
      window.addEventListener('pointermove', (e) => this._onMove(e));
      window.addEventListener('pointerup', (e) => this._onUp(e));
      window.addEventListener('pointercancel', (e) => this._onUp(e));
      this.svg.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      this.svg.addEventListener('dblclick', (e) => this._onDbl(e));
      this.svg.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    /* ---------------- Публичное API ---------------- */

    render(opts = {}) {
      const doc = this.getDoc();
      const flow = doc.flow;
      const palette = Schema.PALETTES[doc.settings.palette] || Schema.PALETTES.aurora;
      this.palette = palette;
      this.theme = doc.settings.theme === 'light' ? 'light' : 'dark';
      this.fontCss = Schema.fontCss(doc.settings.font);
      this.colors = themeColors(this.theme, palette);
      this.nodeMap = new Map(flow.nodes.map((n) => [n.id, n]));
      this._cleanSelection();
      this._entranceActive = opts.animate === true && doc.settings.animate !== false;
      this._animSpeed = clamp(doc.settings.speed || 900, 200, 4000);

      // defs
      this._gradSeq = 0;
      this._mkSeq = 0;
      this._gradCache = new Map();
      this._mkCache = new Map();
      this.defs.innerHTML = '';
      const shadow = svg('filter', { id: 'nodeShadow', x: '-40%', y: '-40%', width: '180%', height: '200%' });
      const drop = svg('feDropShadow', { dx: 0, dy: 6, stdDeviation: 7, 'flood-color': '#000000', 'flood-opacity': this.theme === 'dark' ? 0.34 : 0.16 });
      shadow.appendChild(drop);
      this.defs.appendChild(shadow);

      // Фон схемы всегда берётся из оформления приложения (свой фон убран).
      this.bgRect.setAttribute('fill', 'none');

      // Сетка из точек включена всегда; шаг привязки — фиксированные 10.
      this._drawGrid();

      this._renderEdges(doc);
      this._renderNodes(doc, opts.animate === true);
      this._entranceActive = false;
      this._renderOverlay();
      this._applyView();
    }

    _drawGrid() {
      const step = 20; // фиксированный шаг сетки при snapStep = 10
      const pat = svg('pattern', { id: 'gridPat', width: step, height: step, patternUnits: 'userSpaceOnUse', x: 0, y: 0 });
      pat.appendChild(svg('circle', { cx: step / 2, cy: step / 2, r: 1.3, fill: this.colors.gridDot }));
      this.defs.appendChild(pat);
      this.gridRect.setAttribute('fill', 'url(#gridPat)');
    }

    _ensureGradient(c1, c2) {
      const key = c1 + '|' + c2;
      if (this._gradCache.has(key)) return this._gradCache.get(key);
      const id = 'ng' + (++this._gradSeq);
      const g = svg('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '1' });
      g.appendChild(svg('stop', { offset: '0', 'stop-color': c1 }));
      g.appendChild(svg('stop', { offset: '1', 'stop-color': c2 }));
      this.defs.appendChild(g);
      this._gradCache.set(key, id);
      return id;
    }

    _ensureMarker(color, size) {
      const key = color + '|' + Math.round(size * 10);
      if (this._mkCache.has(key)) return this._mkCache.get(key);
      const id = 'mk' + (++this._mkSeq);
      const m = svg('marker', {
        id, viewBox: '0 0 10 10', refX: 9.4, refY: 5,
        markerWidth: size, markerHeight: size, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse',
      });
      m.appendChild(svg('path', { d: 'M 0.6 1 L 10 5 L 0.6 9 L 2.8 5 Z', fill: color }));
      this.defs.appendChild(m);
      this._mkCache.set(key, id);
      return id;
    }

    /* ---------------- Геометрия связей ---------------- */

    _edgeGeometry(a, b, edge) {
      if (a.id === b.id) return this._selfLoop(a, edge);
      let sSide = edge.fromPort !== 'auto' ? edge.fromPort : null;
      let tSide = edge.toPort !== 'auto' ? edge.toPort : null;
      const acx = a.x + a.w / 2, acy = a.y + a.h / 2;
      const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
      const dx = bcx - acx, dy = bcy - acy;
      const nx = dx / Math.max(1, (a.w + b.w) / 2);
      const ny = dy / Math.max(1, (a.h + b.h) / 2);
      if (!sSide && !tSide) {
        if (Math.abs(nx) >= Math.abs(ny)) { sSide = dx >= 0 ? 'r' : 'l'; tSide = dx >= 0 ? 'l' : 'r'; }
        else { sSide = dy >= 0 ? 'b' : 't'; tSide = dy >= 0 ? 't' : 'b'; }
      } else if (sSide && !tSide) {
        if (Math.abs(nx) >= Math.abs(ny)) tSide = dx >= 0 ? 'l' : 'r';
        else tSide = dy >= 0 ? 't' : 'b';
      } else if (!sSide && tSide) {
        if (Math.abs(nx) >= Math.abs(ny)) sSide = dx >= 0 ? 'r' : 'l';
        else sSide = dy >= 0 ? 'b' : 't';
      }
      const p1 = anchorOf(a, sSide), p2 = anchorOf(b, tSide);
      let d;
      if (edge.style === 'straight') {
        d = `M ${round(p1.x)} ${round(p1.y)} L ${round(p2.x)} ${round(p2.y)}`;
      } else if (edge.style === 'step') {
        d = roundedPolyline(this._stepPoints(p1, p2, sSide, tSide), 14);
      } else {
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const k = clamp(dist * 0.42, 34, 150);
        const c1 = { x: p1.x + p1.nx * k, y: p1.y + p1.ny * k };
        const c2 = { x: p2.x + p2.nx * k, y: p2.y + p2.ny * k };
        d = `M ${round(p1.x)} ${round(p1.y)} C ${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(p2.x)} ${round(p2.y)}`;
      }
      return { d, sSide, tSide };
    }

    _stepPoints(p1, p2, sSide, tSide) {
      const h1 = sSide === 'l' || sSide === 'r';
      const h2 = tSide === 'l' || tSide === 'r';
      if (h1 && h2) {
        let midX;
        const facing = (sSide === 'r' && tSide === 'l' && p2.x >= p1.x) || (sSide === 'l' && tSide === 'r' && p2.x <= p1.x);
        if (facing) midX = (p1.x + p2.x) / 2;
        else midX = sSide === 'r' ? Math.max(p1.x, p2.x) + 38 : Math.min(p1.x, p2.x) - 38;
        return [p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2];
      }
      if (!h1 && !h2) {
        let midY;
        const facing = (sSide === 'b' && tSide === 't' && p2.y >= p1.y) || (sSide === 't' && tSide === 'b' && p2.y <= p1.y);
        if (facing) midY = (p1.y + p2.y) / 2;
        else midY = sSide === 'b' ? Math.max(p1.y, p2.y) + 38 : Math.min(p1.y, p2.y) - 38;
        return [p1, { x: p1.x, y: midY }, { x: p2.x, y: midY }, p2];
      }
      if (h1) return [p1, { x: p2.x, y: p1.y }, p2];
      return [p1, { x: p1.x, y: p2.y }, p2];
    }

    _selfLoop(n, edge) {
      const sSide = edge.fromPort !== 'auto' ? edge.fromPort : 'r';
      const tSide = edge.toPort !== 'auto' ? edge.toPort : 't';
      const p1 = anchorOf(n, sSide), p2 = anchorOf(n, tSide);
      const k = clamp(Math.min(n.w, n.h) * 1.05, 64, 130);
      const c1 = { x: p1.x + p1.nx * k, y: p1.y + p1.ny * k };
      const c2 = { x: p2.x + p2.nx * k, y: p2.y + p2.ny * k };
      return { d: `M ${round(p1.x)} ${round(p1.y)} C ${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(p2.x)} ${round(p2.y)}`, sSide, tSide };
    }

    /* ---------------- Отрисовка связей ---------------- */

    _renderEdges(doc) {
      const flow = doc.flow;
      const c = this.colors;
      this.edgesLayer.innerHTML = '';
      this.edgeEls = new Map();
      this.edgeLabelEls = new Map();
      const speed = doc.settings.speed || 900;
      flow.edges.forEach((edge, idx) => {
        const from = this.nodeMap.get(edge.from), to = this.nodeMap.get(edge.to);
        if (!from || !to) return;
        const color = edge.color || c.edge;
        const geo = this._edgeGeometry(from, to, edge);
        const selected = this.sel.kind === 'edge' && this.sel.edgeId === edge.id;
        const g = svg('g', { class: 'edge' + (selected ? ' selected' : ''), 'data-id': edge.id, opacity: edge.opacity });
        const hit = svg('path', { class: 'edge-hit', d: geo.d, fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(18, edge.width + 14) });
        const markerSize = 9 + edge.width * 2.2;
        const mk = this._ensureMarker(color, markerSize);
        const attrs = {
          class: 'edge-line', d: geo.d, fill: 'none', stroke: color, 'stroke-width': edge.width,
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        };
        if (edge.dash === 'dash') attrs['stroke-dasharray'] = `${edge.width * 3.6} ${edge.width * 2.8}`;
        else if (edge.dash === 'dot') attrs['stroke-dasharray'] = `${edge.width * 0.1} ${edge.width * 2.6}`;
        if (edge.arrow === 'end' || edge.arrow === 'both') attrs['marker-end'] = `url(#${mk})`;
        if (edge.arrow === 'start' || edge.arrow === 'both') attrs['marker-start'] = `url(#${mk})`;
        attrs['data-marker-end'] = attrs['marker-end'] || '';
        attrs['data-marker-start'] = attrs['marker-start'] || '';
        const line = svg('path', attrs);
        g.append(hit, line);
        let runner = null;
        if (edge.animated) {
          const gap = Math.max(18, edge.width * 9);
          runner = svg('path', {
            class: 'edge-runner', d: geo.d, fill: 'none', stroke: color,
            'stroke-width': Math.max(1.4, edge.width + 0.6), 'stroke-linecap': 'round',
            'stroke-dasharray': `0.1 ${round(gap)}`,
            style: `--flow-gap:${round(gap + 0.1)}; animation-duration:${Math.max(0.55, (speed / 900) * 1.25).toFixed(2)}s`,
          });
          g.appendChild(runner);
        }
        this.edgesLayer.appendChild(g);
        this.edgeEls.set(edge.id, g);
        if (this._entranceActive) {
          this._animateEdgeEntrance(g, line, runner, idx, edge.dash === 'none', {
            end: attrs['marker-end'] || null,
            start: attrs['marker-start'] || null,
          });
        }

        if (edge.label) {
          let pt = { x: 0, y: 0 };
          try {
            const len = line.getTotalLength();
            pt = line.getPointAtLength(len / 2);
          } catch (e) { /* пустой путь */ }
          const fs = 12.5;
          const tw = Math.max(26, edge.label.length * fs * 0.58 + 16);
          const th = 22;
          const lg = svg('g', { class: 'edge-label', transform: `translate(${round(pt.x)} ${round(pt.y)})`, 'pointer-events': 'none' });
          lg.appendChild(svg('rect', { x: round(-tw / 2), y: -th / 2, width: round(tw), height: th, rx: 8, fill: c.labelBg, stroke: c.labelStroke, 'stroke-width': 1 }));
          lg.appendChild(svg('text', {
            x: 0, y: 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': fs,
            'font-weight': 600, 'font-family': this.fontCss || DEFAULT_FONT, fill: c.labelText, text: edge.label,
          }));
          this.edgesLayer.appendChild(lg);
          this.edgeLabelEls.set(edge.id, lg);
          if (this._entranceActive) {
            const k = clamp((this._animSpeed || 900) / 900, 0.55, 2.2);
            try {
              lg.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: 360 * k, delay: (360 + Math.min(idx * 40, 400)) * k,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards',
              });
            } catch (e) { /* ignore */ }
          }
        }
      });
    }

    /** Плавное появление связи: линия вычерчивается, затем проявляются стрелки и бегущие точки */
    _animateEdgeEntrance(g, line, runner, idx, canDraw, markers) {
      const k = clamp((this._animSpeed || 900) / 900, 0.55, 2.2);
      const delay = (180 + Math.min(idx * 40, 400)) * k;
      const dur = 600 * k;
      const easing = 'cubic-bezier(0.22, 0.8, 0.3, 1)';
      if (runner) runner.style.opacity = '0';
      if (canDraw) {
        let len = 0;
        try { len = line.getTotalLength(); } catch (e) { len = 0; }
        if (len > 0) {
          if (markers.end) line.setAttribute('marker-end', 'none');
          if (markers.start) line.setAttribute('marker-start', 'none');
          line.style.strokeDasharray = `${len} ${len}`;
          line.style.strokeDashoffset = `${len}`;
          let restored = false;
          const restore = () => {
            if (restored) return;
            restored = true;
            line.style.strokeDasharray = '';
            line.style.strokeDashoffset = '';
            if (markers.end) line.setAttribute('marker-end', markers.end);
            if (markers.start) line.setAttribute('marker-start', markers.start);
          };
          try {
            const anim = line.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
              duration: dur, delay, easing, fill: 'both',
            });
            anim.onfinish = restore;
            anim.oncancel = restore;
          } catch (e) { restore(); }
          setTimeout(restore, delay + dur + 160);
        }
      } else {
        try {
          g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay, easing, fill: 'backwards' });
        } catch (e) { /* ignore */ }
      }
      if (runner) {
        try {
          runner.animate([{ opacity: 0 }, { opacity: 0.9 }], {
            duration: Math.max(260, dur * 0.5), delay: delay + dur * 0.55, easing: 'ease-out', fill: 'forwards',
          });
        } catch (e) { runner.style.opacity = ''; }
      }
    }

    /* ---------------- Отрисовка блоков ---------------- */

    _nodeInnerSVG(node, index, palette) {
      const c = this.colors;
      const fill = node.fill || palette.colors[index % palette.colors.length];
      const fill2 = node.fill2 || mixHex(fill, palette.b, 0.45);
      let fillAttr = fill;
      if (node.gradient && fill2 && fill2.toLowerCase() !== fill.toLowerCase()) {
        fillAttr = `url(#${this._ensureGradient(fill, fill2)})`;
      }
      const stroke = node.stroke || 'rgba(255,255,255,0.3)';
      const sw = node.strokeWidth;
      const strokeAttr = sw > 0 ? ` stroke="${escapeXml(stroke)}" stroke-width="${sw}"` : '';
      const textColor = node.textColor || readableOn(fill);
      const glow = node.shadow ? ' filter="url(#nodeShadow)"' : '';
      const geo = shapeGeometry(node.shape, node.w, node.h, node.radius);
      let html = `<path class="node-shape" d="${geo.d}" fill="${escapeXml(fillAttr)}"${strokeAttr}${glow}/>`;
      if (geo.deco === 'cylinder') {
        html += `<ellipse cx="${round(node.w / 2)}" cy="${round(geo.ry)}" rx="${round(node.w / 2)}" ry="${round(geo.ry)}" fill="#ffffff" fill-opacity="0.16"${strokeAttr}/>`;
      }
      if (node.text) {
        const fs = node.fontSize;
        const lh = fs * 1.28;
        const box = geo.textBox || { w: node.w - 26, h: node.h - 14 };
        const lines = wrapText(node.text, Math.max(24, box.w), fs, node.bold);
        const maxLines = Math.max(1, Math.floor((box.h + fs * 0.4) / lh));
        const shown = lines.length > maxLines ? [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ').slice(0, 60) + '…'] : lines;
        const total = shown.length * lh;
        const y0 = geo.centerY - total / 2 + lh / 2;
        let tspans = '';
        shown.forEach((ln, i) => {
          tspans += `<tspan x="${round(node.w / 2)}" dy="${i === 0 ? 0 : round(lh)}">${escapeXml(ln || ' ')}</tspan>`;
        });
        html += `<text class="node-text" x="${round(node.w / 2)}" y="${round(y0)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(this.fontCss || DEFAULT_FONT)}" font-size="${fs}" font-weight="${node.bold ? 700 : 500}" fill="${escapeXml(textColor)}" style="pointer-events:none">${tspans}</text>`;
      }
      const ports = [['t', node.w / 2, 0], ['r', node.w, node.h / 2], ['b', node.w / 2, node.h], ['l', 0, node.h / 2]];
      html += '<g class="ports">' + ports.map(([side, x, y]) =>
        `<circle class="port-hit" data-port="${side}" cx="${round(x)}" cy="${round(y)}" r="15" fill="transparent"/>` +
        `<circle class="port" data-port="${side}" cx="${round(x)}" cy="${round(y)}" r="6" fill="${c.accent}" stroke="${c.portStroke}" stroke-width="2.2"/>`
      ).join('') + '</g>';
      return html;
    }

    _renderNodes(doc, animate) {
      const flow = doc.flow;
      const palette = this.palette || Schema.PALETTES.aurora;
      this.nodesLayer.innerHTML = '';
      this.nodeEls = new Map();
      this._nodeGeos = new Map();
      flow.nodes.forEach((node, i) => {
        const g = svg('g', {
          class: 'node' + (this.isNodeSelected(node.id) ? ' selected' : '') + (this.editingId === node.id ? ' editing' : ''),
          'data-id': node.id,
          transform: `translate(${round(node.x)} ${round(node.y)})`,
          opacity: node.opacity,
        });
        const inner = svg('g', { class: 'node-inner' });
        inner.innerHTML = this._nodeInnerSVG(node, i, palette);
        g.appendChild(inner);
        this.nodesLayer.appendChild(g);
        this.nodeEls.set(node.id, g);
        this._nodeGeos.set(node.id, { x: node.x, y: node.y, w: node.w, h: node.h });
        if (animate && doc.settings.animate !== false) {
          const k = clamp((doc.settings.speed || 900) / 900, 0.55, 2.2);
          try {
            inner.animate(
              [
                { opacity: 0, transform: 'translateY(16px) scale(0.86)' },
                { opacity: 1, transform: 'translateY(0px) scale(1)' },
              ],
              { duration: 660 * k, delay: Math.min(i * 42, 420) * k, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
            );
          } catch (e) { /* ignore */ }
        }
      });
    }

    redrawNode(id) {
      const doc = this.getDoc();
      const idx = doc.flow.nodes.findIndex((n) => n.id === id);
      if (idx < 0) return;
      const node = doc.flow.nodes[idx];
      const g = this.nodeEls.get(id);
      if (!g) return;
      const prev = this._nodeGeos.get(id);
      const geoChanged = !prev || prev.x !== node.x || prev.y !== node.y || prev.w !== node.w || prev.h !== node.h;
      this._nodeGeos.set(id, { x: node.x, y: node.y, w: node.w, h: node.h });
      g.setAttribute('transform', `translate(${round(node.x)} ${round(node.y)})`);
      g.setAttribute('opacity', node.opacity);
      const inner = g.querySelector('.node-inner');
      const wasEditing = g.classList.contains('editing');
      inner.innerHTML = this._nodeInnerSVG(node, idx, this.palette || Schema.PALETTES.aurora);
      if (wasEditing) g.classList.add('editing');
      // Перестраиваем только связи, привязанные к изменённому блоку,
      // и только если изменилась геометрия (текст/цвет связи не затрагивают).
      if (geoChanged) this._updateEdgesForNodes(new Set([id]));
      this._renderOverlay();
    }

    /** Точечное обновление путей связей, привязанных к указанным блокам. */
    _updateEdgesForNodes(ids) {
      const doc = this.getDoc();
      if (!doc || !doc.flow) return;
      doc.flow.edges.forEach((edge) => {
        if (!ids.has(edge.from) && !ids.has(edge.to)) return;
        const from = this.nodeMap.get(edge.from), to = this.nodeMap.get(edge.to);
        const g = this.edgeEls.get(edge.id);
        if (!from || !to || !g) return;
        const geo = this._edgeGeometry(from, to, edge);
        const hit = g.querySelector('.edge-hit'); if (hit) hit.setAttribute('d', geo.d);
        const line = g.querySelector('.edge-line'); if (line) line.setAttribute('d', geo.d);
        const runner = g.querySelector('.edge-runner'); if (runner) runner.setAttribute('d', geo.d);
        const lg = this.edgeLabelEls.get(edge.id);
        if (lg && line) {
          try {
            const len = line.getTotalLength();
            const pt = line.getPointAtLength(len / 2);
            lg.setAttribute('transform', `translate(${round(pt.x)} ${round(pt.y)})`);
          } catch (e) { /* ignore */ }
        }
      });
    }

    _renderOverlay() {
      const layer = this.overlayLayer;
      layer.innerHTML = '';
      const k = this.view.k || 1;
      const accent = this.colors.accent;
      const ink = this.colors.portStroke;
      if (this.sel.kind === 'node') {
        for (const id of this.sel.ids) {
          const n = this.nodeMap.get(id);
          if (!n) continue;
          layer.appendChild(svg('rect', {
            class: 'sel-ring', x: n.x - 7, y: n.y - 7, width: n.w + 14, height: n.h + 14,
            rx: Math.min(16, n.h / 2 + 5), fill: 'none', stroke: accent,
            'stroke-width': 2 / k, 'stroke-dasharray': `${6 / k} ${5 / k}`, 'pointer-events': 'none',
          }));
        }
        if (this.sel.ids.size === 1) {
          const n = this.nodeMap.get([...this.sel.ids][0]);
          if (n) {
            const s = 12 / k;
            layer.appendChild(svg('rect', {
              class: 'resize-handle', x: n.x + n.w + 7 - s / 2, y: n.y + n.h + 7 - s / 2,
              width: s, height: s, rx: 3 / k, fill: accent, stroke: ink, 'stroke-width': 2 / k,
            }));
          }
        }
      }
    }

    _syncSelectionClasses() {
      for (const [id, g] of this.nodeEls) g.classList.toggle('selected', this.sel.kind === 'node' && this.sel.ids.has(id));
      for (const [id, g] of this.edgeEls) g.classList.toggle('selected', this.sel.kind === 'edge' && this.sel.edgeId === id);
      this._renderOverlay();
    }

    _applyView() {
      this.world.setAttribute('transform', `translate(${round(this.view.x, 2)} ${round(this.view.y, 2)}) scale(${round(this.view.k, 4)})`);
      if (this.on.zoom) this.on.zoom(this.view.k);
    }

    /* ---------------- Выделение ---------------- */

    isNodeSelected(id) { return this.sel.kind === 'node' && this.sel.ids.has(id); }

    _cleanSelection() {
      const doc = this.getDoc();
      if (this.sel.kind === 'node') {
        const valid = new Set(doc.flow.nodes.map((n) => n.id));
        for (const id of [...this.sel.ids]) if (!valid.has(id)) this.sel.ids.delete(id);
        if (!this.sel.ids.size) this.sel.kind = 'none';
      } else if (this.sel.kind === 'edge') {
        if (!doc.flow.edges.some((e) => e.id === this.sel.edgeId)) { this.sel.kind = 'none'; this.sel.edgeId = null; }
      }
    }

    clearSelection() {
      if (this.sel.kind === 'none') return;
      this.sel = { kind: 'none', ids: new Set(), edgeId: null };
      this._syncSelectionClasses();
      this._emitSelect();
    }

    selectNode(id, additive) {
      if (!this.nodeMap.has(id)) return;
      if (additive && this.sel.kind === 'node') {
        if (this.sel.ids.has(id)) this.sel.ids.delete(id); else this.sel.ids.add(id);
        if (!this.sel.ids.size) this.sel.kind = 'none';
      } else {
        this.sel = { kind: 'node', ids: new Set([id]), edgeId: null };
      }
      this._syncSelectionClasses();
      this._emitSelect();
    }

    selectEdge(id) {
      this.sel = { kind: 'edge', ids: new Set(), edgeId: id };
      this._syncSelectionClasses();
      this._emitSelect();
    }

    selectNodes(ids) {
      this.sel = { kind: ids.length ? 'node' : 'none', ids: new Set(ids), edgeId: null };
      this._syncSelectionClasses();
      this._emitSelect();
    }

    _emitSelect() {
      if (this.on.select) this.on.select();
    }

    _sound(kind) {
      if (!this.on.sound) return;
      try { this.on.sound(kind); } catch (e) { /* звук не должен мешать работе */ }
    }

    getSelectionInfo() {
      const doc = this.getDoc();
      if (this.sel.kind === 'node') {
        const nodes = [...this.sel.ids].map((id) => doc.flow.nodes.find((n) => n.id === id)).filter(Boolean);
        if (!nodes.length) return { kind: 'none' };
        return { kind: 'node', node: nodes[0], nodes };
      }
      if (this.sel.kind === 'edge') {
        const edge = doc.flow.edges.find((e) => e.id === this.sel.edgeId);
        if (edge) return { kind: 'edge', edge };
      }
      return { kind: 'none' };
    }

    /* ---------------- Действия ---------------- */

    _snap(v) {
      // Привязка к сетке и шаг 10 зафиксированы и не зависят от документа.
      return Math.round(v / 10) * 10;
    }

    _newNode(x, y, shape) {
      return {
        id: uid('n'), text: (window.I18n ? I18n.t('Новый блок') : 'Новый блок'), x: round(x), y: round(y), w: 180, h: 68,
        shape: shape || 'rounded', fill: '', fill2: '', gradient: true, stroke: '', strokeWidth: 1.5,
        textColor: '', fontSize: 15, bold: true, radius: 16, shadow: true, opacity: 1,
      };
    }

    addNode(shape, x, y) {
      const doc = this.getDoc();
      const flow = doc.flow;
      if (x === undefined || y === undefined) {
        const rect = this.svg.getBoundingClientRect();
        const cx = (rect.width / 2 - this.view.x) / this.view.k;
        const cy = (rect.height / 2 - this.view.y) / this.view.k;
        const jitter = (flow.nodes.length % 5) * 18;
        x = cx - 90 + jitter; y = cy - 34 + jitter;
      }
      const node = this._newNode(this._snap(x, flow), this._snap(y, flow), shape);
      flow.nodes.push(node);
      this.sel = { kind: 'node', ids: new Set([node.id]), edgeId: null };
      this.render();
      if (this.on.commit) this.on.commit();
      if (this.on.change) this.on.change();
      this._emitSelect();
      this.startEdit(node.id);
    }

    deleteSelection() {
      const doc = this.getDoc();
      const flow = doc.flow;
      let changed = false;
      if (this.sel.kind === 'node' && this.sel.ids.size) {
        const ids = this.sel.ids;
        flow.nodes = flow.nodes.filter((n) => !ids.has(n.id));
        flow.edges = flow.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to));
        changed = true;
      } else if (this.sel.kind === 'edge' && this.sel.edgeId) {
        flow.edges = flow.edges.filter((e) => e.id !== this.sel.edgeId);
        changed = true;
      }
      if (!changed) return;
      this.sel = { kind: 'none', ids: new Set(), edgeId: null };
      this.render();
      if (this.on.commit) this.on.commit();
      if (this.on.change) this.on.change();
      this._emitSelect();
    }

    duplicateSelection() {
      const doc = this.getDoc();
      const flow = doc.flow;
      if (this.sel.kind !== 'node' || !this.sel.ids.size) return;
      const map = new Map();
      const clones = [];
      const offset = 36;
      for (const n of flow.nodes) {
        if (!this.sel.ids.has(n.id)) continue;
        const clone = U.deepClone(n);
        const newId = uid('n');
        map.set(n.id, newId);
        clone.id = newId;
        clone.x = this._snap(n.x + offset, flow);
        clone.y = this._snap(n.y + offset, flow);
        clones.push(clone);
      }
      const edgeClones = [];
      for (const e of flow.edges) {
        if (map.has(e.from) && map.has(e.to)) {
          const ce = U.deepClone(e);
          ce.id = uid('e'); ce.from = map.get(e.from); ce.to = map.get(e.to);
          edgeClones.push(ce);
        }
      }
      flow.nodes.push(...clones);
      flow.edges.push(...edgeClones);
      this.sel = { kind: 'node', ids: new Set(clones.map((c) => c.id)), edgeId: null };
      this.render();
      if (this.on.commit) this.on.commit();
      if (this.on.change) this.on.change();
      this._emitSelect();
    }

    autoLayout() {
      const doc = this.getDoc();
      const flow = doc.flow;
      if (!flow.nodes.length) return;
      const levels = new Map(flow.nodes.map((n) => [n.id, 0]));
      const n = flow.nodes.length;
      for (let it = 0; it < n; it++) {
        let changed = false;
        for (const e of flow.edges) {
          if (e.from === e.to) continue;
          const lu = levels.get(e.from), lv = levels.get(e.to);
          if (lu === undefined || lv === undefined) continue;
          if (lv < lu + 1 && lu + 1 < n) { levels.set(e.to, lu + 1); changed = true; }
        }
        if (!changed) break;
      }
      const groups = new Map();
      flow.nodes.forEach((node) => {
        const l = levels.get(node.id) || 0;
        if (!groups.has(l)) groups.set(l, []);
        groups.get(l).push(node);
      });
      const colW = 290, rowGap = 135, centerY = 380;
      [...groups.keys()].sort((a, b) => a - b).forEach((l) => {
        const arr = groups.get(l);
        const colMaxW = Math.max(...arr.map((nd) => nd.w));
        arr.forEach((node, i) => {
          node.x = 80 + l * colW + (colMaxW - node.w) / 2;
          node.y = centerY - ((arr.length - 1) * rowGap) / 2 + i * rowGap - node.h / 2;
          node.x = this._snap(node.x);
          node.y = this._snap(node.y);
        });
      });
      this.render();
      this.fit();
      if (this.on.commit) this.on.commit();
      if (this.on.change) this.on.change();
    }

    /* ---------------- Вид / зум ---------------- */

    zoomTo(k, animate) {
      const rect = this.svg.getBoundingClientRect();
      this._zoomAt(rect.width / 2, rect.height / 2, clamp(k, 0.15, 3.5), animate);
    }
    zoomBy(f) { this.zoomTo(this.view.k * f); }

    rememberRect() {
      const r = this.svg.getBoundingClientRect();
      this._lastRect = { width: r.width, height: r.height };
    }

    handleResize() {
      const r = this.svg.getBoundingClientRect();
      const prev = this._lastRect;
      this._lastRect = { width: r.width, height: r.height };
      if (!prev || !prev.width || !prev.height) return;
      const dx = (r.width - prev.width) / 2;
      const dy = (r.height - prev.height) / 2;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      this.view.x += dx;
      this.view.y += dy;
      this._applyView();
      this._renderOverlay();
    }

    fit(animate) {
      const doc = this.getDoc();
      const flow = doc.flow;
      const rect = this.svg.getBoundingClientRect();
      this._lastRect = { width: rect.width, height: rect.height };
      const cw = rect.width || 900, ch = rect.height || 600;
      if (!flow.nodes.length) {
        this._setView({ x: cw / 2 - 200, y: ch / 2 - 100, k: 1 }, animate);
        return;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      flow.nodes.forEach((n) => {
        minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h);
      });
      const pad = 64;
      let topInset = 62;
      const toolbar = document.getElementById('flowToolbar');
      if (toolbar && !toolbar.classList.contains('hidden')) {
        const sr = this.container.getBoundingClientRect();
        const tr = toolbar.getBoundingClientRect();
        if (sr.height > 0 && tr.height > 0) topInset = Math.max(62, Math.round(tr.bottom - sr.top + 16));
      }
      const bw = Math.max(1, maxX - minX + pad * 2), bh = Math.max(1, maxY - minY + pad * 2);
      const k = clamp(Math.min(cw / bw, (ch - topInset) / bh), 0.2, 1.25);
      this._setView({ k, x: (cw - (maxX - minX) * k) / 2 - minX * k, y: topInset + ((ch - topInset) - (maxY - minY) * k) / 2 - minY * k }, animate);
    }

    _setView(target, animate) {
      const from = { ...this.view };
      if (!animate || !this.on) {
        this.view = { ...target };
        this._applyView();
        this._renderOverlay();
        return;
      }
      U.tween('flow-view', {
        duration: 440, easeFn: U.ease.inOutQuart,
        onUpdate: (t) => {
          this.view = { k: from.k + (target.k - from.k) * t, x: from.x + (target.x - from.x) * t, y: from.y + (target.y - from.y) * t };
          this._applyView();
        },
        onDone: () => this._renderOverlay(),
      });
    }

    _zoomAt(cx, cy, newK, animate, duration) {
      const k0 = this.view.k, x0 = this.view.x, y0 = this.view.y;
      const wx = (cx - x0) / k0, wy = (cy - y0) / k0;
      const target = { k: newK, x: cx - wx * newK, y: cy - wy * newK };
      if (!animate) {
        this.view = target;
        this._applyView();
        this._renderOverlay();
        return;
      }
      const from = { k: k0, x: x0, y: y0 };
      U.tween('flow-view', {
        duration: duration || 280, easeFn: U.ease.outQuart,
        onUpdate: (t) => {
          this.view = { k: from.k + (target.k - from.k) * t, x: from.x + (target.x - from.x) * t, y: from.y + (target.y - from.y) * t };
          this._applyView();
        },
        onDone: () => this._renderOverlay(),
      });
    }

    _clientToWorld(clientX, clientY) {
      const rect = this.svg.getBoundingClientRect();
      return {
        x: (clientX - rect.left - this.view.x) / this.view.k,
        y: (clientY - rect.top - this.view.y) / this.view.k,
      };
    }

    /* ---------------- Взаимодействие ---------------- */

    _onWheel(evt) {
      evt.preventDefault();
      const rect = this.svg.getBoundingClientRect();
      const cx = evt.clientX - rect.left, cy = evt.clientY - rect.top;
      const factor = Math.exp(-evt.deltaY * 0.0014);
      const k = clamp(this.view.k * factor, 0.15, 3.5);
      this._zoomAt(cx, cy, k, true, 150);
    }

    _onDown(evt) {
      if (evt.button !== 0 && evt.button !== 1) return;
      if (this.editorEl) this._commitEditor();
      const doc = this.getDoc();
      const flow = doc.flow;
      const target = evt.target;
      const nodeG = target.closest ? target.closest('.node') : null;
      const edgeG = target.closest ? target.closest('.edge') : null;
      const portEl = target.closest ? target.closest('.port, .port-hit') : null;
      const handle = target.closest ? target.closest('.resize-handle') : null;

      // средняя кнопка — панорама
      if (evt.button === 1) {
        this.drag = { type: 'pan', sx: evt.clientX, sy: evt.clientY, view: { ...this.view }, moved: false };
        return;
      }
      if (handle && this.sel.kind === 'node' && this.sel.ids.size === 1) {
        const node = this.nodeMap.get([...this.sel.ids][0]);
        this._sound('tap');
        this.drag = { type: 'resize', id: node.id, start: this._clientToWorld(evt.clientX, evt.clientY), w0: node.w, h0: node.h, changed: false };
        return;
      }
      if (portEl && nodeG) {
        const side = portEl.getAttribute('data-port');
        this._sound('tap');
        this.drag = { type: 'connect', from: nodeG.dataset.id, side };
        this.svg.classList.add('connecting');
        this.previewLayer.innerHTML = '';
        const node = this.nodeMap.get(nodeG.dataset.id);
        const a = anchorOf(node, side);
        const p = svg('path', {
          class: 'connect-preview', d: `M ${a.x} ${a.y} L ${a.x} ${a.y}`, fill: 'none',
          stroke: this.colors.accent, 'stroke-width': 2.2 / this.view.k, 'stroke-dasharray': `${7 / this.view.k} ${6 / this.view.k}`,
          'stroke-linecap': 'round', 'pointer-events': 'none',
        });
        this.previewLayer.appendChild(p);
        this._connectAnchor = a;
        return;
      }
      if (nodeG) {
        const id = nodeG.dataset.id;
        this._sound('tap');
        if (evt.shiftKey) {
          this.selectNode(id, true);
        } else if (!this.isNodeSelected(id)) {
          this.selectNode(id);
        }
        if (this.sel.kind !== 'node' || !this.sel.ids.has(id)) return; // сняли выделение shift-кликом
        const starts = new Map();
        for (const sid of this.sel.ids) {
          const n = this.nodeMap.get(sid);
          if (n) starts.set(sid, { x: n.x, y: n.y });
        }
        this.drag = { type: 'drag', start: this._clientToWorld(evt.clientX, evt.clientY), starts, moved: false, clickedId: id };
        this.svg.classList.add('dragging');
        return;
      }
      if (edgeG) {
        this._sound('tap');
        this.selectEdge(edgeG.dataset.id);
        return;
      }
      // пустое место
      if (evt.shiftKey) {
        const p = this._clientToWorld(evt.clientX, evt.clientY);
        this.previewLayer.innerHTML = '';
        const rectEl = svg('rect', {
          class: 'marquee', x: p.x, y: p.y, width: 0, height: 0, fill: withAlpha(this.colors.accent, 0.14),
          stroke: this.colors.accent, 'stroke-width': 1.5 / this.view.k, 'stroke-dasharray': `${6 / this.view.k} ${4 / this.view.k}`, 'pointer-events': 'none',
        });
        this.previewLayer.appendChild(rectEl);
        this.drag = { type: 'marquee', start: p, rectEl };
        return;
      }
      this.drag = { type: 'pan', sx: evt.clientX, sy: evt.clientY, view: { ...this.view }, moved: false };
      this.svg.classList.add('panning');
    }

    _onMove(evt) {
      if (!this.drag) return;
      this._pendingMove = evt;
      if (this._moveRaf) return;
      this._moveRaf = requestAnimationFrame(() => {
        this._moveRaf = 0;
        const e = this._pendingMove;
        this._pendingMove = null;
        if (e && this.drag) this._processMove(e);
      });
    }

    _flushMove() {
      if (this._moveRaf) { cancelAnimationFrame(this._moveRaf); this._moveRaf = 0; }
      const e = this._pendingMove;
      this._pendingMove = null;
      if (e && this.drag) this._processMove(e);
    }

    _processMove(evt) {
      const d = this.drag;
      if (!d) return;
      const doc = this.getDoc();
      const flow = doc.flow;
      if (d.type === 'pan') {
        const dx = evt.clientX - d.sx, dy = evt.clientY - d.sy;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        if (d.moved) {
          this.view.x = d.view.x + dx;
          this.view.y = d.view.y + dy;
          this._applyView();
        }
        return;
      }
      const p = this._clientToWorld(evt.clientX, evt.clientY);
      if (d.type === 'drag') {
        let dx = p.x - d.start.x, dy = p.y - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) * this.view.k < 3) return;
        const firstMove = !d.moved;
        d.moved = true;
        if (firstMove) this._sound('pick');
        for (const [sid, st] of d.starts) {
          const n = this.nodeMap.get(sid);
          if (!n) continue;
          n.x = this._snap(st.x + dx, flow);
          n.y = this._snap(st.y + dy, flow);
          const g = this.nodeEls.get(sid);
          if (g) g.setAttribute('transform', `translate(${n.x} ${n.y})`);
        }
        this._updateEdgesForNodes(new Set(d.starts.keys()));
        this._renderOverlay();
        if (this.on.live) this.on.live();
        return;
      }
      if (d.type === 'resize') {
        const n = this.nodeMap.get(d.id);
        if (!n) return;
        n.w = clamp(this._snap(d.w0 + (p.x - d.start.x), flow), 70, 1600);
        n.h = clamp(this._snap(d.h0 + (p.y - d.start.y), flow), 44, 1200);
        d.changed = true;
        this.redrawNode(d.id);
        if (this.on.live) this.on.live();
        return;
      }
      if (d.type === 'connect') {
        const a = this._connectAnchor;
        const path = this.previewLayer.querySelector('.connect-preview');
        if (path) {
          const dx = p.x - a.x, dy = p.y - a.y;
          const dist = Math.hypot(dx, dy);
          const k = clamp(dist * 0.4, 20, 120);
          const c1x = a.x + a.nx * k, c1y = a.y + a.ny * k;
          const horiz = Math.abs(dx) > Math.abs(dy);
          const c2x = p.x - (horiz ? Math.sign(dx) * k : 0);
          const c2y = p.y - (horiz ? 0 : Math.sign(dy) * k);
          path.setAttribute('d', `M ${round(a.x)} ${round(a.y)} C ${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ${round(p.x)} ${round(p.y)}`);
        }
        // подсветка цели
        const el = document.elementFromPoint(evt.clientX, evt.clientY);
        const g = el && el.closest ? el.closest('.node') : null;
        const id = g ? g.dataset.id : null;
        if (id !== this._hoverTarget) {
          if (this._hoverTarget) {
            const prev = this.nodeEls.get(this._hoverTarget);
            if (prev) prev.classList.remove('drop-target');
          }
          this._hoverTarget = id;
          if (id) {
            const cur = this.nodeEls.get(id);
            if (cur) cur.classList.add('drop-target');
          }
        }
        return;
      }
      if (d.type === 'marquee') {
        const x = Math.min(d.start.x, p.x), y = Math.min(d.start.y, p.y);
        const w = Math.abs(p.x - d.start.x), h = Math.abs(p.y - d.start.y);
        d.rectEl.setAttribute('x', x); d.rectEl.setAttribute('y', y);
        d.rectEl.setAttribute('width', w); d.rectEl.setAttribute('height', h);
        d.end = p;
      }
    }

    _onUp(evt) {
      const d = this.drag;
      if (!d) return;
      this._flushMove();
      this.drag = null;
      const doc = this.getDoc();
      const flow = doc.flow;
      if (d.type === 'pan') {
        this.svg.classList.remove('panning');
        if (!d.moved && this.sel.kind !== 'none') this.clearSelection();
        return;
      }
      if (d.type === 'drag') {
        this.svg.classList.remove('dragging');
        if (d.moved) {
          this._sound('drop');
          if (this.on.commit) this.on.commit();
          if (this.on.change) this.on.change();
        }
        return;
      }
      if (d.type === 'resize') {
        if (d.changed) {
          this._sound('drop');
          if (this.on.commit) this.on.commit();
          if (this.on.change) this.on.change();
        }
        return;
      }
      if (d.type === 'connect') {
        this.svg.classList.remove('connecting');
        this.previewLayer.innerHTML = '';
        if (this._hoverTarget) {
          const prev = this.nodeEls.get(this._hoverTarget);
          if (prev) prev.classList.remove('drop-target');
          this._hoverTarget = null;
        }
        const el = document.elementFromPoint(evt.clientX, evt.clientY);
        const g = el && el.closest ? el.closest('.node') : null;
        if (g && g.dataset.id) {
          const toId = g.dataset.id;
          const edge = {
            id: uid('e'), from: d.from, to: toId, fromPort: d.side, toPort: 'auto',
            label: '', style: ['bezier', 'straight', 'step'].includes(flow.newEdgeStyle) ? flow.newEdgeStyle : 'bezier', color: '', width: 2, dash: 'none', arrow: 'end', animated: flow.newEdgeAnimated !== false, opacity: 1,
          };
          flow.edges.push(edge);
          this._sound('connect');
          this.selectEdge(edge.id);
          this.render();
          if (this.on.commit) this.on.commit();
          if (this.on.change) this.on.change();
        }
        return;
      }
      if (d.type === 'marquee') {
        this.previewLayer.innerHTML = '';
        const end = d.end;
        if (end) {
          const x1 = Math.min(d.start.x, end.x), x2 = Math.max(d.start.x, end.x);
          const y1 = Math.min(d.start.y, end.y), y2 = Math.max(d.start.y, end.y);
          const ids = flow.nodes.filter((n) => n.x < x2 && n.x + n.w > x1 && n.y < y2 && n.y + n.h > y1).map((n) => n.id);
          this.selectNodes(ids);
        }
      }
    }

    _onDbl(evt) {
      const target = evt.target;
      const nodeG = target.closest ? target.closest('.node') : null;
      if (nodeG) { this.startEdit(nodeG.dataset.id); return; }
      if (target.closest && target.closest('.edge')) return;
      if (target.closest && target.closest('.resize-handle')) return;
      const doc = this.getDoc();
      const flow = doc.flow;
      const p = this._clientToWorld(evt.clientX, evt.clientY);
      const node = this._newNode(this._snap(p.x - 90, flow), this._snap(p.y - 34, flow));
      flow.nodes.push(node);
      this._sound('pop');
      this.sel = { kind: 'node', ids: new Set([node.id]), edgeId: null };
      this.render();
      if (this.on.commit) this.on.commit();
      if (this.on.change) this.on.change();
      this._emitSelect();
      this.startEdit(node.id);
    }

    /* ---------------- Редактирование текста ---------------- */

    startEdit(id) {
      const doc = this.getDoc();
      const idx = doc.flow.nodes.findIndex((n) => n.id === id);
      if (idx < 0) return;
      const node = doc.flow.nodes[idx];
      this._endEdit(false);
      this.selectNode(id);
      if (!this.editorEl) {
        this.editorEl = document.createElement('textarea');
        this.editorEl.className = 'inline-editor';
        this.editorEl.spellcheck = false;
        this.container.appendChild(this.editorEl);
        this.editorEl.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this._commitEditor(); }
          else if (e.key === 'Escape') { e.preventDefault(); this._endEdit(false); }
        });
        this.editorEl.addEventListener('blur', () => { if (this.editorEl && this.editingId) this._commitEditor(); });
      }
      this.editingId = id;
      this._editingOriginal = node.text;
      const g = this.nodeEls.get(id);
      if (g) g.classList.add('editing');
      const palette = this.palette || Schema.PALETTES.aurora;
      const fill = node.fill || palette.colors[idx % palette.colors.length];
      const k = this.view.k;
      const ta = this.editorEl;
      ta.value = node.text;
      Object.assign(ta.style, {
        display: 'block',
        left: (this.view.x + node.x * k) + 'px',
        top: (this.view.y + node.y * k) + 'px',
        width: (node.w * k) + 'px',
        height: (node.h * k) + 'px',
        fontSize: Math.max(9, node.fontSize * k) + 'px',
        fontWeight: node.bold ? '700' : '500',
        color: node.textColor || readableOn(fill),
        lineHeight: '1.28',
      });
      ta.style.paddingTop = Math.max(2, node.h * k * 0.5 - node.fontSize * k * 0.8) + 'px';
      ta.focus();
      ta.select();
    }

    _commitEditor() {
      if (!this.editorEl || !this.editingId) return;
      const id = this.editingId;
      const value = this.editorEl.value;
      this._endEdit(true);
      if (value === this._editingOriginal) return;
      const doc = this.getDoc();
      const node = doc.flow.nodes.find((n) => n.id === id);
      if (!node) return;
      node.text = value;
      this.render();
      if (this.on.commit) this.on.commit();
      if (this.on.change) this.on.change();
      this._emitSelect();
    }

    _endEdit(keepValue) {
      if (this.editorEl) this.editorEl.style.display = 'none';
      if (this.editingId) {
        const g = this.nodeEls.get(this.editingId);
        if (g) g.classList.remove('editing');
        const doc = this.getDoc();
        const node = doc.flow.nodes.find((n) => n.id === this.editingId);
        if (node && keepValue === false) node.text = this._editingOriginal;
      }
      this.editingId = null;
    }

    /* ---------------- Экспорт ---------------- */

    buildExportSVG() {
      const doc = this.getDoc();
      const flow = doc.flow;
      const clone = this.svg.cloneNode(true);
      clone.querySelectorAll('.ports, .overlay, .preview-layer, .edge-runner, .resize-handle').forEach((el) => el.remove());
      const world = clone.querySelector('.world');
      const bgRect = clone.querySelector('.flow-bg-rect');
      const gridRect = clone.querySelector('.flow-grid');

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      flow.nodes.forEach((n) => {
        minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h);
      });
      if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 800; maxY = 560; }
      const pad = 84;
      minX -= pad; minY -= pad; maxX += pad; maxY += pad;
      const bw = Math.max(320, maxX - minX), bh = Math.max(220, maxY - minY);

      const bg = this.theme === 'dark' ? '#0b1020' : '#f5f7fe';
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', bw);
      clone.setAttribute('height', bh);
      clone.setAttribute('viewBox', `${round(minX, 2)} ${round(minY, 2)} ${round(bw, 2)} ${round(bh, 2)}`);
      clone.removeAttribute('class');
      if (world) world.removeAttribute('transform');
      if (bgRect) {
        bgRect.setAttribute('x', minX); bgRect.setAttribute('y', minY);
        bgRect.setAttribute('width', bw); bgRect.setAttribute('height', bh);
        bgRect.setAttribute('fill', bg);
      }
      if (gridRect) {
        gridRect.setAttribute('x', minX); gridRect.setAttribute('y', minY);
        gridRect.setAttribute('width', bw); gridRect.setAttribute('height', bh);
      }
      // Экспорт не должен зависеть от незавершённой анимации появления связей.
      clone.querySelectorAll('.edge-line').forEach((line) => {
        line.style.strokeDasharray = '';
        line.style.strokeDashoffset = '';
        const me = line.getAttribute('data-marker-end');
        const ms = line.getAttribute('data-marker-start');
        if (me) line.setAttribute('marker-end', me); else line.removeAttribute('marker-end');
        if (ms) line.setAttribute('marker-start', ms); else line.removeAttribute('marker-start');
      });
      clone.querySelectorAll('.edge-runner').forEach((el) => el.remove());
      clone.querySelectorAll('.edge.selected').forEach((g) => g.classList.remove('selected'));
      // селектор-стили не нужны — все атрибуты инлайновые
      const str = new XMLSerializer().serializeToString(clone);
      return { svg: str, width: bw, height: bh, background: bg, theme: this.theme };
    }
  }

  window.FlowEditor = FlowEditor;
})();
