#!/usr/bin/env node
/* «Диа» — MCP-сервер (stdio).
   Инструменты: шаблоны, примеры, создание/редактирование/проверка JSON, рендер SVG/PNG,
   список/чтение/удаление файлов диаграмм и открытие в настольном приложении. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DIAGRAMS_DIR = process.env.DIA_DIR
  ? path.resolve(process.env.DIA_DIR)
  : path.join(os.homedir(), 'Documents', 'Диа');
const ELECTRON_PATH = path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const WORKER_PATH = path.join(PROJECT_ROOT, 'render-worker.js');

/* ---------- Общие модули приложения (валидация и шаблоны) ---------- */
globalThis.window = globalThis;
for (const rel of ['renderer/js/util.js', 'renderer/js/schema.js', 'renderer/js/diff.js']) {
  const code = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
  vm.runInThisContext(code, { filename: rel });
}
const Schema = globalThis.Schema;
const U = globalThis.U;
const DocDiff = globalThis.DocDiff;

class UserError extends Error {}
function errorResult(err) {
  const message = String((err && err.message) || err || 'Неизвестная ошибка');
  return { content: [{ type: 'text', text: 'Ошибка: ' + message }], isError: true, structuredContent: { ok: false, error: message } };
}

/* ---------- Работа с диаграммами ---------- */

function sanitizeName(name) {
  let s = String(name == null ? '' : name).replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '');
  if (s.length > 70) s = s.slice(0, 70).trim();
  return s || 'diagram';
}

function resolveDiagramPath(name) {
  const raw = String(name == null ? '' : name).trim().replace(/^"|"$/g, '');
  if (!raw) throw new UserError('Укажите имя диаграммы (name) или путь к .json.');
  if (path.isAbsolute(raw)) return /\.json$/i.test(raw) ? raw : raw + '.json';
  const base = raw.replace(/[\\/]+/g, ' ').replace(/\.json$/i, '').trim();
  return path.join(DIAGRAMS_DIR, sanitizeName(base) + '.json');
}

function availableHint() {
  try {
    const names = fs.readdirSync(DIAGRAMS_DIR).filter((f) => /\.json$/i.test(f)).map((f) => f.replace(/\.json$/i, ''));
    if (!names.length) return ' В папке диаграмм пока пусто — создайте диаграмму через create_diagram.';
    return ' Доступные: ' + names.slice(0, 12).join(', ') + (names.length > 12 ? '…' : '') + '.';
  } catch (e) { return ''; }
}

function readDocFile(filePath) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(filePath, 'utf8')); }
  catch (e) { throw new UserError('Не удалось прочитать JSON из ' + filePath + ': ' + e.message); }
  const res = Schema.normalizeInput(raw, null);
  return res.doc;
}

function saveDocFile(doc, desiredName, opts = {}) {
  fs.mkdirSync(DIAGRAMS_DIR, { recursive: true });
  const base = sanitizeName(desiredName || doc.title);
  let file = path.join(DIAGRAMS_DIR, base + '.json');
  if (!opts.overwrite) {
    let i = 2;
    while (fs.existsSync(file)) { file = path.join(DIAGRAMS_DIR, `${base}-${i}.json`); i++; }
  }
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  return { file, name: path.basename(file, '.json') };
}

function normalizeSpec(input, baseDoc) {
  let parsed = input;
  if (typeof input === 'string') {
    try { parsed = JSON.parse(input); }
    catch (e) { throw new UserError('Ошибка синтаксиса JSON: ' + e.message); }
  }
  return Schema.normalizeInput(parsed, baseDoc || null);
}

function summarize(doc) {
  if (doc.mode === 'chart') {
    const kindName = (Schema.CHART_KINDS.find((k) => k.id === doc.chart.kind) || { name: doc.chart.kind }).name;
    const heading = doc.chart.title || doc.title;
    return `График «${heading}» (${doc.chart.kind} — ${kindName}): ${doc.chart.labels.length} катег., ${doc.chart.series.length} ряд.`;
  }
  return `Схема «${doc.title}»: ${doc.flow.nodes.length} блок., ${doc.flow.edges.length} связей.`;
}

function allTemplates() {
  const flow = Schema.FLOW_TEMPLATES.map((t) => ({ id: t.id, name: t.name, desc: t.desc, mode: 'flow' }));
  const chart = Schema.CHART_TEMPLATES.map((t) => ({
    id: t.id, name: t.name, desc: t.desc, mode: 'chart',
    kind: (t.doc && t.doc.chart && t.doc.chart.kind) || 'bar',
  }));
  return [...flow, ...chart];
}

