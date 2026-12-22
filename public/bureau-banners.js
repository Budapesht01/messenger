/* One local catalogue, shared by Node and the profile, group and channel studios. */
(() => {
    'use strict';
    const series = [
        ['Плетение', 'Семь звеньев', 'Тройной союз', 'Медный венок', 'Узел трилистника', 'Серебряное кружево'],
        ['Ордер', 'Замковый камень', 'Винтовая лестница', 'Рёбра свода', 'Капитель', 'Окулюс'],
        ['Натура', 'Жук в эмали', 'Меднокрылая', 'Чеканная рыба', 'Сечение наутилуса', 'Лесной олень'],
        ['Орбиты', 'Армиллярная сфера', 'Рост кристалла', 'Агатовый срез', 'Лунный циферблат', 'Лепестки диафрагмы']
    ];
    const list = Object.freeze(series.flatMap(([series,...names],i) =>
        names.map((name,k) => Object.freeze({id:'B'+String(5*i+k+1).padStart(2,'0'), name, series}))));
    const isPlate = value => value === '' || list.some(p => p.id === value);
    const hex = '#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})';
    const stop = hex + '(?: +(?:[0-9]{1,2}|100)%)?';
    const gradient = 'linear-gradient\\( *-?[0-9]{1,3}deg(?: *, *'+stop+'){2,3} *\\)';
    const colors = new RegExp('^(?:'+hex+'|'+gradient+')$','i');
    const isColor = value => typeof value === 'string' && value.length <= 128 &&
        (value === '' || colors.test(value));
    const isRaster = value => typeof value === 'string' && value.length <= 102400 &&
        /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value);
    function apply(element, id) {
        if (!element) return false;
        const index = list.findIndex(item => item.id === id);
        element.classList.toggle('bureau-plate',index >= 0);
        if (index < 0) {
            element.style.removeProperty('--bureau-sheet');
            element.style.removeProperty('--bureau-position');
            return false;
        }
        // Never use a URL supplied by a profile or the caller.
        element.style.setProperty('--bureau-sheet','url("/banner-plates/bureau-0'+(Math.floor(index/5)+1)+'.webp")');
        element.style.setProperty('--bureau-position', (index%5)*25+'%');
        return true;
    }
    const api = Object.freeze({list,apply,isColor,isPlate,isRaster});
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else window.MeshtBureauBanners = api;
})();
