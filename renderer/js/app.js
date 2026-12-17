/* Диа — основная логика приложения */
(function () {
  const { el, clamp, debounce, deepClone } = U;
  const T = (s, v) => I18n.t(s, v);
  let zen = false;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let doc = null;
  let flow = null;
  let chart = null;
  let history = [];
  let historyMeta = [];
  let hIndex = -1;
  let versions = [];
  let jsonEditor = null;
  let themeKey = '';
  const ui = { tab: 'props', jsonDirty: false, jsonStale: false, propsDirty: false, diffIndex: null };
  let chartSwitchKey = '';
  let stageInsetKey = '';
  let preZenView = null;
  let tabPillRaf = 0;
  let onboardLang = 'en';

  const PREFS_KEY = 'dia.prefs';
  const UI_STYLES = [
    { id: 'glass', name: 'Стекло', desc: 'Мягкие панели, размытие и глубина' },
    { id: 'flat', name: 'Минимал', desc: 'Чистые плоские поверхности без эффектов' },
    { id: 'neon', name: 'Неон', desc: 'Яркие контуры, свечение и тёмный фон' },
  ];
  const UI_FONTS = [
    { id: 'system', name: 'Системный', css: '' },
    { id: 'sans', name: 'Sans', css: "'Inter', 'Segoe UI', Arial, sans-serif" },
    { id: 'serif', name: 'Serif', css: "Georgia, 'Times New Roman', serif" },
    { id: 'mono', name: 'Mono', css: "'Cascadia Mono', Consolas, 'Courier New', monospace" },
  ];
  const SOUND_THEMES = [
    { id: 'soft', name: 'Мягкие', desc: 'Тёплые низкие ноты' },
    { id: 'glass', name: 'Стеклянные', desc: 'Лёгкий звонкий отклик' },
  ];
  const DEFAULT_PREFS = {
    uiStyle: 'glass', uiFont: 'system',
    theme: 'dark', palette: 'aurora', diagramFont: 'system',
    barRadius: 7,
    animate: true, speed: 900,
    sounds: true, soundVolume: 0.55, soundTheme: 'soft',
    panelWidth: 344,
  };
  let prefs = loadPrefs();

  const scheduleCommit = debounce(() => pushHistory(), 550);
  const liveJson = debounce(() => refreshJson(false), 90);

  /* ================= Инициализация ================= */

  function needsOnboarding() {
    if (I18n.hasQueryLang && I18n.hasQueryLang()) return false;
    try { return localStorage.getItem('dia.onboarded') !== '1'; } catch (e) { return false; }
  }

  function init() {
    jsonEditor = $('#jsonEditor');
    // Первый запуск: английский по умолчанию и предложение выбрать язык.
    if (needsOnboarding()) {
      try { I18n.setLang('en'); } catch (e) { /* ignore */ }
    }
    if (window.U && U.setLocale) U.setLocale(I18n.getLang());
    applyPrefs();
    syncSound();
    initStaticUI();
    buildLangPopover();
    buildTemplatePopover();
    buildToolbars();

    flow = new FlowEditor({
      container: $('#flowStage'),
      getDoc: () => doc,
      on: {
        select: () => { renderProps(); updateToolbarState(); },
        change: () => afterChange(),
        live: () => { liveJson(); },
        commit: () => pushHistory(),
        zoom: (k) => { if (doc && doc.mode === 'flow') updateZoomLabel(k); },
        sound: (kind) => playSound(kind),
      },
    });
    chart = new ChartRenderer({
      container: $('#chartStage'),
      getDoc: () => doc,
      on: {
        zoom: (k) => { if (doc && doc.mode === 'chart') updateZoomLabel(k); },
        empty: (state) => updateChartEmpty(state),
      },
    });

    document.addEventListener('i18n:change', onLanguageChanged);
    bindHeader();
    bindSidebar();
    bindToolbar();
    bindSettings();
    bindLangOnboarding();
    bindKeyboard();
    bindSounds();
    bindPanelResizer();
    window.addEventListener('resize', debounce(() => {
      applyPanelWidth();
      updateStageInsets(true);
      scheduleTabPill();
      if (doc && doc.mode === 'flow') {
        if (zen) flow.fit(false);
        else flow.handleResize();
      }
    }, 80));

    // открытие файла из командной строки / второй копии приложения / MCP
    if (window.diaApp && typeof window.diaApp.onOpenFile === 'function') {
      window.diaApp.onOpenFile((payload) => {
        if (!payload) return;
        if (payload.error) { toast(T('Не удалось открыть файл: {err}', { err: payload.error }), 'err'); return; }
        try {
          const parsed = JSON.parse(payload.data);
          applyParsed(parsed, { fromFile: String(payload.filePath || '').split(/[\\/]/).pop() });
        } catch (e) {
          toast(T('Файл не является корректным JSON') + ': ' + e.message, 'err');
        }
      });
    }

    // стартовый шаблон
    loadInitial(Schema.FLOW_TEMPLATES[0].doc);

    // отладочный доступ для автотестов
    window.__diag = {
      getDoc: () => doc,
      flow, chart,
      setMode, paint, renderProps: () => renderProps(true), refreshJson, applyParsed, applyJsonEditor,
      undo, redo, setTab,
      renderHistoryPanel, restoreVersion,
      selectVersion: (idx) => { ui.diffIndex = idx; renderHistoryPanel(); },
      setLang: (code) => applyLanguage(code),
      getLang: () => I18n.getLang(),
      setZen: (on) => setZen(on),
      buildCSV,
      updateExportState,
      getPrefs: () => Object.assign({}, prefs),
      setPref,
      openSettings,
      closeSettings,
      playSound,
      soundState: () => (window.DiaSound ? window.DiaSound.getState() : null),
      resetSound: () => { if (window.DiaSound) window.DiaSound.resetCount(); },
      saveDoc: (opts) => saveDoc(opts),
      versionCount: () => versions.length,
      getVersions: () => versions.map((v) => ({ snap: v.snap, meta: Object.assign({}, v.meta) })),
      recordVersion: () => recordVersion(),
      hasChosenLang: () => I18n.hasChosenLang(),
      needsOnboarding, chooseOnboardLang: (code) => {
        onboardLang = I18n.LANGS.some((l) => l.id === code) ? code : onboardLang;
        confirmOnboardingLang();
      },
      state: () => ({ hIndex, historyLen: history.length, versionsLen: versions.length, tab: ui.tab, jsonDirty: ui.jsonDirty, diffIndex: ui.diffIndex, zen }),
    };
    maybeShowOnboarding();
  }

  function loadInitial(raw) {
    const r = deepClone(raw);
    const res = Schema.normalizeInput(r, null);
    doc = res.doc;
    syncDocFromPrefs(doc);
    history = [JSON.stringify(doc)];
    historyMeta = [metaOf(doc)];
    hIndex = 0;
    versions = [];
    ui.diffIndex = null;
    chart.resetHidden();
    chart.resetView(false);
    paint(true);
    refreshJson(true);
    renderProps();
    updateUndoRedo();
    requestAnimationFrame(() => { if (doc.mode === 'flow') flow.fit(false); });
  }

  /* ================= Настройки и звуки ================= */

  function loadPrefs() {
    const out = Object.assign({}, DEFAULT_PREFS);
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (UI_STYLES.some((x) => x.id === raw.uiStyle)) out.uiStyle = raw.uiStyle;
        if (UI_FONTS.some((x) => x.id === raw.uiFont)) out.uiFont = raw.uiFont;
        if (raw.theme === 'dark' || raw.theme === 'light') out.theme = raw.theme;
        if (typeof raw.palette === 'string' && Schema.PALETTES[raw.palette]) out.palette = raw.palette;
        if (typeof raw.diagramFont === 'string' && Schema.FONTS[raw.diagramFont]) out.diagramFont = raw.diagramFont;
        if (typeof raw.barRadius === 'number' && isFinite(raw.barRadius)) out.barRadius = clamp(Math.round(raw.barRadius), 0, 24);
        if (typeof raw.animate === 'boolean') out.animate = raw.animate;
        if (typeof raw.speed === 'number' && isFinite(raw.speed)) out.speed = clamp(raw.speed, 200, 2400);
        if (typeof raw.sounds === 'boolean') out.sounds = raw.sounds;
        if (typeof raw.soundVolume === 'number' && isFinite(raw.soundVolume)) out.soundVolume = clamp(raw.soundVolume, 0, 1);
        if (SOUND_THEMES.some((x) => x.id === raw.soundTheme)) out.soundTheme = raw.soundTheme;
        if (typeof raw.panelWidth === 'number' && isFinite(raw.panelWidth)) out.panelWidth = clamp(raw.panelWidth, 260, 620);
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  function syncSound() {
    if (window.DiaSound) window.DiaSound.configure({ enabled: prefs.sounds, volume: prefs.soundVolume, theme: prefs.soundTheme });
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
    syncSound();
  }

  function playSound(kind) {
    try { if (window.DiaSound) window.DiaSound.play(kind); } catch (e) { /* ignore */ }
  }

  // Оформление хранится глобально и не зависит от шаблонов и проектов.
  function syncDocFromPrefs(d) {
    if (!d || !d.settings) return;
    d.settings.theme = prefs.theme;
    d.settings.palette = prefs.palette;
    d.settings.font = prefs.diagramFont;
    d.settings.animate = prefs.animate !== false;
    d.settings.speed = prefs.speed || 900;
    d.settings.barRadius = prefs.barRadius;
    // Скругление столбцов — глобальная настройка оформления, как тема и палитра.
    if (d.chart && d.chart.options) d.chart.options.barRadius = prefs.barRadius;
  }

  function applyPanelWidth() {
    const sb = document.getElementById('sidebar');
    if (!sb) return;
    const max = Math.max(260, Math.min(620, window.innerWidth - 420));
    const w = clamp(Number(prefs.panelWidth) || 344, 260, max);
    sb.style.width = w + 'px';
    scheduleTabPill();
  }

  function applyPrefs() {
    const html = document.documentElement;
    html.dataset.uiStyle = prefs.uiStyle;
    html.dataset.uiFont = prefs.uiFont;
    const f = UI_FONTS.find((x) => x.id === prefs.uiFont);
    if (f && f.css) html.style.setProperty('--font', f.css); else html.style.removeProperty('--font');
    const theme = prefs.theme === 'light' ? 'light' : 'dark';
    const palId = Schema.PALETTES[prefs.palette] ? prefs.palette : 'aurora';
    const pal = Schema.PALETTES[palId];
    html.dataset.theme = theme;
    html.dataset.palette = palId;
    html.style.setProperty('--accent', pal.a);
    html.style.setProperty('--accent-2', pal.b);
    syncDocFromPrefs(doc);
    applyPanelWidth();
    scheduleTabPill();
  }

  function setPref(key, val) {
    if (key === 'uiStyle' && !UI_STYLES.some((x) => x.id === val)) return;
    if (key === 'uiFont' && !UI_FONTS.some((x) => x.id === val)) return;
    if (key === 'soundTheme' && !SOUND_THEMES.some((x) => x.id === val)) return;
    if (key === 'theme' && val !== 'dark' && val !== 'light') return;
    if (key === 'palette' && !Schema.PALETTES[val]) return;
    if (key === 'diagramFont' && !Schema.FONTS[val]) return;
    if (key === 'barRadius') val = clamp(Math.round(Number.isFinite(Number(val)) ? Number(val) : 7), 0, 24);
    if (key === 'animate') val = !!val;
    if (key === 'speed') val = clamp(Number(val) || 900, 200, 2400);
    if (key === 'panelWidth') val = clamp(Number(val) || 344, 260, 620);
    if (key === 'soundVolume') val = clamp(Number(val) || 0, 0, 1);
    if (key === 'sounds') val = !!val;
    if (prefs[key] === val) return;
    const html = document.documentElement;
    const prevStyle = html.dataset.uiStyle;
    prefs[key] = val;
    applyPrefs();
    if (key === 'uiStyle' && prevStyle && prevStyle !== val) {
      html.classList.add('theme-transition');
      clearTimeout(setPref._t);
      setPref._t = setTimeout(() => html.classList.remove('theme-transition'), 480);
    }
    savePrefs();
    if (doc && ['theme', 'palette', 'diagramFont', 'barRadius', 'animate', 'speed'].includes(key)) {
      if (key === 'theme' || key === 'palette' || key === 'diagramFont' || key === 'barRadius') {
        paint(false);
        if (key === 'palette') renderProps();
      }
      refreshJson(false);
    }
    if (settingsOpen()) syncSettingsControls();
  }

  function settingsOpen() {
    const b = $('#settingsBackdrop');
    return !!b && !b.classList.contains('hidden');
  }

  function openSettings() {
    if (!doc) return;
    closePopovers();
    renderSettings();
    const b = $('#settingsBackdrop');
    if (b) b.classList.remove('hidden');
    requestAnimationFrame(() => { const btn = $('#btnSettingsClose'); if (btn) btn.focus({ preventScroll: true }); });
  }

  function closeSettings() {
    const b = $('#settingsBackdrop');
    if (b) b.classList.add('hidden');
  }

  function resetSettings() {
    prefs = Object.assign({}, DEFAULT_PREFS);
    applyPrefs();
    savePrefs();
    if (doc) {
      syncDocFromPrefs(doc);
      paint(false);
      refreshJson(false);
      renderProps();
    }
    if (settingsOpen()) renderSettings();
    playSound('tap');
    toast(T('Настройки сброшены'), 'ok');
  }

  function bindSettings() {
    const close = $('#btnSettingsClose');
    const done = $('#btnSettingsDone');
    const reset = $('#btnSettingsReset');
    const back = $('#settingsBackdrop');
    if (close) close.addEventListener('click', closeSettings);
    if (done) done.addEventListener('click', closeSettings);
    if (reset) reset.addEventListener('click', resetSettings);
    if (back) back.addEventListener('pointerdown', (e) => { if (e.target === back) closeSettings(); });
  }

  function bindSounds() {
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!btn || btn.disabled || btn.dataset.sound === 'custom') return;
      playSound('tap');
    }, true);
  }

  function settingsSection(title, ico, sub, ...children) {
    const sec = el('div', { class: 'set-section' });
    const head = el('div', { class: 'set-section-head' },
      el('span', { class: 'set-section-ico', html: Icons.get(ico || 'sliders', 15) }),
      el('span', { class: 'set-section-title', text: title })
    );
    if (sub) head.appendChild(el('span', { class: 'set-section-sub', text: sub }));
    sec.appendChild(head);
    children.forEach((c) => { if (c) sec.appendChild(c); });
    return sec;
  }

  function renderSettings() {
    const body = $('#settingsBody');
    if (!body || !doc) return;
    body.innerHTML = '';
    const headIco = $('#settingsHeadIco');
    if (headIco) headIco.innerHTML = Icons.get('settings', 19);
    const title = $('#settingsTitle');
    if (title) title.textContent = T('Настройки');
    const sub = $('#settingsSub');
    if (sub) sub.textContent = T('Оформление, звуки и шрифты');
    const closeBtn = $('#btnSettingsClose');
    if (closeBtn) {
      closeBtn.innerHTML = Icons.get('close', 18);
      closeBtn.title = T('Закрыть');
      closeBtn.setAttribute('aria-label', T('Закрыть'));
    }
    const resetBtn = $('#btnSettingsReset');
    if (resetBtn) resetBtn.textContent = T('Сбросить');
    const doneBtn = $('#btnSettingsDone');
    if (doneBtn) doneBtn.textContent = T('Готово');
    const note = $('#settingsFootNote');
    if (note) note.textContent = T('Изменения сохраняются сразу');

    /* --- Стиль интерфейса --- */
    const styleGrid = el('div', { class: 'ui-style-grid' });
    UI_STYLES.forEach((st) => {
      const active = prefs.uiStyle === st.id;
      const card = el('button', {
        class: 'ui-style-opt' + (active ? ' active' : ''), type: 'button',
        dataset: { uiStyle: st.id }, attrs: { 'aria-pressed': active ? 'true' : 'false' },
      },
        el('div', { class: 'ui-thumb' },
          el('div', { class: 'th-bar' }),
          el('div', { class: 'th-main' }, el('div', { class: 'th-side' }), el('div', { class: 'th-canvas' }))
        ),
        el('div', { class: 'ui-style-meta' },
          el('div', { class: 'ui-style-name' }, el('span', { text: T(st.name) }), el('span', { class: 'opt-dot' })),
          el('div', { class: 'ui-style-desc', text: T(st.desc) })
        )
      );
      card.addEventListener('click', () => { setPref('uiStyle', st.id); });
      styleGrid.appendChild(card);
    });
    body.appendChild(settingsSection(T('Стиль интерфейса'), 'palette', T('Стекло, минимал или неон'), styleGrid));

    /* --- Оформление: тема и палитра --- */
    const themeOpts = el('div', { class: 'theme-opts' });
    [['dark', T('Тёмная'), 'moon'], ['light', T('Светлая'), 'sun']].forEach(([id, label, ico]) => {
      const active = prefs.theme === id;
      const b = el('button', {
        class: 'theme-opt' + (active ? ' active' : ''), type: 'button',
        dataset: { theme: id }, attrs: { 'aria-pressed': active ? 'true' : 'false' },
      },
        el('span', { class: 'theme-dot', html: Icons.get(ico, 14) }),
        el('span', { text: label })
      );
      b.addEventListener('click', () => setPref('theme', id));
      themeOpts.appendChild(b);
    });

    const palGrid = el('div', { class: 'pal-grid' });
    Object.entries(Schema.PALETTES).forEach(([id, p]) => {
      const active = prefs.palette === id;
      const b = el('button', {
        class: 'pal-opt' + (active ? ' active' : ''), type: 'button',
        dataset: { palette: id }, attrs: { 'aria-pressed': active ? 'true' : 'false' },
      },
        el('span', { class: 'pal-chip' }),
        el('span', { class: 'pal-name', text: T(p.name) })
      );
      const chip = b.querySelector('.pal-chip');
      if (chip) chip.style.background = `linear-gradient(135deg, ${p.a}, ${p.b} 55%, ${p.colors[2]})`;
      b.addEventListener('click', () => setPref('palette', id));
      palGrid.appendChild(b);
    });

    const barRadiusControl = rangeField(T('Скругление столбцов'), {
      min: 0, max: 24, step: 1, value: prefs.barRadius,
      format: (v) => v + ' px',
      onInput: (v) => {
        prefs.barRadius = clamp(Math.round(v), 0, 24);
        syncDocFromPrefs(doc);
        if (doc.mode === 'chart') chart.render({ animate: false });
        refreshJson(false);
      },
      onChange: (v) => {
        prefs.barRadius = clamp(Math.round(v), 0, 24);
        savePrefs();
      },
    });
    const appearance = el('div', { class: 'set-card' },
      el('div', { class: 'set-cols' },
        el('div', {}, el('div', { class: 'set-label', text: T('Тема') }), themeOpts),
        el('div', {}, el('div', { class: 'set-label', text: T('Палитра') }), palGrid)
      ),
      el('div', { class: 'set-block' }, barRadiusControl)
    );
    body.appendChild(settingsSection(T('Оформление'), 'palette', T('Тема и акцент'), appearance));

    /* --- Шрифты --- */
    const fontGrid = el('div', { class: 'font-grid' });
    Object.entries(Schema.FONTS).forEach(([id, f]) => {
      const active = prefs.diagramFont === id;
      const b = el('button', {
        class: 'font-opt' + (active ? ' active' : ''), type: 'button',
        dataset: { font: id }, attrs: { 'aria-pressed': active ? 'true' : 'false' },
      },
        el('span', { class: 'font-sample', text: 'Aa Бб 123', style: { fontFamily: f.css } }),
        el('span', { class: 'font-name', text: T(f.name) })
      );
      b.addEventListener('click', () => setPref('diagramFont', id));
      fontGrid.appendChild(b);
    });

    const uiFontGrid = el('div', { class: 'ui-font-grid' });
    UI_FONTS.forEach((f) => {
      const active = prefs.uiFont === f.id;
      const b = el('button', {
        class: 'ui-font-opt' + (active ? ' active' : ''), type: 'button',
        dataset: { uiFont: f.id }, attrs: { 'aria-pressed': active ? 'true' : 'false' },
        text: T(f.name), title: T(f.name),
      });
      if (f.css) b.style.fontFamily = f.css;
      b.addEventListener('click', () => { setPref('uiFont', f.id); });
      uiFontGrid.appendChild(b);
    });

    const fontsCard = el('div', { class: 'set-card' },
      el('div', { class: 'set-label', text: T('Шрифт диаграмм') }),
      fontGrid,
      el('div', { class: 'set-hint', text: T('Шрифт применяется к подписям блоков и связей, осям и легендам графиков.') }),
      el('div', { class: 'set-block' },
        el('div', { class: 'set-label', text: T('Шрифт интерфейса') }),
        uiFontGrid
      )
    );
    body.appendChild(settingsSection(T('Шрифты'), 'text', null, fontsCard));

    /* --- Анимации --- */
    const animCard = el('div', { class: 'set-card' },
      switchRow(T('Анимации включены'), prefs.animate !== false, (on) => { setPref('animate', on); }),
      rangeField(T('Скорость'), {
        min: 200, max: 2400, step: 100, value: prefs.speed || 900,
        format: (v) => T('{v} с', { v: (v / 1000).toFixed(1).replace('.', I18n.getLang() === 'en' || I18n.getLang() === 'zh' ? '.' : ',') }),
        onInput: (v) => { setPref('speed', v); },
        onChange: () => { playSound('tap'); },
      })
    );
    body.appendChild(settingsSection(T('Анимации'), 'play', null, animCard));

    /* --- Звуки --- */
    const soundsOn = !!prefs.sounds;
    const soundOpts = el('div', { class: 'sound-opts' });
    SOUND_THEMES.forEach((st) => {
      const active = prefs.soundTheme === st.id;
      const b = el('button', {
        class: 'sound-opt' + (active ? ' active' : '') + (!soundsOn ? ' disabled' : ''), type: 'button',
        dataset: { soundTheme: st.id, sound: 'custom' },
        attrs: { 'aria-pressed': active ? 'true' : 'false' },
        disabled: !soundsOn,
      },
        el('span', { class: 'sound-opt-ico', html: Icons.get('volume', 15) }),
        el('span', { style: { minWidth: '0' } },
          el('div', { class: 'sound-opt-name', text: T(st.name) }),
          el('div', { class: 'sound-opt-desc', text: T(st.desc) })
        )
      );
      b.addEventListener('click', () => { setPref('soundTheme', st.id); playSound('tap'); });
      soundOpts.appendChild(b);
    });

    const testTap = el('button', { class: 'btn ghost sm sound-test', type: 'button', dataset: { sound: 'custom' }, disabled: !soundsOn },
      el('span', { class: 'prop-ico', html: Icons.get('volume', 14) }),
      el('span', { text: T('Проверить: нажатие') })
    );
    testTap.addEventListener('click', () => playSound('tap'));
    const testDrop = el('button', { class: 'btn ghost sm sound-test', type: 'button', dataset: { sound: 'custom' }, disabled: !soundsOn },
      el('span', { class: 'prop-ico', html: Icons.get('copy', 14) }),
      el('span', { text: T('Проверить: перенос') })
    );
    testDrop.addEventListener('click', () => { playSound('pick'); setTimeout(() => playSound('drop'), 110); });

    const soundsCard = el('div', { class: 'set-card' },
      switchRow(T('Звуки интерфейса'), soundsOn, (on) => {
        setPref('sounds', on);
        if (on) playSound('tap');
        syncSettingsControls();
      }),
      el('div', { class: 'set-block' },
        el('div', { class: 'set-label', text: T('Звуковая тема') }),
        soundOpts
      ),
      el('div', { class: 'set-block' },
        rangeField(T('Громкость'), {
          min: 0, max: 100, step: 5, value: Math.round(prefs.soundVolume * 100),
          format: (v) => Math.round(v) + '%',
          onInput: (v) => { prefs.soundVolume = clamp(v / 100, 0, 1); savePrefs(); },
          onChange: () => { savePrefs(); playSound('tap'); },
        })
      ),
      el('div', { class: 'set-test-row' }, testTap, testDrop),
      el('div', { class: 'set-hint', text: T('Короткие мягкие отзвуки при нажатии кнопок, переносе и соединении блоков. Звуки синтезируются локально и не требуют сети.') })
    );
    body.appendChild(settingsSection(T('Звуки'), 'volume', null, soundsCard));

    syncSettingsControls();
  }

  function syncSettingsControls() {
    if (!settingsOpen()) return;
    const mark = (sel, attr, val) => {
      $$(sel, $('#settingsBody')).forEach((b) => {
        const on = b.dataset[attr] === val;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    mark('.ui-style-opt', 'uiStyle', prefs.uiStyle);
    mark('.theme-opt', 'theme', prefs.theme);
    mark('.pal-opt', 'palette', prefs.palette);
    mark('.font-opt', 'font', prefs.diagramFont);
    mark('.ui-font-opt', 'uiFont', prefs.uiFont);
    $$('.sound-opt', $('#settingsBody')).forEach((b) => {
      const on = b.dataset.soundTheme === prefs.soundTheme;
      b.classList.toggle('active', on);
      b.classList.toggle('disabled', !prefs.sounds);
      b.disabled = !prefs.sounds;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('.sound-test', $('#settingsBody')).forEach((b) => { b.disabled = !prefs.sounds; });
  }

  function bindPanelResizer() {
    const rz = $('#panelResizer');
    const sb = $('#sidebar');
    if (!rz || !sb) return;
    let drag = null;
    rz.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      drag = { sx: e.clientX, w: sb.getBoundingClientRect().width };
      try { rz.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      document.body.classList.add('resizing-panel');
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const max = Math.max(260, Math.min(620, window.innerWidth - 420));
      const w = clamp(drag.w + (drag.sx - e.clientX), 260, max);
      prefs.panelWidth = Math.round(w);
      applyPanelWidth();
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      document.body.classList.remove('resizing-panel');
      savePrefs();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    rz.addEventListener('dblclick', () => {
      prefs.panelWidth = 344;
      applyPanelWidth();
      savePrefs();
    });
    sb.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const max = Math.max(260, Math.min(620, window.innerWidth - 420));
      const step = e.deltaY < 0 ? 28 : -28;
      prefs.panelWidth = Math.round(clamp((prefs.panelWidth || 344) + step, 260, max));
      applyPanelWidth();
      savePrefs();
    }, { passive: false });
  }

  function syncLangOnboardSelection() {
    $$('.lang-onboard-item').forEach((b) => {
      const on = b.dataset.lang === onboardLang;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function buildLangOnboarding() {
    const list = $('#langOnboardList');
    if (!list) return;
    list.innerHTML = '';
    onboardLang = I18n.getLang();
    I18n.LANGS.forEach((l) => {
      const active = l.id === onboardLang;
      const b = el('button', {
        class: 'lang-onboard-item' + (active ? ' active' : ''), type: 'button',
        dataset: { lang: l.id }, attrs: { 'aria-pressed': active ? 'true' : 'false' },
      },
        el('span', { class: 'lang-onboard-name', text: l.name }),
        el('span', { class: 'lang-onboard-code', text: l.short })
      );
      // Клик только выбирает язык; подтверждение — кнопкой «Продолжить».
      b.addEventListener('click', () => { onboardLang = l.id; syncLangOnboardSelection(); });
      list.appendChild(b);
    });
    const ico = $('#langHeadIco');
    if (ico) ico.innerHTML = Icons.get('sparkle', 20);
  }

  function confirmOnboardingLang() {
    if (!needsOnboarding()) return;
    try { localStorage.setItem('dia.onboarded', '1'); } catch (e) { /* ignore */ }
    const box = $('#langBackdrop');
    if (box) box.classList.add('hidden');
    applyLanguage(onboardLang);
    openSettings();
  }

  function bindLangOnboarding() {
    const btn = $('#btnLangContinue');
    if (btn) btn.addEventListener('click', confirmOnboardingLang);
  }

  function maybeShowOnboarding() {
    if (!needsOnboarding()) return;
    buildLangOnboarding();
    const box = $('#langBackdrop');
    if (box) box.classList.remove('hidden');
    requestAnimationFrame(() => { const btn = $('#btnLangContinue'); if (btn) btn.focus({ preventScroll: true }); });
  }

  function initStaticUI() {
    $('#logo').innerHTML = '<svg width="23" height="23" viewBox="0 0 24 24" fill="none"><rect x="7.5" y="2.5" width="9" height="5.5" rx="2" fill="#fff"/><rect x="2.5" y="15.5" width="8.5" height="6" rx="2" fill="#fff"/><rect x="13" y="15.5" width="8.5" height="6" rx="2" fill="#fff"/><path d="M12 8v4M6.75 12h10.5M6.75 12v4M17.25 12v4" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/></svg>';

    $('#modeFlowBtn').innerHTML = Icons.get('flow', 16) + `<span>${T('Схема')}</span>`;
    $('#modeChartBtn').innerHTML = Icons.get('chart', 16) + `<span>${T('График')}</span>`;
    $('#btnUndo').innerHTML = Icons.get('undo', 18);
    $('#btnUndo').title = T('Отменить (Ctrl+Z)');
    $('#btnRedo').innerHTML = Icons.get('redo', 18);
    $('#btnRedo').title = T('Повторить (Ctrl+Y)');
    $('#btnTemplates').innerHTML = Icons.get('layers', 16) + `<span class="btn-text">${T('Шаблоны')}</span>` + Icons.get('chevron', 13);
    $('#btnOpen').innerHTML = Icons.get('open', 16) + `<span class="btn-text">${T('Открыть')}</span>`;
    $('#btnOpen').title = T('Открыть JSON (Ctrl+O)');
    $('#btnSave').innerHTML = Icons.get('save', 16) + `<span class="btn-text">${T('Сохранить')}</span>`;
    $('#btnSave').title = T('Сохранить JSON (Ctrl+S)');
    $('#btnExport').innerHTML = Icons.get('download', 16) + `<span class="btn-text">${T('Экспорт')}</span>` + Icons.get('chevron', 13);
    $('#btnExportPng .menu-ico').innerHTML = Icons.get('image', 17);
    $('#btnExportSvg .menu-ico').innerHTML = Icons.get('code', 17);
    $('#btnCopyPng .menu-ico').innerHTML = Icons.get('copy', 17);
    $('#btnCopySvg .menu-ico').innerHTML = Icons.get('copy', 17);
    $('#btnExportCsv .menu-ico').innerHTML = Icons.get('table', 17);
    $('#btnLang').innerHTML = Icons.get('globe', 18);
    $('#btnLang').title = T('Язык интерфейса');
    $('#btnLang').setAttribute('aria-label', T('Язык интерфейса'));
    $('#btnZen').innerHTML = Icons.get(zen ? 'minimize' : 'maximize', 18);
    $('#btnZen').title = T(zen ? 'Выйти из режима показа (Esc)' : 'Режим показа (F5)');
    $('#btnZen').setAttribute('aria-label', $('#btnZen').title);
    const settingsBtn = $('#btnSettings');
    if (settingsBtn) {
      settingsBtn.innerHTML = Icons.get('settings', 18);
      settingsBtn.title = T('Настройки (Ctrl+,)');
      settingsBtn.setAttribute('aria-label', T('Настройки'));
    }
    const rz = $('#panelResizer');
    if (rz) rz.title = T('Ширина панели');

    $('#tabPropsBtn').innerHTML = Icons.get('sliders', 15) + `<span>${T('Свойства')}</span>`;
    $('#tabPropsBtn').title = T('Свойства');
    $('#tabJsonBtn').innerHTML = Icons.get('code', 15) + '<span>JSON</span>';
    $('#tabJsonBtn').title = 'JSON';
    $('#tabHistoryBtn').innerHTML = Icons.get('history', 15) + `<span>${T('История')}</span>`;
    $('#tabHistoryBtn').title = T('История');
    $('#btnApplyJson').innerHTML = Icons.get('check', 16) + `<span>${T('Применить')}</span>`;
    $('#btnCopyJson').innerHTML = Icons.get('copy', 15) + `<span>${T('Копировать')}</span>`;

    $('#emptyIco').innerHTML = Icons.get('sparkle', 27);
    $('#btnEmptyAdd').innerHTML = Icons.get('plus', 16) + `<span>${T('Добавить блок')}</span>`;
    $('#btnEmptyTpl').innerHTML = Icons.get('layers', 16) + `<span>${T('Шаблоны')}</span>`;
    const chartEmptyIco = $('#chartEmptyIco');
    if (chartEmptyIco) chartEmptyIco.innerHTML = Icons.get('sparkle', 27);
    const btnChartEmptyAdd = $('#btnChartEmptyAdd');
    if (btnChartEmptyAdd) btnChartEmptyAdd.innerHTML = Icons.get('plus', 16) + `<span>${T('Добавить ряд')}</span>`;
    const btnChartEmptyTpl = $('#btnChartEmptyTpl');
    if (btnChartEmptyTpl) btnChartEmptyTpl.innerHTML = Icons.get('layers', 16) + `<span>${T('Шаблоны')}</span>`;

    $('#btnArrange').innerHTML = Icons.get('layers', 15) + `<span>${T('Упорядочить')}</span>`;
    $('#btnArrange').title = T('Автоматически расставить блоки по уровням');
    $('#btnDuplicate').innerHTML = Icons.get('copy', 16);
    $('#btnDuplicate').title = T('Дублировать (Ctrl+D)');
    $('#btnDelete').innerHTML = Icons.get('trash', 16);
    $('#btnDelete').title = T('Удалить (Delete)');
    const zx = $('#btnZenExit');
    if (zx) {
      zx.innerHTML = Icons.get('minimize', 15) + `<span>${T('Выйти')}</span>`;
      zx.title = T('Выйти из режима показа (Esc)');
      zx.setAttribute('aria-label', zx.title);
    }
    $('#zoomOut').innerHTML = Icons.get('zoomOut', 17);
    $('#zoomOut').title = T('Уменьшить (Ctrl+-)');
    $('#zoomIn').innerHTML = Icons.get('zoomIn', 17);
    $('#zoomIn').title = T('Увеличить (Ctrl+=)');
    $('#zoomFit').innerHTML = Icons.get('fit', 17);
    $('#zoomFit').title = T('Вписать всё (Ctrl+0)');
    $('#zoomLabel').title = T('Сбросить масштаб (Ctrl+0)');
    const hint = $('#jsonHint');
    if (hint) hint.innerHTML = T('Вставьте свой JSON и нажмите «Применить». Подходят <b>схемы</b> <code>{ "nodes": [...], "edges": [...] }</code> и <b>графики</b> <code>{ "type": "bar", "labels": [...], "series": [...] }</code> — в том числе формата Chart.js с <code>datasets</code>.');
    I18n.applyStatic();
    updateTabPill();
  }

  function buildLangPopover() {
    const pop = $('#langPopover');
    if (!pop) return;
    pop.innerHTML = '';
    const cur = I18n.getLang();
    I18n.LANGS.forEach((l) => {
      const active = l.id === cur;
      const b = el('button', {
        class: 'lang-item' + (active ? ' active' : ''), type: 'button', title: l.name,
        attrs: { 'data-lang': l.id, 'aria-pressed': active ? 'true' : 'false' },
        onclick: () => { closePopovers(); applyLanguage(l.id); },
      },
      el('span', { class: 'lang-check', html: active ? Icons.get('check', 14) : '' }),
      el('span', { class: 'lang-name', text: l.name }),
      el('span', { class: 'lang-code', text: l.short }));
      pop.appendChild(b);
    });
  }

  function applyLanguage(code) {
    if (!I18n.LANGS.some((l) => l.id === code)) return;
    I18n.setLang(code);
  }

  function onLanguageChanged() {
    if (!doc) return;
    initStaticUI();
    buildLangPopover();
    buildTemplatePopover();
    buildToolbars();
    paint(false);
    refreshJson(false);
    renderProps();
    renderHistoryPanel();
    updateUndoRedo();
    updateStatus();
    updateExportState();
    if (settingsOpen()) renderSettings();
  }

  function setZen(on) {
    const next = !!on;
    if (next === zen) return;
    if (next && doc) {
      preZenView = doc.mode === 'chart'
        ? { mode: 'chart', view: Object.assign({}, chart.view) }
        : { mode: 'flow', view: Object.assign({}, flow.view) };
    }
    zen = next;
    document.body.classList.toggle('zen', zen);
    const btn = $('#btnZen');
    if (btn) {
      btn.innerHTML = Icons.get(zen ? 'minimize' : 'maximize', 18);
      btn.title = T(zen ? 'Выйти из режима показа (Esc)' : 'Режим показа (F5)');
      btn.setAttribute('aria-label', btn.title);
    }
    if (zen) { closePopovers(); closeSettings(); }
    // Пересчитываем раскладку синхронно (getBoundingClientRect сразу видит новый размер).
    updateStageInsets(true);
    updateTabPill();
    if (doc) {
      if (zen) {
        // В полноэкранном режиме заново вписываем схему/график в полное окно.
        if (doc.mode === 'flow') flow.fit(false);
        else chart._setView({ k: chart.view.k, x: 0, y: 0 }, false);
      } else if (preZenView && preZenView.mode === doc.mode) {
        const prev = preZenView;
        preZenView = null;
        if (doc.mode === 'flow') {
          flow._setView(prev.view, false);
          flow.rememberRect();
        } else chart._setView(prev.view, false);
      } else if (doc.mode === 'flow') {
        flow.fit(false);
      }
    }
    requestAnimationFrame(() => {
      updateStageInsets(true);
      scheduleTabPill();
    });
  }

  /* ================= Позиция подсветки вкладок ================= */

  function updateTabPill() {
    const tabs = document.getElementById('sidebarTabs');
    if (!tabs) return;
    const pill = tabs.querySelector('.tab-pill');
    const active = tabs.querySelector('.tab-btn.active');
    if (!pill || !active) return;
    const tr = tabs.getBoundingClientRect();
    const br = active.getBoundingClientRect();
    if (br.width < 1) return;
    pill.style.left = '0px';
    pill.style.width = br.width + 'px';
    pill.style.transform = `translateX(${Math.round((br.left - tr.left - tabs.clientLeft) * 100) / 100}px)`;
  }

  function scheduleTabPill() {
    if (tabPillRaf) return;
    tabPillRaf = requestAnimationFrame(() => {
      tabPillRaf = 0;
      updateTabPill();
    });
  }

  /* ================= Отрисовка ================= */

  function applyTheme() {
    const html = document.documentElement;
    syncDocFromPrefs(doc);
    const theme = prefs.theme === 'light' ? 'light' : 'dark';
    const palId = Schema.PALETTES[prefs.palette] ? prefs.palette : 'aurora';
    const key = theme + '|' + palId;
    if (themeKey !== key) {
      const pal = Schema.PALETTES[palId];
      html.dataset.theme = theme;
      html.dataset.palette = palId;
      html.style.setProperty('--accent', pal.a);
      html.style.setProperty('--accent-2', pal.b);
      if (themeKey) {
        html.classList.add('theme-transition');
        clearTimeout(applyTheme._t);
        applyTheme._t = setTimeout(() => html.classList.remove('theme-transition'), 480);
      }
      themeKey = key;
    }
    const btn = $('#btnTheme');
    const icoKey = theme + '|' + I18n.getLang();
    if (btn && applyTheme._icoKey !== icoKey) {
      btn.innerHTML = Icons.get(theme === 'dark' ? 'sun' : 'moon', 18);
      btn.title = T(theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
      applyTheme._icoKey = icoKey;
    }
  }

  function updateStageInsets(force) {
    const stage = document.getElementById('chartStage');
    const toolbar = doc && doc.mode === 'chart' ? document.getElementById('chartToolbar') : document.getElementById('flowToolbar');
    const wrap = document.querySelector('.stage-wrap');
    if (!stage || !wrap || !toolbar || toolbar.classList.contains('hidden')) return;
    const key = (doc ? doc.mode : '') + '|' + window.innerWidth + 'x' + window.innerHeight + '|' + I18n.getLang();
    if (!force && key === stageInsetKey) return;
    stageInsetKey = key;
    const wr = wrap.getBoundingClientRect();
    const tr = toolbar.getBoundingClientRect();
    const top = Math.max(64, Math.min(180, Math.round(tr.bottom - wr.top + 12)));
    stage.style.setProperty('--chart-top', top + 'px');
  }

  function applyModeUI() {
    const mode = doc.mode === 'chart' ? 'chart' : 'flow';
    $('#modeSwitch').dataset.mode = mode;
    $$('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    $('#flowStage').classList.toggle('hidden', mode !== 'flow');
    $('#chartStage').classList.toggle('hidden', mode !== 'chart');
    $('#flowToolbar').classList.toggle('hidden', mode !== 'flow');
    $('#chartToolbar').classList.toggle('hidden', mode !== 'chart');
    if (mode !== 'chart') { const ce = $('#chartEmpty'); if (ce) ce.classList.add('hidden'); }
    $('#zoomControls').classList.remove('hidden');
    updateZoomLabel();
    updateStageInsets();
    updateChartSeriesSwitch();
    updateExportState();
    const titleInput = $('#docTitle');
    if (document.activeElement !== titleInput) titleInput.value = doc.title || '';
    document.title = T('{title} — Диа', { title: doc.title || T('Диаграмма') });
    updateChartKindButtons();
    updateFlowEmpty();
    updateStatus();
  }

  function paint(animate) {
    applyTheme();
    applyModeUI();
    if (doc.mode === 'chart') chart.render({ animate: !!animate });
    else flow.render({ animate: !!animate });
    updateFlowEmpty();
    updateToolbarState();
    updateUndoRedo();
  }

  function afterChange(opts) {
    paint(opts && opts.animate === true);
    refreshJson(false);
    renderProps();
    updateToolbarState();
  }

  function updateFlowEmpty() {
    const empty = doc.mode === 'flow' && doc.flow.nodes.length === 0;
    $('#flowEmpty').classList.toggle('hidden', !empty);
  }

  function updateChartEmpty(state) {
    const box = $('#chartEmpty');
    if (!box) return;
    const show = !!(doc && doc.mode === 'chart' && state && state.empty);
    box.classList.toggle('hidden', !show);
    if (!show) return;
    const title = $('#chartEmptyTitle');
    if (title) title.textContent = state.title || T('Пока нет данных');
    const txt = $('#chartEmptyText');
    if (txt) {
      const hint = state.hint === undefined ? T('Добавьте ряды в панели справа или вставьте JSON') : state.hint;
      txt.textContent = hint;
      txt.classList.toggle('hidden', !hint);
    }
    const addBtn = $('#btnChartEmptyAdd');
    if (addBtn) addBtn.classList.toggle('hidden', !!(doc.chart.series.length > 0 && doc.chart.labels.length > 0));
  }

  function updateStatus() {
    const count = $('#statCount');
    if (!count) return;
    const text = doc.mode === 'flow'
      ? T('Блоков: {n} · Связей: {m}', { n: doc.flow.nodes.length, m: doc.flow.edges.length })
      : T('Категорий: {n} · Рядов: {m}', { n: doc.chart.labels.length, m: doc.chart.series.length });
    if (count.textContent !== text) count.textContent = text;
  }

  function updateChartKindButtons() {
    $$('#chartKinds .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.kind === doc.chart.kind));
  }

  function updateToolbarState() {
    const inFlow = doc.mode === 'flow';
    const sel = inFlow ? flow.getSelectionInfo() : { kind: 'none' };
    $('#btnDelete').disabled = !(inFlow && sel.kind !== 'none');
    $('#btnDuplicate').disabled = !(inFlow && sel.kind === 'node');
    $('#btnArrange').disabled = !(inFlow && doc.flow.nodes.length > 1);
  }

  function updateUndoRedo() {
    $('#btnUndo').disabled = hIndex <= 0;
    $('#btnRedo').disabled = hIndex >= history.length - 1;
  }

  /* ================= История ================= */

  function metaOf(d) {
    const info = window.DocDiff ? DocDiff.describe(d) : { mode: d.mode, title: d.title, detail: '' };
    return { at: Date.now(), mode: info.mode, title: info.title, detail: info.detail };
  }

  // Стек отмены/повтора (живые снимки редактора).
  function pushHistory() {
    const snap = JSON.stringify(doc);
    if (history[hIndex] === snap) return;
    history = history.slice(0, hIndex + 1);
    historyMeta = historyMeta.slice(0, hIndex + 1);
    history.push(snap);
    historyMeta.push(metaOf(doc));
    if (history.length > 150) { history.shift(); historyMeta.shift(); }
    hIndex = history.length - 1;
    updateUndoRedo();
    syncHistoryPanel();
  }

  // Сохранённые версии документа — появляются только при сохранении.
  function recordVersion() {
    const snap = JSON.stringify(doc);
    if (versions.length && versions[versions.length - 1].snap === snap) return false;
    versions.push({ snap, meta: metaOf(doc) });
    if (versions.length > 150) versions.shift();
    ui.diffIndex = null;
    syncHistoryPanel();
    return true;
  }

  function applySnapshot(snap) {
    doc = JSON.parse(snap);
    syncDocFromPrefs(doc);
    chart.resetHidden();
    paint(false);
    refreshJson(true);
    renderProps();
    updateUndoRedo();
    if (doc.mode === 'flow') flow._renderOverlay();
    syncHistoryPanel();
  }

  function undo() {
    if (hIndex <= 0) return;
    hIndex--;
    applySnapshot(history[hIndex]);
  }
  function redo() {
    if (hIndex >= history.length - 1) return;
    hIndex++;
    applySnapshot(history[hIndex]);
  }

  function restoreVersion(idx) {
    if (idx < 0 || idx >= versions.length) return false;
    let restored;
    try { restored = JSON.parse(versions[idx].snap); } catch (e) { return false; }
    doc = restored;
    syncDocFromPrefs(doc);
    chart.resetHidden();
    ui.diffIndex = idx;
    paint(false);
    refreshJson(true);
    renderProps();
    pushHistory();
    updateUndoRedo();
    if (doc.mode === 'flow') flow._renderOverlay();
    syncHistoryPanel();
    toast(T('Восстановлена версия №{n}', { n: idx + 1 }), 'ok');
    return true;
  }

  function syncHistoryPanel() {
    if (ui.tab === 'history') renderHistoryPanel();
  }

  function fmtTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  function renderHistoryPanel() {
    const panel = $('#panelHistory');
    if (!panel || !doc) return;
    panel.innerHTML = '';
    panel.appendChild(el('div', { class: 'hist-head' },
      el('div', { class: 'hist-head-title' }, icoSpan('history', 15), el('span', { text: T('История версий') })),
      el('div', { class: 'hist-count', text: T('Сохранено версий: {n}', { n: versions.length }) })
    ));

    const snapNow = JSON.stringify(doc);
    if (!versions.length) {
      const cardEmpty = el('div', { class: 'diff-card' },
        el('div', { class: 'diff-empty', text: T('Версий пока нет. Нажмите «Сохранить», чтобы создать первую версию.') })
      );
      panel.appendChild(cardEmpty);
      return;
    }

    let sel = ui.diffIndex;
    if (sel == null || sel < 0 || sel >= versions.length) sel = versions.length - 1;
    ui.diffIndex = sel;

    const list = el('div', { class: 'hist-list' });
    for (let i = versions.length - 1; i >= 0; i--) {
      const meta = versions[i].meta || { at: 0, title: T('Версия'), detail: '', mode: 'flow' };
      const isCurrent = versions[i].snap === snapNow;
      const item = el('button', {
        class: 'hist-item' + (isCurrent ? ' current' : '') + (i === sel ? ' active' : ''),
        type: 'button', title: T('Показать различия с версией №{n}', { n: i + 1 }),
      });
      item.appendChild(el('span', { class: 'hist-dot', text: String(i + 1) }));
      item.appendChild(el('span', { class: 'hist-info' },
        el('span', { class: 'hist-title', text: meta.title || T('Диаграмма') }),
        el('span', { class: 'hist-sub', text: `${T(meta.mode === 'chart' ? 'График' : 'Схема')}${meta.detail ? ' · ' + meta.detail : ''} · ${fmtTime(meta.at)}` })
      ));
      if (isCurrent) item.appendChild(el('span', { class: 'hist-badge', text: T('текущая') }));
      item.addEventListener('click', () => { ui.diffIndex = i; renderHistoryPanel(); });
      list.appendChild(item);
    }
    panel.appendChild(list);

    const selected = versions[sel];
    const isSame = selected.snap === snapNow;
    const card = el('div', { class: 'diff-card' });
    const head = el('div', { class: 'diff-head' });
    head.appendChild(el('div', { class: 'diff-title', text: isSame ? T('Текущая версия') : T('Версия №{a} → текущая', { a: sel + 1 }) }));
    if (!isSame) {
      const restore = el('button', { class: 'btn ghost sm', type: 'button' }, icoSpan('undo2', 14), el('span', { text: T('Восстановить №{n}', { n: sel + 1 }) }));
      restore.dataset.action = 'restore';
      restore.addEventListener('click', () => restoreVersion(sel));
      head.appendChild(restore);
    }
    card.appendChild(head);

    let diff;
    try {
      diff = DocDiff.diffDocs(JSON.parse(selected.snap), JSON.parse(snapNow));
    } catch (e) {
      diff = { equal: true, summary: { add: 0, del: 0, chg: 0 }, groups: [] };
    }

    if (diff.equal) {
      card.appendChild(el('div', { class: 'diff-empty', text: T('Содержимое версий полностью совпадает.') }));
      panel.appendChild(card);
      return;
    }

    const sum = el('div', { class: 'diff-summary' });
    if (diff.summary.add) sum.appendChild(el('span', { class: 'diff-pill add', text: T('+{n} добавлено', { n: diff.summary.add }) }));
    if (diff.summary.del) sum.appendChild(el('span', { class: 'diff-pill del', text: T('−{n} удалено', { n: diff.summary.del }) }));
    if (diff.summary.chg) sum.appendChild(el('span', { class: 'diff-pill chg', text: T('~{n} изменено', { n: diff.summary.chg }) }));
    card.appendChild(sum);

    diff.groups.forEach((g) => {
      const grp = el('div', { class: 'diff-group' });
      grp.appendChild(el('div', { class: 'diff-group-title', text: `${g.title} · ${g.items.length}` }));
      const items = g.items.slice(0, 50);
      items.forEach((it) => {
        const mark = it.type === 'add' ? '+' : it.type === 'del' ? '−' : '~';
        const row = el('div', { class: 'diff-item ' + it.type });
        row.appendChild(el('span', { class: 'diff-mark', text: mark }));
        const body = el('div', { class: 'diff-body' });
        body.appendChild(el('div', { class: 'diff-label', text: it.label }));
        if (it.detail) body.appendChild(el('div', { class: 'diff-detail', html: it.detail }));
        row.appendChild(body);
        grp.appendChild(row);
      });
      if (g.items.length > items.length) {
        grp.appendChild(el('div', { class: 'diff-detail', text: T('…и ещё {n} изменений в этой группе', { n: g.items.length - items.length }) }));
      }
      card.appendChild(grp);
    });
    panel.appendChild(card);
  }

  /* ================= Шапка ================= */

  function bindHeader() {
    $('#docTitle').addEventListener('input', (e) => {
      doc.title = e.target.value;
      document.title = T('{title} — Диа', { title: doc.title || T('Диаграмма') });
      refreshJson(false);
      scheduleCommit();
    });

    $$('.mode-btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

    $('#btnUndo').addEventListener('click', undo);
    $('#btnRedo').addEventListener('click', redo);

    $('#btnTemplates').addEventListener('click', () => togglePopover('templatesPopover'));
    $('#btnExport').addEventListener('click', () => togglePopover('exportPopover'));
    $('#btnExportPng').addEventListener('click', () => { closePopovers(); exportPNG(); });
    $('#btnExportSvg').addEventListener('click', () => { closePopovers(); exportSVG(); });
    $('#btnCopyPng').addEventListener('click', () => { closePopovers(); copyPNG(); });
    $('#btnCopySvg').addEventListener('click', () => { closePopovers(); copySVG(); });
    $('#btnExportCsv').addEventListener('click', () => { closePopovers(); exportCSV(); });
    $('#btnLang').addEventListener('click', () => togglePopover('langPopover'));
    $('#btnZen').addEventListener('click', () => setZen(!zen));
    const zx = $('#btnZenExit');
    if (zx) zx.addEventListener('click', () => setZen(false));
    const sBtn = $('#btnSettings');
    if (sBtn) sBtn.addEventListener('click', () => { if (settingsOpen()) closeSettings(); else openSettings(); });
    $('#btnOpen').addEventListener('click', openJsonFile);
    $('#btnSave').addEventListener('click', saveDoc);

    $('#btnTheme').addEventListener('click', () => {
      setPref('theme', prefs.theme === 'light' ? 'dark' : 'light');
    });

    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest || !e.target.closest('.menu-wrap')) closePopovers();
    }, true);
  }

  function setMode(mode) {
    if (doc.mode === mode) return;
    doc.mode = mode;
    paint(true);
    pushHistory();
    refreshJson(false);
    renderProps();
  }

  function togglePopover(id) {
    const pop = document.getElementById(id);
    const wasOpen = pop.classList.contains('open');
    closePopovers();
    if (!wasOpen) pop.classList.add('open');
  }
  function closePopovers() {
    $$('.popover.open').forEach((p) => p.classList.remove('open'));
  }
  function templateItem(t, i, kind) {
    const palIds = ['aurora', 'ocean', 'sunset', 'emerald', 'candy'];
    const p = Schema.PALETTES[palIds[i % palIds.length]];
    const ico = el('span', { class: 'tpl-ico' });
    ico.style.background = `linear-gradient(135deg, ${p.a}, ${p.b})`;
    ico.innerHTML = Icons.get(kind === 'flow' ? 'flow' : 'chart', 17);
    const btn = el('button', { class: 'tpl-item', type: 'button', title: T(t.desc) },
      ico,
      el('span', { class: 'tpl-txt' }, el('span', { class: 'tpl-name', text: T(t.name) }), el('span', { class: 'tpl-desc', text: T(t.desc) }))
    );
    btn.addEventListener('click', () => { closePopovers(); applyTemplate(t.doc, t.name); });
    return btn;
  }
  function buildTemplatePopover() {
    const pop = $('#templatesPopover');
    pop.innerHTML = '';
    pop.appendChild(el('div', { class: 'menu-label', text: T('Схемы · блоки и связи') }));
    const g1 = el('div', { class: 'tpl-grid' });
    Schema.FLOW_TEMPLATES.forEach((t, i) => g1.appendChild(templateItem(t, i, 'flow')));
    pop.appendChild(g1);
    pop.appendChild(el('div', { class: 'menu-label', text: T('Графики · данные и диаграммы') }));
    const g2 = el('div', { class: 'tpl-grid' });
    Schema.CHART_TEMPLATES.forEach((t, i) => g2.appendChild(templateItem(t, i, 'chart')));
    pop.appendChild(g2);
    const newBtn = el('button', { class: 'menu-item', type: 'button' },
      el('span', { class: 'menu-ico', html: Icons.get('plus', 17) }),
      el('span', { class: 'menu-txt' }, el('b', { text: T('Новый график с нуля') }), el('small', { text: T('4 категории и один ряд — дальше редактируйте справа') }))
    );
    newBtn.addEventListener('click', () => {
      closePopovers();
      applyTemplate({
        mode: 'chart', title: T('Новый график'),
        chart: { kind: 'bar', title: T('Новый график'), subtitle: '', labels: [1, 2, 3, 4].map((n) => T('Кат. {n}', { n })), series: [{ name: T('Ряд {n}', { n: 1 }), values: [18, 32, 24, 40], color: '' }] },
      }, 'Новый график');
    });
    pop.appendChild(newBtn);
  }

  function applyTemplate(raw, name) {
    const r = deepClone(raw);
    const res = Schema.normalizeInput(r, null);
    doc = res.doc;
    syncDocFromPrefs(doc);
    chart.resetHidden();
    chart.resetView(false);
    history = [JSON.stringify(doc)];
    historyMeta = [metaOf(doc)];
    hIndex = 0;
    versions = [];
    ui.diffIndex = null;
    paint(true);
    refreshJson(true);
    renderProps();
    updateUndoRedo();
    syncHistoryPanel();
    if (doc.mode === 'flow') requestAnimationFrame(() => flow.fit(false));
    toast(T('Шаблон «{name}» загружен', { name: T(name) }), 'ok');
  }

  /* ================= Панели инструментов ================= */

  function updateZoomLabel(k) {
    const label = $('#zoomLabel');
    if (!label) return;
    const val = k !== undefined && k !== null ? k : (doc && doc.mode === 'chart' ? chart.view.k : flow.view.k);
    label.textContent = Math.round((val || 1) * 100) + '%';
  }

  function zoomBy(f) {
    if (!doc) return;
    if (doc.mode === 'chart') chart.zoomBy(f, true);
    else flow.zoomBy(f);
  }
  function zoomReset() {
    if (!doc) return;
    if (doc.mode === 'chart') chart.zoomTo(1, true);
    else flow.zoomTo(1, true);
  }
  function zoomFit() {
    if (!doc) return;
    if (doc.mode === 'chart') chart.fit(true);
    else flow.fit(true);
  }

  function bindToolbar() {
    $('#btnArrange').addEventListener('click', () => flow.autoLayout());
    $('#btnDuplicate').addEventListener('click', () => flow.duplicateSelection());
    $('#btnDelete').addEventListener('click', () => flow.deleteSelection());
    $('#zoomIn').addEventListener('click', () => zoomBy(1.2));
    $('#zoomOut').addEventListener('click', () => zoomBy(1 / 1.2));
    $('#zoomLabel').addEventListener('click', () => zoomReset());
    $('#zoomFit').addEventListener('click', () => zoomFit());
    $('#btnEmptyAdd').addEventListener('click', () => flow.addNode('rounded'));
    $('#btnEmptyTpl').addEventListener('click', () => togglePopover('templatesPopover'));
    const chartEmptyAdd = $('#btnChartEmptyAdd');
    if (chartEmptyAdd) chartEmptyAdd.addEventListener('click', () => addChartRow());
    const chartEmptyTpl = $('#btnChartEmptyTpl');
    if (chartEmptyTpl) chartEmptyTpl.addEventListener('click', () => togglePopover('templatesPopover'));
  }

  function buildToolbars() {
    const shapes = $('#shapeButtons');
    shapes.innerHTML = '';
    Schema.SHAPES.forEach((s) => {
      const b = el('button', { class: 'tool-btn', type: 'button', title: T(s.name) + ' — ' + T('Добавить блок') });
      b.innerHTML = Icons.get(s.icon, 17);
      b.addEventListener('click', () => flow.addNode(s.id));
      shapes.appendChild(b);
    });
    const kinds = $('#chartKinds');
    kinds.innerHTML = '';
    Schema.CHART_KINDS.forEach((k) => {
      const b = el('button', { class: 'chip-btn', type: 'button', dataset: { kind: k.id }, text: T(k.name) });
      b.addEventListener('click', () => setChartKind(k.id));
      kinds.appendChild(b);
    });
  }

  function setChartKind(kind) {
    if (doc.chart.kind === kind) return;
    doc.chart.kind = kind;
    chart.render({ animate: true });
    applyModeUI();
    refreshJson(false);
    renderProps();
    pushHistory();
  }

  function pickChartSeries(idx) {
    const ch = doc.chart;
    if (!ch || !ch.series.length) return;
    const k = clamp(Math.round(Number(idx) || 0), 0, ch.series.length - 1);
    if ((ch.options.seriesIndex || 0) === k) return;
    ch.options.seriesIndex = k;
    chart.render({ animate: true });
    updateChartSeriesSwitch();
    refreshJson(false);
    pushHistory();
  }

  function updateChartSeriesSwitch() {
    const box = $('#chartSeriesSwitch');
    if (!box) return;
    const ch = doc.chart;
    const show = doc.mode === 'chart' && ch && (ch.kind === 'pie' || ch.kind === 'donut') && ch.series.length > 1;
    const cur = show ? clamp(Math.round(ch.options.seriesIndex || 0), 0, ch.series.length - 1) : 0;
    const key = show ? doc.mode + '|' + ch.kind + '|' + cur + '|' + I18n.getLang() + '|' + ch.series.map((sr) => sr.name || '').join('\u0001') : 'hidden';
    if (key === chartSwitchKey) { box.classList.toggle('hidden', !show); return; }
    chartSwitchKey = key;
    box.classList.toggle('hidden', !show);
    box.innerHTML = '';
    if (!show) return;
    const labelOf = (sr, idx) => sr.name || T('Ряд {n}', { n: idx + 1 });
    if (ch.series.length <= 4) {
      const seg = el('div', { class: 'seg seg-sm', role: 'tablist' });
      ch.series.forEach((sr, idx) => {
        const name = labelOf(sr, idx);
        const b = el('button', {
          class: 'seg-btn' + (idx === cur ? ' active' : ''),
          type: 'button', role: 'tab', 'aria-selected': idx === cur ? 'true' : 'false',
          text: name, title: T('Показать ряд «{name}»', { name }),
        });
        b.addEventListener('click', () => pickChartSeries(idx));
        seg.appendChild(b);
      });
      box.appendChild(seg);
    } else {
      const sel = el('select', { class: 'inp sw-select', title: T('Какой ряд показать') });
      ch.series.forEach((sr, idx) => sel.appendChild(el('option', { value: String(idx), text: labelOf(sr, idx) })));
      sel.value = String(cur);
      sel.addEventListener('change', () => pickChartSeries(parseInt(sel.value, 10) || 0));
      box.appendChild(sel);
    }
  }

  /* ================= Сайдбар ================= */

  function bindSidebar() {
    $$('.tab-btn').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

    jsonEditor.addEventListener('input', () => {
      ui.jsonDirty = true;
      setJsonStatus(T('Есть нередактированные правки — нажмите «Применить» или Ctrl+Enter.'), 'warn');
      setJsonChip('dirty');
    });
    jsonEditor.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = jsonEditor.selectionStart, en = jsonEditor.selectionEnd;
        jsonEditor.setRangeText('  ', s, en, 'end');
        jsonEditor.dispatchEvent(new Event('input'));
      }
    });
    $('#btnApplyJson').addEventListener('click', applyJsonEditor);
    $('#btnFormatJson').addEventListener('click', formatJsonEditor);
    $('#btnCopyJson').addEventListener('click', copyJson);
    $$('.json-quick .chip').forEach((c) => c.addEventListener('click', () => {
      const key = c.dataset.example;
      jsonEditor.value = JSON.stringify(Schema.JSON_EXAMPLES[key], null, 2);
      ui.jsonDirty = true;
      applyJsonEditor();
    }));
  }

  function setTab(tab) {
    ui.tab = tab;
    $('#sidebarTabs').dataset.tab = tab;
    $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $('#panelProps').classList.toggle('active', tab === 'props');
    $('#panelJson').classList.toggle('active', tab === 'json');
    $('#panelHistory').classList.toggle('active', tab === 'history');
    updateTabPill();
    scheduleTabPill();
    if (tab === 'json') {
      if (!ui.jsonDirty) refreshJson(true);
    } else if (tab === 'history') {
      renderHistoryPanel();
    } else {
      renderProps(true);
    }
  }

  function setJsonChip(state) {
    const chip = $('#jsonState');
    chip.classList.remove('warn', 'ok');
    if (state === 'dirty') { chip.textContent = T('JSON: есть правки'); chip.classList.add('warn'); }
    else if (state === 'err') { chip.textContent = T('JSON: ошибка'); chip.classList.add('warn'); }
    else { chip.textContent = T('JSON синхронизирован'); }
  }
  function setJsonStatus(text, cls) {
    const st = $('#jsonStatus');
    st.textContent = text || '';
    st.className = 'json-status' + (cls ? ' ' + cls : '');
  }

  function refreshJson(force) {
    if (ui.jsonDirty && !force) { setJsonChip('dirty'); return; }
    // Не сериализуем и не трогаем скрытый редактор JSON на каждом изменении.
    if (!force && ui.tab !== 'json') { ui.jsonStale = true; setJsonChip('ok'); return; }
    if (document.activeElement !== jsonEditor || force) {
      jsonEditor.value = JSON.stringify(doc, null, 2);
      ui.jsonDirty = false;
      ui.jsonStale = false;
    }
    setJsonChip('ok');
  }

  function formatJsonEditor() {
    try {
      const parsed = JSON.parse(jsonEditor.value);
      jsonEditor.value = JSON.stringify(parsed, null, 2);
      setJsonStatus(T('Отформатировано ✓'), 'ok');
      setJsonChip('dirty');
      ui.jsonDirty = true;
    } catch (e) {
      setJsonStatus(T('Ошибка синтаксиса JSON: {msg}', { msg: e.message }), 'err');
    }
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(jsonEditor.value);
      toast(T('JSON скопирован в буфер обмена'), 'ok');
    } catch (e) {
      jsonEditor.select();
      document.execCommand('copy');
      toast(T('JSON скопирован'), 'ok');
    }
  }

  function applyJsonEditor() {
    const text = jsonEditor.value;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      const msg = T('Ошибка синтаксиса JSON: {msg}', { msg: e.message });
      setJsonStatus(msg, 'err');
      setJsonChip('err');
      toast(T('Ошибка в JSON — проверьте синтаксис'), 'err');
      return false;
    }
    return applyParsed(parsed, { source: 'json' });
  }

  function applyParsed(parsed, opts) {
    let res;
    try {
      res = Schema.normalizeInput(parsed, doc);
    } catch (e) {
      setJsonStatus(e.message, 'err');
      setJsonChip('err');
      toast(e.message, 'err');
      return false;
    }
    const fromFile = !!(opts && opts.fromFile);
    doc = res.doc;
    syncDocFromPrefs(doc);
    chart.resetHidden();
    if (fromFile) {
      chart.resetView(false);
      versions = [];
      ui.diffIndex = null;
      history = [JSON.stringify(doc)];
      historyMeta = [metaOf(doc)];
      hIndex = 0;
    }
    paint(true);
    pushHistory();
    refreshJson(true);
    renderProps();
    updateUndoRedo();
    syncHistoryPanel();
    if (doc.mode === 'flow') requestAnimationFrame(() => flow.fit(true));
    if (res.warnings.length) {
      const w = res.warnings.join(' ');
      setJsonStatus(T('Применено с замечаниями: {w}', { w }), 'warn');
      toast(T('Применено, но есть замечания: {w}', { w: res.warnings[0] }), 'warn');
    } else {
      setJsonStatus(T('Применено ✓'), 'ok');
      const from = opts && opts.fromFile ? T(' из файла «{name}»', { name: opts.fromFile }) : '';
      toast(T('Диаграмма применена{from}', { from }), 'ok');
    }
    return true;
  }

  /* ================= Свойства: общие элементы ================= */

  function icoSpan(name, size) { return el('span', { class: 'prop-ico', html: Icons.get(name, size || 15) }); }

  function section(title, iconName) {
    const sec = el('div', { class: 'prop-section' });
    sec.appendChild(el('div', { class: 'prop-title' }, icoSpan(iconName || 'sliders', 14), el('span', { text: title })));
    return sec;
  }
  function card(...children) { return el('div', { class: 'prop-card' }, ...children); }
  function field(label, ...children) {
    return el('div', { class: 'field' }, label ? el('div', { class: 'field-label' }, el('span', { text: label })) : null, ...children);
  }
  function contextHeader(iconName, name, sub) {
    return el('div', { class: 'prop-context' },
      el('span', { class: 'pc-badge', html: Icons.get(iconName, 16) }),
      el('div', { style: { minWidth: '0' } }, el('div', { class: 'pc-name', text: name }), sub ? el('div', { class: 'pc-sub', text: sub }) : null)
    );
  }
  function colorField(value, onChange) {
    const input = el('input', { type: 'color', value: Schema.toHexColor(value, '#8b5cf6') });
    const hex = el('span', { class: 'color-hex', text: input.value });
    input.addEventListener('input', () => { hex.textContent = input.value; onChange(input.value); });
    return el('div', { class: 'color-field' }, input, hex);
  }
  function switchBtn(checked, onChange) {
    const b = el('button', { class: 'switch' + (checked ? ' on' : ''), type: 'button', attrs: { 'aria-pressed': checked ? 'true' : 'false' } });
    b.addEventListener('click', () => {
      const on = !b.classList.contains('on');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      onChange(on);
    });
    return b;
  }
  function switchRow(label, checked, onChange) {
    return el('div', { class: 'switch-row' }, el('span', { class: 'field-label', text: label }), switchBtn(checked, onChange));
  }
  function rangeField(labelText, opts) {
    const { min, max, step = 1, value, format = (v) => String(v), onInput, onChange } = opts;
    const valEl = el('span', { class: 'field-value', text: format(value) });
    const input = el('input', { class: 'range', type: 'range', min, max, step, value });
    const setPct = () => {
      const pct = clamp(((parseFloat(input.value) - min) / (max - min)) * 100, 0, 100);
      input.style.setProperty('--pct', pct + '%');
    };
    setPct();
    input.addEventListener('input', () => {
      setPct();
      const v = parseFloat(input.value);
      valEl.textContent = format(v);
      if (onInput) onInput(v);
    });
    input.addEventListener('change', () => {
      const v = parseFloat(input.value);
      if (onChange) onChange(v); else pushHistory();
    });
    return el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: labelText }), valEl), input);
  }
  function colorDots(colors, activeColor, onPick) {
    const wrap = el('div', { class: 'color-dots' });
    colors.forEach((c) => {
      const b = el('button', { class: 'color-dot' + (activeColor && activeColor.toLowerCase() === c.toLowerCase() ? ' active' : ''), type: 'button', title: c });
      b.style.background = c;
      b.addEventListener('click', () => onPick(c));
      wrap.appendChild(b);
    });
    return wrap;
  }
  // вспомогательный сегментный переключатель
  function segControl(labelText, options, current, onPick, compact) {
    const seg = el('div', { class: 'seg' + (compact ? ' seg-sm' : '') });
    options.forEach((o) => {
      const b = el('button', { class: 'seg-btn' + (o.id === current ? ' active' : ''), type: 'button', text: o.name, title: o.title || o.name });
      b.addEventListener('click', () => {
        if (o.id === current) return;
        seg.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        current = o.id;
        onPick(o.id);
      });
      seg.appendChild(b);
    });
    return field(labelText, seg);
  }

  /* ================= Свойства: режим схемы ================= */

  function renderProps(force) {
    const panel = $('#panelProps');
    if (!panel || !doc) return;
    // Не перестраиваем скрытую панель свойств: отложим до перехода на вкладку.
    if (!force && ui.tab !== 'props') { ui.propsDirty = true; return; }
    ui.propsDirty = false;
    panel.innerHTML = '';
    if (doc.mode === 'chart') buildChartProps(panel);
    else buildFlowProps(panel);
  }

  function buildFlowProps(panel) {
    const sel = flow.getSelectionInfo();
    if (sel.kind === 'node' && sel.nodes.length > 1) return buildMultiNodeProps(panel, sel.nodes);
    if (sel.kind === 'node') return buildNodeProps(panel, sel.node);
    if (sel.kind === 'edge') return buildEdgeProps(panel, sel.edge);
    buildCanvasProps(panel);
  }

  function nodeEffectiveColors(node) {
    const idx = doc.flow.nodes.indexOf(node);
    const pal = Schema.PALETTES[doc.settings.palette] || Schema.PALETTES.aurora;
    const fill = node.fill || pal.colors[(idx < 0 ? 0 : idx) % pal.colors.length];
    const fill2 = node.fill2 || U.mixHex(fill, pal.b, 0.45);
    const stroke = node.stroke || '#ffffff';
    const textColor = node.textColor || U.readableOn(fill);
    return { fill, fill2, stroke, textColor, pal };
  }

  function nodeChanged(id, opts) {
    // точечная перерисовка блока + связей
    flow.redrawNode(id);
    refreshJson(false);
    if (opts && opts.rebuild) { renderProps(); pushHistory(); }
    else scheduleCommit();
  }

  function buildNodeProps(panel, node) {
    const ec = nodeEffectiveColors(node);
    panel.appendChild(contextHeader('rect', T('Блок'), U.truncate(node.text || T('без текста'), 34)));

    // Текст
    const secText = section(T('Текст'), 'text');
    const ta = el('textarea', { class: 'area', rows: 2, placeholder: T('Надпись на блоке'), value: node.text });
    ta.addEventListener('input', () => {
      node.text = ta.value;
      flow.redrawNode(node.id);
      refreshJson(false);
      scheduleCommit();
      const pc = panel.querySelector('.pc-sub');
      if (pc) pc.textContent = U.truncate(node.text || T('без текста'), 34);
    });
    secText.appendChild(card(ta));
    panel.appendChild(secText);

    // Форма
    const secShape = section(T('Форма'), 'diamond');
    const grid = el('div', { class: 'shape-grid' });
    Schema.SHAPES.forEach((s) => {
      const b = el('button', { class: 'shape-btn' + (node.shape === s.id ? ' active' : ''), type: 'button', title: T(s.name) });
      b.innerHTML = Icons.get(s.icon, 17);
      b.addEventListener('click', () => {
        node.shape = s.id;
        flow.redrawNode(node.id);
        refreshJson(false);
        pushHistory();
        renderProps();
      });
      grid.appendChild(b);
    });
    secShape.appendChild(card(grid));
    panel.appendChild(secShape);

    // Цвета
    const secColor = section(T('Цвета'), 'fill');
    const cCard = card();
    const fillField = el('div', { class: 'field' },
      el('div', { class: 'field-label' }, el('span', { text: T('Заливка') })),
      colorField(ec.fill, (v) => { node.fill = v; nodeChanged(node.id); }),
      colorDots(ec.pal.colors, node.fill || ec.fill, (c) => { node.fill = c; nodeChanged(node.id, { rebuild: true }); })
    );
    cCard.appendChild(fillField);
    cCard.appendChild(el('div', { class: 'btn-row' },
      switchRow(T('Градиент'), node.gradient !== false, (on) => { node.gradient = on; nodeChanged(node.id, { rebuild: true }); })
    ));
    if (node.gradient !== false) {
      cCard.appendChild(el('div', { class: 'field' },
        el('div', { class: 'field-label' }, el('span', { text: T('Второй цвет градиента') })),
        colorField(ec.fill2, (v) => { node.fill2 = v; nodeChanged(node.id); })
      ));
    }
    cCard.appendChild(field(T('Обводка'), colorField(ec.stroke, (v) => { node.stroke = v; nodeChanged(node.id); })));
    cCard.appendChild(rangeField(T('Толщина обводки'), {
      min: 0, max: 8, step: 0.5, value: node.strokeWidth,
      format: (v) => v + ' px',
      onInput: (v) => { node.strokeWidth = v; nodeChanged(node.id); },
      onChange: () => pushHistory(),
    }));
    const pcRow = el('div', { class: 'field' },
      el('div', { class: 'field-label' }, el('span', { text: T('Цвет текста') }), (() => {
        const auto = el('button', { class: 'chip', type: 'button', text: T('Авто') });
        auto.addEventListener('click', () => { node.textColor = ''; nodeChanged(node.id, { rebuild: true }); });
        return auto;
      })()),
      colorField(ec.textColor, (v) => { node.textColor = v; nodeChanged(node.id); })
    );
    cCard.appendChild(pcRow);
    secColor.appendChild(cCard);
    panel.appendChild(secColor);

    // Оформление
    const secStyle = section(T('Оформление'), 'sliders');
    const sCard = card();
    sCard.appendChild(rangeField(T('Размер шрифта'), {
      min: 10, max: 34, step: 1, value: node.fontSize,
      format: (v) => v + ' px',
      onInput: (v) => { node.fontSize = v; nodeChanged(node.id); },
      onChange: () => pushHistory(),
    }));
    sCard.appendChild(switchRow(T('Жирный шрифт'), node.bold !== false, (on) => { node.bold = on; nodeChanged(node.id, { rebuild: true }); }));
    if (node.shape === 'rounded') {
      sCard.appendChild(rangeField(T('Скругление'), {
        min: 0, max: 44, step: 1, value: node.radius,
        format: (v) => v + ' px',
        onInput: (v) => { node.radius = v; nodeChanged(node.id); },
        onChange: () => pushHistory(),
      }));
    }
    sCard.appendChild(switchRow(T('Тень'), node.shadow !== false, (on) => { node.shadow = on; nodeChanged(node.id, { rebuild: true }); }));
    sCard.appendChild(rangeField(T('Прозрачность'), {
      min: 0.3, max: 1, step: 0.05, value: node.opacity,
      format: (v) => Math.round(v * 100) + '%',
      onInput: (v) => { node.opacity = v; nodeChanged(node.id); },
      onChange: () => pushHistory(),
    }));
    const wInp = el('input', { class: 'inp num', type: 'number', min: 70, max: 1600, step: 10, value: Math.round(node.w) });
    const hInp = el('input', { class: 'inp num', type: 'number', min: 44, max: 1200, step: 10, value: Math.round(node.h) });
    const applySize = () => {
      node.w = clamp(parseFloat(wInp.value) || node.w, 70, 1600);
      node.h = clamp(parseFloat(hInp.value) || node.h, 44, 1200);
      flow.redrawNode(node.id);
      refreshJson(false);
      pushHistory();
    };
    wInp.addEventListener('change', applySize);
    hInp.addEventListener('change', applySize);
    sCard.appendChild(el('div', { class: 'field' },
      el('div', { class: 'field-label' }, el('span', { text: T('Размер блока') })),
      el('div', { class: 'field-row' }, wInp, el('span', { class: 'field-value', text: '×' }), hInp)
    ));
    secStyle.appendChild(sCard);
    panel.appendChild(secStyle);

    // Действия
    const secAct = section(T('Действия'), 'sparkle');
    const dup = el('button', { class: 'btn ghost sm', type: 'button' }, icoSpan('copy', 14), el('span', { text: T('Дублировать') }));
    dup.addEventListener('click', () => flow.duplicateSelection());
    const del = el('button', { class: 'btn danger sm', type: 'button' }, icoSpan('trash', 14), el('span', { text: T('Удалить') }));
    del.addEventListener('click', () => flow.deleteSelection());
    secAct.appendChild(card(el('div', { class: 'btn-row' }, dup, del)));
    panel.appendChild(secAct);
  }

  function buildMultiNodeProps(panel, nodes) {
    panel.appendChild(contextHeader('rect', T('Выбрано блоков: {n}', { n: nodes.length })));
    const sec = section(T('Общее'), 'palette');
    const pal = Schema.PALETTES[doc.settings.palette] || Schema.PALETTES.aurora;
    sec.appendChild(card(
      field(T('Заливка для всех'), colorDots(pal.colors, null, (c) => {
        nodes.forEach((n) => { n.fill = c; n.fill2 = ''; });
        flow.render();
        refreshJson(false);
        pushHistory();
        renderProps();
      }))
    ));
    panel.appendChild(sec);
    const secAct = section(T('Действия'), 'sparkle');
    const dup = el('button', { class: 'btn ghost sm', type: 'button' }, icoSpan('copy', 14), el('span', { text: T('Дублировать') }));
    dup.addEventListener('click', () => flow.duplicateSelection());
    const del = el('button', { class: 'btn danger sm', type: 'button' }, icoSpan('trash', 14), el('span', { text: T('Удалить всё') }));
    del.addEventListener('click', () => flow.deleteSelection());
    secAct.appendChild(card(el('div', { class: 'btn-row' }, dup, del)));
    panel.appendChild(secAct);
  }

  function buildEdgeProps(panel, edge) {
    const from = doc.flow.nodes.find((n) => n.id === edge.from);
    const to = doc.flow.nodes.find((n) => n.id === edge.to);
    const pal = Schema.PALETTES[doc.settings.palette] || Schema.PALETTES.aurora;
    const themeEdge = doc.settings.theme === 'light' ? '#64748b' : '#8d99b8';
    panel.appendChild(contextHeader('arrow', T('Связь'), `${U.truncate((from && from.text) || '?', 16)} → ${U.truncate((to && to.text) || '?', 16)}`));

    const redrawEdge = (opts) => {
      flow.render();
      refreshJson(false);
      if (opts && opts.rebuild) { renderProps(); pushHistory(); }
      else scheduleCommit();
    };

    const secMain = section(T('Связь'), 'arrow');
    const mCard = card();
    const labelInp = el('input', { class: 'inp', type: 'text', placeholder: T('Надпись на стрелке'), value: edge.label, maxlength: 40 });
    labelInp.addEventListener('input', () => { edge.label = labelInp.value; redrawEdge(); });
    mCard.appendChild(field(T('Подпись'), labelInp));

    const segBuild = (labelText, options, current, onPick, compact) => segControl(labelText, options, current, onPick, compact);

    mCard.appendChild(segBuild(T('Форма линии'), [
      { id: 'bezier', name: T('Кривая') }, { id: 'straight', name: T('Прямая') }, { id: 'step', name: T('Угол') },
    ], edge.style, (id) => { edge.style = id; redrawEdge({ rebuild: true }); }));
    mCard.appendChild(segBuild(T('Стрелки'), [
      { id: 'none', name: T('Нет') }, { id: 'end', name: T('Конец') }, { id: 'start', name: T('Начало') }, { id: 'both', name: T('Обе') },
    ], edge.arrow, (id) => { edge.arrow = id; redrawEdge({ rebuild: true }); }, true));
    mCard.appendChild(segBuild(T('Штрих'), [
      { id: 'none', name: T('Сплошная') }, { id: 'dash', name: T('Штрих') }, { id: 'dot', name: T('Точки') },
    ], edge.dash, (id) => { edge.dash = id; redrawEdge({ rebuild: true }); }));
    secMain.appendChild(mCard);
    panel.appendChild(secMain);

    // Точки привязки связи
    const secPort = section(T('Точки привязки'), 'grid');
    const pCard = card();
    const portOpts = [
      { id: 'auto', name: T('Авто'), title: T('Автоматически выбрать сторону блока') },
      { id: 't', name: T('Сверху'), title: T('Верхняя грань') },
      { id: 'r', name: T('Справа'), title: T('Правая грань') },
      { id: 'b', name: T('Снизу'), title: T('Нижняя грань') },
      { id: 'l', name: T('Слева'), title: T('Левая грань') },
    ];
    pCard.appendChild(segControl(T('Выход из блока'), portOpts, edge.fromPort || 'auto', (id) => { edge.fromPort = id; redrawEdge({ rebuild: true }); }, true));
    pCard.appendChild(segControl(T('Вход в блок'), portOpts, edge.toPort || 'auto', (id) => { edge.toPort = id; redrawEdge({ rebuild: true }); }, true));
    secPort.appendChild(pCard);
    panel.appendChild(secPort);

    const secLine = section(T('Линия'), 'sliders');
    const lCard = card();
    lCard.appendChild(el('div', { class: 'field' },
      el('div', { class: 'field-label' }, el('span', { text: T('Цвет линии') })),
      colorField(edge.color || themeEdge, (v) => { edge.color = v; redrawEdge(); }),
      colorDots(pal.colors, edge.color, (c) => { edge.color = c; redrawEdge({ rebuild: true }); })
    ));
    lCard.appendChild(rangeField(T('Толщина'), {
      min: 1, max: 8, step: 0.5, value: edge.width,
      format: (v) => v + ' px',
      onInput: (v) => { edge.width = v; redrawEdge(); },
      onChange: () => pushHistory(),
    }));
    lCard.appendChild(switchRow(T('Бегущие точки'), edge.animated !== false, (on) => { edge.animated = on; redrawEdge({ rebuild: true }); }));
    const resetBtn = el('button', { class: 'btn ghost sm', type: 'button', text: T('Сбросить цвет (авто)') });
    resetBtn.addEventListener('click', () => { edge.color = ''; redrawEdge({ rebuild: true }); });
    lCard.appendChild(resetBtn);
    secLine.appendChild(lCard);
    panel.appendChild(secLine);

    const secAct = section(T('Действия'), 'sparkle');
    const del = el('button', { class: 'btn danger sm', type: 'button' }, icoSpan('trash', 14), el('span', { text: T('Удалить связь') }));
    del.addEventListener('click', () => flow.deleteSelection());
    secAct.appendChild(card(del));
    panel.appendChild(secAct);
  }

  function buildCanvasProps(panel) {
    const flowDoc = doc.flow;
    panel.appendChild(contextHeader('sliders', T('Холст схемы')));
    const secLinks = section(T('Новые связи'), 'arrow');
    const lc = card();
    lc.appendChild(segControl(T('Форма линии'), [
      { id: 'bezier', name: T('Кривая') }, { id: 'straight', name: T('Прямая') }, { id: 'step', name: T('Угол') },
    ], flowDoc.newEdgeStyle || 'bezier', (id) => {
      flowDoc.newEdgeStyle = id;
      refreshJson(false);
      pushHistory();
    }));
    lc.appendChild(switchRow(T('Бегущие точки'), flowDoc.newEdgeAnimated !== false, (on) => {
      flowDoc.newEdgeAnimated = on;
      refreshJson(false);
      pushHistory();
    }));
    secLinks.appendChild(lc);
    panel.appendChild(secLinks);
  }

  /* ================= Свойства: режим графика ================= */

  function addChartRow() {
    if (!doc || doc.mode !== 'chart') return;
    const ch = doc.chart;
    if (!ch.labels.length) ch.labels = [1, 2, 3, 4].map((n) => T('Кат. {n}', { n }));
    const n = ch.labels.length;
    const seed = ch.series.length;
    const values = [];
    for (let i = 0; i < n; i++) values.push(18 + ((i * 9 + seed * 14) % 42));
    ch.series.push({ name: T('Ряд {n}', { n: seed + 1 }), values, color: '' });
    chart.resetHidden();
    chart.render({ animate: true });
    applyModeUI();
    refreshJson(false);
    pushHistory();
    renderProps();
  }

  function buildChartProps(panel) {
    const ch = doc.chart;
    const kindName = T((Schema.CHART_KINDS.find((k) => k.id === ch.kind) || { name: 'График' }).name);
    panel.appendChild(contextHeader('chart', T('График · {kind}', { kind: kindName })));

    const chartChanged = (animate, opts) => {
      chart.render({ animate: !!animate });
      applyModeUI();
      refreshJson(false);
      if (opts && opts.rebuild) { renderProps(); pushHistory(); }
      else scheduleCommit();
    };

    // Тип
    const secKind = section(T('Тип графика'), 'chart');
    const seg = el('div', { class: 'seg' });
    Schema.CHART_KINDS.forEach((k) => {
      const b = el('button', { class: 'seg-btn' + (ch.kind === k.id ? ' active' : ''), type: 'button', text: T(k.name) });
      b.addEventListener('click', () => setChartKind(k.id));
      seg.appendChild(b);
    });
    secKind.appendChild(card(seg));
    panel.appendChild(secKind);

    // Заголовок
    const secTitle = section(T('Заголовок графика'), 'text');
    const titleInp = el('input', { class: 'inp', type: 'text', placeholder: T('Например: Продажи по месяцам'), value: ch.title || '' });
    titleInp.addEventListener('input', () => { ch.title = titleInp.value; chartChanged(false); });
    const subInp = el('input', { class: 'inp', type: 'text', placeholder: T('Подзаголовок или единицы'), value: ch.subtitle || '' });
    subInp.addEventListener('input', () => { ch.subtitle = subInp.value; chartChanged(false); });
    secTitle.appendChild(card(field(T('Заголовок'), titleInp), field(T('Подзаголовок'), subInp)));
    panel.appendChild(secTitle);

    // Данные
    const secData = section(T('Данные'), 'sliders');
    const dCard = card();
    const valueGrids = [];
    const fillValueGrid = (wrap, series) => {
      wrap.innerHTML = '';
      if (!ch.labels.length) {
        wrap.appendChild(el('div', { class: 'series-vals-empty', text: T('Нет категорий') }));
        return;
      }
      ch.labels.forEach((label, i) => {
        const name = label || T('Кат. {n}', { n: i + 1 });
        const inp = el('input', {
          class: 'inp series-val-input', type: 'text',
          attrs: { inputmode: 'decimal', 'aria-label': name },
          title: name,
          value: series.values[i] !== undefined && series.values[i] !== null ? String(series.values[i]) : '0',
        });
        inp.addEventListener('input', () => {
          const raw = String(inp.value).trim().replace(',', '.');
          const num = raw === '' ? 0 : parseFloat(raw);
          series.values[i] = Number.isFinite(num) ? num : 0;
          chartChanged(false);
        });
        inp.addEventListener('blur', () => {
          inp.value = String(series.values[i] !== undefined ? series.values[i] : 0);
        });
        wrap.appendChild(el('label', { class: 'series-val' },
          el('span', { class: 'series-val-name', text: name, title: name }),
          inp
        ));
      });
    };
    const labelsArea = el('textarea', { class: 'area', rows: 2, placeholder: T('Янв, Фев, Мар'), value: ch.labels.join(', ') });
    labelsArea.addEventListener('input', () => {
      const parts = labelsArea.value.split(/[\n,;]+/).map((s) => s.trim()).filter((s) => s !== '');
      ch.labels = parts;
      ch.series.forEach((s) => {
        while (s.values.length < parts.length) s.values.push(0);
        if (parts.length > 0 && s.values.length > parts.length) s.values.length = parts.length;
      });
      valueGrids.forEach((v) => { if (v.wrap.isConnected) fillValueGrid(v.wrap, v.s); });
      chartChanged(false);
    });
    dCard.appendChild(field(T('Категории (через запятую)'), labelsArea));

    // Серии
    const seriesWrap = el('div', { class: 'series-list' });
    const pal = Schema.PALETTES[doc.settings.palette] || Schema.PALETTES.aurora;
    if (!ch.series.length) {
      seriesWrap.appendChild(el('div', { class: 'series-empty', text: T('Рядов пока нет — добавьте первый ряд.') }));
    }
    ch.series.forEach((s, si) => {
      const row = el('div', { class: 'series-row' });
      row.dataset.series = String(si);
      const cInp = el('input', { type: 'color', value: Schema.toHexColor(s.color || pal.colors[si % pal.colors.length], '#8b5cf6'), title: T('Цвет ряда') });
      cInp.addEventListener('input', () => { s.color = cInp.value; chartChanged(false); });
      const nameInp = el('input', { class: 'inp', type: 'text', placeholder: T('Название ряда'), value: s.name || '' });
      nameInp.addEventListener('input', () => { s.name = nameInp.value; chartChanged(false); });
      const delBtn = el('button', { class: 'icon-btn sm', type: 'button', title: T('Удалить ряд') });
      delBtn.innerHTML = Icons.get('trash', 15);
      delBtn.addEventListener('click', () => {
        ch.series.splice(si, 1);
        if ((ch.options.seriesIndex || 0) >= ch.series.length) ch.options.seriesIndex = 0;
        chart.resetHidden();
        chartChanged(false, { rebuild: true });
      });
      row.appendChild(el('div', { class: 'series-head' }, cInp, nameInp, delBtn));
      const valsWrap = el('div', { class: 'series-vals' });
      valueGrids[si] = { wrap: valsWrap, s };
      fillValueGrid(valsWrap, s);
      row.appendChild(valsWrap);
      seriesWrap.appendChild(row);
    });
    dCard.appendChild(field(T('Ряды: название и значения'), seriesWrap));
    const addRow = el('button', { class: 'btn ghost sm', type: 'button' }, icoSpan('plus', 14), el('span', { text: T('Добавить ряд') }));
    addRow.addEventListener('click', () => addChartRow());
    dCard.appendChild(addRow);
    secData.appendChild(dCard);
    panel.appendChild(secData);

    // Оформление: сетка, легенда, значения и разница всегда включены;
    // деления оси рассчитываются автоматически. Здесь — толщина линий/кольца,
    // плавность и точки; скругление столбцов задаётся в настройках приложения.
    const secOpt = section(T('Оформление'), 'sliders');
    const oCard = card();
    const liveOpt = (key, val) => {
      ch.options[key] = val;
      chart.render({ animate: false });
      refreshJson(false);
      scheduleCommit();
    };
    if (ch.kind === 'line' || ch.kind === 'area') {
      oCard.appendChild(switchRow(T('Плавные линии'), ch.options.smooth !== false, (on) => {
        ch.options.smooth = on;
        chart.render({ animate: false });
        refreshJson(false);
        pushHistory();
      }));
      oCard.appendChild(switchRow(T('Точки на линиях'), ch.options.showPoints !== false, (on) => {
        ch.options.showPoints = on;
        chart.render({ animate: false });
        refreshJson(false);
        pushHistory();
      }));
      oCard.appendChild(rangeField(T('Толщина линий'), {
        min: 0.5, max: 10, step: 0.5, value: ch.options.lineWidth !== undefined ? ch.options.lineWidth : 3,
        format: (v) => v + ' px',
        onInput: (v) => liveOpt('lineWidth', v),
        onChange: () => pushHistory(),
      }));
    }
    if (ch.kind === 'donut') {
      oCard.appendChild(rangeField(T('Толщина кольца'), {
        min: 0.3, max: 0.86, step: 0.01, value: ch.options.donut || 0.62,
        format: (v) => Math.round(v * 100) + '%',
        onInput: (v) => liveOpt('donut', v),
        onChange: () => pushHistory(),
      }));
    }
    if (oCard.children.length) {
      secOpt.appendChild(oCard);
      panel.appendChild(secOpt);
    }
  }

  /* ================= Сохранение / открытие / экспорт ================= */

  function sanitizeName(name) {
    const s = String(name || T('диаграмма')).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s || T('диаграмма');
  }
  function shortPath(p) {
    const parts = String(p).split(/[\\/]/);
    return parts[parts.length - 1];
  }

  function updateExportState() {
    const btn = $('#btnExportCsv');
    if (btn) btn.disabled = !doc || doc.mode !== 'chart';
  }

  async function saveDoc(opts) {
    if (!doc) return { ok: false };
    syncDocFromPrefs(doc);
    const data = JSON.stringify(doc, null, 2);
    const name = sanitizeName(doc.title) + '.json';
    if (opts && opts.offline) {
      recordVersion();
      toast(T('Сохранено: {file}', { file: name }), 'ok');
      return { ok: true, filePath: name, offline: true };
    }
    if (window.diaApp) {
      try {
        const res = await window.diaApp.saveFile({
          defaultPath: name,
          filters: [{ name: T('Диаграмма JSON'), extensions: ['json'] }],
          data, encoding: 'utf8',
        });
        if (!res.canceled) {
          recordVersion();
          toast(T('Сохранено: {file}', { file: shortPath(res.filePath) }), 'ok');
          return { ok: true, filePath: res.filePath };
        }
        return { ok: false, canceled: true };
      } catch (e) { toast(T('Не удалось сохранить: {err}', { err: e.message }), 'err'); return { ok: false, error: e.message }; }
    } else {
      U.downloadBlob(name, new Blob([data], { type: 'application/json' }));
      recordVersion();
      toast(T('Файл {name} скачан', { name }), 'ok');
      return { ok: true, filePath: name };
    }
  }

  async function openJsonFile() {
    if (window.diaApp) {
      try {
        const res = await window.diaApp.openFile({
          filters: [{ name: T('Диаграмма JSON'), extensions: ['json'] }, { name: T('Все файлы'), extensions: ['*'] }],
        });
        if (res.canceled) return;
        let parsed;
        try { parsed = JSON.parse(res.data); }
        catch (e) { setJsonStatus(T('Ошибка синтаксиса JSON: {msg}', { msg: e.message }), 'err'); toast(T('Файл не является корректным JSON'), 'err'); return; }
        applyParsed(parsed, { fromFile: shortPath(res.filePath) });
      } catch (e) { toast(T('Не удалось открыть файл: {err}', { err: e.message }), 'err'); }
    } else {
      const inp = el('input', { type: 'file', accept: '.json,application/json' });
      inp.addEventListener('change', async () => {
        const f = inp.files[0];
        if (!f) return;
        try { applyParsed(JSON.parse(await f.text()), { fromFile: f.name }); }
        catch (e) { toast(T('Файл не является корректным JSON'), 'err'); }
      });
      inp.click();
    }
  }

  function buildActiveExport() {
    return doc.mode === 'flow' ? flow.buildExportSVG() : chart.buildExportSVG();
  }

  async function exportSVG() {
    let built;
    try { built = buildActiveExport(); } catch (e) { toast(T('Не удалось подготовить SVG: {err}', { err: e.message }), 'err'); return; }
    const name = sanitizeName(doc.title) + '.svg';
    if (window.diaApp) {
      try {
        const res = await window.diaApp.saveFile({
          defaultPath: name,
          filters: [{ name: T('SVG изображение'), extensions: ['svg'] }],
          data: built.svg, encoding: 'utf8',
        });
        if (!res.canceled) toast(T('SVG сохранён: {file}', { file: shortPath(res.filePath) }), 'ok');
      } catch (e) { toast(T('Не удалось сохранить SVG: {err}', { err: e.message }), 'err'); }
    } else {
      U.downloadBlob(name, new Blob([built.svg], { type: 'image/svg+xml' }));
      toast(T('SVG скачан'), 'ok');
    }
  }

  async function renderPngDataUrl() {
    let built;
    try { built = buildActiveExport(); } catch (e) { throw new Error(T('Не удалось подготовить PNG: {err}', { err: e.message })); }
    const scale = 2;
    const img = new Image();
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(built.svg);
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error(T('браузер не смог отрисовать SVG')));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(built.width * scale);
    canvas.height = Math.round(built.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = built.background || '#0b1020';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    return { built, dataUrl, base64: dataUrl.split(',')[1] };
  }

  async function exportPNG() {
    toast(T('Готовлю PNG…'), 'info');
    try {
      const { built, dataUrl, base64 } = await renderPngDataUrl();
      const name = sanitizeName(doc.title) + '.png';
      if (window.diaApp) {
        const res = await window.diaApp.saveFile({
          defaultPath: name,
          filters: [{ name: T('PNG изображение'), extensions: ['png'] }],
          data: base64, encoding: 'base64',
        });
        if (!res.canceled) toast(T('PNG сохранён: {file}', { file: shortPath(res.filePath) }), 'ok');
      } else {
        const a = el('a', { href: dataUrl, download: name });
        document.body.appendChild(a); a.click(); a.remove();
        toast(T('PNG скачан'), 'ok');
      }
    } catch (e) {
      toast(T('Не удалось сохранить PNG: {err}', { err: e.message }), 'err');
    }
  }

  async function copyTextToClipboard(text) {
    if (window.diaApp && typeof window.diaApp.copyText === 'function') {
      try { const r = await window.diaApp.copyText(text); if (r && r.ok) return true; } catch (e) { /* fallback */ }
    }
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fallback below */ }
    try {
      const ta = el('textarea', { value: text });
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  async function copySVG() {
    try {
      const built = buildActiveExport();
      const ok = await copyTextToClipboard(built.svg);
      if (!ok) throw new Error('clipboard unavailable');
      toast(T('SVG скопирован в буфер обмена'), 'ok');
    } catch (e) { toast(T('Не удалось скопировать: {err}', { err: e.message }), 'err'); }
  }

  async function copyPNG() {
    try {
      const { dataUrl } = await renderPngDataUrl();
      let ok = false;
      if (window.diaApp && typeof window.diaApp.copyImage === 'function') {
        try { const r = await window.diaApp.copyImage(dataUrl); ok = !!(r && r.ok); } catch (e) { ok = false; }
      }
      if (!ok) {
        try {
          const blob = await (await fetch(dataUrl)).blob();
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          ok = true;
        } catch (e) { ok = false; }
      }
      if (!ok) throw new Error('clipboard unavailable');
      toast(T('PNG скопирован в буфер обмена'), 'ok');
    } catch (e) { toast(T('Не удалось скопировать: {err}', { err: e.message }), 'err'); }
  }

  function buildCSV() {
    const ch = doc.chart;
    const trim = doc.chart.labels.length;
    const q = (v) => {
      const str = String(v == null ? '' : v);
      return /[";\r\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
    };
    const dec = ['en', 'zh', 'tr'].includes(I18n.getLang()) ? '.' : ',';
    const rows = [];
    rows.push([T('Категория')].concat(ch.series.map((s, i) => s.name || T('Ряд {n}', { n: i + 1 }))).map(q).join(';'));
    for (let i = 0; i < trim; i++) {
      const row = [q(ch.labels[i])];
      ch.series.forEach((s) => {
        const v = s.values[i];
        row.push(v == null ? '' : String(v).replace('.', dec));
      });
      rows.push(row.join(';'));
    }
    return '\uFEFF' + rows.join('\r\n') + '\r\n';
  }

  async function exportCSV() {
    if (!doc || doc.mode !== 'chart') { toast(T('CSV-таблица доступна только для графиков'), 'warn'); return; }
    const csv = buildCSV();
    const name = sanitizeName(doc.title) + '.csv';
    if (window.diaApp) {
      try {
        const res = await window.diaApp.saveFile({
          defaultPath: name,
          filters: [{ name: T('CSV файл'), extensions: ['csv'] }],
          data: csv, encoding: 'utf8',
        });
        if (!res.canceled) toast(T('CSV сохранён: {file}', { file: shortPath(res.filePath) }), 'ok');
      } catch (e) { toast(T('Не удалось сохранить CSV: {err}', { err: e.message }), 'err'); }
    } else {
      U.downloadBlob(name, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      toast(T('CSV скачан'), 'ok');
    }
  }

  /* ================= Клавиатура ================= */

  function bindKeyboard() {
    document.addEventListener('keydown', onKeyDown);
  }

  function onKeyDown(e) {
    const mod = e.ctrlKey || e.metaKey;
    const t = e.target;
    const editing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const key = e.key.toLowerCase();

    if (e.key === 'F5') { e.preventDefault(); setZen(!zen); return; }
    if (mod && key === ',') { e.preventDefault(); if (settingsOpen()) closeSettings(); else openSettings(); return; }
    if (e.key === 'Escape' && settingsOpen()) { e.preventDefault(); closeSettings(); return; }
    if (e.key === 'Escape' && zen) { e.preventDefault(); setZen(false); return; }
    if (mod && key === 's') { e.preventDefault(); saveDoc(); return; }
    if (mod && key === 'o') { e.preventDefault(); openJsonFile(); return; }
    if (mod && key === 'enter' && t === jsonEditor) { e.preventDefault(); applyJsonEditor(); return; }
    if (editing) return;

    if (e.key === 'Escape') {
      if ($('.popover.open')) { closePopovers(); return; }
      if (zen) { setZen(false); return; }
      if (doc.mode === 'flow') flow.clearSelection();
      return;
    }
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === 'y') { e.preventDefault(); redo(); return; }
    if (mod && key === 'd') { e.preventDefault(); if (doc.mode === 'flow') flow.duplicateSelection(); return; }
    if (mod && (key === '=' || key === '+')) { e.preventDefault(); zoomBy(1.2); return; }
    if (mod && key === '-') { e.preventDefault(); zoomBy(1 / 1.2); return; }
    if (mod && key === '0') { e.preventDefault(); zoomFit(); return; }
    if (mod && key === '1') { e.preventDefault(); setMode('flow'); return; }
    if (mod && key === '2') { e.preventDefault(); setMode('chart'); return; }
    if (doc.mode !== 'flow') return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); flow.deleteSelection(); return; }

    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] && flow.sel.kind === 'node' && flow.sel.ids.size) {
      e.preventDefault();
      const [dx, dy] = arrows[e.key];
      const step = 10;
      for (const id of flow.sel.ids) {
        const n = doc.flow.nodes.find((x) => x.id === id);
        if (n) { n.x = Math.round((n.x + dx * step) * 100) / 100; n.y = Math.round((n.y + dy * step) * 100) / 100; }
      }
      flow.render();
      refreshJson(false);
      scheduleCommit();
    }
  }

  /* ================= Тосты ================= */

  function toast(text, type) {
    const stack = $('#toastStack');
    const t = type || 'info';
    const icoName = t === 'ok' ? 'check' : t === 'err' ? 'close' : t === 'warn' ? 'sparkle' : 'sparkle';
    const node = el('div', { class: 'toast ' + t },
      el('span', { html: Icons.get(icoName, 16) }),
      el('span', { text })
    );
    stack.appendChild(node);
    while (stack.children.length > 3) stack.firstChild.remove();
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 280);
    }, type === 'err' ? 4200 : 2600);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