function findTemplate(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const all = [
    ...Schema.FLOW_TEMPLATES.map((t) => ({ ...t, _mode: 'flow' })),
    ...Schema.CHART_TEMPLATES.map((t) => ({ ...t, _mode: 'chart' })),
  ];
  return all.find((t) => t.id.toLowerCase() === q)
    || all.find((t) => t.name.toLowerCase() === q)
    || all.find((t) => t.name.toLowerCase().includes(q))
    || all.find((t) => t.desc.toLowerCase().includes(q))
    || null;
}

function applySettings(doc, settings) {
  if (!settings || typeof settings !== 'object') return;
  if (settings.theme === 'dark' || settings.theme === 'light') doc.settings.theme = settings.theme;
  if (settings.palette && Schema.PALETTES[settings.palette]) doc.settings.palette = settings.palette;
  if (settings.font && Schema.FONTS[settings.font]) doc.settings.font = settings.font;
  if (typeof settings.animate === 'boolean') doc.settings.animate = settings.animate;
  if (typeof settings.speed === 'number' && Number.isFinite(settings.speed)) doc.settings.speed = Math.max(100, Math.min(5000, settings.speed));
}

function resolveDocInput(input, label) {
  if (input === undefined || input === null) throw new UserError(`Не передана диаграмма ${label}: укажите имя сохранённого файла, путь к .json или JSON.`);
  if (typeof input === 'object') return normalizeSpec(input, null).doc;
  const s = String(input).trim();
  if (!s) throw new UserError(`Пустое значение для диаграммы ${label}.`);
  if (s.startsWith('{') || s.startsWith('[')) return normalizeSpec(s, null).doc;
  const p = resolveDiagramPath(s);
  if (!fs.existsSync(p)) throw new UserError('Диаграмма не найдена: ' + p + availableHint());
  return readDocFile(p);
}

function diffHtmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '; ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFiniteNum(v) {
  if (v === undefined || v === null || v === '') return false;
  return Number.isFinite(Number(v));
}

/** true, если в переданном JSON у блоков схемы нет координат x/y */
function needsLayout(json) {
  let parsed = json;
  if (typeof json === 'string') { try { parsed = JSON.parse(json); } catch (e) { return false; } }
  if (!parsed || typeof parsed !== 'object') return false;
  const flowPart = parsed.flow && typeof parsed.flow === 'object' ? parsed.flow : parsed;
  const nodes = flowPart.nodes;
  if (!Array.isArray(nodes) || !nodes.length) return false;
  return nodes.some((n) => !n || typeof n !== 'object' || !isFiniteNum(n.x) || !isFiniteNum(n.y));
}

/** Та же слоистая раскладка, что в кнопке «Упорядочить» приложения */
function autoLayoutFlow(flow) {
  const nodes = flow.nodes;
  if (!nodes.length) return;
  const levels = new Map(nodes.map((n) => [n.id, 0]));
  const count = nodes.length;
  for (let it = 0; it < count; it++) {
    let changed = false;
    for (const e of flow.edges) {
      if (e.from === e.to) continue;
      const lu = levels.get(e.from), lv = levels.get(e.to);
      if (lu === undefined || lv === undefined) continue;
      if (lv < lu + 1 && lu + 1 < count) { levels.set(e.to, lu + 1); changed = true; }
    }
    if (!changed) break;
  }
  const groups = new Map();
  nodes.forEach((n) => {
    const l = levels.get(n.id) || 0;
    if (!groups.has(l)) groups.set(l, []);
    groups.get(l).push(n);
  });
  const colW = 290, rowGap = 135, centerY = 380;
  [...groups.keys()].sort((a, b) => a - b).forEach((l) => {
    const arr = groups.get(l);
    const colMaxW = Math.max(...arr.map((n) => n.w));
    arr.forEach((node, i) => {
      node.x = 80 + l * colW + (colMaxW - node.w) / 2;
      node.y = centerY - ((arr.length - 1) * rowGap) / 2 + i * rowGap - node.h / 2;
      if (flow.snap) {
        node.x = Math.round(node.x / flow.snapStep) * flow.snapStep;
        node.y = Math.round(node.y / flow.snapStep) * flow.snapStep;
      }
    });
  });
}

function fmtBytes(n) {
  if (n < 1024) return n + ' Б';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' КБ';
  return (n / 1024 / 1024).toFixed(1) + ' МБ';
}

/* ---------- Фоновый рендер через Electron (локальный HTTP-мост) ---------- */

let workerProc = null;
let workerServer = null;
let workerPort = 0;
let waitingRes = null;
let jobSeq = 0;
const jobQueue = [];
const pendingRenders = new Map();
let workerStderr = '';

