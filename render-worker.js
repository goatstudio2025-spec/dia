/* «Диа» — фоновый рендер-воркер (Electron).
   Запускается MCP-сервером (mcp/server.mjs) с аргументом-портом локального HTTP-моста:
   забирает задания через GET /next, отдаёт результат через POST /result. */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const http = require('http');

const PROJECT_ROOT = __dirname;
const PORT = Number(process.argv[2] || 0);
const IDLE_MS = 120000;

let win = null;
let stopped = false;
let lastActivity = Date.now();

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.on('window-all-closed', () => { /* управляем завершением сами */ });

function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const data = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: pathname, method: method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
    }, (res) => {
      let chunks = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { chunks += c; });
      res.on('end', () => {
        if (res.statusCode === 204) return resolve(null);
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(chunks)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.setTimeout(45000, () => req.destroy(new Error('Таймаут запроса к MCP-серверу')));
    if (data) req.write(data);
    req.end();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function renderOne(job) {
  const format = job.format === 'svg' ? 'svg' : 'png';
  const scale = Math.min(4, Math.max(0.5, Number(job.scale) || 2));
  if (!job.doc || typeof job.doc !== 'object') throw new Error('Не передан документ диаграммы');
  const pageCode = `(async () => {
    const docInput = ${JSON.stringify(job.doc)};
    const format = ${JSON.stringify(format)};
    const scale = ${JSON.stringify(scale)};
    const D = window.__diag;
    if (!D) throw new Error('Приложение ещё не инициализировано');
    // Головной рендер уважает оформление из JSON, при этом в самом приложении
    // оформление глобальное и от проектов не зависит.
    const st = (docInput && docInput.settings) || {};
    D.setPref('theme', st.theme === 'light' ? 'light' : 'dark');
    D.setPref('palette', typeof st.palette === 'string' && window.Schema && Schema.PALETTES[st.palette] ? st.palette : 'aurora');
    D.setPref('diagramFont', typeof st.font === 'string' && window.Schema && Schema.FONTS[st.font] ? st.font : 'system');
    D.setPref('animate', st.animate !== false);
    D.setPref('speed', Number.isFinite(Number(st.speed)) ? Math.max(200, Math.min(2400, Number(st.speed))) : 900);
    const brRaw = docInput && docInput.chart && docInput.chart.options ? docInput.chart.options.barRadius : undefined;
    D.setPref('barRadius', Number.isFinite(Number(brRaw)) ? Math.max(0, Math.min(24, Math.round(Number(brRaw)))) : 7);
    const applied = D.applyParsed(docInput, {});
    if (applied === false) throw new Error('Документ не прошёл проверку');
    const current = D.getDoc();
    const built = current.mode === 'flow' ? D.flow.buildExportSVG() : D.chart.buildExportSVG();
    let pngBase64 = null;
    let pxWidth = built.width, pxHeight = built.height;
    if (format === 'png') {
      const img = new Image();
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = () => rej(new Error('Не удалось растеризовать SVG'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(built.svg);
      });
      const c = document.createElement('canvas');
      c.width = pxWidth = Math.max(1, Math.round(built.width * scale));
      c.height = pxHeight = Math.max(1, Math.round(built.height * scale));
      const ctx = c.getContext('2d');
      ctx.fillStyle = built.background || '#0b1020';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      pngBase64 = c.toDataURL('image/png').split(',')[1];
    }
    return { svg: built.svg, width: built.width, height: built.height, pxWidth, pxHeight, background: built.background, pngBase64, mode: current.mode, title: current.title };
  })()`;
  return await win.webContents.executeJavaScript(pageCode, true);
}

async function main() {
  if (!PORT) throw new Error('Не передан порт MCP-моста');
  await app.whenReady();
  win = new BrowserWindow({
    width: 1480, height: 920, show: false, backgroundColor: '#0a0e1c',
    webPreferences: {
      preload: path.join(PROJECT_ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[dia worker] renderer gone:', details && details.reason);
    crash('Процесс отрисовки завершился: ' + (details && details.reason));
  });
  await win.loadFile(path.join(PROJECT_ROOT, 'renderer', 'index.html'));
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      ready = await win.webContents.executeJavaScript('!!(window.__diag && window.__diag.flow && window.__diag.chart)', false);
    } catch (e) { ready = false; }
    if (ready) break;
    await sleep(100);
  }
  if (!ready) throw new Error('Приложение не инициализировалось за 8 секунд');
  await request('POST', '/hello', { ready: true });

  while (!stopped) {
    let res;
    try { res = await request('GET', '/next'); }
    catch (e) { break; }
    if (!res || !res.job) {
      if (Date.now() - lastActivity > IDLE_MS) break;
      continue;
    }
    lastActivity = Date.now();
    const job = res.job;
    try {
      const out = await renderOne(job);
      await request('POST', '/result', Object.assign({ id: job.id, ok: true }, out));
    } catch (err) {
      try { await request('POST', '/result', { id: job.id, ok: false, error: String((err && err.message) || err) }); }
      catch (e) { break; }
    }
  }
  app.exit(0);
}

function crash(message) {
  stopped = true;
  try { request('POST', '/result', { id: -1, ok: false, error: message }); } catch (e) { /* ignore */ }
  app.exit(1);
  process.exit(1);
}

main().catch((err) => {
  console.error('[dia worker]', err && err.stack || err);
  app.exit(1);
});
