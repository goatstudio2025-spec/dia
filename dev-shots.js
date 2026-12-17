/* Проход красивых скриншотов «Диа»: `electron dev-shots.js` (окно показывается без фокуса) */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const root = __dirname;
const outDir = path.join(root, 'screenshots');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1480, height: 920, x: 40, y: 40, show: false, backgroundColor: '#0a0e1c',
    webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  await win.loadFile(path.join(root, 'renderer', 'index.html'), { query: { lang: 'en' } });
  win.showInactive();
  await sleep(1500);

  const js = (fn, ...args) => win.webContents.executeJavaScript(`(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`, true);
  const shot = async (name) => {
    await js(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
    await sleep(200);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, name), img.toPNG());
    console.log('shot', name);
  };
  const tpl = async (idx, wait) => {
    await js((i) => document.querySelectorAll('#templatesPopover .tpl-item')[i].click(), idx);
    await sleep(wait || 1500);
  };

  await shot('01-flow-dark.png');          // стартовый шаблон (тёмная тема)
  await shot('02-chart-bar.png');          // будет заменён ниже после переключения

  await tpl(4); await shot('02-chart-bar.png');
  await tpl(5); await shot('03-chart-area.png');
  await tpl(6); await shot('04-chart-donut.png');
  await tpl(7); await shot('05-chart-radar.png');
  await tpl(8); await shot('06-chart-hbar.png');
  await tpl(2, 1300); await shot('07-flow-arch.png');

  await tpl(0, 900);
  await js(() => { window.__diag.flow.selectNode('check'); });
  await sleep(450);
  await shot('08-flow-selected.png');

  await js(() => {
    window.__diag.flow.clearSelection();
    document.getElementById('btnTheme').click();
  });
  await sleep(700);
  await shot('09-flow-light.png');

  await tpl(4, 1500);
  await shot('10-chart-bar-light.png');

  await js(() => {
    document.getElementById('btnTheme').click();
  });
  await sleep(300);
  await tpl(0, 900);
  await js(() => window.__diag.setTab('json'));
  await sleep(500);
  await shot('11-json-tab.png');

  // История версий и карточка различий
  await tpl(0, 900);
  await js(async () => {
    const D = window.__diag;
    const d = JSON.parse(JSON.stringify(D.getDoc()));
    d.flow.nodes.find((n) => n.id === 'check').text = 'Item in stock and paid?';
    d.flow.nodes.push({ id: 'sms', text: 'SMS to customer', x: 720, y: 760, w: 180, h: 58, shape: 'pill', fill: '#f59e0b' });
    d.flow.edges.push({ from: 'notify', to: 'sms', label: 'confirmed', style: 'step' });
    D.applyParsed(d, {});
    await new Promise((r) => setTimeout(r, 900));
    D.setTab('history');
  });
  await sleep(700);
  await shot('12-history-diff.png');

  // Меню языков
  await js(() => { window.__diag.setTab('props'); document.getElementById('btnLang').click(); });
  await sleep(450);
  await shot('14-languages.png');
  await js(() => { document.getElementById('btnLang').click(); });
  await sleep(250);

  win.setBounds({ x: 40, y: 40, width: 1100, height: 700 });
  await js(() => window.__diag.setTab('props'));
  await sleep(700);
  await shot('13-compact.png');

  console.log('done');
  app.exit(0);
});