function startWorkerServer() {
  if (workerServer && workerPort) return Promise.resolve(workerPort);
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const url = req.url || '/';
      if (req.method === 'GET' && url === '/next') {
        const sendJob = (job) => {
          const body = JSON.stringify({ job: job });
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
          res.end(body);
        };
        if (jobQueue.length) { sendJob(jobQueue.shift()); return; }
        if (waitingRes) { try { waitingRes.res.writeHead(204); waitingRes.res.end(); } catch (e) { /* ignore */ } waitingRes = null; }
        const timer = setTimeout(() => {
          if (waitingRes && waitingRes.res === res) {
            waitingRes = null;
            try { res.writeHead(204); res.end(); } catch (e) { /* ignore */ }
          }
        }, 20000);
        if (timer.unref) timer.unref();
        waitingRes = { res: res, timer: timer };
        req.on('close', () => {
          if (waitingRes && waitingRes.res === res) { clearTimeout(timer); waitingRes = null; }
        });
        return;
      }
      if (req.method === 'POST' && (url === '/result' || url === '/hello')) {
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk) => { if (body.length < 96 * 1024 * 1024) body += chunk; });
        req.on('end', () => {
          try { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); } catch (e) { /* ignore */ }
          if (url === '/hello') return;
          let msg;
          try { msg = JSON.parse(body); } catch (e) { return; }
          const p = pendingRenders.get(msg.id);
          if (p) {
            pendingRenders.delete(msg.id);
            clearTimeout(p.timer);
            if (msg.ok) p.resolve(msg);
            else p.reject(new Error(msg.error || 'Ошибка рендера'));
          }
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    srv.on('error', (err) => reject(new Error('Не удалось запустить локальный сервер рендера: ' + err.message)));
    srv.listen(0, '127.0.0.1', () => {
      workerServer = srv;
      workerPort = srv.address().port;
      resolve(workerPort);
    });
  });
}

async function ensureWorker() {
  if (workerProc && workerProc.exitCode === null && !workerProc.killed) return;
  if (!fs.existsSync(ELECTRON_PATH)) {
    throw new UserError('Не найден Electron (' + ELECTRON_PATH + '). Установите зависимости: npm install в папке ' + PROJECT_ROOT);
  }
  if (!fs.existsSync(WORKER_PATH)) throw new UserError('Не найден рендер-воркер: ' + WORKER_PATH);
  const port = await startWorkerServer();
  const child = spawn(ELECTRON_PATH, [WORKER_PATH, String(port)], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, cwd: PROJECT_ROOT });
  workerProc = child;
  workerStderr = '';
  if (child.stderr) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { workerStderr = (workerStderr + d).slice(-2000); });
  }
  child.on('error', (err) => { workerStderr = (workerStderr + ' ' + err.message).slice(-2000); });
  child.on('exit', (code) => {
    if (workerProc === child) workerProc = null;
    if (pendingRenders.size) {
      const tail = workerStderr.trim() ? ': ' + workerStderr.trim().split(/\r?\n/).slice(-2).join(' ') : '';
      for (const [, p] of pendingRenders) {
        clearTimeout(p.timer);
        p.reject(new Error('Рендер-воркер завершился (код ' + code + ')' + tail));
      }
      pendingRenders.clear();
      jobQueue.length = 0;
    }
  });
}

function renderWithWorker(doc, format, scale) {
  return new Promise((resolve, reject) => {
    const id = ++jobSeq;
    const timer = setTimeout(() => {
      if (pendingRenders.has(id)) {
        pendingRenders.delete(id);
        reject(new Error('Рендер занял больше 90 секунд и был прерван'));
        try { if (workerProc) workerProc.kill(); } catch (e) { /* ignore */ }
      }
    }, 90000);
    if (timer.unref) timer.unref();
    pendingRenders.set(id, { resolve: resolve, reject: reject, timer: timer });
    ensureWorker().then(() => {
      jobQueue.push({ id: id, doc: doc, format: format, scale: scale });
      if (waitingRes && jobQueue.length) {
        const w = waitingRes;
        waitingRes = null;
        clearTimeout(w.timer);
        const job = jobQueue.shift();
        const body = JSON.stringify({ job: job });
        try {
          w.res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
          w.res.end(body);
        } catch (e) { /* воркер уже отключился, заберёт задачу при следующем опросе */ }
      }
    }).catch((err) => {
      const p = pendingRenders.get(id);
      if (p) { pendingRenders.delete(id); clearTimeout(p.timer); p.reject(err); }
    });
  });
}

