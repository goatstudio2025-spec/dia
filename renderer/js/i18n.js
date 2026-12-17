/* Диа — локализация интерфейса (русский — исходный язык) */
(function () {
  const LANGS = [
    { id: 'ru', name: 'Русский', short: 'RU' },
    { id: 'en', name: 'English', short: 'EN' },
    { id: 'es', name: 'Español', short: 'ES' },
    { id: 'de', name: 'Deutsch', short: 'DE' },
    { id: 'fr', name: 'Français', short: 'FR' },
    { id: 'pt', name: 'Português', short: 'PT' },
    { id: 'zh', name: '中文', short: 'ZH' },
    { id: 'tr', name: 'Türkçe', short: 'TR' },
  ];
  const IDS = LANGS.map((l) => l.id);
  const STORE_KEY = 'dia.lang';
  const data = window.I18N_LOCALES || {};

  function fromStorage() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function queryLang() {
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (q && IDS.includes(q)) return q;
    } catch (e) { /* ignore */ }
    return null;
  }
  function storedLang() {
    const saved = fromStorage();
    return saved && IDS.includes(saved) ? saved : null;
  }
  function hasChosenLang() { return !!(queryLang() || storedLang()); }
  function detectLang() {
    // По умолчанию — английский; язык из системы больше не навязывается.
    // При первом запуске приложение само предложит выбрать язык.
    return queryLang() || storedLang() || 'en';
  }

  let lang = detectLang();

  function lookup(loc, key) {
    const dict = data[loc];
    return dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;
  }

  function t(key, vars) {
    const s = String(key == null ? '' : key);
    if (lang === 'ru') {
      // Русский — исходные строки; подставляем переменные и возвращаем.
    } else {
      let val = lookup(lang, s);
      if (val === undefined) val = lookup('en', s);
      if (val !== undefined) {
        if (vars) return String(val).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
        return String(val);
      }
    }
    if (vars) return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
    return s;
  }

  function applyStatic(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.getAttribute('data-i18n')); });
    scope.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.getAttribute('data-i18n-html')); });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.getAttribute('data-i18n-title')); });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.getAttribute('data-i18n-placeholder')); });
    scope.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
  }

  function setLang(code, opts) {
    if (!IDS.includes(code)) code = 'en';
    const changed = code !== lang;
    lang = code;
    document.documentElement.lang = code;
    if (!opts || !opts.silent) {
      try { localStorage.setItem(STORE_KEY, code); } catch (e) { /* ignore */ }
    }
    if (!opts || opts.apply !== false) applyStatic();
    if (window.U && typeof U.setLocale === 'function') U.setLocale(code);
    if (changed || (opts && opts.force)) {
      document.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang: code } }));
    }
    return lang;
  }

  function getLang() { return lang; }
  function langInfo(code) { return LANGS.find((l) => l.id === (code || lang)) || LANGS[0]; }

  window.I18n = { LANGS, t, setLang, getLang, applyStatic, detectLang, langInfo, hasChosenLang, hasQueryLang: () => !!queryLang() };
  document.documentElement.lang = lang;
  if (window.U && typeof U.setLocale === 'function') U.setLocale(lang);
})();
