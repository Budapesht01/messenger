/* Mesht / Paper Collection. Loaded in <head>, before the first stylesheet. */
(() => {
  'use strict';
  const themes = [
    // id, Russian/English label, browser chrome, miniature sidebar, miniature paper, ink
    ['paper', 'Бумага', 'Paper', '#f4ebd9', '#faf3e6', '#fffaf0', '#8d2b35'],
    ['manuscript', 'Манускрипт', 'Manuscript', '#efeadb', '#f5f0e2', '#fbf7eb', '#942e24'],
    ['archive', 'Архив', 'Archive', '#090909', '#101010', '#151515', '#f1f0eb'],
    ['cyanotype', 'Цианотипия', 'Cyanotype', '#102e53', '#163a61', '#102e53', '#c0eff1'],
    ['binding', 'Переплёт', 'Bookbinding', '#282d25', '#30382f', '#282d25', '#e3c991'],
    ['dark', 'Полночь', 'Midnight', '#101011', '#151516', '#101011', '#ff6842'],
    ['light', 'Светлая', 'Light', '#eef1f8', '#ffffff', '#eef1f8', '#3b72e8'],
    ['aurora', 'Аврора', 'Aurora', '#0a0c18', '#0f1020', '#0a0c18', '#a78bfa'],
    ['ember', 'Ember', 'Ember', '#100a04', '#18100a', '#100a04', '#f59e0b'],
    ['forest', 'Лес', 'Forest', '#050e08', '#091410', '#050e08', '#34d399'],
    ['rose', 'Розовая', 'Rose', '#110810', '#1a0e18', '#110810', '#f472b6']
  ].map(([id, name, english, chrome, side, page, ink], i) => Object.freeze({id, name, english, chrome, side, page, ink, collection: i < 5}));
  const catalog = new Map(themes.map(t => [t.id, t]));
  const fallback = themes[0];
  const resolve = value => catalog.get(value) || fallback;
  function read() {
    try { return resolve(localStorage.getItem('theme')); } catch { return fallback; }
  }
  function paint(theme) {
    document.documentElement.dataset.theme = theme.id;
    document.getElementById('themeColorMeta')?.setAttribute('content', theme.chrome);
    document.querySelectorAll('.theme-card[data-theme]').forEach(card => {
      const active = card.dataset.theme === theme.id;
      card.classList.toggle('active', active);
      card.setAttribute('aria-pressed', String(active));
    });
  }
  function select(id) {
    const theme = resolve(id);
    paint(theme);
    // Preference belongs to this browser, not to an account. Do not write defaults on boot.
    try { localStorage.setItem('theme', theme.id); } catch { /* still applies for this visit */ }
  }
  function handleStorage(event) {
    if (event.key === 'theme' || event.key === null) paint(read());
  }
  window.addEventListener('storage', handleStorage);
  window.MeshtThemes = Object.freeze({themes: Object.freeze(themes), select, resolve});
  paint(read());
})();
