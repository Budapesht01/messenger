/* One foreground room per tab. Socket messages carry invalidations, never items or photos. */
(() => {
    'use strict';
    let link, peer, session, pendingInbox;
    let available = false;
    const invites = new Set();
    const entry = document.getElementById('roomOpen');
    const label = (ru, en) => document.documentElement.lang === 'en' ? en : ru;

    function badge(row, name) {
        const old = row.querySelector('.room-badge');
        if (!invites.has(name)) return old?.remove();
        if (old) return;
        const mark = document.createElement('span');
        mark.className = 'room-badge';
        mark.textContent = 'ROOM';
        mark.title = label('Приглашение в комнату', 'Room invitation');
        row.querySelector('.friend-name-row')?.append(mark);
    }
    function indicators() {
        entry.hidden = !available || !peer;
        const pending = invites.has(peer);
        entry.classList.toggle('has-invite', pending);
        entry.title = pending ? label('ROOM · Приглашение', 'ROOM · Invitation') :
            label('ROOM · Комната для двоих', 'ROOM · A room for two');
        entry.setAttribute('aria-label', entry.title);
        document.querySelectorAll('#friendsList [data-chat-key^="dm_"]').forEach(row =>
            badge(row, row.dataset.chatKey.slice(3)));
    }
    function setPeer(name) {
        if (peer !== name) session?.close();
        peer = name;
        indicators();
    }
    function reset() {
        session?.close();
        link = null;
        pendingInbox = null;
        available = false;
        invites.clear();
        setPeer(null);
    }
    function connected() {
        return link?.connected && link.auth.token === localStorage.getItem('token');
    }
    async function refreshInvites() {
        // Merge socket updates that arrive while the initial inbox read is pending.
        const delta = pendingInbox = new Map();
        try {
            const response = await apiFetch('/api/room', {cache:'no-store'});
            if (response?.status === 404 && connected() && pendingInbox === delta) {
                available = false;
                invites.clear();
                session?.close();
                indicators();
                return;
            }
            if (!response?.ok) return;
            const data = await response.json();
            if (!connected() || pendingInbox !== delta) return;
            available = true;
            invites.clear();
            data.invites.forEach(name => invites.add(name));
            for (const [name, invited] of delta) {
                if (invited) invites.add(name);
                else invites.delete(name);
            }
            indicators();
        } catch { /* The full state is fetched independently on entry. */ }
        finally { if (pendingInbox === delta) pendingInbox = null; }
    }
    function bind(socket) {
        reset();
        link = socket;
        socket.on('connect', () => {
            if (link !== socket) return;
            refreshInvites();
            session?.refresh();
        });
        socket.on('disconnect', () => {
            if (link === socket) session?.suspend();
        });
        socket.on('room_changed', change => {
            if (link !== socket) return;
            pendingInbox?.set(change.peer,change.status === 'incoming');
            if (change.status === 'incoming' || invites.has(change.peer)) {
                if (change.status === 'incoming') invites.add(change.peer);
                else invites.delete(change.peer);
                indicators();
            }
            if (change.peer === peer) session?.changed(change);
        });
        socket.on('room_presence', event => {
            if (link === socket) session?.presence(event);
        });
    }
    function open() {
        if (!available || !peer || session || !link || peer !== currentChat) return;
        const path = '/api/room/' + encodeURIComponent(peer);
        let state, reading, writing, dirty = false, here = false, presenceEpoch = 0;
        let peerEpoch = 0, closed = false, syncTimer, invalidation;
        const signal = controller => AbortSignal.any
            ? AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]) : controller.signal;
        const ui = window.MeshtRoomView.create(peer, {close, send, toggle, refresh});
        function withdraw() {
            presenceEpoch++;
            if (link?.connected && state?.roomId && here) {
                link.emit('room_presence', {roomId:state.roomId, here:false});
            }
            here = false;
        }
        function clear() {
            withdraw();
            clearTimeout(syncTimer);
            reading?.abort();
            writing?.abort();
            state = reading = writing = null;
            dirty = false;
        }
        function close() {
            if (closed) return;
            closed = true;
            clear();
            session = null;
            ui.close();
        }
        function suspend() {
            clear();
            ui.wait(label('Связь прервалась. Ждём подключения…', 'Connection lost. Reconnecting…'));
        }
        function apply(next, epoch) {
            if (state?.roomId !== next.roomId) withdraw();
            if (peerEpoch !== epoch && state?.roomId === next.roomId) next.peerHere = state.peerHere;
            if (invalidation?.roomId === next.roomId && invalidation.version <= next.version) {
                clearTimeout(syncTimer);
                dirty = false;
                invalidation = null;
            }
            const same = state?.roomId === next.roomId && state.version === next.version;
            state = next;
            if (same) ui.presence(here,next.peerHere);
            else ui.render(next, here);
        }
        function problem(response) {
            const code = response?.status;
            if (code === 401 || code === 403 || code === 404) {
                clear();
                ui.wait(label('Комната доступна только двум друзьям.', 'Only two friends can access this room.'));
                return;
            }
            const message = code === 429 ? label('Слишком много действий. Повторите через минуту.', 'Too many changes. Try again in a minute.') :
                code === 409 ? label('Комната изменилась. Проверьте расположение и повторите.', 'The room changed. Check the layout and retry.') :
                code === 400 || code === 413 ? label('Проверьте текст, фото и свободное место.', 'Check the text, photo and available space.') :
                label('Не удалось сверить изменения. Обновите комнату.', 'Could not verify changes. Refresh the room.');
            if (code === 409) dirty = true;
            if (!state || !response || code >= 500) {
                clear();
                ui.wait(message, true);
            } else ui.message(message, code === 429);
        }
        async function refresh() {
            if (closed) return;
            if (!connected()) return suspend();
            if (writing || reading) { dirty = true; return; }
            clearTimeout(syncTimer);
            dirty = false;
            const controller = reading = new AbortController();
            const epoch = peerEpoch;
            try {
                const res = await apiFetch(path, {cache:'no-store',signal:signal(controller)});
                const next = res?.ok && await res.json();
                if (controller.signal.aborted) return;
                if (next) apply(next, epoch);
                else problem(res);
            } catch {
                if (!controller.signal.aborted) problem();
            } finally {
                if (reading === controller) reading = null;
                if (dirty && !writing) schedule();
            }
        }
        function schedule() {
            dirty = true;
            clearTimeout(syncTimer);
            syncTimer = setTimeout(refresh, 90);
        }
        async function send(action, fields = {}) {
            if (!state || writing || closed) return false;
            if (!connected()) { suspend(); return false; }
            const body = {action, ...fields};
            if (state.roomId) Object.assign(body, {roomId:state.roomId,version:state.version});
            // Never let an earlier GET overwrite a successful write.
            if (reading) { reading.abort(); reading = null; dirty = true; }
            const controller = writing = new AbortController();
            const epoch = peerEpoch;
            ui.busy(true);
            try {
                const res = await apiFetch(path, {method:'POST', body:JSON.stringify(body), signal:signal(controller)});
                const next = res?.ok && await res.json();
                if (controller.signal.aborted) return false;
                if (!next) { problem(res); return false; }
                if (action === 'revoke') changed({status:'none'});
                else apply(next, epoch);
                return true;
            } catch {
                if (!controller.signal.aborted) problem();
                return false;
            } finally {
                if (writing === controller) writing = null;
                if (!closed) ui.busy(false);
                if (dirty) schedule();
            }
        }
        function changed(change) {
            invalidation = change;
            if (change.status === 'none') {
                // Invalidate immediately on withdrawal, including in-flight private reads.
                if (writing && !state?.roomId) return schedule();
                const pending = state?.status === 'incoming' || state?.status === 'outgoing';
                clear();
                ui.wait(pending ? label('Приглашение закрыто.', 'Invitation closed.') :
                    label('Доступ закрыт. Вещи и фотографии удалены.', 'Access closed. Items and photos were removed.'), true);
            } else if (!state || change.roomId !== state.roomId || change.version > state.version) {
                schedule();
            }
        }
        function presence(event) {
            if (state?.status !== 'active' || event.roomId !== state.roomId) return;
            peerEpoch++;
            state.peerHere = event.here;
            ui.presence(here, event.here);
        }
        function toggle() {
            if (!connected() || state?.status !== 'active' || document.hidden) return;
            const epoch = ++presenceEpoch;
            const next = !here;
            here = next;
            ui.presence(here, state.peerHere);
            link.timeout(5000).emit('room_presence', {roomId:state.roomId, here:next}, (err, ack) => {
                if (epoch !== presenceEpoch || (!err && ack?.ok)) return;
                // Always fail closed, including a lost acknowledgement.
                link?.emit('room_presence', {roomId:state.roomId, here:false});
                here = false;
                ui.presence(false, state.peerHere);
                ui.message(label('Не удалось подтвердить присутствие.', 'Could not confirm presence.'));
                refresh();
            });
        }
        function hide() {
            withdraw();
            if (state?.status === 'active') ui.presence(false, state.peerHere);
        }
        session = {close, refresh, changed, presence, suspend, hide};
        refresh();
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) session?.hide();
        else if (connected()) session?.refresh();
    });
    window.addEventListener('pagehide', () => session?.close());
    window.addEventListener('storage', e => {
        if (e.key === 'token' && !connected()) reset();
    });
    entry.addEventListener('click', open);
    window.MeshtRoom = Object.freeze({setPeer, bind, reset, badge});
})();
