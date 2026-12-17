/* Автотесты «Диа»: запускаются через `electron dev-test.js` */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const root = __dirname;
const shotsDir = path.join(root, 'shots');
fs.mkdirSync(shotsDir, { recursive: true });

let failed = 0;
let passed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra).slice(0, 600) : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1480, height: 920, show: false, backgroundColor: '#0a0e1c',
    webPreferences: {
      preload: path.join(root, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  const errors = [];
  win.webContents.on('console-message', (...args) => {
    const e = args[0];
    let level, message;
    if (e && typeof e === 'object' && e.message !== undefined) { level = e.level; message = e.message; }
    else { level = args[1]; message = args[2]; }
    if (level === 'error' || level === 3 || level === 'warning' && /Uncaught/i.test(String(message))) errors.push(String(message));
  });
  win.webContents.on('render-process-gone', (e, d) => console.log('RENDER GONE', JSON.stringify(d)));

  const js = (fn, ...args) => win.webContents.executeJavaScript(`(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`, true);
  const shot = async (name) => {
    await win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))', true);
    await win.webContents.capturePage();
    await sleep(140);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(shotsDir, name), img.toPNG());
  };
  const clickSel = (sel) => js((s) => { const el = document.querySelector(s); if (!el) return false; el.click(); return true; }, sel);

  await win.loadFile(path.join(root, 'renderer', 'index.html'), { query: { lang: 'ru' } });
  await sleep(1700);

  try {
    /* ---------- 1. Загрузка ---------- */
    const boot = await js(() => {
      const d = window.__diag.getDoc();
      return {
        hasDiag: !!window.__diag, mode: d.mode, title: d.title,
        nodes: d.flow.nodes.length, edges: d.flow.edges.length,
        svgNodes: document.querySelectorAll('#flowStage .node').length,
        svgEdges: document.querySelectorAll('#flowStage .edge').length,
        edgeLines: Array.from(document.querySelectorAll('#flowStage .edge-line')).filter(p => (p.getAttribute('d') || '').length > 5).length,
        edgeLabels: document.querySelectorAll('#flowStage .edge-label').length,
        markers: document.querySelectorAll('#flowStage defs marker').length,
        grads: document.querySelectorAll('#flowStage defs linearGradient').length,
        runners: document.querySelectorAll('#flowStage .edge-runner').length,
        propsSections: document.querySelectorAll('#panelProps .prop-section').length,
        jsonValid: (() => { try { const j = JSON.parse(document.getElementById('jsonEditor').value); return j.mode === 'flow' && j.flow.nodes.length === d.flow.nodes.length; } catch (e) { return false; } })(),
        stat: document.getElementById('statCount').textContent,
        titleInput: document.getElementById('docTitle').value,
        zoom: document.getElementById('zoomLabel').textContent,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        overflowY: document.documentElement.scrollHeight > window.innerHeight + 1,
        emptyHidden: document.getElementById('flowEmpty').classList.contains('hidden'),
        visibleNodes: Array.from(document.querySelectorAll('#flowStage .node')).map(g => { const r = g.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }),
      };
    });
    console.log('boot:', JSON.stringify(boot).slice(0, 700));
    check('приложение загрузилось, документ создан', boot.hasDiag && boot.mode === 'flow' && boot.nodes === 7 && boot.edges === 7);
    check('SVG: 7 блоков и 7 связей отрисованы', boot.svgNodes === 7 && boot.svgEdges === 7 && boot.edgeLines === 7);
    check('видны подписи связей, маркеры-стрелки, градиенты, бегущие точки', boot.edgeLabels === 3 && boot.markers >= 4 && boot.grads >= 3 && boot.runners === 7, { labels: boot.edgeLabels, markers: boot.markers, grads: boot.grads, runners: boot.runners });
    check('панель свойств и JSON синхронизированы', boot.propsSections >= 3 && boot.jsonValid && /Блоков: 7/.test(boot.stat));
    check('заголовок и масштаб отображаются', boot.titleInput === 'Обработка заказа' && /%$/.test(boot.zoom));
    check('нет переполнения окна', !boot.overflowX && !boot.overflowY);
    check('все блоки видны в пределах холста', boot.visibleNodes.every(([l, t, w, h]) => l >= 0 && t >= 0 && w > 20 && h > 10), boot.visibleNodes);
    await shot('01-flow-dark.png');

    /* ---------- 2. Компоновка ---------- */
    const layout = await js(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const issues = [];
      const inView = (sel) => {
        const el = document.querySelector(sel);
        if (!el) { issues.push('нет ' + sel); return; }
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1 || r.width === 0 || r.height === 0) issues.push(`${sel}: ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      };
      ['#btnTemplates', '#btnOpen', '#btnSave', '#btnExport', '#btnTheme', '#btnUndo', '#btnRedo', '.sidebar', '#flowStage', '#flowToolbar', '#zoomControls'].forEach(inView);
      const els = Array.from(document.querySelectorAll('.topbar > *')).map((e) => ({ sel: e.className || e.id, r: e.getBoundingClientRect() }));
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        const a = els[i].r, b = els[j].r;
        if (a.right > b.left + 1 && b.right > a.left + 1) issues.push('overlap topbar: ' + els[i].sel + ' / ' + els[j].sel);
      }
      const act = Array.from(document.querySelectorAll('.top-actions > *')).map((e) => ({ sel: e.id || e.className, r: e.getBoundingClientRect() }));
      for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
        const a = act[i].r, b = act[j].r;
        if (a.right > b.left + 1 && b.right > a.left + 1) issues.push('overlap actions: ' + act[i].sel + ' / ' + act[j].sel);
      }
      const stage = document.getElementById('flowStage').getBoundingClientRect();
      const out = Array.from(document.querySelectorAll('#flowStage .node')).map((g) => g.getBoundingClientRect()).filter((r) => r.left < stage.left - 2 || r.right > stage.right + 2 || r.bottom > stage.bottom + 2 || r.top < stage.top + 40).length;
      return { issues, out, stage: [Math.round(stage.width), Math.round(stage.height)] };
    });
    check('шапка, сайдбар и холст вписываются в окно без наложений', layout.issues.length === 0, layout.issues);
    check('блоки не заезжают под панель инструментов', layout.out === 0, layout);
    check('размер холста достаточный', layout.stage[0] > 600 && layout.stage[1] > 450, layout.stage);

    /* ---------- 3. Свойства блока ---------- */
    const selRes = await js(() => {
      const D = window.__diag; D.flow.selectNode('pack');
      const panel = document.getElementById('panelProps');
      const ta = panel.querySelector('textarea.area');
      return {
        ctx: !!panel.querySelector('.prop-context'), ctxName: (panel.querySelector('.pc-name') || {}).textContent,
        taValue: ta && ta.value, rings: document.querySelectorAll('#flowStage .sel-ring').length,
        handle: document.querySelectorAll('#flowStage .resize-handle').length,
        sections: panel.querySelectorAll('.prop-section').length,
      };
    });
    check('выделение блока: свойства и рамка с ручкой ресайза', selRes.ctx && selRes.ctxName === 'Блок' && selRes.taValue === 'Собрать и отправить' && selRes.rings === 1 && selRes.handle === 1 && selRes.sections >= 4, selRes);

    const editRes = await js(async () => {
      const D = window.__diag;
      const panel = document.getElementById('panelProps');
      const ta = panel.querySelector('textarea.area');
      const n0 = D.getDoc().flow.nodes.find((x) => x.id === 'pack');
      const init = { shape: n0.shape, fill: n0.fill, fontSize: n0.fontSize, text: n0.text };
      ta.value = 'Собрать, упаковать\nи отправить';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const n = D.getDoc().flow.nodes.find((x) => x.id === 'pack');
      const svgText = document.querySelector('#flowStage .node[data-id="pack"] .node-text').textContent;
      // размер шрифта через range в поле «Размер шрифта»
      const fontField = Array.from(panel.querySelectorAll('.field')).find((f) => /Размер шрифта/.test(f.querySelector('.field-label').textContent));
      const range = fontField.querySelector('input[type=range]');
      const before = n.fontSize;
      range.value = String(before + 3); range.dispatchEvent(new Event('input', { bubbles: true }));
      const afterFont = n.fontSize;
      D.renderProps();
      // скругление -> форма
      const shapeBtn = panel.querySelectorAll('.shape-btn')[3];
      shapeBtn.click();
      const shape = D.getDoc().flow.nodes.find((x) => x.id === 'pack').shape;
      // цвет заливки
      const colorInput = panel.querySelector('input[type=color]');
      colorInput.value = '#ff3366'; colorInput.dispatchEvent(new Event('input', { bubbles: true }));
      const fill = D.getDoc().flow.nodes.find((x) => x.id === 'pack').fill;
      const swatchText = panel.querySelector('.color-hex').textContent;
      await new Promise((r) => setTimeout(r, 700));
      const h1 = D.state();
      D.undo(); const afterUndoFill = D.getDoc().flow.nodes.find((x) => x.id === 'pack').fill;
      D.redo(); const afterRedoFill = D.getDoc().flow.nodes.find((x) => x.id === 'pack').fill;
      D.undo(); D.undo(); D.undo();
      const finalNode = D.getDoc().flow.nodes.find((x) => x.id === 'pack');
      return { text: n.text, svgText, before, afterFont, shape, fill, swatchText, h1, afterUndoFill, afterRedoFill, init, restored: { shape: finalNode.shape, fill: finalNode.fill, fontSize: finalNode.fontSize, text: finalNode.text } };
    });
    check('текст блока меняется из панели и переносится в SVG', /упаковать/.test(editRes.text) && /упаковать/.test(editRes.svgText), editRes);
    check('размер шрифта, форма и цвет применяются', editRes.afterFont === editRes.before + 3 && editRes.shape === 'diamond' && editRes.fill === '#ff3366' && editRes.swatchText === '#ff3366', editRes);
    check('история: отмена и повтор работают', editRes.afterUndoFill !== '#ff3366' && editRes.afterRedoFill === '#ff3366' && editRes.restored.fill === editRes.init.fill && editRes.restored.shape === editRes.init.shape && editRes.restored.fontSize === editRes.init.fontSize && editRes.restored.text === editRes.init.text, { restored: editRes.restored, init: editRes.init });

    /* ---------- 4. Перетаскивание, зум, соединение ---------- */
    const dragRes = await js(async () => {
      const D = window.__diag;
      D.flow.clearSelection();
      const n = D.getDoc().flow.nodes.find((x) => x.id === 'order');
      const k = D.flow.view.k;
      const before = { x: n.x, y: n.y };
      const shape = document.querySelector('#flowStage .node[data-id="order"] .node-shape');
      const r = shape.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      shape.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, button: 0, pointerId: 1 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx + 70, clientY: cy + 46, pointerId: 1 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx + 70, clientY: cy + 46, pointerId: 1 }));
      const after = { x: n.x, y: n.y };
      const selected = D.flow.getSelectionInfo().kind;
      const h = D.state();
      return { before, after, k, expDx: 70 / k, expDy: 46 / k, dx: after.x - before.x, dy: after.y - before.y, selected, h, snapX: after.x % 10, snapY: after.y % 10 };
    });
    check('перетаскивание блока мышью со снапом к сетке', Math.abs(dragRes.dx - dragRes.expDx) <= 10.5 && Math.abs(dragRes.dy - dragRes.expDy) <= 10.5 && dragRes.snapX === 0 && dragRes.snapY === 0 && dragRes.selected === 'node', dragRes);
    await js(() => { const D = window.__diag; D.undo(); });

    const zoomRes = await js(async () => {
      const D = window.__diag; D.flow.fit(false);
      const svg = document.querySelector('#flowStage .flow-svg');
      const k0 = D.flow.view.k;
      const r = svg.getBoundingClientRect();
      svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -300, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      // зум теперь плавный — ждём завершения анимации
      await new Promise((res) => setTimeout(res, 420));
      const k1 = D.flow.view.k;
      const label = document.getElementById('zoomLabel').textContent;
      return { k0, k1, label, expected: Math.round(k1 * 100) + '%' };
    });
    check('колесо мыши плавно меняет масштаб холста', zoomRes.k1 > zoomRes.k0 * 1.2 && zoomRes.label === zoomRes.expected, zoomRes);
    await js(() => window.__diag.flow.fit(false));

    const connectRes = await js(async () => {
      const D = window.__diag;
      const before = D.getDoc().flow.edges.length;
      const port = document.querySelector('#flowStage .node[data-id="start"] .port[data-port="r"]');
      const shape = document.querySelector('#flowStage .node[data-id="order"] .node-shape');
      const pr = port.getBoundingClientRect(), sr = shape.getBoundingClientRect();
      const px = pr.left + pr.width / 2, py = pr.top + pr.height / 2;
      const tx = sr.left + sr.width / 2, ty = sr.top + sr.height / 2;
      port.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: px, clientY: py, button: 0, pointerId: 2 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: (px + tx) / 2, clientY: (py + ty) / 2, pointerId: 2 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: tx, clientY: ty, pointerId: 2 }));
      const preview = !!document.querySelector('.connect-preview');
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: tx, clientY: ty, pointerId: 2 }));
      await new Promise((r) => setTimeout(r, 120));
      const edges = D.getDoc().flow.edges;
      const created = edges[edges.length - 1];
      const sel = D.flow.getSelectionInfo();
      const panelIsEdge = !!document.querySelector('#panelProps .pc-name') && document.querySelector('#panelProps .pc-name').textContent === 'Связь';
      // удалить созданную связь клавишей Delete
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      const afterDel = D.getDoc().flow.edges.length;
      return { before, after: edges.length, created: created && { from: created.from, to: created.to, fromPort: created.fromPort }, selKind: sel.kind, panelIsEdge, preview, afterDel, svgEdges: document.querySelectorAll('#flowStage .edge').length };
    });
    check('создание связи протяжкой от порта к блоку', connectRes.after === connectRes.before + 1 && connectRes.created.from === 'start' && connectRes.created.to === 'order' && connectRes.preview && connectRes.selKind === 'edge' && connectRes.panelIsEdge, connectRes);
    check('удаление связи клавишей Delete', connectRes.afterDel === connectRes.before && connectRes.svgEdges === connectRes.before, connectRes);

    const edgeEdit = await js(async () => {
      const D = window.__diag;
      const e = D.getDoc().flow.edges[0];
      const initStyle = e.style;
      D.flow.selectEdge(e.id);
      const panel = document.getElementById('panelProps');
      const inp = panel.querySelector('input[type=text]');
      inp.value = 'старт'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      const segBtns = panel.querySelectorAll('.seg-btn');
      // форма линии: третья кнопка "Угол"
      segBtns[2].click();
      const e2 = D.getDoc().flow.edges[0];
      const labelInSvg = Array.from(document.querySelectorAll('#flowStage .edge-label text')).map(t => t.textContent);
      await new Promise((r) => setTimeout(r, 700));
      const h = D.state();
      D.undo();
      const e3 = D.getDoc().flow.edges[0];
      const edgesAfterUndo = D.getDoc().flow.edges.length;
      return { label: e2.label, style: e2.style, initStyle, labelInSvg, h, restored: { label: e3.label, style: e3.style }, edgesAfterUndo };
    });
    check('редактирование подписи и формы связи', edgeEdit.label === 'старт' && edgeEdit.style === 'step' && edgeEdit.labelInSvg.includes('старт') && edgeEdit.edgesAfterUndo === 7, edgeEdit);
    check('отмена правок связи', edgeEdit.restored.label === '' && edgeEdit.restored.style === edgeEdit.initStyle, edgeEdit.restored);

    /* ---------- 5. Двойной клик: новый блок и ввод текста ---------- */
    const dblRes = await js(async () => {
      const D = window.__diag;
      const svg = document.querySelector('#flowStage .flow-svg');
      const r = svg.getBoundingClientRect();
      const x = r.left + r.width * 0.5, y = r.top + r.height * 0.82;
      D.flow.clearSelection();
      svg.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y }));
      await new Promise((res) => setTimeout(res, 60));
      const count = D.getDoc().flow.nodes.length;
      const editor = document.querySelector('.inline-editor');
      const visible = editor && editor.style.display !== 'none';
      const focused = editor && document.activeElement === editor;
      if (editor) {
        editor.value = 'Проверка ввода';
        editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      }
      const node = D.getDoc().flow.nodes[D.getDoc().flow.nodes.length - 1];
      const editorGone = document.querySelector('.inline-editor').style.display === 'none';
      D.flow.deleteSelection();
      const countAfter = D.getDoc().flow.nodes.length;
      return { count, visible, focused, text: node.text, editorGone, countAfter };
    });
    check('двойной клик по холсту создаёт блок и открывает ввод текста', dblRes.count === 8 && dblRes.visible && dblRes.focused && dblRes.text === 'Проверка ввода' && dblRes.editorGone, dblRes);
    check('удаление блока из панели/клавишей уменьшает счётчик', dblRes.countAfter === 7, dblRes);

    const autoLayout = await js(async () => {
      const D = window.__diag;
      document.getElementById('btnArrange').click();
      await new Promise((r) => setTimeout(r, 80));
      const ns = D.getDoc().flow.nodes;
      const levels = ns.map(n => Math.round(n.x));
      return { count: ns.length, uniqueX: new Set(levels).size, snapped: ns.every(n => n.x % 10 === 0 && n.y % 10 === 0) };
    });
    check('кнопка «Упорядочить» раскладывает блоки по уровням', autoLayout.count === 7 && autoLayout.uniqueX >= 2 && autoLayout.snapped, autoLayout);
    await js(() => { const D = window.__diag; while (D.state().hIndex > 0) D.undo(); });

    /* ---------- 6. Шаблоны ---------- */
    const tplNames = await js(() => Array.from(document.querySelectorAll('#templatesPopover .tpl-item .tpl-name')).map((n) => n.textContent));
    check('в меню шаблонов 12 шаблонов', tplNames.length === 12, tplNames);
    let tplIdx = 0;
    for (const name of tplNames) {
      const info = await js(async (idx) => {
        document.querySelectorAll('#templatesPopover .tpl-item')[idx].click();
        await new Promise((r) => setTimeout(r, 1250));
        const D = window.__diag;
        const d = D.getDoc();
        const res = { mode: d.mode, title: d.title, kind: d.chart.kind };
        if (d.mode === 'flow') {
          res.nodes = d.flow.nodes.length;
          res.svgNodes = document.querySelectorAll('#flowStage .node').length;
          res.svgEdges = document.querySelectorAll('#flowStage .edge').length;
          res.edges = d.flow.edges.length;
          res.markers = document.querySelectorAll('#flowStage defs marker').length;
          res.stageHidden = document.getElementById('flowStage').classList.contains('hidden');
          res.emptyShown = !document.getElementById('flowEmpty').classList.contains('hidden');
        } else {
          res.series = d.chart.series.length; res.labels = d.chart.labels.length;
          res.bars = document.querySelectorAll('#chartStage .bar-shape').length;
          res.lines = document.querySelectorAll('#chartStage .line-path').length;
          res.slices = document.querySelectorAll('#chartStage .pie-slice').length;
          res.radar = document.querySelectorAll('#chartStage .radar-shape').length;
          res.areas = document.querySelectorAll('#chartStage .area-fill').length;
          res.empty = !!document.querySelector('#chartStage .chart-empty');
          res.svg = !!document.querySelector('#chartStage .chart-svg');
          res.kind = d.chart.kind;
        }
        return res;
      }, tplIdx);
      let ok;
      if (name === 'Пустая схема') ok = info.mode === 'flow' && info.nodes === 0 && info.svgNodes === 0 && !info.stageHidden && info.emptyShown === true;
      else if (info.mode === 'flow') ok = info.svgNodes === info.nodes && info.nodes > 0 && info.svgEdges === info.edges && info.edges > 0 && info.markers > 0 && !info.stageHidden;
      else ok = info.svg && !info.empty && info.series > 0 && info.labels > 0 && (info.bars + info.lines + info.slices + info.radar) > 0;
      check(`шаблон «${name}» отрисован (${info.mode}${info.kind ? ' · ' + info.kind : ''})`, ok, info);
      if (name === 'Продажи по месяцам') await shot('02-chart-bar.png');
      if (name === 'Трафик сайта') await shot('03-chart-area.png');
      if (name === 'Доли рынка') await shot('04-chart-donut.png');
      if (name === 'Навыки команды') await shot('05-chart-radar.png');
      if (name === 'Архитектура приложения') await shot('06-flow-arch.png');
      tplIdx++;
    }

    /* ---------- 7. Интерактив графиков ---------- */
    const chartInteract = await js(async () => {
      const D = window.__diag;
      document.querySelectorAll('#templatesPopover .tpl-item')[4].click(); // Продажи по месяцам
      await new Promise((r) => setTimeout(r, 1100));
      const barsAll = document.querySelectorAll('#chartStage .bar-shape').length;
      // тултип
      const bar = document.querySelector('#chartStage .bar-shape');
      bar.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, clientX: 400, clientY: 300 }));
      const tip = document.querySelector('#chartStage .chart-tip');
      const tipShown = tip.classList.contains('show');
      const tipText = tip.textContent;
      bar.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }));
      const tipHidden = !tip.classList.contains('show');
      // высота столбцов после анимации
      const bb = bar.getBoundingClientRect();
      const barHeightOk = bb.height > 5;
      // клик по легенде скрывает ряд
      const legend = document.querySelector('#chartStage .legend-item');
      legend.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const barsAfterLegend = document.querySelectorAll('#chartStage .bar-shape').length;
      // вернуть
      const legend2 = document.querySelector('#chartStage .legend-item.off');
      if (legend2) legend2.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const barsRestored = document.querySelectorAll('#chartStage .bar-shape').length;
      // тултип плитки
      return { barsAll, tipShown, tipText, tipHidden, barHeightOk, barsAfterLegend, barsRestored, barW: Math.round(bb.width), barH: Math.round(bb.height) };
    });
    check('столбчатая диаграмма: 16 столбцов и анимация завершена', chartInteract.barsAll === 16 && chartInteract.barHeightOk, chartInteract);
    check('подсказка при наведении появляется и исчезает', chartInteract.tipShown && /2025/.test(chartInteract.tipText) && /Янв/.test(chartInteract.tipText) && chartInteract.tipHidden, chartInteract.tipText);
    check('клик по легенде скрывает и возвращает ряд', chartInteract.barsAfterLegend === 8 && chartInteract.barsRestored === 16, chartInteract);

    const kinds = await js(async () => {
      const D = window.__diag;
      // универсальные данные: 2 ряда, 6 категорий, положительные
      D.applyParsed({ mode: 'chart', title: 'Тест типов', chart: { kind: 'bar', title: 'Проверка всех типов', labels: ['A', 'B', 'C', 'D', 'E', 'F'], series: [{ name: 'Первый', values: [12, 20, 15, 28, 22, 30], color: '' }, { name: 'Второй', values: [8, 14, 18, 12, 20, 16], color: '' }] } }, {});
      await new Promise((r) => setTimeout(r, 1100));
      const out = {};
      const btns = Array.from(document.querySelectorAll('#chartKinds .chip-btn'));
      for (const b of btns) {
        const kind = b.dataset.kind;
        b.click();
        await new Promise((r) => setTimeout(r, 350));
        document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* ignore */ } });
        await new Promise((r) => setTimeout(r, 160));
        const q = (s) => document.querySelectorAll('#chartStage ' + s).length;
        const areaOp = kind === 'area' ? getComputedStyle(document.querySelector('#chartStage .area-fill')).opacity : null;
        const ptsOp = kind === 'area' || kind === 'line' ? getComputedStyle(document.querySelector('#chartStage .line-points')).opacity : null;
        const lineDash = kind === 'line' || kind === 'area' ? getComputedStyle(document.querySelector('#chartStage .line-path')).strokeDashoffset : null;
        out[kind] = { bars: q('.bar-shape'), lines: q('.line-path'), areas: q('.area-fill'), slices: q('.pie-slice'), radar: q('.radar-shape'), legend: q('.legend-item'), empty: !!document.querySelector('#chartStage .chart-empty'), active: b.classList.contains('active'), areaOp, ptsOp, lineDash };
        if (kind === 'donut') await new Promise((r) => setTimeout(r, 10));
      }
      return out;
    });
    check('тип bar: 12 столбцов, легенда', kinds.bar.bars === 12 && kinds.bar.legend === 2 && kinds.bar.active, kinds.bar);
    check('тип hbar: 12 горизонтальных столбцов', kinds.hbar.bars === 12 && kinds.hbar.active, kinds.hbar);
    check('тип line: 2 линии', kinds.line.lines === 2 && kinds.line.active && !kinds.line.empty, kinds.line);
    check('тип area: 2 линии + 2 области, заливка и точки видимы после анимации', kinds.area.lines === 2 && kinds.area.areas === 2 && kinds.area.active && kinds.area.areaOp === '1' && kinds.area.ptsOp === '1' && (kinds.area.lineDash === '0px' || kinds.area.lineDash === '0'), kinds.area);
    check('тип line: точки видимы после анимации', kinds.line.ptsOp === '1' && (kinds.line.lineDash === '0px' || kinds.line.lineDash === '0'), kinds.line);
    check('тип pie: 6 секторов', kinds.pie.slices === 6 && kinds.pie.active, kinds.pie);
    check('тип donut: 6 секторов', kinds.donut.slices === 6 && kinds.donut.active, kinds.donut);
    check('тип radar: 2 многоугольника', kinds.radar.radar === 2 && kinds.radar.legend === 2 && kinds.radar.active, kinds.radar);
    await clickSel('#chartKinds .chip-btn[data-kind="donut"]');
    await sleep(1000);
    await shot('07-chart-donut-test.png');

    /* ---------- 8. Панель данных графика ---------- */
    const dataPanel = await js(async () => {
      const D = window.__diag;
      const panel = document.getElementById('panelProps');
      const labelsEl = panel.querySelector('textarea.area');
      labelsEl.value = 'Янв, Фев, Мар, Апр';
      labelsEl.dispatchEvent(new Event('input', { bubbles: true }));
      const added = Array.from(panel.querySelectorAll('button')).find((b) => /Добавить ряд/.test(b.textContent));
      added.click();
      await new Promise((r) => setTimeout(r, 900));
      const d = D.getDoc();
      const rows = panel.querySelectorAll('.series-row').length;
      const nameInputs = panel.querySelectorAll('.series-row .series-head input[type=text]');
      nameInputs[0].value = 'Выручка'; nameInputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      const valsInput = panel.querySelectorAll('.series-row .series-values')[0];
      valsInput.value = '10, 25, 18, 40'; valsInput.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const ch = D.getDoc().chart;
      const chartTitle = document.querySelector('#chartStage .chart-svg text').textContent;
      return { labels: ch.labels, seriesCount: ch.series.length, rows, firstName: ch.series[0].name, firstVals: ch.series[0].values, chartTitle, render: !!document.querySelector('#chartStage .chart-svg') };
    });
    check('панель данных: категории, добавление ряда, имя и значения', JSON.stringify(dataPanel.labels) === JSON.stringify(['Янв', 'Фев', 'Мар', 'Апр']) && dataPanel.seriesCount === 3 && dataPanel.rows === 3 && dataPanel.firstName === 'Выручка' && JSON.stringify(dataPanel.firstVals) === JSON.stringify([10, 25, 18, 40]), dataPanel);

    /* ---------- 9. JSON-редактор ---------- */
    const jsonTests = await js(async () => {
      const D = window.__diag;
      D.setTab('json');
      const ed = document.getElementById('jsonEditor');
      const status = document.getElementById('jsonStatus');
      const applyBtn = document.getElementById('btnApplyJson');
      const out = {};

      // 9.1 сокращённый bar
      ed.value = JSON.stringify({ type: 'bar', labels: ['A', 'B', 'C'], values: [5, 8, 3] });
      ed.dispatchEvent(new Event('input', { bubbles: true }));
      out.dirtyChip = document.getElementById('jsonState').textContent;
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 1000));
      let d = D.getDoc();
      out.bar = { mode: d.mode, kind: d.chart.kind, labels: d.chart.labels, series: d.chart.series, status: status.textContent, bars: document.querySelectorAll('#chartStage .bar-shape').length, editorSynced: JSON.parse(ed.value).chart.kind === 'bar' };

      // 9.2 Chart.js datasets
      ed.value = JSON.stringify({ type: 'line', title: 'Визиты', data: { labels: ['Пн', 'Вт', 'Ср', 'Чт'], datasets: [{ label: 'Визиты', data: [12, 19, 15, 24], borderColor: '#34d399' }] } });
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 900));
      d = D.getDoc();
      out.cjs = { kind: d.chart.kind, title: d.title, chartTitle: d.chart.title, name: d.chart.series[0] && d.chart.series[0].name, color: d.chart.series[0] && d.chart.series[0].color, lines: document.querySelectorAll('#chartStage .line-path').length, status: status.textContent };

      // 9.3 pie с данными-объектом и donut
      ed.value = JSON.stringify({ chart: { kind: 'doughnut', title: 'Круг', labels: ['X', 'Y', 'Z'], series: [{ name: 'Доли', values: [50, 30, 20] }], options: { showLegend: true, showValues: true, donut: '60%' } } });
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 900));
      d = D.getDoc();
      out.donut = { kind: d.chart.kind, donut: d.chart.options.donut, slices: document.querySelectorAll('#chartStage .pie-slice').length, pctTexts: Array.from(document.querySelectorAll('#chartStage .pie-slice ~ text, #chartStage .pie-slices text')).map((t) => t.textContent) };

      // 9.4 схема shorthand
      ed.value = JSON.stringify({ nodes: [{ id: 'a', text: 'Старт', x: 100, y: 100, shape: 'pill' }, { id: 'b', text: 'Финиш', x: 380, y: 100, shape: 'rounded', fill: '#10b981' }], edges: [{ from: 'a', to: 'b', label: 'да', style: 'straight' }] });
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 500));
      d = D.getDoc();
      out.flow = { mode: d.mode, nodes: d.flow.nodes.length, edges: d.flow.edges.length, label: document.querySelector('#flowStage .edge-label text') && document.querySelector('#flowStage .edge-label text').textContent, svgNodes: document.querySelectorAll('#flowStage .node').length, shape: d.flow.nodes[0].shape, fill: d.flow.nodes[1].fill, status: status.textContent };

      // 9.5 ошибка синтаксиса
      const before = JSON.stringify(D.getDoc());
      ed.value = '{ "nodes": [ bad }';
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 120));
      out.syntaxErr = { cls: status.className, text: status.textContent, unchanged: JSON.stringify(D.getDoc()) === before, chip: document.getElementById('jsonState').textContent };

      // 9.6 ошибка структуры
      ed.value = JSON.stringify({ hello: 'world' });
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 120));
      out.structErr = { text: status.textContent, cls: status.className, unchanged: JSON.stringify(D.getDoc()) === before };

      // 9.7 связь на несуществующий блок — предупреждение
      ed.value = JSON.stringify({ nodes: [{ id: 'a', text: 'Один' }, { id: 'b', text: 'Два' }], edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'zzz' }] });
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 300));
      d = D.getDoc();
      out.warn = { edges: d.flow.edges.length, status: status.textContent, cls: status.className };

      // 9.8 смена режима через JSON без данных
      ed.value = JSON.stringify({ mode: 'chart' });
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 300));
      out.modeOnly = { mode: D.getDoc().mode, flowNodesKept: D.getDoc().flow.nodes.length };

      // 9.9 кнопка форматирования и пример
      ed.value = '{"a":1,"b":[1,2]}';
      document.getElementById('btnFormatJson').click();
      out.format = ed.value;
      document.querySelector('.json-quick .chip[data-example="flow"]').click();
      await new Promise((r) => setTimeout(r, 400));
      out.example = { nodes: D.getDoc().flow.nodes.length, mode: D.getDoc().mode, status: status.textContent };
      return out;
    });
    check('JSON: сокращённый формат {type, labels, values} применяется', jsonTests.bar.mode === 'chart' && jsonTests.bar.kind === 'bar' && jsonTests.bar.series.length === 1 && JSON.stringify(jsonTests.bar.series[0].values) === '[5,8,3]' && jsonTests.bar.bars === 3 && /Применено/.test(jsonTests.bar.status) && jsonTests.bar.editorSynced, jsonTests.bar);
    check('JSON: индикатор правок и синхронизация', /правки/.test(jsonTests.dirtyChip), jsonTests.dirtyChip);
    check('JSON: Chart.js datasets (type, data.labels, datasets)', jsonTests.cjs.kind === 'line' && jsonTests.cjs.title === 'Визиты' && jsonTests.cjs.name === 'Визиты' && jsonTests.cjs.color === '#34d399' && jsonTests.cjs.lines === 1, jsonTests.cjs);
    check('JSON: doughnut с cutout 60% и процентами', jsonTests.donut.kind === 'donut' && Math.abs(jsonTests.donut.donut - 0.6) < 0.001 && jsonTests.donut.slices === 3, jsonTests.donut);
    check('JSON: схема из nodes/edges', jsonTests.flow.mode === 'flow' && jsonTests.flow.nodes === 2 && jsonTests.flow.edges === 1 && jsonTests.flow.label === 'да' && jsonTests.flow.svgNodes === 2 && jsonTests.flow.shape === 'pill' && jsonTests.flow.fill === '#10b981', jsonTests.flow);
    check('JSON: ошибка синтаксиса не ломает документ', /err/.test(jsonTests.syntaxErr.cls) && /Ошибка синтаксиса/.test(jsonTests.syntaxErr.text) && jsonTests.syntaxErr.unchanged, jsonTests.syntaxErr);
    check('JSON: неподходящая структура даёт понятную ошибку', /Не найдены данные/.test(jsonTests.structErr.text) && jsonTests.structErr.unchanged, jsonTests.structErr);
    check('JSON: связь с несуществующим блоком пропускается с замечанием', jsonTests.warn.edges === 1 && /замечан/i.test(jsonTests.warn.status), jsonTests.warn);
    check('JSON: смена только режима сохраняет данные', jsonTests.modeOnly.mode === 'chart' && jsonTests.modeOnly.flowNodesKept === 2, jsonTests.modeOnly);
    check('JSON: форматирование и кнопка примера', jsonTests.format.includes('\n  "a": 1') && jsonTests.example.nodes === 3 && jsonTests.example.mode === 'flow', { f: jsonTests.format, e: jsonTests.example });

    /* ---------- 10. Экспорт ---------- */
    const exportFlow = await js(async () => {
      const D = window.__diag;
      D.applyParsed(D.getDoc().flow.nodes.length ? { mode: 'flow', flow: { nodes: D.getDoc().flow.nodes, edges: D.getDoc().flow.edges } } : {}, {});
      D.flow.selectNode(D.getDoc().flow.nodes[0].id);
      await new Promise((r) => setTimeout(r, 150));
      const built = D.flow.buildExportSVG();
      const hasPorts = built.svg.includes('class="ports"');
      const hasOverlay = built.svg.includes('class="overlay"');
      const hasRunner = built.svg.includes('edge-runner');
      const hasTransform = /<g class="world"[^>]*transform=/.test(built.svg);
      // растрируем в PNG
      let pngLen = 0, err = null;
      try {
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('img error')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(built.svg); });
        const c = document.createElement('canvas'); c.width = Math.round(built.width); c.height = Math.round(built.height);
        const ctx = c.getContext('2d'); ctx.fillStyle = built.background; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
        pngLen = c.toDataURL('image/png').length;
      } catch (e) { err = e.message; }
      return { len: built.svg.length, width: built.width, height: built.height, hasPorts, hasOverlay, hasRunner, hasTransform, startsOk: built.svg.startsWith('<svg'), ns: built.svg.includes('xmlns="http://www.w3.org/2000/svg"'), pngLen, err, bg: built.background };
    });
    check('экспорт схемы: SVG без служебных слоёв и портов', exportFlow.startsOk && exportFlow.ns && !exportFlow.hasPorts && !exportFlow.hasOverlay && !exportFlow.hasRunner && !exportFlow.hasTransform && exportFlow.width > 300, exportFlow);
    check('экспорт схемы: PNG растеризуется', exportFlow.pngLen > 5000 && !exportFlow.err, { pngLen: exportFlow.pngLen, err: exportFlow.err });

    const exportChart = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ type: 'bar', title: 'Экспорт', labels: ['A', 'B', 'C'], series: [{ name: 'Ряд', values: [3, 6, 4] }] }, {});
      await new Promise((r) => setTimeout(r, 1000));
      const built = D.chart.buildExportSVG();
      let pngLen = 0, err = null;
      try {
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('img error')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(built.svg); });
        const c = document.createElement('canvas'); c.width = built.width; c.height = built.height;
        const ctx = c.getContext('2d'); ctx.fillStyle = built.background; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
        pngLen = c.toDataURL('image/png').length;
      } catch (e) { err = e.message; }
      return { len: built.svg.length, width: built.width, height: built.height, pngLen, err, bars: (built.svg.match(/bar-shape/g) || []).length, hasDasharray: built.svg.includes('stroke-dasharray') };
    });
    check('экспорт графика: SVG 1400×868 с 3 столбцами', exportChart.width === 1400 && exportChart.height === 868 && exportChart.bars === 3 && !exportChart.hasDasharray, exportChart);
    check('экспорт графика: PNG растеризуется', exportChart.pngLen > 5000 && !exportChart.err, { pngLen: exportChart.pngLen, err: exportChart.err });

    /* ---------- 10б. Новые настройки, плавность, история и различия ---------- */
    const easeKeys = await js(() => Object.keys(window.U.ease));
    check('дополнительные плавные кривые анимации доступны', ['outQuint', 'outExpo', 'softBack', 'inOutQuart', 'smooth'].every((k) => easeKeys.includes(k)), easeKeys);

    const styleTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ mode: 'flow', title: 'Стили', nodes: [{ id: 'a', text: 'Старт', x: 100, y: 100, shape: 'rounded' }, { id: 'b', text: 'Финиш', x: 380, y: 100 }], edges: [{ from: 'a', to: 'b', label: 'да' }] }, {});
      await new Promise((r) => setTimeout(r, 750));
      D.flow.clearSelection();
      D.openSettings();
      await new Promise((r) => setTimeout(r, 280));
      const fontBtns = Array.from(document.querySelectorAll('#settingsBody .font-opt'));
      const fontLabels = fontBtns.map((b) => b.textContent);
      const geo = fontBtns.find((b) => /С засечками/.test(b.textContent));
      if (geo) geo.click();
      await new Promise((r) => setTimeout(r, 500));
      const doc1 = D.getDoc();
      const nodeText = document.querySelector('#flowStage .node .node-text');
      const fontFamily = nodeText ? nodeText.getAttribute('font-family') : '';
      const fontInSettings = !!document.querySelector('#settingsBody .font-opt.active');
      D.closeSettings();
      await new Promise((r) => setTimeout(r, 180));
      const findSwitch = (label) => Array.from(document.querySelectorAll('#panelProps .switch-row')).find((r) => r.textContent.includes(label));
      const bgSw = findSwitch('Свой фон');
      if (bgSw) bgSw.querySelector('.switch').click();
      await new Promise((r) => setTimeout(r, 220));
      const gradSw = findSwitch('Градиент фона');
      if (gradSw) gradSw.querySelector('.switch').click();
      await new Promise((r) => setTimeout(r, 220));
      const doc2 = D.getDoc();
      const gradStop = document.querySelector('#flowStage defs #bgGrad stop:nth-child(2)');
      const bgRect = document.querySelector('#flowStage .flow-bg-rect');
      const bgFill = bgRect ? bgRect.getAttribute('fill') : '';
      const built = D.flow.buildExportSVG();
      // новые связи: форма и бегущие точки по умолчанию из настроек
      const segs = Array.from(document.querySelectorAll('#panelProps .seg'));
      const shapeSeg = segs.find((s) => /Кривая/.test(s.textContent) && /Угол/.test(s.textContent));
      const straightBtn = shapeSeg ? Array.from(shapeSeg.querySelectorAll('.seg-btn')).find((b) => b.textContent === 'Угол') : null;
      if (straightBtn) straightBtn.click();
      await new Promise((r) => setTimeout(r, 200));
      const newEdgeStyle = D.getDoc().flow.newEdgeStyle;
      return { fontLabels, fontInSettings, font: doc1.settings.font, fontFamily, background: doc2.flow.background, background2: doc2.flow.background2, bgFill, gradColor: gradStop ? gradStop.getAttribute('stop-color') : '', hasGradExport: built.svg.includes('url(#bgGrad)'), newEdgeStyle, segCount: segs.length };
    });
    check('шрифт диаграммы выбирается в настройках и применяется к подписям', styleTests.font === 'georgia' && /Georgia/.test(styleTests.fontFamily) && styleTests.fontLabels.length === 4 && styleTests.fontInSettings, styleTests);
    check('градиент фона холста создан и применён (включая экспорт)', !!styleTests.background && !!styleTests.background2 && styleTests.background2 !== styleTests.background && !!styleTests.gradColor && styleTests.bgFill === 'url(#bgGrad)' && styleTests.hasGradExport, styleTests);
    check('настройки формы новых связей работают', styleTests.newEdgeStyle === 'step', styleTests);

    const portTests = await js(async () => {
      const D = window.__diag;
      D.flow.selectEdge(D.getDoc().flow.edges[0].id);
      await new Promise((r) => setTimeout(r, 250));
      const segs = Array.from(document.querySelectorAll('#panelProps .seg'));
      const portSegs = segs.filter((s) => /Сверху/.test(s.textContent) && /Слева/.test(s.textContent));
      let clicked = false;
      if (portSegs[0]) {
        const btn = Array.from(portSegs[0].querySelectorAll('.seg-btn')).find((b) => b.textContent === 'Справа');
        if (btn) { btn.click(); clicked = true; }
      }
      await new Promise((r) => setTimeout(r, 320));
      const edge = D.getDoc().flow.edges[0];
      return { count: portSegs.length, clicked, fromPort: edge.fromPort, hasCompact: !!document.querySelector('#panelProps .seg-sm') };
    });
    check('точки привязки связи настраиваются', portTests.count === 2 && portTests.clicked && portTests.fromPort === 'r' && portTests.hasCompact, portTests);

    const chartOptTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ type: 'bar', title: 'Опции', labels: ['A', 'B', 'C', 'D'], series: [{ name: 'Ряд', values: [5, 9, 7, 12] }], options: { ticks: 8, barRadius: 0 } }, {});
      await new Promise((r) => setTimeout(r, 1200));
      const docA = D.getDoc();
      const ticks8 = document.querySelectorAll('#chartStage .chart-grid text').length;
      const barD0 = document.querySelector('#chartStage .bar-shape') ? document.querySelector('#chartStage .bar-shape').getAttribute('d') : '';
      D.applyParsed({ type: 'bar', title: 'Опции', labels: ['A', 'B', 'C', 'D'], series: [{ name: 'Ряд', values: [5, 9, 7, 12] }], options: { ticks: 8, barRadius: 16 } }, {});
      await new Promise((r) => setTimeout(r, 1200));
      const barD16 = document.querySelector('#chartStage .bar-shape') ? document.querySelector('#chartStage .bar-shape').getAttribute('d') : '';
      D.applyParsed({ type: 'line', labels: ['A', 'B', 'C'], series: [{ name: 'Л', values: [2, 5, 3] }], options: { lineWidth: 6, showPoints: true } }, {});
      await new Promise((r) => setTimeout(r, 1600));
      const lineEl = document.querySelector('#chartStage .line-path');
      const lineW = lineEl ? lineEl.getAttribute('stroke-width') : '';
      const dots = document.querySelectorAll('#chartStage .line-points circle').length;
      const dash = lineEl ? (lineEl.getAttribute('stroke-dasharray') || '') : 'missing';
      D.applyParsed({ type: 'line', labels: ['A', 'B', 'C'], series: [{ name: 'Л', values: [2, 5, 3] }], options: { lineWidth: 6, showPoints: false } }, {});
      await new Promise((r) => setTimeout(r, 1600));
      const dotsOff = document.querySelectorAll('#chartStage .line-points circle').length;
      return { ticks: docA.chart.options.ticks, barRadius: docA.chart.options.barRadius, ticks8, roundingChanges: barD0 !== barD16, lineW, dots, dotsOff, dash };
    });
    check('график: деления оси и скругление столбцов из настроек', chartOptTests.ticks === 8 && chartOptTests.ticks8 > 6 && chartOptTests.roundingChanges, chartOptTests);
    check('график: толщина линий, точки и очистка анимационного штриха', chartOptTests.lineW === '6' && chartOptTests.dots === 3 && chartOptTests.dotsOff === 0 && chartOptTests.dash === '', chartOptTests);

    const diffBarTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({
        type: 'bar', title: 'Разница', labels: ['A', 'B', 'C'],
        series: [{ name: 'План', values: [4.8, 3, 5] }, { name: 'Факт', values: [5, 3, 4] }],
        options: { showDiff: true, showValues: true, barRadius: 10, ticks: 5 },
      }, {});
      await new Promise((r) => setTimeout(r, 1600));
      const doc = D.getDoc();
      const diffs = Array.from(document.querySelectorAll('#chartStage .bar-diff'));
      const shapes = Array.from(document.querySelectorAll('#chartStage .bar-shape'));
      const d0 = diffs.find((e) => e.getAttribute('data-i') === '0');
      const d2 = diffs.find((e) => e.getAttribute('data-i') === '2');
      const b0 = shapes[0] ? shapes[0].getBBox() : null;
      const tall0 = shapes[3] ? shapes[3].getBBox() : null;
      const box0 = d0 ? d0.getBBox() : null;
      const fill0 = d0 ? d0.getAttribute('fill') : '';
      const ratio0 = box0 && b0 && b0.height > 0 ? box0.height / b0.height : -1;
      const alignTop = box0 && tall0 ? Math.abs(box0.y - tall0.y) : -1;
      const widthEq = box0 && b0 ? Math.abs(box0.width - b0.width) : -1;
      const deltas = diffs.map((e) => e.getAttribute('data-delta'));
      const d2Visible = d2 ? d2.getBBox().height > 0 : false;
      const d0Qs = d0 ? (d0.getAttribute('d').match(/Q/g) || []).length : 0;
      // число разницы внутри полоски
      const dl0 = document.querySelector('#chartStage .bar-diff-label[data-i="0"]');
      const dl0Text = dl0 ? dl0.textContent : '';
      const dl0Weight = dl0 ? dl0.getAttribute('font-weight') : '';
      const dl0Stroke = dl0 ? dl0.getAttribute('stroke') : '';
      const diffTags = document.querySelectorAll('#chartStage .bar-diff-tag, #chartStage .bar-diff-pill').length;
      const dl0Y = dl0 ? parseFloat(dl0.getAttribute('y')) : -1;
      const capCenterY = box0 ? box0.y + box0.height / 2 : -1;
      const dl0CenterDiff = Math.abs(dl0Y - capCenterY);
      // числа столбцов: 4,8 — внутри своего столбца, 5 — над своим столбцом
      const vlabels = Array.from(document.querySelectorAll('#chartStage .bar-value'));
      const vl40 = vlabels.find((e) => e.getAttribute('data-i') === '0' && e.getAttribute('data-series') === '0');
      const vl50 = vlabels.find((e) => e.getAttribute('data-i') === '0' && e.getAttribute('data-series') === '1');
      const vl40Text = vl40 ? vl40.textContent : '';
      const vl40Y = vl40 ? parseFloat(vl40.getAttribute('y')) : -1;
      const vl40Inside = b0 && vl40Y > b0.y + 5 && vl40Y < b0.y + b0.height;
      const vl50Text = vl50 ? vl50.textContent : '';
      const vl50Y = vl50 ? parseFloat(vl50.getAttribute('y')) : -1;
      const vl50Above = tall0 ? vl50Y < tall0.y - 1 : false;
      const vl40Fill = vl40 ? vl40.getAttribute('fill') : '';
      // переключатель в панели свойств
      D.setTab('props');
      await new Promise((r) => setTimeout(r, 200));
      const switchRows = Array.from(document.querySelectorAll('#panelProps .switch-row'));
      const diffRow = switchRows.find((r) => r.textContent.includes('Показывать разницу'));
      const hasSwitch = !!diffRow;
      if (diffRow) diffRow.querySelector('.switch').click();
      await new Promise((r) => setTimeout(r, 300));
      const afterToggle = D.getDoc().chart.options.showDiff;
      if (diffRow) diffRow.querySelector('.switch').click();
      await new Promise((r) => setTimeout(r, 1400));
      const afterToggleBack = D.getDoc().chart.options.showDiff;
      const countBack = document.querySelectorAll('#chartStage .bar-diff').length;
      const built = D.chart.buildExportSVG();
      // горизонтальные столбцы
      D.applyParsed({ type: 'hbar', labels: ['A', 'B'], series: [{ name: '1', values: [4.8, 5] }, { name: '2', values: [5, 5] }], options: { showDiff: true, showValues: true } }, {});
      await new Promise((r) => setTimeout(r, 1500));
      const hDiffs = Array.from(document.querySelectorAll('#chartStage .bar-diff'));
      const hShapes = Array.from(document.querySelectorAll('#chartStage .bar-shape'));
      const hd0 = hDiffs.find((e) => e.getAttribute('data-i') === '0');
      const hb = hShapes[0] ? hShapes[0].getBBox() : null;
      const hbox = hd0 ? hd0.getBBox() : null;
      const hDiff = hbox && hb && hb.width > 0 ? hbox.width / hb.width : -1;
      const hEnd = hbox && hb ? Math.abs(hbox.x - (hb.x + hb.width)) : -1;
      const hdQs = hd0 ? (hd0.getAttribute('d').match(/Q/g) || []).length : 0;
      const hdText = document.querySelector('#chartStage .bar-diff-label[data-i="0"]') ? document.querySelector('#chartStage .bar-diff-label[data-i="0"]').textContent : '';
      const hValueLbl = document.querySelector('#chartStage .bar-value[data-i="0"][data-series="0"]');
      const hValueInside = hValueLbl && hb ? parseFloat(hValueLbl.getAttribute('x')) < hb.x + hb.width - 4 : false;
      return {
        opt: doc.chart.options.showDiff, count: diffs.length, deltas,
        fill0, ratio0, alignTop, widthEq,
        d2Delta: d2 ? d2.getAttribute('data-delta') : '', d2Visible,
        d0Qs, dl0Text, dl0Weight, dl0Stroke, diffTags, dl0CenterDiff, vl40Text, vl40Inside, vl50Text, vl50Above, vl40Fill,
        hasSwitch, afterToggle, afterToggleBack, countBack,
        exportDiff: built.svg.includes('bar-diff') && /rgba\([^)]+,0\.5\)/.test(built.svg) && !built.svg.includes('bar-diff-pill'),
        hCount: hDiffs.length, hDiff, hEnd, hFill: hd0 ? hd0.getAttribute('fill') : '',
        hdQs, hdText, hValueInside,
      };
    });
    check('разница рядов: полоска 0,2 (50%) с круглыми углами, число разницы — обычный текст без знаков и плашек', diffBarTests.opt === true && diffBarTests.count === 2 && Math.abs(diffBarTests.ratio0 - 0.2 / 4.8) < 0.012 && diffBarTests.alignTop >= 0 && diffBarTests.alignTop < 0.6 && diffBarTests.widthEq >= 0 && diffBarTests.widthEq < 0.6 && /^rgba\(\d+,\d+,\d+,0\.5\)$/.test(diffBarTests.fill0) && diffBarTests.d0Qs === 4 && diffBarTests.dl0Text === '0,2' && diffBarTests.dl0Weight === '400' && diffBarTests.dl0Stroke === null && diffBarTests.diffTags === 0 && diffBarTests.dl0CenterDiff < 0.8 && diffBarTests.d2Delta === '1' && diffBarTests.d2Visible, diffBarTests);
    check('разница рядов: число 4,8 — внутри своего столбца, 5 — над своим', diffBarTests.vl40Text === '4,8' && diffBarTests.vl40Inside && diffBarTests.vl50Text === '5' && diffBarTests.vl50Above && !!diffBarTests.vl40Fill, diffBarTests);
    check('разница рядов: переключатель и экспорт SVG, горизонтальные столбцы', diffBarTests.hasSwitch && diffBarTests.afterToggle === false && diffBarTests.afterToggleBack === true && diffBarTests.countBack === 2 && diffBarTests.exportDiff && diffBarTests.hCount === 1 && Math.abs(diffBarTests.hDiff - 0.2 / 4.8) < 0.012 && diffBarTests.hEnd >= 0 && diffBarTests.hEnd < 0.6 && /0\.5\)$/.test(diffBarTests.hFill) && diffBarTests.hdQs === 4 && diffBarTests.hdText === '0,2' && diffBarTests.hValueInside, diffBarTests);

    const pieSeriesTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({
        type: 'pie', title: 'Доли', labels: ['A', 'B', 'C'],
        series: [{ name: 'План', values: [10, 20, 30] }, { name: 'Факт', values: [20, 20, 60] }],
        options: { showValues: true, seriesIndex: 0 },
      }, {});
      await new Promise((r) => setTimeout(r, 1400));
      const pct = () => Array.from(document.querySelectorAll('#chartStage .pie-slices text')).map((t) => t.textContent);
      const sw = () => document.getElementById('chartSeriesSwitch');
      const stage = document.getElementById('chartStage');
      const before = pct();
      D.setTab('props');
      await new Promise((r) => setTimeout(r, 250));
      const panelText = document.getElementById('panelProps').textContent.toLowerCase();
      const panelHasQuarter = panelText.includes('четверт') || panelText.includes('триместр');
      const swEl = sw();
      const swVisible = !swEl.classList.contains('hidden') && getComputedStyle(swEl).display !== 'none';
      const swRect = swEl.getBoundingClientRect();
      const stRect = stage.getBoundingClientRect();
      const swOnChart = swRect.width > 0 && swRect.left >= stRect.left && swRect.right <= stRect.right + 0.5 && swRect.top >= stRect.top && swRect.bottom <= stRect.bottom + 0.5;
      const btns = Array.from(swEl.querySelectorAll('.seg-btn'));
      const optTexts = btns.map((b) => b.textContent);
      const activeBefore = swEl.querySelector('.seg-btn.active') ? swEl.querySelector('.seg-btn.active').textContent : '';
      const hit = (() => { const b = btns[0]; if (!b) return false; const q = b.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return h === b || (h && b.contains(h)); })();
      const btn2 = btns.find((b) => b.textContent.includes('Факт'));
      if (btn2) btn2.click();
      await new Promise((r) => setTimeout(r, 1500));
      const afterPct = pct();
      const idx = D.getDoc().chart.options.seriesIndex;
      const activeAfter = swEl.querySelector('.seg-btn.active') ? swEl.querySelector('.seg-btn.active').textContent : '';
      // кольцевая: выбор сохраняется, в центре — название выбранного ряда
      document.querySelector('#chartKinds .chip-btn[data-kind="donut"]').click();
      await new Promise((r) => setTimeout(r, 1500));
      const activeDonut = sw().querySelector('.seg-btn.active') ? sw().querySelector('.seg-btn.active').textContent : '';
      const center = Array.from(document.querySelectorAll('#chartStage .pie-center text')).map((t) => t.textContent);
      const donutSlices = document.querySelectorAll('#chartStage .pie-slice').length;
      // алиас activeSeries и вывод последнего ряда при слишком большом индексе
      D.applyParsed({ type: 'pie', labels: ['X', 'Y'], series: [{ name: 'A', values: [1, 3] }, { name: 'B', values: [3, 1] }], options: { activeSeries: 1, showValues: true } }, {});
      await new Promise((r) => setTimeout(r, 1300));
      const aliasIdx = D.getDoc().chart.options.seriesIndex;
      const aliasPct = pct();
      D.applyParsed({ type: 'pie', labels: ['X', 'Y'], series: [{ name: 'A', values: [1, 3] }, { name: 'B', values: [3, 1] }], options: { seriesIndex: 99, showValues: true } }, {});
      await new Promise((r) => setTimeout(r, 1300));
      const clampedPct = pct();
      // >4 рядов — выпадающий список на диаграмме
      const many = Array.from({ length: 5 }, (_, k) => ({ name: `Ряд ${k + 1}`, values: [k + 1, 1] }));
      D.applyParsed({ type: 'pie', labels: ['X', 'Y'], series: many, options: { seriesIndex: 2, showValues: true } }, {});
      await new Promise((r) => setTimeout(r, 1300));
      const longSel = sw().querySelector('select');
      const longOpts = longSel ? Array.from(longSel.options).map((o) => o.textContent) : [];
      const longVal = longSel ? longSel.value : '';
      if (longSel) { longSel.value = '4'; longSel.dispatchEvent(new Event('change', { bubbles: true })); }
      await new Promise((r) => setTimeout(r, 1300));
      const longIdx = D.getDoc().chart.options.seriesIndex;
      const longPct = pct();
      // один ряд — переключатель скрыт
      D.applyParsed({ type: 'pie', labels: ['X', 'Y'], series: [{ name: 'Один', values: [1, 3] }], options: { showValues: true } }, {});
      await new Promise((r) => setTimeout(r, 1000));
      const singleHidden = sw().classList.contains('hidden') && sw().children.length === 0;
      return { before, panelHasQuarter, swVisible, swOnChart, hit, optTexts, activeBefore, afterPct, idx, activeAfter, activeDonut, center, donutSlices, aliasIdx, aliasPct, clampedPct, longOpts, longVal, longIdx, longPct, singleHidden };
    });
    check('круговая: переключатель ряда — на экране диаграммы, без слов про четверти, меняет ряд', pieSeriesTests.panelHasQuarter === false && pieSeriesTests.swVisible && pieSeriesTests.swOnChart && pieSeriesTests.hit && pieSeriesTests.activeBefore === 'План' && pieSeriesTests.optTexts.length === 2 && pieSeriesTests.optTexts[0] === 'План' && pieSeriesTests.optTexts[1] === 'Факт' && pieSeriesTests.before.includes('17%') && pieSeriesTests.idx === 1 && pieSeriesTests.activeAfter === 'Факт' && pieSeriesTests.afterPct.includes('60%') && !pieSeriesTests.afterPct.includes('17%'), pieSeriesTests);
    check('кольцевая: выбранный ряд остаётся, подписан в центре; activeSeries — алиас; один ряд скрывает переключатель', pieSeriesTests.activeDonut === 'Факт' && pieSeriesTests.center.includes('Факт') && pieSeriesTests.donutSlices === 3 && pieSeriesTests.aliasIdx === 1 && pieSeriesTests.aliasPct.includes('75%') && pieSeriesTests.clampedPct.includes('75%') && pieSeriesTests.singleHidden, pieSeriesTests);
    check('круговая: при 5+ рядах — выпадающий список на экране диаграммы', pieSeriesTests.longOpts.length === 5 && pieSeriesTests.longVal === '2' && pieSeriesTests.longIdx === 4 && pieSeriesTests.longPct.includes('83%'), pieSeriesTests);

    const overlayTest = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ type: 'bar', labels: ['A', 'B', 'C', 'D'], series: [{ name: '1', values: [3, 5, 4, 6] }, { name: '2', values: [4, 6, 5, 7] }] }, {});
      await new Promise((r) => setTimeout(r, 500));
      const btn = document.getElementById('btnTemplates');
      btn.click();
      await new Promise((r) => setTimeout(r, 380));
      const pop = document.getElementById('templatesPopover');
      const item = pop.querySelector('.tpl-item');
      const ir = item.getBoundingClientRect();
      const hit = document.elementFromPoint(ir.x + ir.width / 2, ir.y + ir.height / 2);
      const inside = !!hit && pop.contains(hit);
      const open = pop.classList.contains('open');
      const pr = pop.getBoundingClientRect();
      const grid = pop.querySelector('.tpl-grid');
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').map((v) => parseFloat(v));
      const colWidths = Array.from(grid.querySelectorAll('.tpl-item')).slice(0, 2).map((b) => Math.round(b.getBoundingClientRect().width));
      const firstItem = grid.querySelector('.tpl-item');
      const itemRight = firstItem.getBoundingClientRect().right;
      const insidePop = itemRight <= pr.right + 0.5;
      const noHScroll = pop.scrollWidth <= pop.clientWidth + 1;
      const popFits = pr.left >= 0 && pr.right <= innerWidth;
      const switchHiddenBar = document.getElementById('chartSeriesSwitch').classList.contains('hidden');
      const out = { open, inside, hitTag: hit ? hit.tagName : '', noHScroll, insidePop, popFits, switchHiddenBar, colWidths, cols: cols.map((c) => Math.round(c)), popRect: [Math.round(pr.x), Math.round(pr.y), Math.round(pr.width), Math.round(pr.height)] };
      btn.click();
      await new Promise((r) => setTimeout(r, 250));
      return out;
    });
    check('меню «Шаблоны»: поверх диаграммы, ровные колонки, без обрезки и горизонтальной прокрутки', overlayTest.open && overlayTest.inside && overlayTest.noHScroll && overlayTest.insidePop && overlayTest.popFits && Math.abs(overlayTest.colWidths[0] - overlayTest.colWidths[1]) <= 1 && Math.abs(overlayTest.cols[0] - overlayTest.cols[1]) <= 1, overlayTest);
    check('переключатель ряда скрыт на столбцах', overlayTest.switchHiddenBar === true, overlayTest);

    const tplSeriesTests = await js(async () => {
      const D = window.__diag;
      const tpls = () => document.querySelectorAll('#templatesPopover .tpl-item');
      const swBtnTexts = () => Array.from(document.querySelectorAll('#chartSeriesSwitch .seg-btn')).map((b) => b.textContent);
      tpls()[6].click(); // Доли рынка
      await new Promise((r) => setTimeout(r, 1400));
      const donutSeries = D.getDoc().chart.series.map((s) => s.name);
      const donutBtns = swBtnTexts();
      tpls()[10].click(); // Круговая диаграмма
      await new Promise((r) => setTimeout(r, 1400));
      const pieSeries = D.getDoc().chart.series.map((s) => s.name);
      const pieBtns = swBtnTexts();
      const popupText = document.getElementById('templatesPopover').textContent.toLowerCase();
      const popupHasQuarter = popupText.includes('четверт') || popupText.includes('триместр');
      return { donutSeries, donutBtns, pieSeries, pieBtns, popupHasQuarter };
    });
    check('шаблоны круговой и кольцевой: несколько рядов и переключатель ряда на диаграмме, без слов про четверти', tplSeriesTests.donutSeries.length === 2 && tplSeriesTests.donutBtns.length === 2 && tplSeriesTests.donutBtns[0].includes('2025') && tplSeriesTests.pieSeries.length === 2 && tplSeriesTests.pieBtns.length === 2 && tplSeriesTests.pieBtns[0] === 'План' && tplSeriesTests.popupHasQuarter === false, tplSeriesTests);

    const i18nTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ type: 'bar', title: 'Lang test', labels: ['A', 'B', 'C'], series: [{ name: 'One', values: [1, 2, 3] }, { name: 'Two', values: [2, 3, 4] }] }, {});
      await new Promise((r) => setTimeout(r, 500));
      const langCount = document.querySelectorAll('#langPopover .lang-item').length;
      const locales = Object.keys(window.I18N_LOCALES).sort();
      const allHaveTemplates = locales.every((code) => window.I18N_LOCALES[code]['Шаблоны'] && window.I18N_LOCALES[code]['Шаблоны'] !== 'Шаблоны');
      document.getElementById('btnLang').click();
      await new Promise((r) => setTimeout(r, 300));
      const popOpen = document.getElementById('langPopover').classList.contains('open');
      const enBtn = Array.from(document.querySelectorAll('#langPopover .lang-item')).find((b) => b.dataset.lang === 'en');
      if (enBtn) enBtn.click();
      await new Promise((r) => setTimeout(r, 500));
      const enState = {
        lang: document.documentElement.lang,
        brand: document.querySelector('.brand-name').textContent,
        tab: document.getElementById('tabPropsBtn').textContent,
        props: document.getElementById('panelProps').innerText,
        templatesLabel: document.querySelector('#templatesPopover .menu-label') ? document.querySelector('#templatesPopover .menu-label').textContent : '',
        kindBtns: Array.from(document.querySelectorAll('#chartKinds .chip-btn')).map((b) => b.textContent),
        docTitle: document.title,
      };
      D.setLang('es');
      await new Promise((r) => setTimeout(r, 400));
      const esState = { lang: document.documentElement.lang, props: document.getElementById('panelProps').innerText.slice(0, 300), tab: document.getElementById('tabPropsBtn').textContent };
      D.setLang('zh');
      await new Promise((r) => setTimeout(r, 400));
      const zhTab = document.getElementById('tabPropsBtn').textContent;
      D.setLang('ru');
      await new Promise((r) => setTimeout(r, 500));
      const ruState = { lang: document.documentElement.lang, brand: document.querySelector('.brand-name').textContent, tab: document.getElementById('tabPropsBtn').textContent, props: document.getElementById('panelProps').innerText };
      const csv = D.buildCSV();
      const csvOk = csv.includes('A;1;2') && csv.includes('C;3;4');
      const csvEnabledChart = !document.getElementById('btnExportCsv').disabled;
      D.setZen(true);
      const zenOn = document.body.classList.contains('zen') && getComputedStyle(document.querySelector('.topbar')).display === 'none' && getComputedStyle(document.querySelector('.sidebar')).display === 'none';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((r) => setTimeout(r, 200));
      const zenOff = !document.body.classList.contains('zen');
      return { langCount, locales, allHaveTemplates, popOpen, enState, esState, zhTab, ruState, csvOk, csvEnabledChart, zenOn, zenOff };
    });
    check('языки: 8 локалей в меню, переключение EN/ES/ZH/RU обновляет интерфейс', i18nTests.langCount === 8 && i18nTests.locales.length === 7 && i18nTests.allHaveTemplates && i18nTests.popOpen && i18nTests.enState.lang === 'en' && i18nTests.enState.brand === 'Dia' && /Properties/.test(i18nTests.enState.tab) && /chart type/i.test(i18nTests.enState.props) && !/тип графика/i.test(i18nTests.enState.props) && i18nTests.enState.templatesLabel.includes('Diagrams') && i18nTests.enState.kindBtns.includes('Columns') && i18nTests.enState.docTitle.includes('Dia') && i18nTests.esState.lang === 'es' && /Propiedades/.test(i18nTests.esState.tab) && /tipo de gráfico/i.test(i18nTests.esState.props) && /属性/.test(i18nTests.zhTab) && i18nTests.ruState.lang === 'ru' && i18nTests.ruState.brand === 'Диа' && /тип графика/i.test(i18nTests.ruState.props), i18nTests);
    check('режим показа (Zen): скрывает панели, Esc выходит', i18nTests.zenOn && i18nTests.zenOff, i18nTests);
    check('CSV-экспорт: таблица из категорий и рядов, доступен для графиков', i18nTests.csvOk && i18nTests.csvEnabledChart, i18nTests);

    const histTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ mode: 'flow', title: 'Версия A', nodes: [{ id: 'n1', text: 'Первый', x: 100, y: 100 }, { id: 'n2', text: 'Второй', x: 360, y: 100 }], edges: [{ from: 'n1', to: 'n2', label: 'шаг' }] }, {});
      await new Promise((r) => setTimeout(r, 450));
      D.applyParsed({ mode: 'flow', title: 'Версия A', nodes: [{ id: 'n1', text: 'Первый (изм.)', x: 100, y: 100, fill: '#f97316' }, { id: 'n2', text: 'Второй', x: 360, y: 100 }, { id: 'n3', text: 'Третий', x: 620, y: 100 }], edges: [{ from: 'n1', to: 'n2', label: 'шаг' }, { from: 'n2', to: 'n3', label: 'ещё' }] }, {});
      await new Promise((r) => setTimeout(r, 550));
      D.setTab('history');
      await new Promise((r) => setTimeout(r, 300));
      const panel = document.getElementById('panelHistory');
      const histItems = panel.querySelectorAll('.hist-item').length;
      const activeDot = panel.querySelector('.hist-item.active .hist-dot');
      const active = activeDot ? activeDot.textContent : '';
      const titleEl = panel.querySelector('.diff-title');
      const title = titleEl ? titleEl.textContent : '';
      const pills = Array.from(panel.querySelectorAll('.diff-pill')).map((e) => e.textContent);
      const rows = Array.from(panel.querySelectorAll('.diff-item')).map((e) => ({ cls: e.className, label: e.querySelector('.diff-label').textContent, detail: e.querySelector('.diff-detail') ? e.querySelector('.diff-detail').textContent : '' }));
      const addedNode = rows.some((r) => r.cls.includes('add') && r.label.includes('Третий'));
      const addedEdge = rows.some((r) => r.cls.includes('add') && /Второй.*Третий/.test(r.label));
      const changedNode = rows.some((r) => r.cls.includes('chg') && r.label.includes('Первый') && /Текст/.test(r.detail) && /Заливка/.test(r.detail));
      const tabActive = document.querySelector('.tab-btn[data-tab="history"]').classList.contains('active') && panel.classList.contains('active');
      const restoreBtn = panel.querySelector('[data-action="restore"]');
      const beforeRestore = { nodes: D.getDoc().flow.nodes.length, text: D.getDoc().flow.nodes[0].text };
      if (restoreBtn) restoreBtn.click();
      await new Promise((r) => setTimeout(r, 350));
      const afterRestore = { nodes: D.getDoc().flow.nodes.length, idx: D.state().hIndex, len: D.state().historyLen, text: D.getDoc().flow.nodes[0].text };
      D.redo();
      await new Promise((r) => setTimeout(r, 250));
      const afterRedo = { nodes: D.getDoc().flow.nodes.length, idx: D.state().hIndex };
      // diff для графика: категории, значения ряда, новый ряд
      D.applyParsed({ type: 'bar', title: 'График', labels: ['Янв', 'Фев'], series: [{ name: 'Продажи', values: [10, 20] }] }, {});
      await new Promise((r) => setTimeout(r, 450));
      D.applyParsed({ type: 'bar', title: 'График', labels: ['Янв', 'Мар'], series: [{ name: 'Продажи', values: [10, 25] }, { name: 'Новый', values: [1, 2] }] }, {});
      await new Promise((r) => setTimeout(r, 450));
      D.setTab('history');
      await new Promise((r) => setTimeout(r, 300));
      const rows2 = Array.from(document.querySelectorAll('#panelHistory .diff-item')).map((e) => ({ cls: e.className, label: e.querySelector('.diff-label').textContent, detail: e.querySelector('.diff-detail') ? e.querySelector('.diff-detail').textContent : '' }));
      const chartDiff = {
        catChanged: rows2.some((r) => r.cls.includes('chg') && /Категория 2/.test(r.label) && /Фев/.test(r.detail) && /Мар/.test(r.detail)),
        valChanged: rows2.some((r) => r.cls.includes('chg') && r.label.includes('Продажи') && /20/.test(r.detail) && /25/.test(r.detail)),
        seriesAdded: rows2.some((r) => r.cls.includes('add') && r.label.includes('Новый')),
        count: rows2.length,
      };
      return { histItems, active, title, pills, rows, addedNode, addedEdge, changedNode, tabActive, hasRestore: !!restoreBtn, beforeRestore, afterRestore, afterRedo, chartDiff };
    });
    check('вкладка «История»: список версий и карточка различий', histTests.tabActive && histTests.histItems >= 2 && histTests.active !== '' && /→ текущая/.test(histTests.title), histTests);
    check('diff схемы: добавленные блок и связь, изменённый блок', histTests.addedNode && histTests.addedEdge && histTests.changedNode && histTests.pills.length >= 2, histTests);
    check('восстановление версии и возврат вперёд (redo)', histTests.hasRestore && histTests.beforeRestore.nodes === 3 && histTests.afterRestore.nodes === 2 && histTests.afterRestore.text === 'Первый' && histTests.afterRestore.idx === histTests.afterRestore.len - 2 && histTests.afterRedo.nodes === 3 && histTests.afterRedo.idx === histTests.afterRestore.len - 1, histTests);
    check('diff графика: категория, значение ряда и новый ряд', histTests.chartDiff.catChanged && histTests.chartDiff.valChanged && histTests.chartDiff.seriesAdded, histTests.chartDiff);
    await js(() => window.__diag.setTab('props'));
    await sleep(150);

    const settingsTests = await js(async () => {
      const D = window.__diag;
      D.setTab('props');
      D.flow.clearSelection();
      await new Promise((r) => setTimeout(r, 200));
      const propsText = document.getElementById('panelProps').innerText;
      const propsSwatches = document.querySelectorAll('#panelProps .swatch, #panelProps .font-opt').length;
      const hasSettingsLink = !!Array.from(document.querySelectorAll('#panelProps .btn')).find((b) => /Открыть настройки/.test(b.textContent));
      const btn = document.getElementById('btnSettings');
      btn.click();
      await new Promise((r) => setTimeout(r, 320));
      const modal = document.getElementById('settingsModal');
      const body = document.getElementById('settingsBody');
      const r = modal.getBoundingClientRect();
      const fits = r.width > 400 && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      const noOverflow = body.scrollWidth <= body.clientWidth + 1;
      const styleCards = document.querySelectorAll('#settingsBody .ui-style-opt').length;
      const sections = Array.from(document.querySelectorAll('#settingsBody .set-section-title')).map((e) => e.textContent);
      const themeBefore = getComputedStyle(document.querySelector('.topbar')).backdropFilter;
      const flatCard = document.querySelector('#settingsBody .ui-style-opt[data-ui-style="flat"]');
      if (flatCard) flatCard.click();
      await new Promise((r2) => setTimeout(r2, 120));
      const flatStyle = document.documentElement.dataset.uiStyle;
      const flatBackdrop = getComputedStyle(document.querySelector('.topbar')).backdropFilter;
      const flatShadow = getComputedStyle(document.querySelector('.topbar')).boxShadow;
      const neonCard = document.querySelector('#settingsBody .ui-style-opt[data-ui-style="neon"]');
      if (neonCard) neonCard.click();
      await new Promise((r2) => setTimeout(r2, 120));
      const neonStyle = document.documentElement.dataset.uiStyle;
      const neonBorder = getComputedStyle(document.querySelector('.topbar')).borderColor;
      const serifUi = document.querySelector('#settingsBody .ui-font-opt[data-ui-font="serif"]');
      if (serifUi) serifUi.click();
      await new Promise((r2) => setTimeout(r2, 120));
      const uiFont = document.documentElement.dataset.uiFont;
      const uiFontCss = getComputedStyle(document.body).fontFamily;
      const themeOpts = Array.from(document.querySelectorAll('#settingsBody .theme-opt'));
      if (themeOpts[1]) themeOpts[1].click();
      await new Promise((r2) => setTimeout(r2, 160));
      const lightTheme = document.documentElement.dataset.theme;
      if (themeOpts[0]) themeOpts[0].click();
      await new Promise((r2) => setTimeout(r2, 160));
      const darkTheme = document.documentElement.dataset.theme;
      const glassCard = document.querySelector('#settingsBody .ui-style-opt[data-ui-style="glass"]');
      if (glassCard) glassCard.click();
      const sysFont = document.querySelector('#settingsBody .ui-font-opt[data-ui-font="system"]');
      if (sysFont) sysFont.click();
      await new Promise((r2) => setTimeout(r2, 120));
      D.closeSettings();
      await new Promise((r2) => setTimeout(r2, 150));
      const closed = document.getElementById('settingsBackdrop').classList.contains('hidden');
      return { propsSwatches, hasSettingsLink, propsHasPaletteTitle: propsText.includes('Палитра'), fits, noOverflow, styleCards, sections, themeBefore, flatStyle, flatBackdrop, flatShadow, neonStyle, neonBorder, uiFont, uiFontCss, lightTheme, darkTheme, closed, styleBack: document.documentElement.dataset.uiStyle };
    });
    check('настройки: отдельное окно (стиль интерфейса, тема, палитра, шрифты) вне свойств, без обрезки', settingsTests.propsSwatches === 0 && !settingsTests.propsHasPaletteTitle && settingsTests.hasSettingsLink && settingsTests.fits && settingsTests.noOverflow && settingsTests.styleCards === 3 && ['Стиль интерфейса', 'Оформление', 'Шрифты', 'Анимации', 'Звуки'].every((t) => settingsTests.sections.includes(t)) && settingsTests.flatStyle === 'flat' && settingsTests.flatBackdrop === 'none' && settingsTests.flatShadow === 'none' && settingsTests.neonStyle === 'neon' && settingsTests.uiFont === 'serif' && /Georgia/i.test(settingsTests.uiFontCss) && settingsTests.lightTheme === 'light' && settingsTests.darkTheme === 'dark' && settingsTests.closed && settingsTests.styleBack === 'glass', settingsTests);

    const soundTests = await js(async () => {
      const D = window.__diag;
      D.applyParsed({ mode: 'flow', title: 'Звуки', nodes: [{ id: 'a', text: 'A', x: 100, y: 100 }, { id: 'b', text: 'B', x: 380, y: 100 }], edges: [] }, {});
      await new Promise((r) => setTimeout(r, 700));
      D.flow.clearSelection();
      D.resetSound();
      const s0 = D.soundState();
      const btn = document.getElementById('btnSettings');
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 7 }));
      await new Promise((r) => setTimeout(r, 80));
      const afterClick = D.soundState();
      D.resetSound();
      const shape = document.querySelector('#flowStage .node[data-id="a"] .node-shape');
      const r = shape.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      shape.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, button: 0, pointerId: 8 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx + 70, clientY: cy + 44, pointerId: 8 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx + 70, clientY: cy + 44, pointerId: 8 }));
      await new Promise((r2) => setTimeout(r2, 140));
      const afterDrag = D.soundState();
      D.openSettings();
      await new Promise((r2) => setTimeout(r2, 280));
      const soundRow = Array.from(document.querySelectorAll('#settingsBody .switch-row')).find((row) => row.textContent.includes('Звуки интерфейса'));
      const soundSwitch = soundRow ? soundRow.querySelector('.switch') : null;
      const initialSoundRow = !!soundRow && soundRow.querySelector('.switch').classList.contains('on');
      if (soundSwitch) soundSwitch.click();
      await new Promise((r2) => setTimeout(r2, 160));
      const offPref = D.getPrefs().sounds;
      const offState = D.soundState();
      const optsDisabled = Array.from(document.querySelectorAll('#settingsBody .sound-opt')).every((b) => b.disabled);
      const testsDisabled = Array.from(document.querySelectorAll('#settingsBody .sound-test')).every((b) => b.disabled);
      if (soundSwitch) soundSwitch.click();
      await new Promise((r2) => setTimeout(r2, 140));
      const onPref = D.getPrefs().sounds;
      const glassBtn = document.querySelector('#settingsBody .sound-opt[data-sound-theme="glass"]');
      D.resetSound();
      if (glassBtn) glassBtn.click();
      await new Promise((r2) => setTimeout(r2, 140));
      const themePref = D.getPrefs().soundTheme;
      const themeSound = D.soundState();
      const volField = Array.from(document.querySelectorAll('#settingsBody .field')).find((f) => f.querySelector('.field-label') && /Громкость/.test(f.querySelector('.field-label').textContent));
      let volPref = null;
      if (volField) {
        const inp = volField.querySelector('input[type=range]');
        inp.value = '30';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r2) => setTimeout(r2, 100));
        volPref = D.getPrefs().soundVolume;
      }
      D.closeSettings();
      D.setPref('soundTheme', 'soft');
      D.setPref('soundVolume', 0.55);
      D.setPref('sounds', true);
      return { hasCtxOrFailed: s0.hasCtx || s0.failed, clickPlayed: afterClick.played, clickLast: afterClick.last, dragPlayed: afterDrag.played, dragLast: afterDrag.last, initialSoundRow, offPref, offStateEnabled: offState.enabled, optsDisabled, testsDisabled, onPref, themePref, themeSoundLast: themeSound.last, volPref };
    });
    check('звуки: отклик на нажатие и перенос, выключение, громкость и звуковая тема', soundTests.hasCtxOrFailed && soundTests.clickPlayed >= 1 && soundTests.clickLast === 'tap' && soundTests.dragPlayed >= 3 && soundTests.dragLast === 'drop' && soundTests.initialSoundRow && soundTests.offPref === false && soundTests.offStateEnabled === false && soundTests.optsDisabled && soundTests.testsDisabled && soundTests.onPref === true && soundTests.themePref === 'glass' && soundTests.themeSoundLast === 'tap' && soundTests.volPref === 0.3, soundTests);

    /* ---------- 11. Темы, палитры, окна меньшего размера ---------- */
    const themeRes = await js(async () => {
      const D = window.__diag;
      document.querySelectorAll('#templatesPopover .tpl-item')[3].click(); // Обработка заказа (flow)
      await new Promise((r) => setTimeout(r, 500));
      const before = document.documentElement.dataset.theme;
      document.getElementById('btnTheme').click();
      const smooth = document.documentElement.classList.contains('theme-transition');
      await new Promise((r) => setTimeout(r, 200));
      const after = document.documentElement.dataset.theme;
      const accentBefore = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      // палитра из окна настроек
      D.flow.clearSelection();
      D.openSettings();
      await new Promise((r) => setTimeout(r, 250));
      const swatches = document.querySelectorAll('#settingsBody .pal-opt');
      swatches[1].click(); // ocean
      await new Promise((r) => setTimeout(r, 160));
      const pal = D.getDoc().settings.palette;
      const accentAfter = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      D.closeSettings();
      await new Promise((r) => setTimeout(r, 160));
      return { before, after, smooth, accentBefore, accentAfter, pal, swatches: swatches.length, flowBg: getComputedStyle(document.getElementById('flowStage').parentElement).backgroundImage.slice(0, 30) };
    });
    check('переключение тёмной/светлой темы', themeRes.before === 'dark' && themeRes.after === 'light', themeRes);
    check('смена темы проходит плавный переход', themeRes.smooth === true, themeRes);
    check('переключение палитры меняет акцент', themeRes.pal === 'ocean' && themeRes.accentBefore !== themeRes.accentAfter && themeRes.swatches === 6, themeRes);
    await js(() => window.__diag.flow.clearSelection());
    await sleep(400);
    await shot('08-flow-light-ocean.png');

    // компактное окно
    win.setBounds({ x: 40, y: 40, width: 1100, height: 700 });
    await sleep(600);
    const compact = await js(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const issues = [];
      const rect = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
      ['#btnTemplates', '#btnExport', '#btnTheme', '#btnSave', '.sidebar', '#zoomControls'].forEach((sel) => {
        const r = rect(sel);
        if (!r) { issues.push('нет ' + sel); return; }
        if (r.left < -1 || r.right > vw + 1 || r.bottom > vh + 1 || r.width === 0) issues.push(`${sel}: ${Math.round(r.left)}..${Math.round(r.right)} of ${vw}`);
      });
      const act = Array.from(document.querySelectorAll('.top-actions > *')).map((e) => ({ sel: e.id || e.className, r: e.getBoundingClientRect() }));
      for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
        const a = act[i].r, b = act[j].r;
        if (a.right > b.left + 1 && b.right > a.left + 1) issues.push('overlap: ' + act[i].sel + ' / ' + act[j].sel);
      }
      const stage = rect('#flowStage');
      return { vw, vh, issues, stage: [Math.round(stage.width), Math.round(stage.height)], overflowX: document.documentElement.scrollWidth > vw + 1, sidebar: Math.round(rect('.sidebar').width), toolbarH: Math.round(rect('#flowToolbar').height) };
    });
    check('окно 1100×700: элементы помещаются без наложений', compact.issues.length === 0 && !compact.overflowX && compact.stage[0] > 600 && compact.stage[1] > 400, compact);
    await shot('09-compact-light.png');

    const compactSettings = await js(async () => {
      const D = window.__diag;
      D.openSettings();
      await new Promise((r) => setTimeout(r, 320));
      const modal = document.getElementById('settingsModal');
      const body = document.getElementById('settingsBody');
      const head = document.querySelector('.settings-head').getBoundingClientRect();
      const foot = document.querySelector('.settings-foot').getBoundingClientRect();
      const r = modal.getBoundingClientRect();
      const fits = r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1;
      const noH = body.scrollWidth <= body.clientWidth + 1;
      const footerVisible = foot.bottom <= r.bottom + 1 && foot.top >= head.bottom - 1;
      const scrollable = body.scrollHeight >= body.clientHeight;
      const out = { fits, noH, footerVisible, scrollable, vw: window.innerWidth, vh: window.innerHeight, modal: [Math.round(r.width), Math.round(r.height)], bodyClient: body.clientHeight, bodyScroll: body.scrollHeight };
      D.closeSettings();
      await new Promise((r2) => setTimeout(r2, 150));
      return out;
    });
    check('окно настроек помещается в 1100×700: шапка и кнопки видны, контент прокручивается', compactSettings.fits && compactSettings.noH && compactSettings.footerVisible && compactSettings.scrollable, compactSettings);

    win.setBounds({ x: 40, y: 40, width: 1480, height: 920 });
    await sleep(500);
    // финальный тёмный вид для скриншота
    await js(async () => {
      const D = window.__diag;
      if (document.documentElement.dataset.theme === 'light') document.getElementById('btnTheme').click();
      document.querySelectorAll('#templatesPopover .tpl-item')[0].click();
      await new Promise((r) => setTimeout(r, 300));
      D.flow.selectNode('check');
    });
    await sleep(700);
    await shot('10-flow-selected.png');
    await js(() => { const D = window.__diag; D.flow.clearSelection(); D.setTab('json'); });
    await sleep(300);
    await shot('11-json-tab.png');

    check('нет ошибок в консоли рендерера', errors.length === 0, errors);
  } catch (e) {
    console.log('TEST CRASH', e && e.stack || e);
    failed++;
  }

  console.log(`\nИТОГО: ${passed} пройдено, ${failed} провалено`);
  app.exit(failed ? 1 : 0);
});
