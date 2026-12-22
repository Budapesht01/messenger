/* The Atlas is a local appearance preference, independent of chat/profile data. */
(() => {
  'use strict';
  const shelves = {
    paper: ['Почтовая печать', 'Correspondence stamp'],
    manuscript: ['Складная панорама', 'Folded landscape'],
    archive: ['Магнитная лента', 'Magnetic tape'],
    cyanotype: ['Контактная рама', 'Contact-print frame'],
    binding: ['Книжный пресс', 'Book press'],
    dark: ['Телеграфный ключ', 'Telegraph key'],
    light: ['Аэрограмма', 'Aerogramme'],
    aurora: ['Оптическая скамья', 'Optical bench'],
    ember: ['Почтовый звонок', 'Counter bell'],
    forest: ['Полевой блокнот', 'Field journal'],
    rose: ['Шёлковый веер', 'Silk fan']
  };
  const presets = window.MeshtThemes.themes;
  const key = 'mesht.chatWallpaper.v1';
  const safe = value => value === 'plain' || presets.some(t => t.id === value) ? value : 'auto';
  const read = () => { try { return safe(localStorage.getItem(key)); } catch { return 'auto'; } };
  let current = read();
  function paint(value) {
    current = safe(value);
    const root = document.documentElement;
    if (current === 'auto') delete root.dataset.meshtPaper;
    else root.dataset.meshtPaper = current;
    document.querySelectorAll('select[data-mesht-wallpaper]').forEach(s => s.value = current);
  }
  function choose(value) {
    paint(value);
    try {
      if (current === 'auto') localStorage.removeItem(key);
      else localStorage.setItem(key, current);
    } catch { /* Per-visit choice remains usable with disabled storage. */ }
  }
  const option = (value, label) => {const o = document.createElement('option'); o.value=value;o.textContent=label;return o;};
  function mount(english) {
    for (const id of ['themeGrid', 'themeGrid2']) {
      const grid = document.getElementById(id);
      if (!grid) continue;
      const name = id + '-atlas';
      let control = document.getElementById(name);
      if (!control) {
        const label = document.createElement('label');
        label.className = 'chat-atlas-control';
        const specimen = document.createElement('span');
        specimen.className = 'chat-atlas-specimen';
        specimen.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.className = 'chat-atlas-caption';
        control = document.createElement('select');
        control.id = name;
        control.dataset.meshtWallpaper = '';
        label.htmlFor = name;
        label.append(specimen,text,control);
        grid.after(label);
        control.addEventListener('change', () => choose(control.value));
      }
      const lang = english ? 'en' : 'ru';
      if (control.lang !== lang) {
        control.lang = lang;
        const caption = control.parentElement.querySelector('.chat-atlas-caption');
        caption.textContent = english ? 'Conversation wallpaper' : 'Фон переписки';
        control.setAttribute('aria-label',caption.textContent);
        const choices = [
          option('auto', english ? 'Match the theme' : 'Как в теме'),
          option('plain', english ? 'No artwork' : 'Без рисунка')
        ];
        for (const theme of presets) {
          const label = shelves[theme.id]?.[english ? 1 : 0] || (english ? theme.english : theme.name);
          choices.push(option(theme.id, label));
        }
        control.replaceChildren(...choices);
      }
      control.value = current;
    }
  }
  paint(current);
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) paint(read()); });
  window.MeshtWallpapers = Object.freeze({mount});
})();
