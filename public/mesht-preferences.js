(() => {
    'use strict';
    const key='mesht:reader-preferences:v1';
    const defaults={enter:true, size:'normal', compact:false, media:true, motion:false, os:true, banners:true};
    const stored=()=>{
        try { const data=JSON.parse(localStorage.getItem(key)||'{}');return data&&typeof data==='object'?data:{}; }
        catch {return {};}
    };
    const state={...defaults};
    const saved=stored();
    for(const [k,v] of Object.entries(defaults)){
        const value=saved[k];
        if(typeof v==='boolean' && typeof value==='boolean')state[k]=value;
        if(k==='size'&&['normal','medium','large'].includes(value))state.size=value;
    }
    const root=document.documentElement;
    const labels=(ru,en)=>root.lang==='en'?en:ru;
    const mediaClass=Object.freeze({message:'msg-image',post:'post-bubble-image'});
    const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function imagePath(raw) {
        try {
            const url=new URL(raw, location.origin);
            if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return null;
            return url.href;
        }catch{return null;}
    }
    function photo(raw, kind) {
        const url=imagePath(raw);
        if(!url || !mediaClass[kind])return '';
        const data=`data-mesht-src="${escape(url)}" data-mesht-photo="${kind}"`;
        const same=new URL(url).origin===location.origin;
        if(same&&state.media) {
            return `<button class="mesht-photo-button" type="button" ${data} aria-label="${labels('Увеличить фото','Enlarge photo')}">
                <img class="${mediaClass[kind]}" src="${escape(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">
            </button>`;
        }
        return `<button class="mesht-photo-placeholder secondary-btn" type="button" ${data}>${same?labels('Показать фото','Show photo'):labels('Показать внешнее изображение','Show external image')}</button>`;
    }
    const refreshMedia=()=>{
        document.querySelectorAll('[data-mesht-src][data-mesht-photo]').forEach(node=>{
            const url=node.dataset.meshtSrc,kind=node.dataset.meshtPhoto;
            const entry=document.createElement('template');entry.innerHTML=photo(url,kind);
            if(node===document.activeElement)entry.content.firstElementChild?.setAttribute('data-mesht-focus','');
            node.replaceWith(entry.content);
        });
        const target=document.querySelector('[data-mesht-focus]');
        if(target){target.removeAttribute('data-mesht-focus');target.focus({preventScroll:true});}
    };
    function chooseMotion(){return state.motion||matchMedia('(prefers-reduced-motion: reduce)').matches;}
    function apply() {
        root.dataset.meshtSize=state.size;
        root.dataset.meshtCompact=String(state.compact);
        root.dataset.meshtReduceMotion=String(state.motion);
        document.querySelectorAll('#messageInput,#postTextInput').forEach(el=>el.setAttribute('enterkeyhint',state.enter?'send':'enter'));
    }
    function sync(){
        const fields={
            settingsEnterSend:'enter',settingsTextSize:'size',settingsCompact:'compact',settingsMediaPreviews:'media',
            settingsReduceMotion:'motion',settingsOsNotices:'os',settingsDmBanners:'banners'
        };
        for(const [id,k] of Object.entries(fields)){
            const field=document.getElementById(id);
            if(!field)continue;
            if(field.type==='checkbox')field.checked=state[k];else field.value=state[k];
            if(field.dataset.meshtBound)continue;
            field.dataset.meshtBound='1';
            field.addEventListener('change',()=>{
                state[k]=field.type==='checkbox'?field.checked:field.value;
                const status=document.getElementById('settingsSavedStatus');
                try {
                    localStorage.setItem(key,JSON.stringify(state));
                    if(status)status.textContent=labels('Сохранено в этом браузере','Saved in this browser');
                } catch {
                    if(status)status.textContent=labels('Настройка действует до перезагрузки','Applies until reload');
                }
                apply();
                if(k==='media')refreshMedia();
                document.dispatchEvent(new CustomEvent('mesht-preference',{detail:{name:k}}));
            });
        }
        const nav=document.querySelector('.mesht-settings-nav');
        if(nav && !nav.dataset.meshtBound){
            nav.dataset.meshtBound='1';
            const indexButton=document.getElementById('settingsToIndex');
            const links=[...nav.querySelectorAll('button[data-settings-target]')];
            const scroller=nav.closest('.settings-overlay-inner');
            const chapters=links.map(link=>document.getElementById(link.dataset.settingsTarget));
            // An index, not five hidden tabs: every control remains reachable by search, keyboard and touch.
            const mark=()=>{
                const cutoff=scroller.getBoundingClientRect().top+(scroller.querySelector('.settings-overlay-header')?.offsetHeight||48)+35;
                let active=-1;
                chapters.forEach((section,i)=>{if(section && section.getBoundingClientRect().top<=cutoff)active=i;});
                links.forEach((link,i)=>{if(i===active)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');});
            };
            let scheduled=false;
            scroller?.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;mark();});}},{passive:true});
            indexButton?.addEventListener('click',()=>{
                const link=links.find(item=>item.getAttribute('aria-current')==='location')||links[0];
                if(link)link.focus({preventScroll:true});
                if(scroller)scroller.scrollTo({top:Math.max(0,nav.getBoundingClientRect().top-scroller.getBoundingClientRect().top+scroller.scrollTop-64),behavior:chooseMotion()?'instant':'smooth'});
            });
            nav.addEventListener('click',e=>{
                const btn=e.target.closest('button[data-settings-target]');
                const section=btn&&document.getElementById(btn.dataset.settingsTarget);
                if(!section)return;
                section.querySelector('h2')?.focus({preventScroll:true});
                section.scrollIntoView({block:'start',behavior:chooseMotion()?'instant':'smooth'});
            });
        }
    }
    document.addEventListener('click',e=>{
        const el=e.target.closest('button[data-mesht-src][data-mesht-photo]');
        if(!el)return;
        const url=imagePath(el.dataset.meshtSrc);
        if(url && typeof window.openImageModal==='function')window.openImageModal(url);
    });
    const sendWithEnter=e=> e.key==='Enter' && !e.shiftKey && !e.altKey && !e.isComposing && e.keyCode!==229 && (state.enter||e.ctrlKey||e.metaKey);
    apply();
    document.addEventListener('DOMContentLoaded',apply,{once:true});
    window.MeshtPreferences=Object.freeze({
        photo, sync, sendWithEnter, chooseMotion, get:name=>state[name]
    });
})();
