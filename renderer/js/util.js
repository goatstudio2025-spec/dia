/* Диа — общие утилиты */
(function () {
  let uidCounter = 0;

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k === 'attrs') for (const [a, b] of Object.entries(v)) node.setAttribute(a, b);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value') node.value = v;
        else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'readOnly') node[k] = !!v;
        else node.setAttribute(k, v);
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c === undefined || c === null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  const NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, ...children) {
    const node = document.createElementNS(NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'on' && typeof v === 'object') { for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn); }
        else node.setAttribute(k, v);
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c === undefined || c === null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const uid = (p) => `${p || 'id'}${(++uidCounter).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const deepClone = (o) => JSON.parse(JSON.stringify(o));
  const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

  function debounce(fn, ms) {
    let t = 0;
    const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
    wrapped.cancel = () => clearTimeout(t);
    wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
    return wrapped;
  }

  function isHex(c) { return typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim()); }
  function hexToRgb(hex) {
    let h = String(hex || '').trim().replace('#', '');
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    if (h.length !== 6 || /[^0-9a-f]/i.test(h)) return { r: 124, g: 58, b: 237 };
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function rgbToHex(r, g, b) {
    const p = (x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0');
    return '#' + p(r) + p(g) + p(b);
  }
  function withAlpha(hex, a) {
    if (!isHex(hex)) return hex;
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }
  function mixHex(a, b, t) {
    if (!isHex(a) || !isHex(b)) return a;
    const A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(lerp(A.r, B.r, t), lerp(A.g, B.g, t), lerp(A.b, B.b, t));
  }
  function darken(hex, amt) { return mixHex(hex, '#000000', amt); }
  function lighten(hex, amt) { return mixHex(hex, '#ffffff', amt); }
  function readableOn(hex) {
    if (!isHex(hex)) return '#ffffff';
    const { r, g, b } = hexToRgb(hex);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#0f172a' : '#ffffff';
  }

  const ease = {
    linear: (t) => t,
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    outQuart: (t) => 1 - Math.pow(1 - t, 4),
    outQuint: (t) => 1 - Math.pow(1 - t, 5),
    outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    softBack: (t) => { const c1 = 1.1, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    inOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
    smooth: (t) => t * t * (3 - 2 * t),
  };

  /** Простой планировщик rAF-анимаций с ключом (повторный запуск отменяет прежний) */
  const timelines = new Map();
  function tween(key, { duration = 700, delay = 0, easeFn = ease.outCubic, onUpdate, onDone }) {
    if (timelines.has(key)) cancelAnimationFrame(timelines.get(key));
    const start = performance.now() + delay;
    let done = false;
    const step = (now) => {
      if (now < start) { timelines.set(key, requestAnimationFrame(step)); return; }
      const raw = duration <= 0 ? 1 : clamp((now - start) / duration, 0, 1);
      onUpdate(easeFn(raw), raw);
      if (raw < 1) timelines.set(key, requestAnimationFrame(step));
      else { timelines.delete(key); done = true; if (onDone) onDone(); }
    };
    timelines.set(key, requestAnimationFrame(step));
    return () => { if (!done) { cancelAnimationFrame(timelines.get(key)); timelines.delete(key); } };
  }

  const LOCALE_MAP = { ru: 'ru-RU', en: 'en-US', es: 'es-ES', de: 'de-DE', fr: 'fr-FR', pt: 'pt-BR', zh: 'zh-CN', tr: 'tr-TR' };
  let curLocale = 'ru-RU';
  let numFmt = new Intl.NumberFormat(curLocale, { maximumFractionDigits: 2 });
  let numFmt1 = new Intl.NumberFormat(curLocale, { maximumFractionDigits: 1 });
  let numFmt0 = new Intl.NumberFormat(curLocale, { maximumFractionDigits: 0 });
  let compactFmt = null;

  function setLocale(code) {
    curLocale = LOCALE_MAP[code] || 'en-US';
    numFmt = new Intl.NumberFormat(curLocale, { maximumFractionDigits: 2 });
    numFmt1 = new Intl.NumberFormat(curLocale, { maximumFractionDigits: 1 });
    numFmt0 = new Intl.NumberFormat(curLocale, { maximumFractionDigits: 0 });
    try { compactFmt = new Intl.NumberFormat(curLocale, { notation: 'compact', maximumFractionDigits: 1 }); } catch (e) { compactFmt = null; }
  }

  function fmtNum(v, compact) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    if (compact && Math.abs(v) >= 100000) {
      if (compactFmt) return compactFmt.format(v);
      if (Math.abs(v) >= 1e9) return numFmt1.format(v / 1e9).replace(',', '.') + ' B';
      if (Math.abs(v) >= 1e6) return numFmt1.format(v / 1e6).replace(',', '.') + ' M';
      return numFmt0.format(v / 1000) + 'K';
    }
    return Number.isInteger(v) ? numFmt0.format(v) : numFmt.format(v);
  }

  function niceMax(v) {
    if (!(v > 0)) return 1;
    const exp = Math.floor(Math.log10(v));
    const base = 10 ** exp;
    const f = v / base;
    let nf;
    if (f <= 1) nf = 1;
    else if (f <= 2) nf = 2;
    else if (f <= 2.5) nf = 2.5;
    else if (f <= 5) nf = 5;
    else nf = 10;
    return nf * base;
  }

  /** Перенос текста по словам (оценка ширины символа) */
  function wrapText(text, maxWidth, fontSize, bold) {
    const str = String(text == null ? '' : text);
    const factor = bold ? 0.60 : 0.565;
    const cw = fontSize * factor;
    const maxChars = Math.max(2, Math.floor(maxWidth / cw));
    const out = [];
    for (const para of str.split('\n')) {
      if (para === '') { out.push(''); continue; }
      const words = para.split(/\s+/);
      let line = '';
      for (let w of words) {
        if (w.length > maxChars) {
          if (line) { out.push(line); line = ''; }
          while (w.length > maxChars) { out.push(w.slice(0, maxChars)); w = w.slice(maxChars); }
        }
        if (!line) line = w;
        else if ((line + ' ' + w).length <= maxChars) line += ' ' + w;
        else { out.push(line); line = w; }
      }
      if (line) out.push(line);
    }
    return out.length ? out : [''];
  }

  function truncate(text, max) {
    const s = String(text == null ? '' : text);
    return s.length > max ? s.slice(0, Math.max(0, max - 1)) + '…' : s;
  }

  function escapeXml(s) {
    return String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  }

  function parseNumList(str) {
    return String(str || '')
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(',', '.'))
      .filter((s) => s !== '')
      .map((s) => Number(s));
  }

  function downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  window.U = {
    el, svg, clamp, lerp, uid, deepClone, round, debounce, isHex, hexToRgb, rgbToHex,
    withAlpha, mixHex, darken, lighten, readableOn, ease, tween, fmtNum, niceMax,
    wrapText, truncate, escapeXml, parseNumList, downloadBlob, setLocale,
  };
})();
