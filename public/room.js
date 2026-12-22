/* ROOM is a native modal so keyboard focus and the mobile back action stay inside it. */
(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const tr = (ru, en) => document.documentElement.lang === 'en' ? en : ru;
    const kinds = {
        note:['Записка','Note','M5 3h14v14l-4 4H5z M15 21v-4h4 M8 8h8M8 12h6'],
        photo:['Фото','Photo','M3 3h18v18H3z M3 16l5-6 4 4 3-3 6 6M16 7h1v1h-1z'],
        record:['Пластинка','Record','M12 2a10 10 0 1 0 .01 0M12 9a3 3 0 1 0 .01 0M5 12a7 7 0 0 1 7-7'],
        gift:['Подарок','Gift','M3 8h18v4H3zM5 12v9h14v-9M12 8v13 M12 8C1 8 6-4 12 8c6-12 11 0 0 0'],
        chair:['Кресло','Chair','M6 11V7q0-4 4-4h4q4 0 4 4v4M7 14h10v-2a2 2 0 1 1 4 0v7H3v-7a2 2 0 1 1 4 0zM6 19v2M18 19v2'],
        lamp:['Торшер','Lamp','M8 3h8l4 10H4zM12 13v8M7 21h10M17 13v3'],
        plant:['Растение','Plant','M7 15h10l-1 6H8zM12 15v-4C12 5 7 5 4 5q0 7 8 7c7 0 8-6 8-10q-8 1-8 8'],
        moment:['Момент','Moment','M4 5h16v16H4zM8 3v4M16 3v4M4 9h16M12 18l-3-3c-2-3 2-4 3-2 1-2 5-1 3 2z']
    };
    const title = kind => tr(...kinds[kind]);
    const cell = item => String.fromCharCode(65 + item.x) + (item.y + 1);
    const svgNS = 'http://www.w3.org/2000/svg';
    function icon(kind) {
        const svg = document.createElementNS(svgNS,'svg');
        svg.setAttribute('viewBox','0 0 24 24');
        svg.setAttribute('aria-hidden','true');
        const p = document.createElementNS(svgNS,'path');
        p.setAttribute('d', kinds[kind][2]);
        svg.append(p);
        return svg;
    }
    function make(tag, cls, text) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text != null) el.textContent = text;
        return el;
    }
    function button(text, fn, cls = '') {
        const b = make('button',cls,text);
        b.type = 'button';
        b.addEventListener('click',fn);
        return b;
    }
    const paragraph = text => make('p','room-copy',text);
    const row = (...buttons) => {
        const el = make('div','room-actions');
        el.append(...buttons);
        return el;
    };
    const time = item => new Date(item.createdAt).toLocaleString(tr('ru','en'), {
        day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'
    });
    function thumbnail(photo) {
        const img = make('img','room-print');
        img.alt = tr('Фотография в комнате','Room photograph');
        if (photo?.startsWith('data:image/jpeg;base64,')) img.src = photo;
        return img;
    }
    // Local raster only. A second decode and re-encode on the server is authoritative.
    async function prepare(file) {
        if (!file || file.size > 8 * 1024 * 1024 || !['image/jpeg','image/webp','image/png'].includes(file.type))
            throw Error();
        const header = new Uint8Array(await file.slice(0,12).arrayBuffer());
        const signature = (...bytes) => bytes.every((v,i) => header[i] === v);
        if (!(signature(255,216,255) || signature(137,80,78,71,13,10,26,10) ||
            (signature(82,73,70,70) && String.fromCharCode(...header.slice(8)) === 'WEBP'))) throw Error();
        const bitmap = await createImageBitmap(file);
        try {
            if (bitmap.width * bitmap.height > 32_000_000) throw Error();
            const canvas = make('canvas');
            const ctx = canvas.getContext('2d',{alpha:false});
            for (const size of [512,400,320,224]) {
                const scale = Math.min(1,size/Math.max(bitmap.width,bitmap.height));
                canvas.width = Math.max(1,Math.round(bitmap.width*scale));
                canvas.height = Math.max(1,Math.round(bitmap.height*scale));
                ctx.fillStyle = '#fff';
                ctx.fillRect(0,0,canvas.width,canvas.height);
                ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
                const url = canvas.toDataURL('image/jpeg',.78);
                if (url.startsWith('data:image/jpeg;base64,') && url.length < 76000) return url;
            }
        } finally { bitmap.close(); }
        throw Error();
    }

    function create(peer, {close, send, toggle, refresh}) {
        const dialog = byId('meshtRoom'), view = byId('roomView'), status = byId('roomStatus');
        const scroll = view.parentElement;
        let scene, stage, panel, presenceLine, switchButton, who;
        let state, selectedId, meHere, peerHere, audio, mode, closed = false, saving = false;
        const selected = () => state?.items.find(i => i.id === selectedId);
        const active = () => state?.status === 'active';
        const used = (x,y) => state.items.some(i => i.x === x && i.y === y);
        const stop = () => { audio?.close().catch(()=>{}); audio = null; };
        const reduceMedia = () => window.MeshtPreferences?.get('media') === false;
        function message(text, retry = false) {
            status.replaceChildren();
            if (text) status.append(document.createTextNode(text));
            if (retry) status.append(button(tr('Обновить','Refresh'), () => { message(); refresh(); }));
        }
        function busy(value) {
            saving = value;
            view.inert = value;
            dialog.setAttribute('aria-busy',String(value));
            if (value) message();
        }
        function reset() {
            stop();
            scene?.destroy();
            scene = state = selectedId = mode = null;
            view.replaceChildren();
            message();
            busy(false);
        }
        function wait(text, retry = false) {
            reset();
            view.append(paragraph(text));
            if (retry) view.append(button(tr('Обновить','Refresh'), refresh, 'room-primary'));
        }
        function draw() {
            if (!scene || !state) return;
            let items = state.items;
            if (reduceMedia()) items = items.map(i => i.photo ? {...i,photo:null} : i);
            scene.update({items,selectedId,meHere,peerHere});
        }
        function presence(mine, other) {
            meHere = mine;
            peerHere = other;
            if (!active()) return;
            switchButton.textContent = mine ? tr('Скрыть меня','Hide me') : tr('Показать меня','Show me');
            switchButton.setAttribute('aria-pressed',String(mine));
            who.textContent = other ? tr('Рядом · @','Here · @') + peer :
                mine ? tr('Вас видно у окна','You’re by the window') : tr('Вас не видно','You’re invisible');
            who.classList.toggle('room-together',other);
            draw();
        }
        function page(name, withStage = false) {
            stop();
            mode = name;
            view.dataset.page = name;
            panel.replaceChildren();
            stage.hidden = !withStage;
            presenceLine.hidden = !withStage || !active();
            message();
            scroll.scrollTop = 0;
            if (withStage) draw();
        }
        function heading(text, back = home) {
            const h = make('h3','',text);
            h.tabIndex = -1;
            const line = make('div','room-section');
            line.append(button('‹',back,'room-back'),h);
            line.firstChild.setAttribute('aria-label',tr('Назад','Back'));
            panel.append(line);
            h.focus({preventScroll:true});
        }
        function consent() {
            page('consent',true);
            const outgoing = state.status === 'outgoing';
            const incoming = state.status === 'incoming';
            const name = '@' + peer;
            panel.append(make('h3','',incoming ? tr('Вас приглашают в ROOM','You’re invited to ROOM') :
                outgoing ? tr('Приглашение отправлено','Invitation sent') : tr('Комната для двоих','A room for two')));
            if (outgoing) {
                panel.append(paragraph(tr('Комната появится, когда ', 'The room will open when ') + name +
                    tr(' примет приглашение.', ' accepts.')));
                panel.append(button(tr('Отозвать приглашение','Cancel invitation'), () => send('revoke')));
            } else {
                panel.append(paragraph(tr('Только вы и ', 'Only you and ') + name +
                    tr(' сможете видеть и менять предметы. Каждый может удалить комнату для обоих. Присутствие скрыто, пока вы его не включите.',
                       ' can view and change items. Either of you can delete the room for both. Presence is off until you turn it on.')));
                if (incoming) {
                    panel.append(row(button(tr('Принять','Accept'), () => send('accept'),'room-primary'),
                        button(tr('Отклонить','Decline'), () => send('revoke'))));
                } else {
                    panel.append(button(tr('Отправить приглашение','Send invitation'), () => send('invite'),'room-primary'));
                }
            }
        }
        function home() {
            const fromPanel = mode && mode !== 'home';
            selectedId = null;
            page('home',true);
            const add = button(tr('＋ Добавить','＋ Add'), catalogue, 'room-primary');
            const list = button('', inventory);
            const desk = make('div','room-desk-heading');
            desk.append(make('p','room-kicker',tr('Личное пространство','Private space')), make('h3','',tr('Наша комната','Our room')));
            panel.append(desk,row(add,list), paragraph(''), button(tr('Выйти и удалить комнату','Leave and delete room'), () => confirm(true),'room-quiet'));
            syncHome();
            if (fromPanel) (add.disabled ? list : add).focus({preventScroll:true});
        }
        // Peer updates must not steal focus or reset the reader's scroll.
        function syncHome() {
            const [add,list] = panel.querySelector('.room-actions').children;
            const focused = document.activeElement;
            add.disabled = state.items.length >= 25;
            list.disabled = !state.items.length;
            list.textContent = tr('Все вещи','All items') + ' · ' + state.items.length;
            panel.querySelector('.room-copy').textContent = state.items.length ?
                tr('Нажмите на вещь или перетащите её. Проведите по фону, чтобы повернуть комнату.',
                   'Tap or drag an item. Swipe the background to rotate the room.') :
                tr('Начните с кресла или записки. Каждая вещь останется здесь для вас двоих.',
                   'Start with an armchair or note. Each item stays here for both of you.');
            if (focused === add && add.disabled) list.focus({preventScroll:true});
            if (focused === list && list.disabled) add.focus({preventScroll:true});
        }
        function inventory() {
            page('inventory');
            heading(tr('Все вещи','All items'));
            syncInventory();
        }
        function syncInventory() {
            const existing = new Map([...panel.querySelectorAll('.room-item')].map(b => [b.dataset.item,b]));
            const focused = document.activeElement;
            let previous = panel.firstElementChild;
            for (const item of [...state.items].reverse()) {
                let b = existing.get(item.id);
                if (!b) {
                    const id = item.id;
                    b = button('',() => inspect(id),'room-item');
                    const copy = make('span');
                    copy.append(make('strong'),make('small'));
                    b.append(icon(item.kind),copy);
                    b.dataset.item = id;
                }
                existing.delete(item.id);
                b.querySelector('strong').textContent = title(item.kind) + ' · ' + cell(item);
                b.querySelector('small').textContent = item.text || time(item);
                if (previous.nextElementSibling !== b) previous.after(b);
                previous = b;
            }
            for (const b of existing.values()) b.remove();
            if (focused?.dataset.item && !focused.isConnected) {
                (panel.querySelector('.room-item') || panel.querySelector('h3')).focus({preventScroll:true});
            }
            if (!state.items.length) home();
        }
        function catalogue() {
            page('catalogue');
            heading(tr('Добавить в комнату','Add to room'));
            const grid = make('div','room-grid');
            for (const kind of Object.keys(kinds)) {
                const b = button(title(kind), () => editor(kind));
                b.prepend(icon(kind));
                b.dataset.kind = kind;
                if (kind === 'photo' && state.items.filter(i => i.kind === kind).length >= 4) {
                    b.disabled = true;
                    b.append(' · 4/4');
                }
                grid.append(b);
            }
            panel.append(grid,paragraph(tr('До 25 вещей, включая 4 фото. Любой из вас может переставить или убрать вещь.',
                'Up to 25 items including 4 photos. Either person can move or remove an item.')));
        }
        function positionField(item) {
            const select = make('select');
            const cells = [];
            for (let y=0;y<5;y++) for (let x=0;x<5;x++) {
                if ((x === item?.x && y === item?.y) || !used(x,y)) cells.push({x,y});
            }
            // Start near the centre, then spread new objects across the floor.
            const score = p => state.items.length ?
                Math.min(...state.items.map(i => (p.x-i.x)**2 + (p.y-i.y)**2)) :
                -((p.x-2)**2 + (p.y-2)**2);
            const initial = item || [...cells].sort((a,b) => score(b)-score(a))[0];
            for (const p of cells) {
                const option = new Option(cell(p),String(p.y*5+p.x));
                option.selected = cell(p) === cell(initial);
                select.add(option);
            }
            select.setAttribute('aria-label',tr('Место на полу','Floor position'));
            return select;
        }
        function coords(select) {
            return {x:Number(select.value)%5,y:Math.floor(Number(select.value)/5)};
        }
        function editor(kind) {
            page('editor');
            heading(title(kind),catalogue);
            const form = make('form','room-form');
            const field = make('textarea');
            field.maxLength = 280;
            field.rows = 3;
            field.required = ['note','moment','record'].includes(kind);
            const caption = {
                note:tr('Текст записки','Note text'), moment:tr('Что хочется запомнить?','What do you want to remember?'),
                record:tr('Название мелодии','Melody title'), gift:tr('Пожелание','Message')
            }[kind] || tr('Подпись','Caption');
            const label = make('label','',caption + (field.required ? '' : tr(' · по желанию',' · optional')));
            label.append(field);
            if (kind === 'record') form.append(paragraph(tr('Из названия получится короткая мелодия. Послушать её можно, открыв пластинку.',
                'The title creates a short melody. Open the record to listen.')));
            if (kind === 'moment') form.append(paragraph(tr('Сохраним эту историю и дату на общем календаре в комнате.',
                'This story and its date will appear on a calendar page in the room.')));
            const submit = make('button','room-primary',tr('Поставить в комнату','Place in room'));
            submit.type = 'submit';
            let photo, ticket = 0;
            if (kind === 'photo') {
                const input = make('input');
                input.accept = 'image/jpeg,image/png,image/webp';
                input.type = 'file';
                const photoLabel = make('label','',tr('Фото до 8 МБ · JPG, PNG, WebP','Photo up to 8 MB · JPG, PNG, WebP'));
                photoLabel.append(input);
                const preview = make('div','room-preview');
                submit.disabled = true;
                input.onchange = async () => {
                    const version = ++ticket;
                    submit.disabled = true;
                    photo = null;
                    preview.replaceChildren();
                    message();
                    if (!input.files.length) return;
                    try {
                        const result = await prepare(input.files[0]);
                        if (ticket !== version || !input.isConnected) return;
                        photo = result;
                        preview.append(thumbnail(photo));
                        submit.disabled = false;
                    } catch {
                        if (ticket === version && input.isConnected) message(tr('Выберите другое изображение до 8 МБ и 32 Мп.',
                            'Choose another photo up to 8 MB and 32 MP.'));
                    }
                };
                form.append(photoLabel,preview,paragraph(tr('Отправим только уменьшенную копию без метаданных.', 'Only a small copy without metadata will be sent.')));
            }
            const pos = positionField();
            const posLabel = make('label','room-position',tr('Место на полу','Floor position'));
            posLabel.append(pos);
            const count = make('small','room-count','0 / 280');
            field.oninput = () => { count.textContent = field.value.length + ' / 280'; };
            form.append(label,count,posLabel,submit);
            form.onsubmit = async e => {
                e.preventDefault();
                if (saving || (kind === 'photo' && !photo)) return;
                if (field.required && !field.value.trim()) return field.focus();
                const p = coords(pos);
                if (!pos.value || used(p.x,p.y)) return message(tr('Место уже занято. Выберите другое.', 'That spot is taken. Choose another.'));
                if (await send('add',{kind,text:field.value.trim(),...p,photo})) {
                    if (active() && form.isConnected) home();
                }
            };
            panel.append(form);
        }
        // A short, repeatable music-box phrase. No remote audio, autoplay or microphone.
        function play(item, control) {
            if (audio) { stop(); control.textContent = tr('Послушать','Play'); return; }
            try {
                const ctx = audio = new AudioContext();
                const notes = [261.63,293.66,329.63,392,440,523.25,587.33,659.26];
                let key = 0;
                for (const ch of item.text) key = (key * 31 + ch.codePointAt(0)) >>> 0;
                for (let i=0;i<12;i++) {
                    const voice = ctx.createOscillator(), gain = ctx.createGain();
                    const start = ctx.currentTime + i * .29;
                    voice.frequency.value = notes[i === 11 ? 0 : (key >>> (i*2)) % notes.length];
                    gain.gain.setValueAtTime(0,start);
                    gain.gain.linearRampToValueAtTime(.09,start+.02);
                    gain.gain.exponentialRampToValueAtTime(.0001,start+.72);
                    voice.connect(gain).connect(ctx.destination);
                    voice.start(start);
                    voice.stop(start+.73);
                    if (i===11) voice.onended = () => {
                        if (audio === ctx) { stop(); control.textContent = tr('Послушать','Play'); }
                    };
                }
                control.textContent = tr('Остановить','Stop');
            } catch { stop(); message(tr('Звук недоступен.','Audio unavailable.')); }
        }
        function inspect(id) {
            selectedId = id;
            const item = selected();
            if (!item) return home();
            page('detail',true);
            heading(title(item.kind) + ' · ' + cell(item));
            if (item.photo) {
                if (!reduceMedia()) panel.append(thumbnail(item.photo));
                else {
                    const show = button(tr('Показать фото','Show photo'), () => show.replaceWith(thumbnail(item.photo)));
                    panel.append(show);
                }
            }
            if (item.text) panel.append(make('p','room-writing',item.text));
            panel.append(make('small','room-attribution','@' + item.author + '  ·  ' + time(item)));
            if (item.kind === 'record') {
                const b = button(tr('Послушать','Play'),() => play(item,b),'room-primary');
                panel.append(b);
            }
            const pos = positionField(item);
            const moveButton = button(tr('Переставить','Move'), () => {
                const p = coords(pos);
                move(item.id,p.x,p.y);
            });
            panel.append(row(pos,moveButton),button(tr('Убрать вещь','Remove item'), () => confirm(false), 'room-quiet'));
        }
        function move(id,x,y) {
            if (!active() || saving || !['detail','home'].includes(mode)) return;
            if (used(x,y)) return message(tr('Выберите свободное место.', 'Pick a free spot.'));
            send('move',{id,x,y});
        }
        function confirm(all) {
            page(all ? 'leave' : 'remove');
            heading(all ? tr('Удалить комнату?','Delete room?') : tr('Убрать вещь?','Remove item?'),back);
            panel.append(paragraph(all ? tr('Вы и @','You and @') + peer +
                tr(' потеряете доступ. Все вещи, фото и моменты будут удалены без восстановления. Переписка останется.',
                   ' will lose access. All items, photos and moments will be permanently deleted. Your messages will remain.') :
                tr('Эта вещь исчезнет у вас обоих. Отменить удаление нельзя.','This item will disappear for both of you. This cannot be undone.')));
            panel.append(row(button(tr('Отмена','Cancel'),back),button(tr('Удалить у обоих','Delete for both'),() => {
                if (all) send('revoke');
                else if (selected()) send('remove',{id:selectedId});
            },'room-danger')));
        }
        function back() {
            if (mode === 'editor') catalogue();
            else if (mode === 'remove' && selected()) inspect(selectedId);
            else if (active() && mode !== 'home') home();
            else close();
        }
        function render(next, here) {
            const changed = !state || state.status !== next.status || state.roomId !== next.roomId;
            if (changed) {
                reset();
                presenceLine = make('div','room-presence');
                who = make('div');
                who.setAttribute('role','status');
                switchButton = button('',toggle);
                presenceLine.append(who,switchButton);
                stage = make('div','room-stage');
                panel = make('div','room-panel');
                view.append(stage,presenceLine,panel);
                scene = window.MeshtRoomScene.mount(stage, {
                    select:id => { if (active() && !saving) inspect(id); },move
                });
                const tag = make('div','room-legend');
                tag.setAttribute('aria-hidden','true');
                tag.append(make('span','',tr('Макет · 01','Study · 01')),make('span','','5 × 5'));
                stage.append(tag);
            }
            const oldItem = selected();
            state = next;
            presence(here,next.peerHere);
            if (!active()) return consent();
            draw();
            if (changed) return home();
            if (mode === 'home') return syncHome();
            if (mode === 'inventory') return syncInventory();
            if (mode === 'detail' || mode === 'remove') {
                const item = selected();
                if (!item) return home();
                if (mode === 'detail') {
                    // Items are immutable except for location. Keep photo reveal, playback and text selection intact.
                    panel.querySelector('h3').textContent = title(item.kind) + ' · ' + cell(item);
                    const pos = panel.querySelector('select');
                    const previous = pos.value;
                    const available = positionField(item);
                    const preserve = oldItem && previous !== String(oldItem.y*5+oldItem.x)
                        && [...available.options].some(o => o.value === previous);
                    const value = preserve ? previous : available.value;
                    pos.replaceChildren(...available.options);
                    pos.value = value;
                }
            }
            // Keep a draft intact while the other person makes changes.
            if (mode === 'editor') {
                const previous = panel.querySelector('select');
                const current = positionField();
                if ([...current.options].some(o => o.value === previous.value)) current.value = previous.value;
                const offered = current.value;
                const changedSpot = previous.value !== offered;
                previous.replaceChildren(...current.options);
                previous.value = offered;
                if (!offered) message(tr('Все 25 мест заняты.', 'All 25 spots are taken.'));
                else if (changedSpot) message(tr('Место уже заняли. Предлагаем ', 'That spot is taken. Suggested spot · ') + previous.selectedOptions[0].text);
            }
        }
        const closeControl = byId('roomClose');
        closeControl.setAttribute('aria-label',tr('Закрыть комнату','Close room'));
        closeControl.onclick = close;
        byId('roomHeading').textContent = '@' + peer;
        dialog.onkeydown = e => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            back();
        };
        dialog.oncancel = e => { e.preventDefault(); back(); };
        dialog.onclick = e => {
            if (e.target !== dialog) return;
            const r = dialog.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        };
        wait(tr('Открываем комнату…','Opening the room…'));
        dialog.showModal();
        function keyboard() {
            const size = window.visualViewport?.height || innerHeight;
            dialog.classList.toggle('room-compact',size < 400);
            if (dialog.contains(document.activeElement) && document.activeElement.matches('textarea')) {
                document.activeElement.scrollIntoView({block:'nearest'});
            }
        }
        keyboard();
        window.visualViewport?.addEventListener('resize',keyboard);
        return {
            render, message, wait, busy, presence,
            close() {
                if (closed) return;
                closed = true;
                reset();
                window.visualViewport?.removeEventListener('resize',keyboard);
                dialog.close();
                dialog.onkeydown = dialog.oncancel = dialog.onclick = closeControl.onclick = null;
                byId('roomHeading').textContent = '';
                byId('roomOpen').focus({preventScroll:true});
            }
        };
    }
    window.MeshtRoomView = Object.freeze({create});
})();
