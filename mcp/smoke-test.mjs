/* Смоук-тест MCP-сервера «Диа» через официальный SDK-клиент.
   Запуск: node mcp/smoke-test.mjs  (использует временную папку mcp/.test-diagrams) */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDir = path.join(__dirname, '.test-diagrams');
fs.rmSync(testDir, { recursive: true, force: true });
fs.mkdirSync(testDir, { recursive: true });

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra).slice(0, 500) : '')); }
}
const sc = (res) => res && res.structuredContent;
const textOf = (res) => (res && res.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(__dirname, 'server.mjs')],
  cwd: __dirname,
  env: { ...process.env, DIA_DIR: testDir },
  stderr: 'pipe',
});
const client = new Client({ name: 'dia-smoke', version: '1.0.0' });
await client.connect(transport);

try {
  const tools = await client.listTools();
  const names = tools.tools.map((t) => t.name);
  check('список инструментов (11 шт.)', names.length === 11 && ['list_templates', 'get_examples', 'validate_json', 'create_diagram', 'list_diagrams', 'get_diagram', 'update_diagram', 'render_diagram', 'open_in_app', 'diff_diagrams', 'delete_diagram'].every((n) => names.includes(n)), names);
  check('у инструментов есть описания и схемы ввода', tools.tools.every((t) => t.description && t.description.length > 20 && t.inputSchema && t.inputSchema.type === 'object'));

  const tpl = await client.callTool({ name: 'list_templates', arguments: {} });
  check('list_templates: 12 шаблонов', !tpl.isError && sc(tpl).templates.length === 12 && sc(tpl).templates.some((t) => t.id === 'order') && sc(tpl).templates.some((t) => t.id === 'bar-sales'), textOf(tpl).slice(0, 200));

  const ex = await client.callTool({ name: 'get_examples', arguments: {} });
  check('get_examples: 3 примера JSON', !ex.isError && !!sc(ex).examples.flow && !!sc(ex).examples.chartShorthand && !!sc(ex).examples.chartDatasets && /Chart\.js/.test(textOf(ex)));

  const vBad = await client.callTool({ name: 'validate_json', arguments: { json: { hello: 'world' } } });
  check('validate_json: ловит неподходящую структуру', vBad.isError === true && /Не найдены данные/.test(textOf(vBad)), textOf(vBad));
  const vSyntax = await client.callTool({ name: 'validate_json', arguments: { json: '{ bad json' } });
  check('validate_json: ловит ошибку синтаксиса', vSyntax.isError === true && /Ошибка синтаксиса/.test(textOf(vSyntax)), textOf(vSyntax));
  const vOk = await client.callTool({ name: 'validate_json', arguments: { json: { type: 'bar', labels: ['A', 'B'], values: [1, 2] } } });
  check('validate_json: сокращённый график валиден', !vOk.isError && sc(vOk).valid === true && sc(vOk).doc.mode === 'chart' && sc(vOk).doc.chart.series[0].values.length === 2, textOf(vOk));

  const vNew = await client.callTool({ name: 'validate_json', arguments: { json: { mode: 'flow', settings: { font: 'georgia' }, flow: { background: '#0b1020', background2: '#1e293b', grid: false, snap: false, snapStep: 25, newEdgeStyle: 'step', newEdgeAnimated: false, nodes: [{ id: 'a', text: 'A', x: 80, y: 80 }, { id: 'b', text: 'B', x: 320, y: 80 }], edges: [{ from: 'a', to: 'b', fromPort: 'r', toPort: 'l' }] } } } });
  const vNewDoc = sc(vNew) && sc(vNew).doc;
  const vNewEdge = vNewDoc && vNewDoc.flow.edges && vNewDoc.flow.edges[0] || {};
  check('validate_json: холст зафиксирован (без своего фона, сетка/привязка/шаг 10), точки привязки работают', !vNew.isError && !!vNewDoc && vNewDoc.settings.font === 'georgia' && vNewDoc.flow.background === '' && vNewDoc.flow.background2 === '' && vNewDoc.flow.grid === true && vNewDoc.flow.snap === true && vNewDoc.flow.snapStep === 10 && vNewDoc.flow.newEdgeStyle === 'step' && vNewDoc.flow.newEdgeAnimated === false && vNewEdge.fromPort === 'r' && vNewEdge.toPort === 'l', vNewDoc && { font: vNewDoc.settings.font, bg: vNewDoc.flow.background, bg2: vNewDoc.flow.background2, grid: vNewDoc.flow.grid, snap: vNewDoc.flow.snap, step: vNewDoc.flow.snapStep, nes: vNewDoc.flow.newEdgeStyle, ea: vNewDoc.flow.newEdgeAnimated, fp: vNewEdge });

  const vOpt = await client.callTool({ name: 'validate_json', arguments: { json: { type: 'line', labels: ['A', 'B'], values: [1, 2], options: { ticks: 7, barRadius: 12, lineWidth: 5, showPoints: false, showGrid: false, showLegend: false, showValues: false, showDiff: false, stacked: true, seriesIndex: 1 } } } });
  const vOptDoc = sc(vOpt) && sc(vOpt).doc;
  check('validate_json: опции графика (barRadius, lineWidth, showPoints, seriesIndex); сетка/легенда/значения/разница всегда включены', !vOpt.isError && !Object.prototype.hasOwnProperty.call(vOptDoc.chart.options, 'ticks') && !Object.prototype.hasOwnProperty.call(vOptDoc.chart.options, 'stacked') && vOptDoc.chart.options.barRadius === 12 && vOptDoc.chart.options.lineWidth === 5 && vOptDoc.chart.options.showPoints === false && vOptDoc.chart.options.showGrid === true && vOptDoc.chart.options.showLegend === true && vOptDoc.chart.options.showValues === true && vOptDoc.chart.options.showDiff === true && vOptDoc.chart.options.seriesIndex === 1, vOptDoc && vOptDoc.chart.options);

  const vPie = await client.callTool({ name: 'validate_json', arguments: { json: { type: 'pie', labels: ['A', 'B', 'C'], series: [{ name: 'План', values: [10, 20, 30] }, { name: 'Факт', values: [20, 20, 60] }], options: { activeSeries: 1, showValues: true } } } });
  check('validate_json: выбор ряда для круговой (activeSeries → seriesIndex)', !vPie.isError && sc(vPie).doc.chart.options.seriesIndex === 1, sc(vPie) && sc(vPie).doc.chart.options);

  const c1 = await client.callTool({ name: 'create_diagram', arguments: { template: 'bar-sales', title: 'Тест продаж' } });
  check('create_diagram: из шаблона bar-sales', !c1.isError && sc(c1).mode === 'chart' && sc(c1).name === 'Тест продаж' && fs.existsSync(sc(c1).path) && sc(c1).doc.chart.series.length === 2, { s: sc(c1) && { name: sc(c1).name, err: sc(c1).error }, t: textOf(c1).slice(0, 200) });

  const c2 = await client.callTool({
    name: 'create_diagram',
    arguments: {
      name: 'Схема тест',
      title: 'Схема тест',
      json: {
        nodes: [
          { id: 'a', text: 'Старт', shape: 'pill', fill: '#8b5cf6' },
          { id: 'b', text: 'Проверка', shape: 'diamond', fill: '#0ea5e9' },
          { id: 'c', text: 'Готово', shape: 'rounded', fill: '#10b981' },
        ],
        edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c', label: 'да', style: 'step' }],
      },
      settings: { palette: 'emerald' },
    },
  });
  const c2doc = sc(c2) && sc(c2).doc;
  const xs = c2doc ? c2doc.flow.nodes.map((n) => n.x) : [];
  check('create_diagram: схема из JSON с автораскладкой', !c2.isError && c2doc.mode === 'flow' && c2doc.flow.nodes.length === 3 && c2doc.flow.edges.length === 2 && new Set(xs).size >= 2 && xs.every((x) => Number.isFinite(x)) && c2doc.settings.palette === 'emerald' && c2doc.flow.nodes[0].shape === 'pill', { xs, err: sc(c2) && sc(c2).error });

  const c3 = await client.callTool({ name: 'create_diagram', arguments: { name: 'Без координат', json: { nodes: [{ id: 'a', text: 'Один' }, { id: 'b', text: 'Два' }], edges: [{ from: 'a', to: 'b' }] } } });
  const n3 = sc(c3) && sc(c3).doc.flow.nodes;
  check('create_diagram: блоки без x/y расставлены и не совпадают', !c3.isError && n3 && (n3[0].x !== n3[1].x || n3[0].y !== n3[1].y) && n3.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)), n3);

  const c4 = await client.callTool({ name: 'create_diagram', arguments: { template: 'no-such-template' } });
  check('create_diagram: понятная ошибка при неизвестном шаблоне', c4.isError === true && /Шаблон не найден/.test(textOf(c4)), textOf(c4));

  const u1 = await client.callTool({ name: 'update_diagram', arguments: { name: 'Тест продаж', json: { chart: { kind: 'area', title: 'Тест области', options: { lineWidth: 4, showPoints: false, ticks: 6 } } }, settings: { theme: 'light', font: 'georgia' } } });
  check('update_diagram: смена типа, темы, шрифта и опций', !u1.isError && sc(u1).doc.chart.kind === 'area' && sc(u1).doc.chart.title === 'Тест области' && sc(u1).doc.settings.theme === 'light' && sc(u1).doc.settings.font === 'georgia' && sc(u1).doc.chart.options.lineWidth === 4 && sc(u1).doc.chart.options.showPoints === false && !Object.prototype.hasOwnProperty.call(sc(u1).doc.chart.options, 'ticks') && sc(u1).doc.chart.series.length === 2, sc(u1) && { kind: sc(u1).doc && sc(u1).doc.chart.kind, err: sc(u1).error });
  const uMissing = await client.callTool({ name: 'update_diagram', arguments: { name: 'нет такой', title: 'x' } });
  check('update_diagram: ошибка для несуществующей', uMissing.isError === true && /не найдена/i.test(textOf(uMissing)), textOf(uMissing));

  // Рендер PNG существующей диаграммы (первый запуск поднимает Electron-воркер)
  const t0 = Date.now();
  const rPng = await client.callTool({ name: 'render_diagram', arguments: { name: 'Тест продаж', format: 'png', scale: 2 } });
  const pngTime = Date.now() - t0;
  const pngPath = sc(rPng) && sc(rPng).path;
  const pngContent = (rPng.content || []).find((c) => c.type === 'image');
  let pngSig = '';
  if (pngPath && fs.existsSync(pngPath)) pngSig = fs.readFileSync(pngPath).subarray(0, 4).toString('hex');
  check('render_diagram: PNG сохранён и возвращено изображение', !rPng.isError && fs.existsSync(pngPath) && pngSig === '89504e47' && sc(rPng).width > 800 && sc(rPng).format === 'png' && !!pngContent && pngContent.mimeType === 'image/png' && pngContent.data.length > 5000, { pngPath, pngSig, err: sc(rPng) && sc(rPng).error, w: sc(rPng) && sc(rPng).width, h: sc(rPng) && sc(rPng).height });
  console.log('      (первый рендер PNG: ' + pngTime + ' мс, ' + (sc(rPng) && sc(rPng).width) + '×' + (sc(rPng) && sc(rPng).height) + ')');

  const t1 = Date.now();
  const rFlow = await client.callTool({ name: 'render_diagram', arguments: { name: 'Схема тест', format: 'png', scale: 1.5, return_image: false } });
  const flowTime = Date.now() - t1;
  const flowPng = sc(rFlow) && sc(rFlow).path;
  const flowNoImage = !(rFlow.content || []).some((c) => c.type === 'image');
  check('render_diagram: PNG схемы (повторный рендер быстрый, без картинки по флагу)', !rFlow.isError && fs.existsSync(flowPng) && flowNoImage && sc(rFlow).mode === 'flow' && Date.now() - t1 < 15000, { flowPng, err: sc(rFlow) && sc(rFlow).error });
  console.log('      (повторный рендер: ' + flowTime + ' мс, ' + (sc(rFlow) && sc(rFlow).width) + '×' + (sc(rFlow) && sc(rFlow).height) + ')');

  const rSvg = await client.callTool({ name: 'render_diagram', arguments: { json: { type: 'donut', title: 'Кольцо', labels: ['A', 'B', 'C'], values: [50, 30, 20] }, format: 'svg', output: 'roundtrip.svg' } });
  const svgPath = sc(rSvg) && sc(rSvg).path;
  const svgText = svgPath && fs.existsSync(svgPath) ? fs.readFileSync(svgPath, 'utf8') : '';
  check('render_diagram: SVG из JSON без сохранения', !rSvg.isError && svgPath.endsWith('roundtrip.svg') && svgText.startsWith('<svg') && svgText.includes('pie-slice') && /viewBox=/.test(svgText), { svgPath, err: sc(rSvg) && sc(rSvg).error, len: svgText.length });

  const rOverride = await client.callTool({ name: 'render_diagram', arguments: { name: 'Тест продаж', json: { chart: { kind: 'pie' } }, format: 'svg' } });
  const ovSvg = sc(rOverride) && sc(rOverride).path ? fs.readFileSync(sc(rOverride).path, 'utf8') : '';
  check('render_diagram: name + json (рендер изменённой версии без сохранения)', !rOverride.isError && ovSvg.includes('pie-slice') && JSON.parse(fs.readFileSync(path.join(testDir, 'Тест продаж.json'), 'utf8')).chart.kind === 'area', { err: sc(rOverride) && sc(rOverride).error });

  const g1 = await client.callTool({ name: 'get_diagram', arguments: { name: 'Схема тест' } });
  check('get_diagram: возвращает документ', !g1.isError && sc(g1).doc.flow.nodes.length === 3 && JSON.parse(textOf(g1)).flow.edges.length === 2);

  const list = await client.callTool({ name: 'list_diagrams', arguments: {} });
  check('list_diagrams: перечисляет файлы', !list.isError && sc(list).diagrams.length >= 3 && sc(list).diagrams.some((d) => d.name === 'Схема тест') && sc(list).diagrams.some((d) => d.mode === 'chart'), sc(list) && sc(list).diagrams.map((d) => d.name));

  // сравнение версий
  const diffA = await client.callTool({ name: 'diff_diagrams', arguments: { left: { type: 'bar', title: 'Отчёт', labels: ['Янв', 'Фев'], series: [{ name: 'Продажи', values: [10, 20] }] }, right: { type: 'bar', title: 'Отчёт', labels: ['Янв', 'Мар'], series: [{ name: 'Продажи', values: [10, 25] }, { name: 'План', values: [12, 20] }] } } });
  const diffSc = sc(diffA);
  const diffText = textOf(diffA);
  const flatDiff = diffSc && diffSc.groups ? diffSc.groups.flatMap((g) => g.items) : [];
  check('diff_diagrams: изменения графика (категории, значения, новый ряд)', !diffA.isError && diffSc.equal === false && diffSc.summary.chg >= 2 && diffSc.summary.add >= 1 && flatDiff.some((it) => it.type === 'chg' && /Категория 2/.test(it.label) && /Фев/.test(it.detail) && /Мар/.test(it.detail)) && flatDiff.some((it) => it.type === 'chg' && /Продажи/.test(it.label) && /20/.test(it.detail) && /25/.test(it.detail)) && flatDiff.some((it) => it.type === 'add' && /План/.test(it.label)) && /Добавлено:/.test(diffText), diffSc);
  const diffSaved = await client.callTool({ name: 'diff_diagrams', arguments: { left: 'Схема тест', right: sc(c2).doc } });
  check('diff_diagrams: одинаковая диаграмма по имени и JSON — без различий', !diffSaved.isError && sc(diffSaved).equal === true && sc(diffSaved).summary.add === 0 && /Различий нет/.test(textOf(diffSaved)), textOf(diffSaved));
  const diffFlow = await client.callTool({ name: 'diff_diagrams', arguments: { left: 'Схема тест', right: { mode: 'flow', flow: { nodes: sc(c2).doc.flow.nodes.map((n) => (n.id === 'b' ? { ...n, text: 'Проверка 2' } : n)).concat([{ id: 'd', text: 'Новый', x: 900, y: 300 }]), edges: sc(c2).doc.flow.edges.slice(0, 1) } } } });
  const flowItems = sc(diffFlow) && !sc(diffFlow).error ? sc(diffFlow).groups.flatMap((g) => g.items) : [];
  check('diff_diagrams: изменения схемы (текст, новый блок, удалённая связь)', !diffFlow.isError && sc(diffFlow).equal === false && flowItems.some((it) => it.type === 'chg' && /Проверка/.test(it.label) && /Текст/.test(it.detail)) && flowItems.some((it) => it.type === 'add' && /Новый/.test(it.label)) && flowItems.some((it) => it.type === 'del' && /Связь/.test(it.label)), sc(diffFlow) || textOf(diffFlow));
  const diffBad = await client.callTool({ name: 'diff_diagrams', arguments: { left: 'нет такой', right: 'тоже нет' } });
  check('diff_diagrams: ошибка для несуществующей', diffBad.isError === true && /не найдена/i.test(textOf(diffBad)), textOf(diffBad));

  // рендер с новыми настройками (шрифт, опции графика, градиент фона и порты)
  const rStyled = await client.callTool({ name: 'render_diagram', arguments: { json: { settings: { font: 'georgia' }, type: 'bar', title: 'Стиль', labels: ['A', 'B', 'C'], series: [{ name: '1', values: [3, 6, 4] }, { name: '2', values: [4, 6, 5] }], options: { ticks: 8, barRadius: 14, showDiff: true } }, format: 'svg', output: 'styled-chart.svg' } });
  const styledSvg = sc(rStyled) && sc(rStyled).path && fs.existsSync(sc(rStyled).path) ? fs.readFileSync(sc(rStyled).path, 'utf8') : '';
  const styledDiffs = (styledSvg.match(/class="bar-diff"/g) || []).length;
  check('render_diagram: шрифт, опции и полоски разницы (bar-diff) в SVG', !rStyled.isError && styledSvg.includes('Georgia') && (styledSvg.match(/bar-shape/g) || []).length === 6 && styledDiffs === 2 && /rgba\([^)]+,0\.5\)/.test(styledSvg) && (styledSvg.match(/chart-grid/g) || []).length >= 1, { err: sc(rStyled) && sc(rStyled).error, len: styledSvg.length, geo: styledSvg.includes('Georgia'), styledDiffs });
  const rPie = await client.callTool({ name: 'render_diagram', arguments: { json: { type: 'pie', title: 'Выбор ряда', labels: ['A', 'B', 'C'], series: [{ name: 'План', values: [10, 20, 30] }, { name: 'Факт', values: [20, 20, 60] }], options: { showValues: true, seriesIndex: 1 } }, format: 'svg', output: 'pie-series.svg' } });
  const pieSvg = sc(rPie) && sc(rPie).path && fs.existsSync(sc(rPie).path) ? fs.readFileSync(sc(rPie).path, 'utf8') : '';
  check('render_diagram: круговая показывает выбранный ряд (seriesIndex)', !rPie.isError && pieSvg.includes('60%') && pieSvg.includes('20%') && !pieSvg.includes('17%'), { err: sc(rPie) && sc(rPie).error, len: pieSvg.length, has60: pieSvg.includes('60%'), has17: pieSvg.includes('17%') });
  const rGrad = await client.callTool({ name: 'render_diagram', arguments: { name: 'Схема тест', json: { flow: { background: '#0b1020', background2: '#1e3a8a' } }, format: 'svg', output: 'gradient-flow.svg' } });
  const gradSvg = sc(rGrad) && sc(rGrad).path && fs.existsSync(sc(rGrad).path) ? fs.readFileSync(sc(rGrad).path, 'utf8') : '';
  check('render_diagram: свой фон схемы убран, сетка из точек остаётся в SVG', !rGrad.isError && !/id="bgGrad"/.test(gradSvg) && !/url\(#bgGrad\)/.test(gradSvg) && /gridPat/.test(gradSvg), { err: sc(rGrad) && sc(rGrad).error, len: gradSvg.length });

  const d1 = await client.callTool({ name: 'delete_diagram', arguments: { name: 'Без координат' } });
  check('delete_diagram: удаляет файл', !d1.isError && !fs.existsSync(path.join(testDir, 'Без координат.json')), textOf(d1));

  const rNone = await client.callTool({ name: 'render_diagram', arguments: {} });
  check('render_diagram: ошибка без name/json', rNone.isError === true && /Укажите name/.test(textOf(rNone)), textOf(rNone));

  const gMissing = await client.callTool({ name: 'get_diagram', arguments: { name: 'нет такой' } });
  check('get_diagram: ошибка с подсказкой', gMissing.isError === true && /не найдена/i.test(textOf(gMissing)) && /Доступные/.test(textOf(gMissing)), textOf(gMissing));

  const openMissing = await client.callTool({ name: 'open_in_app', arguments: { name: 'нет такой' } });
  check('open_in_app: ошибка для несуществующей', openMissing.isError === true, textOf(openMissing));
} catch (e) {
  failed++;
  console.log('TEST CRASH', e && e.stack || e);
} finally {
  try { await client.close(); } catch (e) { /* ignore */ }
  fs.rmSync(testDir, { recursive: true, force: true });
}
console.log('\nИТОГО: ' + passed + ' пройдено, ' + failed + ' провалено');
process.exit(failed ? 1 : 0);