function cleanupWorker() {
  if (waitingRes) {
    try { waitingRes.res.writeHead(204); waitingRes.res.end(); } catch (e) { /* ignore */ }
    clearTimeout(waitingRes.timer);
    waitingRes = null;
  }
  if (workerProc) {
    try { workerProc.kill(); } catch (e) { /* ignore */ }
    workerProc = null;
  }
  if (workerServer) {
    try { workerServer.close(); } catch (e) { /* ignore */ }
    workerServer = null;
    workerPort = 0;
  }
}
process.on('exit', cleanupWorker);
process.on('SIGINT', () => { cleanupWorker(); process.exit(0); });
process.on('SIGTERM', () => { cleanupWorker(); process.exit(0); });

/* ---------- MCP-сервер и инструменты ---------- */

const server = new McpServer(
  { name: 'dia', version: '1.0.0' },
  {
    instructions: '«Диа»: создание и редактирование схем (блоки и связи) и графиков (bar, hbar, line, area, pie, donut, radar), проверка JSON, сравнение версий (diff), рендер в SVG/PNG, хранение .json в папке «' + DIAGRAMS_DIR + '» и открытие диаграмм в настольном приложении. Поддерживаются шрифты (system, arial, georgia, mono), точки привязки связей (fromPort/toPort), настройки графиков (barRadius, lineWidth, showPoints, seriesIndex — выбор ряда для круговой/кольцевой); сетка, легенда, значения и разница между рядами всегда включены, деления оси считаются автоматически. Свой фон схемы убран, сетка/привязка/шаг 10 зафиксированы.',
  }
);

const JsonSpec = z.union([z.string(), z.record(z.any())]).describe('JSON диаграммы: полный документ, сокращённая схема {nodes, edges}, график {type, labels, series} или конфиг Chart.js с data.datasets; можно передать строкой');
const SettingsSpec = z.object({
  theme: z.enum(['dark', 'light']).optional().describe('Тема оформления'),
  palette: z.enum(['aurora', 'ocean', 'sunset', 'emerald', 'candy', 'mono']).optional().describe('Палитра цветов'),
  font: z.enum(['system', 'arial', 'georgia', 'mono']).optional().describe('Шрифт подписей: system (Segoe UI), arial, georgia (с засечками), mono (моноширинный)'),
  animate: z.boolean().optional().describe('Анимации'),
  speed: z.number().optional().describe('Скорость анимации, мс (100–5000)'),
}).optional();

server.registerTool('list_templates', {
  title: 'Список шаблонов',
  description: 'Вернуть готовые шаблоны схем и графиков «Диа» (id, название, описание, режим). Используйте id или название в create_diagram(template=...).',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, async () => {
  const templates = allTemplates();
  const lines = ['Шаблоны схем:']; 
  templates.filter((t) => t.mode === 'flow').forEach((t) => lines.push(`- ${t.id} — «${t.name}»: ${t.desc}`));
  lines.push('Шаблоны графиков:');
  templates.filter((t) => t.mode === 'chart').forEach((t) => lines.push(`- ${t.id} — «${t.name}» (${t.kind}): ${t.desc}`));
  return { content: [{ type: 'text', text: lines.join('\n') }], structuredContent: { ok: true, templates } };
});

server.registerTool('get_examples', {
  title: 'Примеры JSON',
  description: 'Вернуть примеры JSON для «Диа»: полная схема, сокращённый график и формат Chart.js с datasets. Полезно, чтобы понять синтаксис перед create_diagram/validate_json.',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, async () => {
  const ex = Schema.JSON_EXAMPLES;
  const text = [
    'Пример 1 — схема (flow):', JSON.stringify(ex.flow, null, 2),
    'Пример 2 — график сокращённо:', JSON.stringify(ex.chartShorthand, null, 2),
    'Пример 3 — график в формате Chart.js:', JSON.stringify(ex.chartDatasets, null, 2),
  ].join('\n\n');
  return {
    content: [{ type: 'text', text }],
    structuredContent: { ok: true, examples: ex, templates: allTemplates().map((t) => ({ id: t.id, name: t.name, mode: t.mode })) },
  };
});

server.registerTool('validate_json', {
  title: 'Проверить JSON диаграммы',
  description: 'Проверить JSON для «Диа»: синтаксис, структуру, связи на существующие блоки. Возвращает нормализованный документ, предупреждения и краткое описание. Ничего не сохраняет. Понимает поля: settings.font, flow.newEdgeStyle/newEdgeAnimated, edge.fromPort/toPort (auto|t|r|b|l), chart.options.barRadius/lineWidth/showPoints/seriesIndex. Холст схемы зафиксирован (background пустой, grid/snap true, snapStep 10), сетка/легенда/значения/разница графиков всегда включены, stacked и ticks убраны.',
  inputSchema: {
    json: JsonSpec,
  },
  annotations: { readOnlyHint: true },
}, async ({ json }) => {
  try {
    const res = normalizeSpec(json, null);
    const doc = res.doc;
    const sum = summarize(doc);
    const warnText = res.warnings.length ? '\nЗамечания: ' + res.warnings.join(' ') : '';
    return {
      content: [{ type: 'text', text: `JSON корректен. ${sum}${warnText}` }],
      structuredContent: { ok: true, valid: true, mode: doc.mode, title: doc.title, summary: sum, warnings: res.warnings, doc: doc },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('create_diagram', {
  title: 'Создать диаграмму',
  description: 'Создать схему или график: из шаблона (template), из JSON (json — полный документ, сокращённые nodes/edges или type/labels/series, Chart.js datasets) или с нуля. Сохраняет .json в папку диаграмм и возвращает имя (name) для рендера и открытия. Если у блоков схемы не указаны координаты x/y, они расставляются автоматически (layout). Поддерживает шрифты (settings.font), точки привязки связей (fromPort/toPort) и тонкие опции графиков (chart.options.barRadius, lineWidth, showPoints, seriesIndex).',
  inputSchema: {
    title: z.string().optional().describe('Название диаграммы (заголовок и имя файла)'),
    name: z.string().optional().describe('Имя файла без .json (по умолчанию из title)'),
    mode: z.enum(['flow', 'chart']).optional().describe('Режим для пустой диаграммы: flow — схема, chart — график'),
    template: z.string().optional().describe('id или название шаблона (см. list_templates), например order, team, arch, bar-sales, area-traffic, donut-share, radar-team, hbar-budget'),
    json: JsonSpec.optional().describe('JSON-описание диаграммы; накладывается поверх шаблона (если он задан)'),
    settings: SettingsSpec,
    layout: z.boolean().optional().describe('Автораскладка блоков, если в json у них нет координат (по умолчанию true)'),
    save: z.boolean().optional().describe('Сохранять ли файл .json (по умолчанию true)'),
  },
}, async ({ title, name, mode, template, json, settings, layout, save }) => {
  try {
    const warnings = [];
    let base;
    if (template) {
      const tpl = findTemplate(template);
      if (!tpl) throw new UserError('Шаблон не найден: "' + template + '". Доступные: ' + allTemplates().map((t) => t.id).join(', '));
      base = Schema.normalizeInput(U.deepClone(tpl.doc), null).doc;
    } else {
      base = Schema.defaultDoc();
      if (mode) base.mode = mode;
    }
    let doc;
    if (json !== undefined) {
      const res = normalizeSpec(json, base);
      doc = res.doc;
      warnings.push(...res.warnings);
    } else {
      doc = base;
    }
    if (title !== undefined && String(title).trim()) doc.title = String(title).trim();
    if (!doc.title) doc.title = 'Новая диаграмма';
    applySettings(doc, settings);
    if (doc.mode === 'flow' && layout !== false && json !== undefined && needsLayout(json)) autoLayoutFlow(doc.flow);

    let fileInfo = null;
    if (save !== false) fileInfo = saveDocFile(doc, name || doc.title, { overwrite: false });
    const sum = summarize(doc);
    const lines = [(save !== false ? 'Диаграмма создана' : 'Диаграмма подготовлена (не сохранена)') + ': ' + sum];
    if (fileInfo) lines.push('Файл: ' + fileInfo.file, 'Имя (name): ' + fileInfo.name);
    if (warnings.length) lines.push('Замечания: ' + warnings.join(' '));
    return {
      content: [{ type: 'text', text: lines.join('\n') + '\n\nJSON:\n' + JSON.stringify(doc) }],
      structuredContent: {
        ok: true, name: fileInfo ? fileInfo.name : null, path: fileInfo ? fileInfo.file : null,
        mode: doc.mode, title: doc.title, summary: sum, warnings: warnings, doc: doc,
      },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('list_diagrams', {
  title: 'Список сохранённых диаграмм',
  description: 'Показать сохранённые .json-диаграммы в папке «Диа» (имя, заголовок, режим, краткое описание, дата изменения).',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, async () => {
  try {
    let files = [];
    try { files = fs.readdirSync(DIAGRAMS_DIR).filter((f) => /\.json$/i.test(f)); } catch (e) { files = []; }
    const diagrams = [];
    for (const f of files) {
      const filePath = path.join(DIAGRAMS_DIR, f);
      try {
        const stat = fs.statSync(filePath);
        const doc = readDocFile(filePath);
        diagrams.push({
          name: f.replace(/\.json$/i, ''), path: filePath, title: doc.title, mode: doc.mode,
          summary: summarize(doc), modified: stat.mtime.toISOString(), bytes: stat.size,
        });
      } catch (e) {
        diagrams.push({ name: f.replace(/\.json$/i, ''), path: filePath, title: f, mode: 'unknown', summary: 'не читается: ' + e.message, modified: '', bytes: 0 });
      }
    }
    diagrams.sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
    let text;
    if (!diagrams.length) text = 'В папке диаграмм пока нет сохранённых .json: ' + DIAGRAMS_DIR;
    else {
      text = 'Диаграммы в ' + DIAGRAMS_DIR + ':\n' + diagrams.map((d) =>
        `- ${d.name} — ${d.summary}${d.modified ? ' · ' + d.modified.slice(0, 16).replace('T', ' ') : ''}`).join('\n');
    }
    return { content: [{ type: 'text', text }], structuredContent: { ok: true, dir: DIAGRAMS_DIR, diagrams: diagrams } };
  } catch (err) { return errorResult(err); }
});

server.registerTool('get_diagram', {
  title: 'Получить диаграмму',
  description: 'Прочитать сохранённую диаграмму по имени (name) или полному пути к .json и вернуть её JSON-документ.',
  inputSchema: {
    name: z.string().describe('Имя диаграммы из list_diagrams (без .json) или полный путь к .json'),
  },
  annotations: { readOnlyHint: true },
}, async ({ name }) => {
  try {
    const filePath = resolveDiagramPath(name);
    if (!fs.existsSync(filePath)) throw new UserError('Диаграмма не найдена: ' + filePath + availableHint());
    const doc = readDocFile(filePath);
    const sum = summarize(doc);
    return {
      content: [{ type: 'text', text: JSON.stringify(doc, null, 2) }],
      structuredContent: {
        ok: true, name: path.basename(filePath, '.json'), path: filePath,
        mode: doc.mode, title: doc.title, summary: sum, doc: doc,
      },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('update_diagram', {
  title: 'Изменить диаграмму',
  description: 'Обновить сохранённую диаграмму: json накладывается на текущий документ (как вставка JSON во вкладке «JSON» приложения) — можно передать только изменившиеся части, например {mode:"chart", chart:{kind:"pie"}} или {flow:{nodes:[...], edges:[...]}}. Также можно сменить title и settings (theme, palette, font, animate, speed). Файл перезаписывается.',
  inputSchema: {
    name: z.string().describe('Имя диаграммы или путь к .json'),
    json: JsonSpec.optional().describe('Изменения: полный документ или частичные данные'),
    title: z.string().optional().describe('Новый заголовок'),
    settings: SettingsSpec,
    layout: z.boolean().optional().describe('Автораскладка схемы, если в переданных nodes нет координат (по умолчанию true)'),
  },
}, async ({ name, json, title, settings, layout }) => {
  try {
    const filePath = resolveDiagramPath(name);
    if (!fs.existsSync(filePath)) throw new UserError('Диаграмма не найдена: ' + filePath + availableHint());
    if (json === undefined && title === undefined && settings === undefined) throw new UserError('Нечего менять: передайте json, title или settings.');
    const cur = readDocFile(filePath);
    const warnings = [];
    let doc = cur;
    if (json !== undefined) {
      const res = normalizeSpec(json, cur);
      doc = res.doc;
      warnings.push(...res.warnings);
    }
    if (title !== undefined && String(title).trim()) doc.title = String(title).trim();
    applySettings(doc, settings);
    if (doc.mode === 'flow' && layout !== false && json !== undefined && needsLayout(json)) autoLayoutFlow(doc.flow);
    fs.writeFileSync(filePath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
    const sum = summarize(doc);
    const lines = ['Диаграмма обновлена: ' + sum, 'Файл: ' + filePath];
    if (warnings.length) lines.push('Замечания: ' + warnings.join(' '));
    return {
      content: [{ type: 'text', text: lines.join('\n') + '\n\nJSON:\n' + JSON.stringify(doc) }],
      structuredContent: {
        ok: true, name: path.basename(filePath, '.json'), path: filePath,
        mode: doc.mode, title: doc.title, summary: sum, warnings: warnings, doc: doc,
      },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('render_diagram', {
  title: 'Отрендерить диаграмму (PNG/SVG)',
  description: 'Отрендерить сохранённую диаграмму (name) или диаграмму прямо из JSON (json) в PNG или SVG настоящим движком «Диа». Файл сохраняется рядом с диаграммой (или по пути output). Для PNG возвращается также изображение, чтобы его можно было показать пользователю. Если передан json без координат у блоков схемы — они расставляются автоматически.',
  inputSchema: {
    name: z.string().optional().describe('Имя сохранённой диаграммы или путь к .json'),
    json: JsonSpec.optional().describe('JSON диаграммы для рендера без создания файла (или вместе с name — рендер изменённой версии без сохранения)'),
    format: z.enum(['png', 'svg']).optional().describe('Формат: png (по умолчанию) или svg'),
    output: z.string().optional().describe('Куда сохранить результат: полный путь или имя файла относительно папки диаграмм'),
    scale: z.number().optional().describe('Масштаб PNG, 1–4 (по умолчанию 2)'),
    return_image: z.boolean().optional().describe('Возвращать ли PNG как изображение (по умолчанию true)'),
    layout: z.boolean().optional().describe('Автораскладка схемы из json без координат (по умолчанию true)'),
  },
}, async ({ name, json, format, output, scale, return_image, layout }) => {
  try {
    let doc;
    let baseName;
    if (json !== undefined && name) {
      const filePath = resolveDiagramPath(name);
      if (!fs.existsSync(filePath)) throw new UserError('Диаграмма не найдена: ' + filePath + availableHint());
      const cur = readDocFile(filePath);
      doc = normalizeSpec(json, cur).doc;
      baseName = sanitizeName(path.basename(filePath, '.json'));
    } else if (json !== undefined) {
      doc = normalizeSpec(json, null).doc;
      baseName = sanitizeName(doc.title || 'diagram');
    } else if (name) {
      const filePath = resolveDiagramPath(name);
      if (!fs.existsSync(filePath)) throw new UserError('Диаграмма не найдена: ' + filePath + availableHint());
      doc = readDocFile(filePath);
      baseName = sanitizeName(path.basename(filePath, '.json'));
    } else {
      throw new UserError('Укажите name (сохранённую диаграмму) или json (описание диаграммы).');
    }
    if (doc.mode === 'flow' && layout !== false && json !== undefined && needsLayout(json)) autoLayoutFlow(doc.flow);

    const fmt = format === 'svg' ? 'svg' : 'png';
    const sc = Math.max(1, Math.min(4, Number(scale) || 2));
    fs.mkdirSync(DIAGRAMS_DIR, { recursive: true });
    let outPath = output ? String(output) : path.join(DIAGRAMS_DIR, baseName + '.' + fmt);
    if (!path.isAbsolute(outPath)) outPath = path.resolve(DIAGRAMS_DIR, outPath);
    if (!path.extname(outPath)) outPath += '.' + fmt;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const res = await renderWithWorker(doc, fmt, sc);
    let bytes;
    let text;
    if (fmt === 'svg') {
      fs.writeFileSync(outPath, res.svg, 'utf8');
      bytes = fs.statSync(outPath).size;
      text = `SVG сохранён: ${outPath}\nХолст: ${Math.round(res.width)}×${Math.round(res.height)} ед., ${fmtBytes(bytes)}, режим: ${doc.mode}`;
    } else {
      const buf = Buffer.from(res.pngBase64 || '', 'base64');
      if (!buf.length) throw new UserError('Воркер вернул пустой PNG');
      fs.writeFileSync(outPath, buf);
      bytes = buf.length;
      text = `PNG сохранён: ${outPath}\nРазмер: ${res.pxWidth}×${res.pxHeight} px (масштаб ${sc}), ${fmtBytes(bytes)}, режим: ${doc.mode}`;
    }
    const content = [{ type: 'text', text: text }];
    if (fmt === 'png' && return_image !== false && res.pngBase64) {
      content.push({ type: 'image', data: res.pngBase64, mimeType: 'image/png' });
    }
    return {
      content: content,
      structuredContent: {
        ok: true, path: outPath, format: fmt, width: res.pxWidth, height: res.pxHeight,
        logicalWidth: res.width, logicalHeight: res.height, scale: fmt === 'png' ? sc : 1,
        bytes: bytes, mode: doc.mode, title: doc.title, summary: summarize(doc),
      },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('open_in_app', {
  title: 'Открыть в «Диа»',
  description: 'Открыть сохранённую диаграмму в настольном приложении «Диа» (запускает его или передаёт файл уже открытому окну).',
  inputSchema: {
    name: z.string().describe('Имя диаграммы или путь к .json'),
  },
}, async ({ name }) => {
  try {
    const filePath = resolveDiagramPath(name);
    if (!fs.existsSync(filePath)) throw new UserError('Диаграмма не найдена: ' + filePath + availableHint());
    const doc = readDocFile(filePath);
    // Если приложение установлено из установщика — открываем в нём, иначе запускаем версию из папки проекта.
    const installedCandidates = [
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'dia', 'Dia.exe') : '',
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'dia', 'Диа.exe') : '',
    ].filter(Boolean);
    const installedExe = installedCandidates.find((p) => fs.existsSync(p)) || installedCandidates[0];
    let child;
    if (installedExe && fs.existsSync(installedExe)) {
      child = spawn(installedExe, ['--open=' + filePath], { detached: true, stdio: 'ignore', cwd: path.dirname(installedExe) });
    } else {
      if (!fs.existsSync(ELECTRON_PATH)) throw new UserError('Не найден Electron: ' + ELECTRON_PATH);
      child = spawn(ELECTRON_PATH, [PROJECT_ROOT, '--open=' + filePath], { detached: true, stdio: 'ignore', cwd: PROJECT_ROOT });
    }
    child.unref();
    return {
      content: [{ type: 'text', text: `Открываю в «Диа»: ${summarize(doc)}\nФайл: ${filePath}` }],
      structuredContent: { ok: true, path: filePath, name: path.basename(filePath, '.json'), mode: doc.mode, title: doc.title },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('diff_diagrams', {
  title: 'Сравнить две диаграммы',
  description: 'Сравнить две версии диаграммы (имя сохранённого файла, путь к .json или JSON) и вернуть различия: что добавлено, удалено и изменено — блоки, связи, текст, цвета, точки привязки, категории, ряды, опции графиков, шрифт. Удобно, чтобы проверить правки перед рендером или описать изменения пользователю.',
  inputSchema: {
    left: z.union([z.string(), z.record(z.any())]).describe('Первая (старая) диаграмма: имя сохранённого файла, путь к .json или JSON'),
    right: z.union([z.string(), z.record(z.any())]).describe('Вторая (новая) диаграмма: имя сохранённого файла, путь к .json или JSON'),
  },
  annotations: { readOnlyHint: true },
}, async ({ left, right }) => {
  try {
    const a = resolveDocInput(left, 'left');
    const b = resolveDocInput(right, 'right');
    const diff = DocDiff.diffDocs(a, b);
    const lines = [`Сравнение: ${summarize(a)} → ${summarize(b)}`];
    if (diff.equal) {
      lines.push('Различий нет — содержимое диаграмм полностью совпадает.');
    } else {
      lines.push(`Добавлено: ${diff.summary.add}, удалено: ${diff.summary.del}, изменено: ${diff.summary.chg}.`);
      diff.groups.forEach((g) => {
        lines.push('', `[${g.title}] (${g.items.length})`);
        g.items.slice(0, 40).forEach((it) => {
          const mark = it.type === 'add' ? '+' : it.type === 'del' ? '-' : '~';
          const detail = diffHtmlToText(it.detail);
          lines.push(`  ${mark} ${it.label}${detail ? ': ' + detail : ''}`);
        });
        if (g.items.length > 40) lines.push(`  …и ещё ${g.items.length - 40} изменений`);
      });
    }
    const groups = diff.groups.map((g) => ({
      id: g.id, title: g.title,
      items: g.items.map((it) => ({ type: it.type, label: it.label, detail: diffHtmlToText(it.detail) })),
    }));
    return {
      content: [{ type: 'text', text: lines.join('\n') }],
      structuredContent: { ok: true, equal: diff.equal, summary: diff.summary, groups: groups },
    };
  } catch (err) { return errorResult(err); }
});

server.registerTool('delete_diagram', {
  title: 'Удалить диаграмму',
  description: 'Удалить сохранённый .json-файл диаграммы по имени (name) или полному пути. Действие необратимо.',
  inputSchema: {
    name: z.string().describe('Имя диаграммы или путь к .json'),
  },
  annotations: { destructiveHint: true },
}, async ({ name }) => {
  try {
    const filePath = resolveDiagramPath(name);
    if (!fs.existsSync(filePath)) throw new UserError('Файл не найден: ' + filePath + availableHint());
    if (!/\.json$/i.test(filePath)) throw new UserError('Удалять можно только .json-файлы диаграмм.');
    const doc = readDocFile(filePath);
    fs.unlinkSync(filePath);
    return {
      content: [{ type: 'text', text: `Удалена диаграмма «${doc.title}» (${path.basename(filePath)}).` }],
      structuredContent: { ok: true, deleted: filePath, name: path.basename(filePath, '.json'), title: doc.title },
    };
  } catch (err) { return errorResult(err); }
});

const transport = new StdioServerTransport();
await server.connect(transport);
