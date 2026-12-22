let socket;
const mutedGroups = new Set(JSON.parse(localStorage.getItem('mutedGroups') || '[]'));
const mutedChannels = new Set(JSON.parse(localStorage.getItem('mutedChannels') || '[]'));

// Global cache for up-to-date user avatars (populated when profiles are loaded)
window._userAvatarCache = {};

function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
}

let currentUser = null;
let currentChat = null;
let currentGroupId = null;
let typingTimeout;
let replyingTo = null;
let unreadCounts = {};

const authDiv = document.getElementById('auth');
const chatDiv = document.getElementById('chat');
const sidebar = document.getElementById('sidebar');

// The single SVG symbol is reused on the sign-in screen, in settings and in empty chats.
// Each curve is a section of the same twisted ribbon. No per-frame work.
const lines = document.getElementById('signalLines');
for (let i = 0; i <= 56; i++) {
    const t = i / 56;
    const curve = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    curve.setAttribute('d', `M-8 ${206 - 80*t}
        C${135 - 30*t} ${210 + 192*t} ${116 + 142*t} ${-131 + 195*t} ${285 + 95*t} ${122 + 105*t}
        S${578 - 44*t} ${-16 - 141*t} 708 ${143 + 72*t}`);
    lines.append(curve);
}

function concealPasswords() {
    authDiv.querySelectorAll('.reveal').forEach(button => {
        button.previousElementSibling.type = 'password';
        button.setAttribute('aria-pressed', 'false');
    });
}

authDiv.querySelectorAll('.reveal').forEach(button => {
    button.addEventListener('click', () => {
        const input = button.previousElementSibling;
        input.type = input.type === 'password' ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(input.type === 'text'));
    });
});

// ========== Auth ==========
function showError(msg) {
    const el = document.getElementById('authError');
    el.innerText = msg;
}

// === Навигация по формам ===
function showLoginForm() {
    document.getElementById('authProgress').textContent = '01 / 01';
    concealPasswords();
    document.getElementById('loginForm').style.display = '';
    document.getElementById('regStep1').style.display = 'none';
    document.getElementById('regStep2').style.display = 'none';
    document.getElementById('forgotStep1').style.display = 'none';
    document.getElementById('forgotStep2').style.display = 'none';
    document.getElementById('authTitle').innerText = 'Вход в Mesht';
    showError('');
}
function showRegStep1() {
    document.getElementById('authProgress').textContent = '01 / 02';
    concealPasswords();
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('regStep1').style.display = '';
    document.getElementById('regStep2').style.display = 'none';
    document.getElementById('authTitle').innerText = 'Регистрация';
    document.getElementById('regEmail').focus();
    showError('');
}
function showForgotStep1() {
    document.getElementById('authProgress').textContent = '01 / 02';
    concealPasswords();
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('forgotStep1').style.display = '';
    document.getElementById('forgotStep2').style.display = 'none';
    document.getElementById('authTitle').innerText = 'Сброс пароля';
    document.getElementById('forgotEmail').focus();
    showError('');
}

// === Регистрация ===
async function sendRegCode() {
    const email = document.getElementById('regEmail').value.trim();
    if (!email) return showError('Введите email');
    const res = await fetch('/api/register/send-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    const data = await res.json();
    if (res.ok) {
        document.getElementById('regStep1').style.display = 'none';
        document.getElementById('regStep2').style.display = '';
        document.getElementById('authProgress').textContent = '02 / 02';
        document.getElementById('regCode').focus();
        showError('');
    } else showError(data.error);
}
async function verifyAndRegister() {
    const email = document.getElementById('regEmail').value.trim();
    const code = document.getElementById('regCode').value.trim();
    const username = document.getElementById('regUsername').value.trim();
    const password = document.getElementById('regPassword').value;
    if (!code) return showError('Введите код');
    if (!username || username.length < 3) return showError('Ник минимум 3 символа');
    if (!password || password.length < 8) return showError('Пароль минимум 8 символов');
    const res = await fetch('/api/register/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code, username, password }) });
    const data = await res.json();
    if (res.ok) loginSuccess(data.token, data.user);
    else showError(data.error === 'Username taken' ? 'Ник занят' : data.error === 'Invalid code' ? 'Неверный код' : data.error === 'Code expired' ? 'Код истёк, запросите новый' : data.error);
}

// === Вход ===
async function login() {
    showError('');
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email) return showError('Введите email');
    if (!password || password.length < 8) return showError('Пароль минимум 8 символов');
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    if (res.ok) loginSuccess(data.token, data.user);
    else showError('Неверный email или пароль');
}

// === Сброс пароля ===
async function sendResetCode() {
    const email = document.getElementById('forgotEmail').value.trim();
    if (!email) return showError('Введите email');
    const res = await fetch('/api/password/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    const data = await res.json();
    if (res.ok) {
        document.getElementById('forgotStep1').style.display = 'none';
        document.getElementById('forgotStep2').style.display = '';
        document.getElementById('authProgress').textContent = '02 / 02';
        document.getElementById('resetCode').focus();
        showError('');
    } else showError(data.error === 'Email not found' ? 'Email не найден' : data.error);
}

async function resetPassword() {
    const email = document.getElementById('forgotEmail').value.trim();
    const code = document.getElementById('resetCode').value.trim();
    const newPassword = document.getElementById('resetNewPassword').value;
    if (!code) return showError('Введите код');
    if (!newPassword || newPassword.length < 8) return showError('Пароль минимум 8 символов');
    const res = await fetch('/api/password/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code, newPassword }) });
    const data = await res.json();
    if (res.ok) {
        document.getElementById('resetCode').value = '';
        document.getElementById('resetNewPassword').value = '';
        document.getElementById('loginEmail').value = email;
        document.getElementById('loginPassword').value = '';
        showLoginForm(); showError('Пароль изменён, войдите заново');
    }
    else showError(data.error === 'Invalid code' ? 'Неверный код' : data.error === 'Code expired' ? 'Код истёк' : data.error);
}

// === Смена пароля из настроек ===
function showChangePasswordModal() {
    document.getElementById('changePwdForm').reset();
    document.getElementById('changePwdError').textContent = '';
    document.getElementById('changePasswordModal').classList.add('open');
    document.getElementById('changePwdCurrent').focus();
}
function closeChangePasswordModal() {
    document.getElementById('changePasswordModal').classList.remove('open');
    document.getElementById('changePwdForm').reset();
}
function recoverFromSettings() {
    logout();
    showForgotStep1();
    document.getElementById('forgotEmail').focus();
}
async function changeWithCurrent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const error = document.getElementById('changePwdError');
    const oldPassword = document.getElementById('changePwdCurrent').value;
    const newPassword = document.getElementById('changePwdNew').value;
    error.textContent = '';
    button.disabled = true;
    try {
        const response = await fetch('/api/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
            body: JSON.stringify({ oldPassword, newPassword })
        });
        if (!response.ok) {
            const body = await response.json();
            error.textContent = body.error || 'Не удалось изменить пароль';
            return;
        }
        logout();
        showError('Пароль изменён. Войдите с новым паролем.');
    } catch { error.textContent = 'Нет связи с сервером. Попробуйте ещё раз.'; }
    finally { button.disabled = false; }
}

function loginSuccess(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    currentUser = user;
    concealPasswords();
    authDiv.style.display = 'none';
    chatDiv.style.display = 'flex';
    initSocket(token);
    loadFriends();
    loadFriendRequests();
    loadGroups();
    loadProfile();
    loadUnread();
    document.querySelector('.chat-title').innerText = 'Выберите чат';
    document.getElementById('messageInput').placeholder = 'Выберите чат...';
    document.getElementById('messages').innerHTML = '';
    currentChat = null;
    currentGroupId = null;
    currentChannelId = null;
    if (window.innerWidth <= 768) {
        document.getElementById('sidebar').classList.add('open');
        document.getElementById('noChatSelected').style.display = 'none';
    }
}

function logout(options = {}) {
    window.MeshtRoom?.reset();
    document.getElementById('accountPass')?.close();
    document.getElementById('portraitStudio')?.close();
    document.getElementById('avatarCropperOverlay')?.close();
    resetDmNotices();
    if (!options.keepUpdatedSession) { localStorage.removeItem('token'); localStorage.removeItem('user'); }
    if (socket) socket.disconnect();
    authDiv.style.display = 'flex'; chatDiv.style.display = 'none';
    currentUser = null; currentChat = null; currentGroupId = null; currentChannelId = null;
    closeChat();
    document.getElementById('sidebarSearch').value = '';
    clearPostImage();
    document.getElementById('channelViewPanel').style.display = 'none';
    document.getElementById('onboardingOverlay').style.display = 'none';
    closeChangePasswordModal();
    closeSettingsPanel();
    closeBurgerMenu();
    document.querySelectorAll('#auth input[type=password], #auth input[autocomplete="one-time-code"]').forEach(el => { el.value = ''; });
    showLoginForm();
}

// ========== Socket ==========
function initSocket(token) {
    socket = io({ auth: { token } });
    window.MeshtRoom?.bind(socket);
    socket.on('connect', () => console.log('connected'));
    socket.on('session_revoked', data => {
        // A sibling tab may already have stored a replacement token. Do not clear it.
        const liveToken = socket.auth?.token;
        logout({keepUpdatedSession: !!(liveToken && localStorage.getItem('token') !== liveToken)});
        showError(data?.reason === 'other_sessions'?'Сеанс завершён. Войдите снова.':'Пароль изменён. Войдите с новым паролем.');
    });
    socket.on('connect_error', err => {
        if (['Invalid token', 'Token revoked', 'User not found'].includes(err.message)) {
            logout(); showError('Сеанс завершён. Войдите снова.');
        }
    });
    socket.on('history', () => {});
    registerGroupUpdatedHandler();

    socket.on('private_message', (msg) => {
        if (!currentUser || !msg || (msg.from !== currentUser.username && msg.to !== currentUser.username)) return;
        // A replay of the same socket envelope must not add another sound, badge or card.
        if (msg._id) {
            if (seenDmEvents.has(msg._id)) return;
            seenDmEvents.add(msg._id);
            if (seenDmEvents.size > 256) seenDmEvents.delete(seenDmEvents.values().next().value);
        }
        const isOwn = msg.from === currentUser?.username;
        const chatPartner = isOwn ? msg.to : msg.from;
        if (currentChat === chatPartner) {
            // Не добавлять дубликат если сообщение уже есть в DOM
            if (msg._id && document.querySelector(`.message[data-id="${msg._id}"]`)) return;
            addMessageToChat(msg);
            if (isOwn) updateFriendPreview(chatPartner, msg);
            if (!isOwn && !document.hidden) markRead(msg.from);
        } else if (!isOwn) {
            unreadCounts[msg.from] = (unreadCounts[msg.from] || 0) + 1;
            updateUnreadBadge(msg.from);
            offerDmNotice(msg);
            playNotifSound();
            showSystemNoticeIfEnabled(t('Новое личное сообщение'));
        }
        notify();
        updateFriendPreview(chatPartner, msg);
    });

    socket.on('group_message', (msg) => {
        if (currentGroupId && currentGroupId === String(msg.groupId)) {
            addMessageToChat(msg);
            // Mark as read immediately since we're viewing this group
            socket.emit('mark_group_read', { groupId: msg.groupId });
        } else {
            // Add unread badge to group item
            const groupEl = document.querySelector(`[data-chat-key="group_${msg.groupId}"]`);
            if (groupEl) {
                let badge = groupEl.querySelector('.unread-badge');
                if (!badge) { badge = document.createElement('span'); badge.className = 'unread-badge'; groupEl.appendChild(badge); }
                badge.innerText = (parseInt(badge.innerText) || 0) + 1;
            }
            if(!mutedGroups.has(String(msg.groupId)))showNotification('Новое сообщение в группе');
        }
        notify();
    });

    socket.on('message_edited', (data) => {
        reviseDmNotice(data.messageId, data.newText);
        const el = document.querySelector(`.message[data-id="${data.messageId}"]`);
        if (!el) return;
        if(el.meshtItem)el.meshtItem.text=data.newText;
        const t = el.querySelector('.message-text');
        if (t) t.innerHTML = formatText(data.newText);
        if (!el.querySelector('.edited-badge')) {
            const span = document.createElement('span');
            span.className = 'edited-badge';
            span.innerText = 'ред.';
            el.querySelector('.msg-meta')?.appendChild(span);
        }
    });

    socket.on('message_deleted', (data) => {
        reviseDmNotice(data.messageId, null);
        const el = document.querySelector(`.message[data-id="${data.messageId}"]`);
        if (!el) return;
        if (data.hardDelete) {
            const prev=el.previousElementSibling, next=el.nextElementSibling;
            el.remove();
            if(prev?.classList.contains('date-separator') && (!next||next.classList.contains('date-separator')))prev.remove();
            if(!deletingSelection && selectedMessages.delete(data.messageId)){
                if(selectedMessages.size)showSelectBar();else cancelSelect();
            }
        } else {
            const t = el.querySelector('.message-text');
            if (t) t.innerHTML = '<em class="deleted-text">Сообщение удалено</em>';
            const img = el.querySelector('.msg-image');
            if (img) img.remove();
            el.querySelector('.message-actions')?.remove();
            el.querySelector('.reaction-bar')?.remove();
        }
    });

    socket.on('reaction_updated', (data) => {
        const el = document.querySelector(`.message[data-id="${data.messageId}"]`);
        if (!el) return;
        let bar = el.querySelector('.reaction-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'reaction-bar';
            el.querySelector('.message-bubble').appendChild(bar);
        }
        renderReactionBar(bar, data.reactions, data.messageId);
    });

    socket.on('messages_read', (data) => {
        const reader = data.by;
        if (currentChat === reader || data.chatWith === currentUser?.username) {
            document.querySelectorAll('.message.own .read-status').forEach(el => {
                el.innerHTML = '✓✓'; el.classList.add('read');
            });
        }
        // Update check in friend preview in real time
        const item = document.querySelector(`.user-item[data-chat-key="dm_${reader}"]`);
        if (item) {
            const check = item.querySelector('.last-msg-time-wrap span:first-child');
            if (check) { check.innerHTML = '✓✓'; check.style.color = 'var(--accent)'; }
        }
        // If reader read OUR messages - clear their unread badge (they sent us something before)
        if (reader && unreadCounts[reader]) {
            unreadCounts[reader] = 0;
            updateUnreadBadge(reader);
        }
    });

    socket.on('private_message_sent', (data) => {
        // Сервер подтвердил — сообщение доставлено, галочка одна
        const el = document.querySelector(`.message[data-id="${data._id}"] .read-status`);
        if (el) { el.innerHTML = '✓'; }
        updateFriendPreview(data.to || currentChat, data);
    });

    socket.on('friend_status', (data) => {
        updateFriendStatus(data.username, data.online);
        // Update subtitle if this is the open chat
        if (currentChat === data.username) {
            const sub = document.getElementById('chatSubtitle');
            if (sub) updateSubtitleFromFriend(sub, { online: data.online, lastSeen: data.lastSeen });
        }
    });
    socket.on('friend_request', (data) => { showNotification(`👤 Запрос от ${data.from}`); loadFriendRequests(); });
    socket.on('friend_accepted', (data) => { showNotification(`✅ ${data.by} принял запрос`); loadFriends(); });

    socket.on('typing', (data) => {
        const isCurrent = data.groupId
            ? currentGroupId && String(currentGroupId) === String(data.groupId)
            : currentChat === data.from;
        if (!isCurrent) return;
        const ind = document.getElementById('typingIndicator');
        const nickname = window._friendsCache?.find(friend => friend.username === data.from)?.displayName || data.from;
        ind.innerHTML = '<span class="typing-dots"><span></span><span></span><span></span></span>';
        ind.append(nickname + ' печатает');
        ind.classList.add('active');
        clearTimeout(typingTimeout);
        typingTimeout = setTimeout(() => { ind.innerHTML = ''; ind.classList.remove('active'); }, 2000);
    });

    socket.on('group_added', (data) => { showNotification(`👥 Добавлен в «${data.group.name}»`); loadGroups(); socket.emit('join_group_room', data.group._id); });

    socket.on('new_channel_post', (data) => {
        if (currentChannelId && String(data.channelId) === String(currentChannelId)) {
            appendChannelPost(data.post);
        }
        // Badge + notification if not in this channel
        if (!currentChannelId || String(data.channelId) !== String(currentChannelId)) {
            if(!isChannelMuted(data.channelId))showNotification('Новая публикация в канале');
            const chEl = document.querySelector(`.channel-item[data-id="${data.channelId}"]`);
            if (chEl) {
                let badge = chEl.querySelector('.unread-badge');
                if (!badge) { badge = document.createElement('span'); badge.className = 'unread-badge'; chEl.appendChild(badge); }
                badge.innerText = (parseInt(badge.innerText) || 0) + 1;
            }
        }
    });
socket.on('post_reaction_updated', (data) => {
        const postEl = document.querySelector(`.channel-post[data-id="${data.postId}"]`);
        if (!postEl) return;
        const footer = postEl.querySelector('.post-bubble-footer');
        if (!footer) return;
        let reactDiv = footer.querySelector('.post-reactions');
        const newReactions = (data.reactions || []).filter(r => r.users.length > 0);
        if (!reactDiv) { reactDiv = document.createElement('div'); reactDiv.className = 'post-reactions'; footer.prepend(reactDiv); }
        if (newReactions.length === 0) { reactDiv.remove(); return; }
        reactDiv.innerHTML = newReactions.map(r => {
            const mine = currentUser && r.users.includes(currentUser.username);
            return `<button class="post-reaction-pill ${mine ? 'mine' : ''}" onclick="toggleReaction('${data.postId}', '${r.emoji}', this)">${r.emoji} <span>${r.users.length}</span></button>`;
        }).join('');
    });
    
    socket.on('group_deleted', (data) => {
        if (currentGroupId === String(data.groupId)) {
            currentGroupId = null;
            document.querySelector('.chat-title').innerText = 'Выберите чат';
            document.getElementById('messages').innerHTML = '';
            if (window.innerWidth <= 768) { sidebar.classList.add('open'); document.getElementById('noChatSelected').style.display = 'none'; }
            else document.getElementById('noChatSelected').style.display = 'flex';
        }
        loadGroups();
    });
    socket.on('group_messages_read', (data) => {
        if (currentGroupId && currentGroupId === String(data.groupId)) {
            document.querySelectorAll('.message.own .read-status').forEach(el => {
                el.innerHTML = '✓✓'; el.classList.add('read');
            });
        }
    });
    socket.on('group_member_joined', () => loadGroups());
    socket.on('group_member_left', () => loadGroups());

    // ===== WebRTC сигнализация =====
    socket.on('incoming_call', async (data) => {
        if (peerConnection) { socket.emit('call_reject', { to: data.from }); return; }
        callWith = data.from;
        peerConnection = new RTCPeerConnection(await loadIceConfig());
        peerConnection.onicecandidate = (e) => {
            if (e.candidate) socket.emit('call_ice', { to: callWith, candidate: e.candidate });
        };
        peerConnection.ontrack = (e) => {
            document.getElementById('remoteAudio').srcObject = e.streams[0];
            document.getElementById('callStatus').innerText = 'Звонок';
        };
        peerConnection.onconnectionstatechange = () => {
            if (peerConnection?.connectionState === 'connected')
                document.getElementById('callStatus').innerText = 'Звонок';
        };
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
        showCallOverlay(data.from, data.avatar, 'Входящий звонок', true);
    });

    socket.on('call_answered', async (data) => {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        await flushIceCandidates();
    });

    socket.on('call_ice', async (data) => {
        if (!peerConnection || !peerConnection.remoteDescription) {
            iceCandidateQueue.push(data.candidate);
        } else {
            try { await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch(e) {}
        }
    });

    socket.on('call_rejected', () => {
        document.getElementById('callStatus').innerText = 'Недоступен';
        setTimeout(cleanupCall, 2000);
    });

    socket.on('call_ended', () => {
        document.getElementById('callStatus').innerText = 'Звонок завершён';
        setTimeout(cleanupCall, 1500);
    });
}

// ========== Сообщения ==========
function sendMessage() {
    const input = document.getElementById('messageInput');
    const text = input.value.trim();
    if (!text) return;
    if (!socket?.connected) return showToast('Нет соединения. Черновик остался в поле.', true);
    const replyData = replyingTo ? { messageId: replyingTo.id, from: replyingTo.from, text: replyingTo.text } : null;
    if (currentGroupId) {
        socket.emit('send_group_message', { groupId: currentGroupId, text, replyTo: replyData });
    } else if (currentChat) {
        socket.emit('send_message', { to: currentChat, text, replyTo: replyData });
    }
    input.value = '';
    clearReply();
}

let photoUploading=false;
async function sendImage(file) {
    if(photoUploading)return showToast('Дождитесь окончания загрузки фотографии.',true);
    if(file.size>10*1024*1024)return showToast('Фото должно быть меньше 10 МиБ.',true);
    const account=currentUser?.username, groupId=currentGroupId, to=currentChat;
    if(!account || (!groupId && !to) || !socket?.connected)return showToast('Откройте чат и проверьте соединение.',true);
    const replyData=replyingTo?{messageId:replyingTo.id,from:replyingTo.from,text:replyingTo.text}:null;
    const formData=new FormData();formData.append('image',file);
    photoUploading=true;showToast('Загружаем фото…');
    try{
        const res=await fetch('/api/upload',{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('token')},body:formData});
        const data=await res.json();
        if(!res.ok)throw Error(data.error||'Не удалось загрузить фото.');
        if(account!==currentUser?.username)return;
        if(!socket?.connected)throw Error('Соединение прервано. Фото не отправлено.');
        if(groupId)socket.emit('send_group_message',{groupId,text:'',imageUrl:data.imageUrl,replyTo:replyData});
        else socket.emit('send_message',{to,text:'',imageUrl:data.imageUrl,replyTo:replyData});
        if(groupId===currentGroupId&&to===currentChat)clearReply();
        else showToast('Фото отправлено в чат, из которого началась загрузка.');
    }catch(error){showToast(error.message==='Failed to fetch'?'Нет соединения. Фото не отправлено.':error.message,true);}
    finally{photoUploading=false;}
}

function setReply(id, from, text) {
    replyingTo = { id, from, text };
    const bar = document.getElementById('replyBar');
    document.getElementById('replyFrom').innerText = from;
    document.getElementById('replyText').innerText = text?.slice(0, 60) || '📷 Фото';
    bar.style.display = 'flex';
    document.getElementById('messageInput').focus();
}

function clearReply() {
    replyingTo = null;
    document.getElementById('replyBar').style.display = 'none';
}
// Native buttons handle activation themselves. Keep interactive rows usable with a keyboard.
function interactiveRow(el) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
}
document.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    if (e.target.matches('[role="button"]') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.target.click();
        return;
    }
    if (e.key !== 'Escape' || document.getElementById('meshtRoom')?.open) return;
    if (document.getElementById('callOverlay').style.display === 'flex') return;
    if (document.getElementById('onboardingOverlay').style.display === 'flex') return onboardingSkip();
    if (document.getElementById('msgContextMenu')) return closeMsgMenu();
    if (document.querySelector('#chatDropdown.open')) return closeChatMenu();
    if (document.querySelector('#groupDropdown.open')) return closeGroupMenu();
    if (document.querySelector('#channelDropdown.open')) return closeChannelMenu();
    if (document.querySelector('#changePasswordModal.open')) {
        closeChangePasswordModal();
        return document.querySelector('#settingsPanel [onclick="showChangePasswordModal()"]').focus();
    }
    if (document.querySelector('.modal-overlay.open')) return;
    if (document.querySelector('#settingsPanel.open')) return closeSettingsPanel();
    if (document.getElementById('burgerDropdown').style.display === 'block') {
        closeBurgerMenu();
        return document.getElementById('burgerBtn').focus();
    }
    if (document.querySelector('.emoji-picker-panel.open')) {
        document.querySelector('.emoji-picker-panel.open').classList.remove('open');
        return;
    }
    if (editingMsgId || replyingTo) return;
    if (currentChannelId) closeChannelProfile();
    if (currentChat || currentGroupId || currentChannelId) closeChat();
});

document.addEventListener('visibilitychange', () => {
    if (!document.hidden && currentChat) markRead(currentChat);
});
window.addEventListener('focus', () => {
    if (currentChat) markRead(currentChat);
});
async function markRead(fromUser) {
    const token = localStorage.getItem('token');
    await fetch('/api/messages/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ with: fromUser })
    });
    unreadCounts[fromUser] = 0;
    updateUnreadBadge(fromUser);
    // Сообщаем собеседнику что сообщения прочитаны — через сокет
    if (socket) socket.emit('mark_read', { chatWith: fromUser });
}

async function apiFetch(url, options = {}) {
    const token = localStorage.getItem('token');
    const res = await fetch(url, {
        ...options,
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    if (res.status === 401 || res.status === 403) {
        const data = await res.clone().json().catch(() => ({}));
        if (data.error?.includes('revoked') || data.error?.includes('expired')) {
            logout();
            return null;
        }
    }
    return res;
}

async function loadUnread() {
    const token = localStorage.getItem('token');
    // DM unread
    const res = await fetch('/api/unread', { headers: { 'Authorization': `Bearer ${token}` } });
    if (res.ok) {
        unreadCounts = await res.json();
        Object.entries(unreadCounts).forEach(([user, count]) => updateUnreadBadge(user));
    }
    // Group unread
    const gRes = await fetch('/api/unread/groups', { headers: { 'Authorization': `Bearer ${token}` } });
    if (gRes.ok) {
        const groupCounts = await gRes.json();
        Object.entries(groupCounts).forEach(([groupId, count]) => {
            const el = document.querySelector(`[data-chat-key="group_${groupId}"]`);
            if (!el) return;
            let badge = el.querySelector('.unread-badge');
            if (count > 0) {
                if (!badge) { badge = document.createElement('span'); badge.className = 'unread-badge'; el.appendChild(badge); }
                badge.innerText = count > 99 ? '99+' : count;
            } else if (badge) badge.remove();
        });
    }
}

function updateUnreadBadge(username) {
    const item = document.querySelector(`[data-chat-key="dm_${username}"]`);
    if (!item) return;
    let badge = item.querySelector('.unread-badge');
    const count = unreadCounts[username] || 0;
    if (count > 0) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'unread-badge'; item.appendChild(badge); }
        badge.innerText = count > 99 ? '99+' : count;
    } else {
        badge?.remove();
    }
}

// ========== Рендер сообщения ==========
function formatText(str) {
    if (!str) return '';
    const myUsername = currentUser?.username || '';
    return escapeHtml(str)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/`(.+?)`/g, '<code>$1</code>')
        .replace(/@([\w а-яёА-ЯЁ]+)/g, (match, name) => {
            const isSelf = name.trim().toLowerCase() === myUsername.toLowerCase();
            return isSelf
                ? `<span class="mention mention-self">@${name}</span>`
                : `<span class="mention">@${name}</span>`;
        });
}

function renderReactionBar(bar, reactions, messageId) {
    bar.innerHTML = '';
    if (!reactions || reactions.length === 0) return;
    reactions.forEach(r => {
        if (r.users.length === 0) return;
        const btn = document.createElement('button');
        btn.className = 'reaction-btn' + (r.users.includes(currentUser.username) ? ' reacted' : '');
        btn.innerHTML = `${r.emoji} <span>${r.users.length}</span>`;
        btn.title = r.users.join(', ');
        btn.onclick = () => addReaction(messageId, r.emoji);
        bar.appendChild(btn);
    });
}

function addMessageToChat(msg, { target=null, historical=false }={}) {
    const container=target||document.getElementById('messages');
    if(!historical)container.querySelector('.mesht-no-history')?.remove();
    if(!historical && currentTimeline?.loadingFirst)currentTimeline.live.set(String(msg._id),msg);
    if(!historical && container.querySelector(`.message[data-id="${msg._id}"]`))return;
    const follow=!historical && (nearTimelineBottom(container)||msg.from===currentUser?.username);
    const isOwn = msg.from === currentUser.username;
    const div = document.createElement('div');
    div.className = `message ${isOwn ? 'own' : 'other'}`;
    div.setAttribute('data-id', msg._id);
    div.meshtItem=msg;
    const when=new Date(msg.createdAt||msg.timestamp||Date.now());
    div.dataset.day=when.toDateString();
    const _isReadByOther = msg.readBy && currentChat && msg.readBy.includes(currentChat);
    div.setAttribute('data-read', _isReadByOther ? 'true' : 'false');
    const color = msg.color || '#6ab0f3';
    const time = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Forwarded block
    let forwardedHtml = '';
    if (msg.forwardedFrom) {
        forwardedHtml = `<div class="forwarded-header">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polyline points="15,10 20,15 15,20"/><path d="M4 4v7a4 4 0 004 4h12"/></svg>
            <span>Переслано от <b>${escapeHtml(msg.forwardedFrom)}</b></span>
        </div>`;
    }

    // Reply block
    let replyHtml = '';
    if (msg.replyTo && msg.replyTo.messageId) {
        replyHtml = `<div class="reply-preview" onclick="scrollToMessage('${msg.replyTo.messageId}')">
            <span class="reply-author">${escapeHtml(msg.replyTo.from)}</span>
            <span class="reply-content">${escapeHtml((msg.replyTo.text || '📷 Фото').slice(0, 50))}</span>
        </div>`;
    }

    // Image
    let imageHtml = '';
    if (msg.audioUrl) {
        const aid = 'va_' + Math.random().toString(36).substr(2,8);
        imageHtml = `
        <div class="voice-player" id="${aid}">
            <button aria-label="Воспроизвести или приостановить запись" class="vp-play" onclick="vpToggle('${aid}')">
                <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M8 5v14l11-7z"/></svg>
            </button>
            <div class="vp-body">
                <div class="vp-bar" onclick="vpSeek('${aid}',event)"><div class="vp-progress"></div></div>
                <span class="vp-time">${msg.audioDuration ? vpFmt(msg.audioDuration) : '0:00'}</span>
            </div>
            <audio src="${escapeHtml(msg.audioUrl)}" preload="auto" data-duration="${msg.audioDuration || 0}" onloadedmetadata="vpMeta('${aid}',this)" ontimeupdate="vpUpdate('${aid}',this)" onended="vpEnded('${aid}')"></audio>
        </div>`;
    } else if (msg.imageUrl) {
        imageHtml=MeshtPreferences.photo(msg.imageUrl,'message');
    }

    // Text
    let textHtml = '';
    if (msg.deleted) {
        textHtml = '<em class="deleted-text">Сообщение удалено</em>';
    } else if (msg.text) {
        textHtml = `<div class="message-text">${formatText(msg.text)}</div>`;
    }

    // Read status (only for own messages)
    // In DM: check if currentChat read it; in group: show ✓ always, ✓✓ if anyone read it
    let readStatusHtml = '';
    if (isOwn) {
        if (currentGroupId) {
            // Group: show read if anyone other than sender has read
            const readByOthers = msg.readBy && msg.readBy.filter(u => u !== currentUser?.username);
            const isRead = readByOthers && readByOthers.length > 0;
            readStatusHtml = `<span class="read-status ${isRead ? 'read' : 'delivered'}">✓✓</span>`;
        } else {
            const isRead = msg.readBy && msg.readBy.includes(currentChat || '');
            const isDelivered = msg.readBy && msg.readBy.length > 0;
            if (isRead) {
                readStatusHtml = `<span class="read-status read">✓✓</span>`;
            } else if (isDelivered) {
                readStatusHtml = `<span class="read-status delivered">✓✓</span>`;
            } else {
                readStatusHtml = `<span class="read-status">✓</span>`;
            }
        }
    }

    // Аватарка: берём из кэша друзей или глобального кеша для актуальности
    const cachedSender = window._friendsCache?.find(f => f.username === msg.from);
    const senderAvatar = cachedSender?.avatar || window._userAvatarCache?.[msg.from] || msg.avatar || '😀';

    div.innerHTML = `
        <div class="msg-avatar-wrap">
            ${!isOwn ? `<span onclick="openUserProfile('${escapeHtml(msg.from)}')" style="cursor:pointer;">${renderAvatar(senderAvatar, 34)}</span>` : ''}
        </div>
        <div class="msg-body">
            <div class="message-bubble">
                ${forwardedHtml}
                ${replyHtml}
                <div class="msg-sender" style="color:${color};${!isOwn?'cursor:pointer;':''}" ${!isOwn?`onclick="openUserProfile('${escapeHtml(msg.from)}')"`:''} >${isOwn ? '' : escapeHtml(msg.displayName || window._friendsCache?.find(f=>f.username===msg.from)?.displayName || msg.from)}</div>
                ${imageHtml}
                ${textHtml}
                <div class="msg-meta">
                    <span class="msg-time">${time}</span>
                    ${msg.edited ? '<span class="edited-badge">ред.</span>' : ''}
                    ${readStatusHtml}
                </div>
            </div>
            <div class="reaction-bar"></div>
        </div>
    `;

    // Реакции
    const bar = div.querySelector('.reaction-bar');
    if (msg.reactions && msg.reactions.length > 0) renderReactionBar(bar, msg.reactions, msg._id);

    // Подсветить если упомянут текущий пользователь
    if (!isOwn && msg.text && currentUser && msg.text.includes('@' + currentUser.username)) {
        div.classList.add('mention-highlight');
    }

    // Контекстное меню по правой кнопке мыши
    const bubble = div.querySelector('.message-bubble');
    bubble.tabIndex = 0;
    bubble.setAttribute('aria-keyshortcuts', 'Shift+F10');
    bubble.addEventListener('keydown', e => {
        if(selectMode && (e.key===' '||e.key==='Enter') && e.target===bubble){e.preventDefault();toggleSelectMode(msg._id);return;}
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
            e.preventDefault();
            openMsgMenu(msg, div, isOwn, e);
            document.querySelector('#msgContextMenu button')?.focus();
        }
    });
    bubble.addEventListener('contextmenu', e=>{
        e.preventDefault();openMsgMenu(msg,div,isOwn,e);
    });
    let hold, origin, suppressUntil=0;
    const cancelHold=()=>{clearTimeout(hold);origin=null;};
    bubble.addEventListener('pointerdown', e=>{
        suppressUntil=0;
        if(e.pointerType!=='touch'||selectMode)return;
        origin={x:e.clientX,y:e.clientY};
        hold=setTimeout(()=>{
            if(!bubble.isConnected)return;
            suppressUntil=Date.now()+650;openMsgMenu(msg,div,isOwn,e);
        },450);
    });
    bubble.addEventListener('pointermove', e=>{if(origin&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>9)cancelHold();});
    for(const ev of ['pointerup','pointercancel','pointerleave'])bubble.addEventListener(ev,cancelHold);
    bubble.addEventListener('click',e=>{
        if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}
        else if(selectMode){e.preventDefault();e.stopImmediatePropagation();toggleSelectMode(msg._id);}
    },true);
    const before=container.lastElementChild;
    if(before?.dataset.day!==div.dataset.day)container.append(dateSeparator(when));
    container.appendChild(div);
    if(!historical){
        if(!MeshtPreferences.chooseMotion()){
            requestAnimationFrame(()=>div.classList.add('animate-in'));
            setTimeout(()=>div.classList.remove('animate-in'),400);
        }
        if(follow)container.scrollTop=container.scrollHeight;
    }
    return div;
}
function dateSeparator(time) {
    const sep=document.createElement('div'), label=document.createElement('span');
    sep.className='date-separator';label.textContent=formatDateLabel(time);sep.append(label);
    return sep;
}
function resetMessageActions(){
    closeMsgMenu();closeForwardPanel(false);cancelSelect();
    if(editingMsgId)cancelInlineEdit();else clearReply();
}
let currentTimeline=null;
const nearTimelineBottom=el=>el.scrollHeight-el.scrollTop-el.clientHeight<80;
function endTimeline(){
    if(!currentTimeline)return;
    const prev=currentTimeline;currentTimeline=null;
    prev.views?.disconnect();prev.controller.abort();prev.list.replaceChildren();
}
function beginTimeline(kind,key){
    endTimeline();
    const list=document.getElementById(kind==='channel'?'channelPostsList':'messages');
    list.replaceChildren();
    const path=kind==='channel'?'/api/channels/'+encodeURIComponent(key)+'/posts?page=1'
        :kind==='group'?'/api/groups/'+encodeURIComponent(key)+'/messages?page=1'
        :'/api/messages?page=1&with='+encodeURIComponent(key);
    const state={kind,key,path,list,controller:new AbortController(),live:new Map(),loadingFirst:true,busy:false};
    currentTimeline=state;
    return readTimelinePage(state);
}
function appendChannelPost(post){
    const state=currentTimeline, list=document.getElementById('channelPostsList');
    if(state?.kind==='channel'&&state.loadingFirst)state.live.set(String(post._id),post);
    if(list.querySelector(`.channel-post[data-id="${post._id}"]`))return;
    list.querySelector('.mesht-no-history')?.remove();
    const follow=nearTimelineBottom(list)||currentChannelOwner===currentUser?.username;
    renderPost(post,list);
    if(follow)list.scrollTop=list.scrollHeight;
}
async function readTimelinePage(state,before){
    if(state.busy||currentTimeline!==state)return;
    const {list,controller,kind}=state;
    const isPost=kind==='channel';
    state.busy=true;
    const button=document.createElement('button');button.type='button';button.className='secondary-btn mesht-history-more';
    button.disabled=true;button.textContent='Загружаем…';
    list.querySelector('.mesht-history-more')?.remove();list.prepend(button);
    try {
        const res=await apiFetch(state.path+(before?'&before='+encodeURIComponent(before):''),{signal:controller.signal});
        if(!res?.ok)throw Error();
        const data=await res.json();
        if(currentTimeline!==state||!Array.isArray(data.items))return;
        const fragment=document.createDocumentFragment(), order=isPost?'createdAt':'timestamp';
        let items=data.items;
        if(!before){
            const hydrated=new Map(items.map(item=>[String(item._id),item]));
            for(const [id,item] of state.live)if(!hydrated.has(id))hydrated.set(id,item);
            items=[...hydrated.values()].sort((a,b)=>new Date(a[order])-new Date(b[order])||String(a._id).localeCompare(String(b._id)));
            state.loadingFirst=false;state.live.clear();
            list.replaceChildren(button);
        }
        const selector=isPost?'.channel-post':'.message';
        const oldest=list.querySelector(selector);
        const offset=oldest?.getBoundingClientRect().top;
        const existing=new Set([...list.querySelectorAll(selector)].map(e=>e.dataset.id));
        for(const item of items) {
            if(existing.has(String(item._id)))continue;
            if(isPost)renderPost(item,fragment,{historical:true});
            else addMessageToChat(item,{target:fragment,historical:true});
        }
        if(!isPost && oldest && fragment.lastElementChild?.dataset.day===oldest.dataset.day && oldest.previousElementSibling?.classList.contains('date-separator'))oldest.previousElementSibling.remove();
        button.after(fragment);
        if(data.nextBefore){
            button.disabled=false;button.textContent=isPost?'Показать предыдущие публикации':'Показать более ранние сообщения';
            button.onclick=()=>readTimelinePage(state,data.nextBefore);
        } else button.remove();
        if(before&&oldest){
            list.scrollTop+=oldest.getBoundingClientRect().top-offset;
        }else if(!before){
            list.scrollTop=list.scrollHeight;
            if(!list.querySelector(selector)){
                const empty=document.createElement('p');empty.className='mesht-no-history';
                empty.textContent=isPost?'В этом канале пока нет публикаций.':'Здесь пока нет сообщений.';list.append(empty);
            }
        }
        if(!isPost&&kind==='dm')updateReadStatusInCurrentChat();
    }catch(error){
        if(error.name==='AbortError'||currentTimeline!==state)return;
        button.disabled=false;button.textContent='Не удалось загрузить. Повторить';
        button.onclick=()=>readTimelinePage(state,before);
    }finally{state.busy=false;}
}

function formatDateLabel(date) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (d.getTime() === today.getTime()) return 'Сегодня';
    if (d.getTime() === yesterday.getTime()) return 'Вчера';
    const months = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    const day = date.getDate();
    const month = months[date.getMonth()];
    if (date.getFullYear() === now.getFullYear()) return `${day} ${month}`;
    return `${day} ${month} ${date.getFullYear()}`;
}

function scrollToMessage(id) {
    const el = document.querySelector(`.message[data-id="${id}"]`);
    if (el) { el.scrollIntoView({ behavior: MeshtPreferences.chooseMotion() ? 'instant' : 'smooth', block: 'center' }); el.classList.add('highlight'); setTimeout(() => el.classList.remove('highlight'), 1500); }
}

// ========== Контекстное меню сообщения (TG-стиль) ==========
function openMsgMenu(msg, msgDiv, isOwn, e) {
    closeMsgMenu();
    const menu = document.createElement('div');
    menu.className = 'msg-context-menu';
    menu.id = 'msgContextMenu';

    const items = [];

    // Реакция — всегда
    if (!msg.deleted) {
    items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="9,14 4,9 9,4"/><path d="M20 20v-7a4 4 0 00-4-4H4"/></svg>`, label: 'Ответить', action: () => { closeMsgMenu(); setReply(msg._id, msg.from, msg.text); }});
    items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><circle cx="12" cy="12" r="10"/><path d="M8 13s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>`, label: 'Реакция', action: () => { closeMsgMenu(); openReactionPicker(msg._id, msgDiv.querySelector('.message-bubble')); }});
    items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6h1a2 2 0 000-4H8a2 2 0 000 4h1v4.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24V17z"/></svg>`, label: msg.pinned ? 'Открепить' : 'Закрепить', action: () => { closeMsgMenu(); togglePin(msg._id); }});
    items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="15,10 20,15 15,20"/><path d="M4 4v7a4 4 0 004 4h12"/></svg>`, label: 'Переслать', action: () => { closeMsgMenu(); openForwardModal(msg._id,msgDiv.querySelector('.message-bubble')); }});
    if (msg.text) items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/></svg>`, label: 'Копировать текст', action: () => { closeMsgMenu(); navigator.clipboard.writeText(msg.text); }});
    items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="20,6 9,17 4,12"/></svg>`, label: 'Выделить', action: () => { closeMsgMenu(); toggleSelectMode(msg._id); }});
    if (isOwn && msg.text) items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`, label: 'Редактировать', action: () => { closeMsgMenu(); startInlineEdit(msg); }});
    if (isOwn) items.push({ icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="3,6 5,6 21,6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>`, label: 'Удалить', danger: true, action: () => { closeMsgMenu(); openDeleteModal(msg._id,msgDiv.querySelector('.message-bubble')); }});
}

    items.forEach(item => {
        const btn = document.createElement('button');
        btn.className = 'msg-menu-btn' + (item.danger ? ' danger' : '');
        btn.innerHTML = `<span class="msg-menu-icon">${item.icon}</span><span>${item.label}</span>`;
        btn.onclick = item.action;
        menu.appendChild(btn);
    });

    document.body.appendChild(menu);

    // Позиционирование
    const rect = msgDiv.querySelector('.message-bubble').getBoundingClientRect();
    const menuW = 180, menuH = items.length * 44 + 12;
    let top = rect.bottom + 6;
    let left = isOwn ? rect.right - menuW : rect.left;
    if (top + menuH > window.innerHeight - 10) top = rect.top - menuH - 6;
    if (left < 8) left = 8;
    if (left + menuW > window.innerWidth - 8) left = window.innerWidth - menuW - 8;
    menu.style.top = Math.max(8, top) + window.scrollY + 'px';
    menu.style.left = left + 'px';

    // Анимация
    requestAnimationFrame(() => menu.classList.add('open'));

    setTimeout(() => {
        document.addEventListener('click', closeMsgMenuOnOutside, { once: true });
    }, 50);
}

function closeMsgMenuOnOutside(e) {
    if (!document.getElementById('msgContextMenu')?.contains(e.target)) {
        closeMsgMenu();
    } else {
        document.addEventListener('click', closeMsgMenuOnOutside, { once: true });
    }
}

function closeMsgMenu() {
    document.getElementById('msgContextMenu')?.remove();
}

// ========== Контекстное меню поста (TG-стиль) ==========
function openPostMenu(post, postDiv, isOwner, e) {
    document.getElementById('msgContextMenu')?.remove();
    const menu = document.createElement('div');
    menu.className = 'msg-context-menu';
    menu.id = 'msgContextMenu';

    const items = [];
    items.push({
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><circle cx="12" cy="12" r="10"/><path d="M8 13s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>`,
        label: 'Реакция',
        action: () => { menu.remove(); openPostReactionPicker(post._id, postDiv); }
    });
    items.push({
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>`,
        label: 'Комментировать',
        action: () => { menu.remove(); openComments(post._id); }
    });
    if (post.text) items.push({
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/></svg>`,
        label: 'Копировать текст',
        action: () => { menu.remove(); navigator.clipboard.writeText(post.text); }
    });
    if (isOwner) items.push({
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="3,6 5,6 21,6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
        label: 'Удалить',
        danger: true,
        action: () => { menu.remove(); deletePost(post._id, postDiv); }
    });

    items.forEach(item => {
        const btn = document.createElement('button');
        btn.className = 'msg-menu-btn' + (item.danger ? ' danger' : '');
        btn.innerHTML = `<span class="msg-menu-icon">${item.icon}</span><span>${item.label}</span>`;
        btn.onclick = item.action;
        menu.appendChild(btn);
    });

    document.body.appendChild(menu);
    const menuW = 200, menuH = items.length * 44 + 12;
    let top = e.clientY + 6, left = e.clientX;
    if (top + menuH > window.innerHeight - 10) top = e.clientY - menuH - 6;
    if (left + menuW > window.innerWidth - 8) left = window.innerWidth - menuW - 8;
    if (left < 8) left = 8;
    menu.style.top = top + 'px';
    menu.style.left = left + 'px';
    requestAnimationFrame(() => menu.classList.add('open'));
    setTimeout(() => {
        document.addEventListener('click', function h(ev) {
            if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', h); }
        });
    }, 50);
}

function openPostReactionPicker(postId, postDiv) {
    document.querySelectorAll('.post-reaction-picker').forEach(p => p.remove());
    const picker = document.createElement('div');
    picker.className = 'post-reaction-picker';
    picker.style.position = 'fixed';
    const rect = postDiv.getBoundingClientRect();
    picker.style.top = (rect.top - 60) + 'px';
    picker.style.left = rect.left + 'px';
    picker.innerHTML = REACTION_EMOJIS.map(em =>
        `<button onclick="toggleReaction('${postId}', '${em}', this.closest('.channel-post')?.querySelector('.post-reactions')); this.closest('.post-reaction-picker').remove();">${em}</button>`
    ).join('');
    document.body.appendChild(picker);
    setTimeout(() => document.addEventListener('click', function h(e) {
        if (!picker.contains(e.target)) { picker.remove(); document.removeEventListener('click', h); }
    }), 10);
}

// Закрепление
async function togglePin(msgId) {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/messages/${msgId}/pin`, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
    if (res.ok) {
        const data = await res.json();
        const bubble = document.querySelector(`.message[data-id="${msgId}"] .message-bubble`);
        if (bubble) {
            bubble.classList.toggle('pinned-msg', data.pinned);
            let pin = bubble.querySelector('.pin-badge');
            if (data.pinned && !pin) {
                pin = document.createElement('span');
                pin.className = 'pin-badge';
                pin.innerText = '📌';
                bubble.appendChild(pin);
            } else if (!data.pinned && pin) pin.remove();
        }
    }
}

// Пересылка
const MAX_SELECTED_MESSAGES = 30;
const selectionText = n => new Intl.NumberFormat('ru').format(n);
let forwardState = null, selectedMessages = new Set(), selectMode = false, deletingSelection = false;
function selectionInOrder() {
    return [...document.querySelectorAll('#messages .message[data-id]')]
        .map(row => row.dataset.id).filter(id => selectedMessages.has(id));
}
function openForwardModal(idOrIds, opener=document.activeElement) {
    closeForwardPanel(false);
    const messageIds = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    const panel = document.createElement('section');
    panel.id = 'forwardPanel'; panel.className = 'forward-panel open mesht-forward';
    panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-labelledby','forwardDialogTitle');
    panel.innerHTML = `<header class="forward-panel-header">
        <button type="button" class="forward-panel-close" aria-label="Закрыть пересылку">×</button>
        <div><h2 id="forwardDialogTitle">Переслать</h2><p>Выбрано: ${selectionText(messageIds.length)}</p></div>
        </header><div class="mesht-forward-controls">
        <input type="search" aria-label="Найти чат" placeholder="Поиск по чатам" autocomplete="off">
        <p class="mesht-flow-status" role="status" aria-live="polite">Загрузка чатов…</p>
        </div><div id="forwardFriendList" class="forward-panel-list"></div>`;
    const overlay = document.createElement('div');
    overlay.id='forwardOverlay'; overlay.className='forward-overlay';
    const query=panel.querySelector('input'), state={panel,overlay,query,messageIds,opener,busy:false};
    forwardState=state;
    overlay.addEventListener('click',()=>closeForwardPanel());
    panel.querySelector('.forward-panel-close').addEventListener('click',()=>closeForwardPanel());
    panel.addEventListener('keydown',e=>{
        if(e.key==='Escape'){ e.stopPropagation(); closeForwardPanel(); }
        if(e.key==='Tab'){
            const controls=[...panel.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter(el=>!el.hidden);
            if(!controls.length)return;
            if(e.shiftKey && document.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus();}
            else if(!e.shiftKey && document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
        }
    });
    document.querySelector('.main').append(overlay,panel);
    // Focusing a close button opens this sheet without triggering the phone keyboard.
    panel.querySelector('.forward-panel-close').focus();
    buildForwardList(state);
}
function closeForwardPanel(restore = true) {
    const state=forwardState;
    if(!state || (state.busy && restore))return;
    forwardState=null;
    state.panel.remove();state.overlay.remove();
    if(restore && state.opener?.isConnected)state.opener.focus();
}
async function buildForwardList(state) {
    const list=state.panel.querySelector('#forwardFriendList'), status=state.panel.querySelector('[role=status]');
    try {
        const responses=await Promise.all([apiFetch('/api/friends'),apiFetch('/api/groups')]);
        if(responses.some(res=>!res?.ok))throw Error();
        const [friends,groups]=await Promise.all(responses.map(res=>res.json()));
        if(forwardState!==state)return;
        const rooms=[
            {name:'Избранное',hint:'Личный архив', avatar:currentUser.avatar, to:currentUser.username},
            ...friends.map(f=>({name:f.displayName||f.username,hint:'@'+f.username,avatar:f.avatar,to:f.username})),
            ...groups.map(g=>({name:g.name,hint:'Группа',avatar:g.avatar||'◈',groupId:g._id}))
        ];
        for (const room of rooms) {
            const btn=document.createElement('button'); btn.type='button'; btn.className='forward-friend-btn';
            const avatar=document.createElement('span');avatar.className='forward-friend-avatar';
            avatar.innerHTML=renderAvatar(room.avatar,32);avatar.setAttribute('aria-hidden','true');
            const desc=document.createElement('span'), name=document.createElement('strong'), hint=document.createElement('small');
            name.textContent=room.name;hint.textContent=room.hint;desc.append(name,hint);btn.append(avatar,desc);
            btn.dataset.search = (room.name+' '+room.hint).toLocaleLowerCase();
            btn.addEventListener('click', async () => {
                if(state.busy || forwardState!==state)return;
                state.busy=true;state.query.disabled=true;
                const btns=[...state.panel.querySelectorAll('button')];btns.forEach(b=>b.disabled=true);
                status.textContent='Пересылаем…';status.classList.remove('error');
                try {
                    const res=await apiFetch('/api/messages/forward',{method:'POST',signal:AbortSignal.timeout(15000),body:JSON.stringify({
                        messageIds:state.messageIds, ...(room.groupId ? {groupId:room.groupId} : {to:room.to})
                    })});
                    const data=await res?.json().catch(()=>({}));
                    if(forwardState!==state)return;
                    if(!res?.ok || data?.messages?.length!==state.messageIds.length)throw Error(data?.error||'Пересылка не подтверждена. Проверьте чат.');
                    state.busy=false;closeForwardPanel();cancelSelect();
                    showToast('Переслано: '+data.messages.length+' · '+room.name);
                } catch (error) {
                    if(forwardState!==state)return;
                    state.busy=false;state.query.disabled=false;btns.forEach(b=>b.disabled=false);
                    status.textContent=['TimeoutError','TypeError'].includes(error.name)?'Ответ не получен. Проверьте чат перед повтором.':error.message || 'Не удалось переслать.';
                    status.classList.add('error');
                    btn.focus();
                }
            });
            list.append(btn);
        }
        status.textContent='';
        state.query.addEventListener('input',()=>{
            const term=state.query.value.trim().toLocaleLowerCase(); let count=0;
            for(const btn of list.children){btn.hidden=!btn.dataset.search.includes(term);if(!btn.hidden)count++;}
            status.textContent=count?'':'Подходящих чатов нет.';
        });
    } catch {
        if(forwardState!==state)return;
        status.textContent='Не удалось загрузить список чатов. Закройте окно и откройте снова.';
        status.classList.add('error');
    }
}
function toggleSelectMode(id) {
    const el = document.querySelector(`.message[data-id="${id}"]`);
    if(!el || deletingSelection)return;
    const bubble = el.querySelector('.message-bubble');
    if(selectedMessages.has(id)) {
        selectedMessages.delete(id);el.classList.remove('selected-msg');
        bubble?.setAttribute('aria-label','Не выбрано');
    } else {
        if(selectedMessages.size>=MAX_SELECTED_MESSAGES)return showToast('За один раз можно выбрать до 30 сообщений.', true);
        selectedMessages.add(id);el.classList.add('selected-msg');
        bubble?.setAttribute('aria-label','Выбрано');
    }
    selectMode=selectedMessages.size>0;
    if(selectMode)showSelectBar();else cancelSelect();
}
function showSelectBar() {
    let bar = document.getElementById('selectBar');
    if(!bar) {
        bar=document.createElement('div');bar.id='selectBar';bar.className='select-bar mesht-select-bar';
        bar.setAttribute('aria-label','Действия с выбранными сообщениями');
        bar.innerHTML=`<span id="selectCount" role="status"></span>
            <div class="mesht-select-actions"><button type="button" onclick="forwardSelected()">Переслать</button>
            <button type="button" data-delete-selection onclick="deleteSelected()">Удалить</button>
            <button type="button" aria-label="Снять выделение" onclick="cancelSelect()">×</button></div>`;
        document.getElementById('inputArea').before(bar);
    }
    document.getElementById('selectCount').textContent='Выбрано: '+selectedMessages.size;
    const button=bar.querySelector('[data-delete-selection]');
    const onlyOwn=selectionInOrder().every(id=>document.querySelector(`.message.own[data-id="${id}"]`));
    button.disabled=deletingSelection||!onlyOwn;
    button.title=onlyOwn?'Удалить свои сообщения у участников':'Удалять можно только свои сообщения';
}
function cancelSelect() {
    selectMode=false;selectedMessages.clear();
    document.querySelectorAll('.selected-msg').forEach(el=>{
        el.classList.remove('selected-msg');el.querySelector('.message-bubble')?.removeAttribute('aria-label');
    });
    document.getElementById('selectBar')?.remove();
}
function deleteSelected() {
    const ids=selectionInOrder();
    if(deletingSelection || !ids.length)return;
    if(ids.some(id=>!document.querySelector(`.message.own[data-id="${id}"]`)))return;
    openDeleteModal(ids);
}
function forwardSelected() {
    const ids=selectionInOrder();if(ids.length)openForwardModal(ids);
}

// Редактирование inline
let editingMsgId = null, draftBeforeEdit = '', editPending = false;

function startInlineEdit(msg) {
    if(editingMsgId)cancelInlineEdit();
    draftBeforeEdit=document.getElementById('messageInput').value;
    editingMsgId = msg._id;
    const input = document.getElementById('messageInput');
    input.value = msg.text;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);

    // Показываем бар редактирования (переиспользуем replyBar)
    document.getElementById('replyBar').style.display = 'flex';
    document.getElementById('replyFrom').innerText = '✎ Редактирование';
    document.getElementById('replyText').innerText = msg.text?.slice(0, 60) || '';

    // Подменяем sendMessage на сохранение правки
    document.getElementById('sendBtn').onclick = saveInlineEdit;
    input._editHandler = (e) => { if (MeshtPreferences.sendWithEnter(e)) { e.preventDefault(); saveInlineEdit(); } };
    input.addEventListener('keydown', input._editHandler);
}

async function saveInlineEdit() {
    const input=document.getElementById('messageInput'), button=document.getElementById('sendBtn');
    const text=input.value.trim(), messageId=editingMsgId;
    if(!text || !messageId || editPending)return;
    if(!socket?.connected){showToast('Нет соединения. Правка сохранена в поле.',true);return;}
    editPending=true;button.disabled=true;
    try {
        const ack=await socket.timeout(9000).emitWithAck('edit_message',{messageId,newText:text});
        if(editingMsgId!==messageId)return;
        if(!ack?.ok)throw Error();
        cancelInlineEdit();
    } catch {
        if(editingMsgId===messageId)showToast('Не удалось подтвердить правку. Проверьте чат.',true);
    } finally {editPending=false;button.disabled=false;}
}
function cancelInlineEdit() {
    if(!editingMsgId)return;
    editingMsgId=null;
    const input=document.getElementById('messageInput');input.value=draftBeforeEdit;draftBeforeEdit='';
    if(input._editHandler){input.removeEventListener('keydown',input._editHandler);input._editHandler=null;}
    clearReply();document.getElementById('sendBtn').onclick=sendMessage;
}
async function openDeleteModal(idOrIds, opener) {
    const ids=Array.isArray(idOrIds)?idOrIds:[idOrIds];
    const user=localStorage.getItem('token');
    if(deletingSelection || !ids.length || !user)return;
    const key='messages-delete:'+ids.join(',');
    const ok=await MeshtDialog.confirm({
        key, opener, danger:true,
        title:meshtUi('Удалить сообщения?','Delete messages?'),
        message:meshtUi('Выбрано: '+ids.length+'. Ваши сообщения будут удалены у всех участников чата. Отменить удаление нельзя.','Selected: '+ids.length+'. Your messages will be removed for everyone in the conversation. This cannot be undone.'),
        accept:meshtUi('Удалить','Delete')
    });
    if(!ok||deletingSelection||user!==localStorage.getItem('token'))return;
    deletingSelection=true;
    if(selectedMessages.size)showSelectBar();
    try {
        const res=await apiFetch('/api/messages/delete',{method:'POST',signal:AbortSignal.timeout(15000),body:JSON.stringify({messageIds:ids})});
        if(!res?.ok)throw Error();
        const result=await res.json();
        if(user!==localStorage.getItem('token'))return;
        for(const id of result.deletedIds){
            document.querySelector(`.message[data-id="${id}"]`)?.remove();
            selectedMessages.delete(id);
        }
        if(!selectedMessages.size)cancelSelect();
        showToast(meshtUi('Удалено: '+result.deletedIds.length,'Deleted: '+result.deletedIds.length),result.deletedIds.length!==ids.length);
    } catch {
        if(user===localStorage.getItem('token'))showMeshtProblem('Удаление не подтверждено. Проверьте чат и повторите.','Deletion was not confirmed. Check the conversation and try again.');
    } finally {
        deletingSelection=false;
        if(selectedMessages.size)showSelectBar();
    }
}

// ========== Реакции ==========
const quickReactions = ['👍','❤️','😂','😮','😢','🔥'];

function openReactionPicker(messageId, anchor) {
    document.querySelectorAll('.reaction-picker').forEach(p => p.remove());
    const picker = document.createElement('div');
    picker.className = 'reaction-picker';
    quickReactions.forEach(emoji => {
        const btn = document.createElement('button');
        btn.className = 'reaction-pick-btn';
        btn.innerText = emoji;
        btn.onclick = () => { addReaction(messageId, emoji); picker.remove(); };
        picker.appendChild(btn);
    });
    document.body.appendChild(picker);
    const rect = anchor.getBoundingClientRect();
    const pickerW = quickReactions.length * 44 + 12;
    let top = rect.top - 56 + window.scrollY;
    let left = rect.left;
    if (left + pickerW > window.innerWidth - 8) left = window.innerWidth - pickerW - 8;
    if (left < 8) left = 8;
    if (top < 8) top = rect.bottom + 8 + window.scrollY;
    picker.style.top = top + 'px';
    picker.style.left = left + 'px';
    setTimeout(() => document.addEventListener('click', () => picker.remove(), { once: true }), 50);
}

async function addReaction(messageId, emoji) {
    const token = localStorage.getItem('token');
    await fetch(`/api/messages/${messageId}/react`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ emoji })
    });
}

// ========== Изображения ==========
function openImageModal(url) {
    const modal = document.getElementById('imageModal');
    document.getElementById('imageModalImg').src = url;
    modal.classList.add('open');
}
function closeImageModal() { document.getElementById('imageModal').classList.remove('open'); }

// ========== Переключение чатов ==========
const chatDrafts = {};

function saveDraft() {
    const input = document.getElementById('messageInput');
    const key = currentGroupId ? 'group_' + currentGroupId : currentChat ? 'dm_' + currentChat : null;
    if (key) chatDrafts[key] = input.value;
}

function restoreDraft(key) {
    const input = document.getElementById('messageInput');
    input.value = chatDrafts[key] || '';
}

function triggerChatOpenAnim() {
    const main = document.querySelector('.main');
    if (!main || MeshtPreferences.chooseMotion()) return;
    main.classList.remove('chat-opening');
    void main.offsetWidth; // reflow
    main.classList.add('chat-opening');
    setTimeout(() => main.classList.remove('chat-opening'), 300);
}

function setThreadHeader(avatar, canCall) {
    document.getElementById('quickCall').hidden = !canCall;
    document.getElementById('threadAvatar').innerHTML = renderAvatar(avatar, 38);
}

function switchChat(username) {
    dismissDmNotice(username);
    resetMessageActions();
    saveDraft();
    currentChat = username; currentGroupId = null; currentChannelId = null;
    document.getElementById('noChatSelected').style.display = 'none';
    document.getElementById('inputArea').style.display = 'flex';
    const ch1 = document.getElementById('chatHeader'); if (ch1) ch1.style.display = '';
    const cvp1 = document.getElementById('channelViewPanel'); if (cvp1) cvp1.style.display = 'none';
    const friendData = window._friendsCache?.find(f => f.username === username);
    const self = username === currentUser.username;
    window.MeshtRoom?.setPeer(self ? null : username);
    setThreadHeader(self ? currentUser.avatar : friendData?.avatar, !self);
    document.querySelector('.chat-title').innerText = friendData?.displayName || username;
    document.getElementById('groupInfoBtn').style.display = 'none';
    document.getElementById('chatMenuWrap').style.display = 'flex';
    document.getElementById('groupMenuWrap').style.display = 'none';
    document.getElementById('messageInput').placeholder = 'Сообщение...';
    restoreDraft('dm_' + username);
    // Set subtitle from friend list
    setChatSubtitle(username);
    triggerChatOpenAnim();
    fetchHistoryForUser(username);
    markRead(username);
    sidebar.classList.remove('open');
    setActiveChatItem('dm_' + username);
    if (window.innerWidth <= 768) document.getElementById('backBtn').style.display = 'flex';
}

function setChatSubtitle(username) {
    const sub = document.getElementById('chatSubtitle');
    if (!sub) return;
    // Find from loaded friends
    const token = localStorage.getItem('token');
    fetch('/api/friends', { headers: { Authorization: 'Bearer ' + token } })
        .then(r => r.json()).then(data => {
            const friend = (data.friends || data).find(f => f.username === username);
            if (!friend) { sub.textContent = ''; return; }
            updateSubtitleFromFriend(sub, friend);
        }).catch(() => {});
}

function updateSubtitleFromFriend(sub, friend) {
    if (!sub) return;
    if (friend.online) {
        sub.textContent = 'в сети';
        sub.className = 'chat-subtitle online';
    } else if (friend.lastSeen) {
        sub.textContent = formatLastSeen(friend.lastSeen);
        sub.className = 'chat-subtitle';
    } else {
        sub.textContent = '';
        sub.className = 'chat-subtitle';
    }
}

function formatLastSeen(dateStr) {
    const now = new Date();
    const d = new Date(dateStr);
    const diffMs = now - d;
    const diffMin = Math.floor(diffMs / 60000);
    const diffH = Math.floor(diffMin / 60);
    const diffD = Math.floor(diffH / 24);
    if (diffMin < 1) return 'только что в сети';
    if (diffMin < 60) return `был(а) ${diffMin} мин. назад`;
    if (diffH < 24) return `был(а) ${diffH} ч. назад`;
    if (diffD === 1) return 'был(а) вчера';
    const months = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
    return `был(а) ${d.getDate()} ${months[d.getMonth()]}`;
}

async function switchGroupChat(groupId, groupName) {
    window.MeshtRoom?.setPeer(null);
    resetMessageActions();
    saveDraft();
    currentGroupId = groupId; currentChat = null; currentChannelId = null;
    const groupAvatar = document.querySelector(`[data-chat-key="group_${groupId}"] .user-avatar`);
    setThreadHeader(groupAvatar?.textContent || '👥', false);
    document.getElementById('noChatSelected').style.display = 'none';
    document.getElementById('inputArea').style.display = 'flex';
    const ch2 = document.getElementById('chatHeader'); if (ch2) ch2.style.display = '';
    const cvp2 = document.getElementById('channelViewPanel'); if (cvp2) cvp2.style.display = 'none';
    document.querySelector('.chat-title').innerText = groupName;
    const sub2 = document.getElementById('chatSubtitle');
    if (sub2) {
        const {members,visibility}=groupAvatar?.closest('[data-chat-key]')?.dataset||{};
        sub2.textContent=members ? members+' уч. · '+(visibility==='public'?'открытая группа':'закрытая группа'):'Групповой чат';
        sub2.className='chat-subtitle';
    }
    document.getElementById('groupInfoBtn').style.display = 'none';
    document.getElementById('groupMenuWrap').style.display = 'flex';
    document.getElementById('chatMenuWrap').style.display = 'none';
    document.getElementById('messageInput').placeholder = 'Сообщение в группу...';
    restoreDraft('group_' + groupId);
    sidebar.classList.remove('open');
    setActiveChatItem('group_' + groupId);
    triggerChatOpenAnim();
    if(socket?.connected)socket.emit('join_group_room',groupId);
    beginTimeline('group',groupId);
    // Mark group messages as read
    if (socket) socket.emit('mark_group_read', { groupId });
    // Clear unread badge on this group item
    const groupEl = document.querySelector(`[data-chat-key="group_${groupId}"]`);
    if (groupEl) { const badge = groupEl.querySelector('.unread-badge'); if (badge) badge.remove(); }
    if (window.innerWidth <= 768) document.getElementById('backBtn').style.display = 'flex';
}

function setActiveChatItem(key) {
    document.querySelectorAll('.user-item, .group-item').forEach(el => el.classList.remove('active-chat'));
    document.querySelector(`[data-chat-key="${key}"]`)?.classList.add('active-chat');
}

async function fetchHistoryForUser(user) {
    return beginTimeline('dm',user);
}

function updateReadStatusInCurrentChat() {
    if (!currentChat) return;
    // Проверяем readBy у каждого сообщения через DOM data-атрибут
    document.querySelectorAll('.message.own').forEach(el => {
        const status = el.querySelector('.read-status');
        if (!status) return;
        // Если readBy включает собеседника — помечаем прочитанным
        const isRead = el.getAttribute('data-read') === 'true';
        if (isRead) { status.innerHTML = '✓✓'; status.classList.add('read'); }
    });
}

// ========== Друзья ==========
async function loadFriends() {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/friends', { headers: { 'Authorization': `Bearer ${token}` } });
    const friends = await res.json();
    window._friendsCache = Array.isArray(friends) ? friends : [];
    // Keep avatar cache up to date with fresh friend data
    window._friendsCache.forEach(f => { if (f.username && f.avatar) window._userAvatarCache[f.username] = f.avatar; });
    // Refresh DM title if open
    if (currentChat) {
        const fd = window._friendsCache.find(f => f.username === currentChat);
        if (fd?.displayName) {
            const titleEl = document.querySelector('.chat-title');
            if (titleEl && !currentGroupId) titleEl.innerText = fd.displayName;
        }
    }
    const container = document.getElementById('friendsList');
    container.innerHTML = '';
    document.getElementById('friendCount').textContent = String(friends.length).padStart(2, '0');
    if (!friends.length) {
        container.innerHTML = `<div class="empty-hint">Здесь появятся ваши диалоги
            <button type="button" class="secondary-btn" onclick="findPeople()">Найти друзей</button>
        </div>`;
    }
    friends.forEach(friend => {
        const div = document.createElement('div');
        div.className = 'user-item';
        div.setAttribute('data-chat-key', 'dm_' + friend.username);
        interactiveRow(div);
        div.onclick = () => switchChat(friend.username);
        const count = unreadCounts[friend.username] || 0;

        // Последнее сообщение
        let lastMsgHtml = '';
        if (friend.lastMessage) {
            const prefix = friend.lastMessage.fromMe ? 'Вы: ' : '';
            const lm = friend.lastMessage;
            const txt = escapeHtml((lm.audioUrl ? 'Голосовое сообщение' : lm.imageUrl ? '📷 Фото' : lm.text || '').slice(0, 35));
            const t = new Date(friend.lastMessage.timestamp);
            const now = new Date();
            const isToday = t.toDateString() === now.toDateString();
            const timeStr = isToday
                ? t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : t.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
            const isRead = lm.fromMe && lm.readBy && lm.readBy.includes(friend.username);
            const checkHtml = lm.fromMe ? `<span style="font-size:10px;color:${isRead ? 'var(--accent)' : 'var(--text-secondary)'};margin-right:2px;">${isRead ? '✓✓' : '✓'}</span>` : '';
            lastMsgHtml = `<div class="friend-last-msg"><span class="last-msg-text">${prefix}${txt}</span><span class="last-msg-time-wrap">${checkHtml}<span class="last-msg-time">${timeStr}</span></span></div>`;
        }

        div.innerHTML = `
            <div class="friend-avatar-wrap">
                ${renderAvatar(friend.avatar || '😀', 42)}
                ${friend.online ? '<span class="friend-online-dot"></span>' : ''}
            </div>
            <div class="friend-info">
                <div class="friend-name-row">
                    <span class="${friend.username === 'Budapesht' ? 'user-name creator-name' : 'user-name'}">${escapeHtml(friend.displayName || friend.username)}${friend.username === 'Budapesht' ? '<span class="creator-crown">👑<span class="creator-tooltip">Creator</span></span>' : ''}</span>
                    ${count > 0 ? `<span class="unread-badge">${count > 99 ? '99+' : count}</span>` : ''}
                </div>
                ${lastMsgHtml}
            </div>
        `;
        window.MeshtRoom?.badge(div, friend.username);
        div.classList.toggle('active-chat', currentChat === friend.username);
        container.appendChild(div);
    });
    onSidebarSearch(document.getElementById('sidebarSearch').value);
}

async function loadFriendRequests() {
    const token = localStorage.getItem('token');
    const requests = await (await fetch('/api/friend-requests', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const container = document.getElementById('requestsList');
    container.innerHTML = '';

    // Бейдж на вкладке
    const badge = document.getElementById('requestsBadge');
    if (requests.length > 0) {
        badge.innerText = requests.length;
        badge.style.display = 'inline';
    } else {
        badge.style.display = 'none';
    }

    if (requests.length === 0) { container.innerHTML = '<div class="empty-hint">Нет входящих запросов</div>'; return; }
    requests.forEach(from => {
        const div = document.createElement('div');
        div.className = 'user-item';
        div.innerHTML = `<span class="user-name">${escapeHtml(from)}</span>
            <div style="display:flex; gap:6px; margin-left:auto;">
                <button class="accept-btn" data-from="${from}" title="Принять" style="width:32px; height:32px; border-radius:50%; border:none; background:rgba(34,197,94,0.15); color:#22c55e; font-size:16px; cursor:pointer; display:flex; align-items:center; justify-content:center;">✓</button>
                <button class="reject-btn" data-from="${from}" title="Отклонить" style="width:32px; height:32px; border-radius:50%; border:none; background:rgba(239,68,68,0.12); color:#ef4444; font-size:16px; cursor:pointer; display:flex; align-items:center; justify-content:center;">✕</button>
            </div>`;
        container.appendChild(div);
    });
    document.querySelectorAll('.accept-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await fetch('/api/friend-request/accept', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify({ from: btn.dataset.from }) });
            loadFriendRequests(); loadFriends();
        });
    });
    document.querySelectorAll('.reject-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await fetch('/api/friend-request/reject', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify({ from: btn.dataset.from }) });
            loadFriendRequests();
        });
    });
}

function updateFriendStatus(username, online) {
    document.querySelectorAll('#friendsList .user-item').forEach(div => {
        if (div.dataset.chatKey === 'dm_' + username) {
            const wrap = div.querySelector('.friend-avatar-wrap');
            const dot = div.querySelector('.friend-online-dot');
            if (online && !dot && wrap) wrap.insertAdjacentHTML('beforeend', '<span class="friend-online-dot"></span>');
            else if (!online && dot) dot.remove();
        }
    });
}

// ========== Поиск ==========
const _searchInput = document.getElementById('searchUserInput');
const _filterBtns = document.querySelector('.search-filter-btns');
function _showSearchFilters() { _filterBtns.classList.add('visible'); }
function _hideSearchFilters() {
    if (!_searchInput.value.trim()) _filterBtns.classList.remove('visible');
}
_searchInput.addEventListener('focus', _showSearchFilters);
_searchInput.addEventListener('blur', () => setTimeout(_hideSearchFilters, 150));

document.getElementById('searchUserInput').addEventListener('input', async (e) => {
    const q = e.target.value.trim();
    const results = document.getElementById('searchResults');
    if (!q) { results.innerHTML = ''; return; }
    const token = localStorage.getItem('token');
    const filter = document.querySelector('.search-filter-btn.active')?.dataset.filter || 'all';
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return;
    const data = await res.json();
    results.innerHTML = '';

    const showUsers = filter === 'all' || filter === 'users';
    const showGroups = filter === 'all' || filter === 'groups';
    const showChannels = filter === 'all' || filter === 'channels';

    if (showUsers && data.users.length > 0) {
        results.innerHTML += `<div class="search-section-title">Люди</div>`;
        data.users.forEach(u => {
            // Cache fresh avatar data from server
            if (u.username && u.avatar) window._userAvatarCache[u.username] = u.avatar;
            const div = document.createElement('div');
            div.className = 'user-item search-result-item';
            const isFriend = window._friendsCache?.some(f => f.username === u.username);
            const btnHtml = isFriend
                ? `<span style="font-size:11px;color:var(--text-secondary);padding:4px 8px;">Друг</span>`
                : `<button class="friend-request-btn" data-send-fr="${escapeHtml(u.username)}" onclick="event.stopPropagation();sendFriendRequest('${escapeHtml(u.username)}')" style="font-size:12px;padding:4px 10px;">+ Добавить</button>`;
            const freshAvatar = window._userAvatarCache[u.username] || u.avatar || '😀';
            div.innerHTML = `${renderAvatar(freshAvatar,40)}<div class="user-item-info"><span class="user-item-name" style="color:${u.color}">${escapeHtml(u.displayName||u.username)}</span><span class="user-item-status">@${escapeHtml(u.username)} · ${u.online ? 'онлайн' : 'оффлайн'}</span></div>${btnHtml}`;
            interactiveRow(div);
            div.onclick = () => openUserProfile(u.username);
            results.appendChild(div);
        });
    }
    if (showGroups && data.groups.length > 0) {
        const h = document.createElement('div'); h.className = 'search-section-title'; h.textContent = 'Группы'; results.appendChild(h);
        data.groups.forEach(g => {
            const div = document.createElement('div');
            div.className = 'user-item search-result-item';
            div.innerHTML = `<span style="font-size:22px;">${g.avatar||'👥'}</span><div class="user-item-info"><span class="user-item-name">${escapeHtml(g.name)}</span><span class="user-item-status">${g.members?.length||0} участников</span></div>`;
            results.appendChild(div);
        });
    }
    if (showChannels && data.channels.length > 0) {
        const h = document.createElement('div'); h.className = 'search-section-title'; h.textContent = 'Каналы'; results.appendChild(h);
        data.channels.forEach(ch => {
            const div = document.createElement('div');
            div.className = 'user-item search-result-item';
            div.innerHTML = `<span style="font-size:22px;">${ch.avatar||'📢'}</span><div class="user-item-info"><span class="user-item-name">${escapeHtml(ch.name)}</span><span class="user-item-status">${ch.subscribers?.length||0} подписчиков</span></div>`;
            interactiveRow(div);
            div.onclick = () => { document.querySelector('[data-tab="channels"]').click(); setTimeout(() => openChannel(ch), 100); };
            results.appendChild(div);
        });
    }
    if (results.innerHTML === '') results.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-secondary); font-size:13px;">Ничего не найдено</div>';
});

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.friend-request-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const res = await fetch('/api/friend-request', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify({ to: btn.dataset.username }) });
            const data = await res.json();
            btn.innerText = '✓'; btn.disabled = true;
        });
    });
});

// Global sendFriendRequest for dynamic buttons
async function sendFriendRequest(username) {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/friend-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ to: username })
    });
    if (res.ok) {
        showToast('Запрос отправлен');
        // Update any visible buttons for this user
        document.querySelectorAll(`[data-send-fr="${username}"]`).forEach(btn => {
            btn.textContent = '✓ Отправлено'; btn.disabled = true;
        });
    } else {
        const d = await res.json();
        showToast(d.error || 'Ошибка', true);
    }
}

// ========== Группы ==========
async function loadGroups() {
    const token = localStorage.getItem('token');
    const groups = await (await fetch('/api/groups', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const container = document.getElementById('groupsList');
    container.innerHTML = '';
    if (groups.length === 0) { container.innerHTML = '<div class="empty-hint">Нет групп. Создайте первую!</div>'; return; }
    groups.forEach(group => {
        const div = document.createElement('div');
        div.className = 'group-item user-item';
        div.setAttribute('data-chat-key', 'group_' + group._id);
        div.dataset.members=String(group.members.length);
        div.dataset.visibility=group.type;
        interactiveRow(div);
        div.onclick = () => switchGroupChat(group._id, group.name);
        div.innerHTML = `
            <span class="user-avatar">${escapeHtml(group.avatar || '👥')}</span>
            <div class="user-info-row" style="flex-direction:column;align-items:flex-start;gap:2px;">
                <span class="user-name">${escapeHtml(group.name)}</span>
                <span class="group-meta">${group.members.length} уч. · ${group.type === 'public' ? 'публичная' : 'закрытая'}</span>
            </div>
            ${group.owner === currentUser.username ? '<span class="crown">👑</span>' : ''}
        `;
        container.appendChild(div);
    });
}

function openCreateGroupModal() {
    document.getElementById('createGroupModal').classList.add('open');
    loadFriendsForGroupModal();
}
function closeCreateGroupModal() {
    document.getElementById('createGroupModal').classList.remove('open');
    document.getElementById('newGroupName').value = '';
    document.getElementById('newGroupDesc').value = '';
    document.getElementById('groupMemberCheckboxes').innerHTML = '';
    document.querySelector('input[name="groupType"][value="private"]').checked = true;
    document.getElementById('groupTypeSelect').value = 'private';
    document.getElementById('groupAvatarPreview').innerText = '👥';
}

function getGroupInviteLink() {
    const code = document.getElementById('groupInfoCode')?.innerText?.trim();
    if (!code) { showMeshtProblem('Код приглашения не найден.','Could not find the invitation code.'); return; }
    closeGroupInfoModal();
    showInviteCode(code, document.getElementById('groupInfoName')?.innerText || '', 'private');
}

function fallbackCopyLink(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0;';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    try { document.execCommand('copy'); } catch(e) {}
    document.body.removeChild(ta);
}

async function loadFriendsForGroupModal() {
    const token = localStorage.getItem('token');
    const friends = await (await fetch('/api/friends', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const container = document.getElementById('groupMemberCheckboxes');
    container.innerHTML = '';
    if (friends.length === 0) { container.innerHTML = '<div class="empty-hint">Нет друзей для добавления</div>'; return; }
    friends.forEach(f => {
        const label = document.createElement('label');
        label.className = 'member-checkbox-label';
        label.innerHTML = `<input type="checkbox" value="${escapeHtml(f.username)}"><span>${renderAvatar(f.avatar,28)} ${escapeHtml(f.username)}</span>`;
        container.appendChild(label);
    });
}

async function createGroup() {
    const name = document.getElementById('newGroupName').value.trim();
    if (!name) return showMeshtProblem('Введите название и повторите.','Enter a name and try again.','Нужно название','Name required');
    const description = document.getElementById('newGroupDesc').value.trim();
    const type = document.querySelector('input[name="groupType"]:checked').value;
    const avatar = document.getElementById('groupAvatarPreview').innerText;
    const members = [...document.querySelectorAll('#groupMemberCheckboxes input:checked')].map(cb => cb.value);
    const token = localStorage.getItem('token');
    const res = await fetch('/api/groups', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, body: JSON.stringify({ name, description, type, avatar, members }) });
    const data = await res.json();
    if (res.ok) {
        closeCreateGroupModal();
        socket.emit('join_group_room', data.group._id);
        loadGroups();
        switchGroupChat(data.group._id, data.group.name);
        setTimeout(() => showInviteCode(data.group.inviteCode, data.group.name, data.group.type), 300);
    } else meshtActionError(data?.error);
}

function showInviteCode(code, name, type) {
    document.getElementById('inviteCodeDisplay').innerText = code;
    document.getElementById('inviteCodeGroupName').innerText = name;
    document.getElementById('inviteCodeHint').innerText = type === 'public' ? 'Публичная группа. Код для прямого приглашения:' : 'Закрытая группа — только по коду:';
    document.getElementById('inviteCodeModal').classList.add('open');
}
function closeInviteModal() { document.getElementById('inviteCodeModal').classList.remove('open'); }
function copyInviteCode() {
    const code = document.getElementById('inviteCodeDisplay').innerText.trim();
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => {
            const btn = document.getElementById('copyCodeBtn');
            btn.innerText = '✓ Скопировано';
            setTimeout(() => btn.innerText = 'Скопировать', 2000);
        }).catch(() => fallbackCopy(code));
    } else {
        fallbackCopy(code);
    }
}

function copyGroupInfoCode() {
    const code = document.getElementById('groupInfoCode')?.innerText?.trim();
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => fallbackCopy(code));
    } else {
        fallbackCopy(code);
    }
}

function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0;';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    try {
        document.execCommand('copy');
        const btn = document.getElementById('copyCodeBtn');
        btn.innerText = '✓ Скопировано';
        setTimeout(() => btn.innerText = 'Скопировать', 2000);
    } catch(e) {}
    document.body.removeChild(ta);
}

async function joinByCode() {
    const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
    if (!code) return;
    const token = localStorage.getItem('token');
    const res = await fetch('/api/groups/join', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, body: JSON.stringify({ inviteCode: code }) });
    const data = await res.json();
    if (res.ok) {
        document.getElementById('joinCodeInput').value = '';
        socket.emit('join_group_room', data.group._id);
        loadGroups();
        switchGroupChat(data.group._id, data.group.name);
    } else meshtActionError(data?.error);
}

document.getElementById('searchGroupInput')?.addEventListener('input', async (e) => {
    const q = e.target.value;
    if (q.length < 1) { document.getElementById('publicGroupResults').innerHTML = ''; return; }
    const token = localStorage.getItem('token');
    const groups = await (await fetch(`/api/groups/public?q=${encodeURIComponent(q)}`, { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const container = document.getElementById('publicGroupResults');
    container.innerHTML = '';
    if (groups.length === 0) { container.innerHTML = '<div class="empty-hint">Ничего не найдено</div>'; return; }
    groups.forEach(group => {
        const div = document.createElement('div');
        div.className = 'user-item';
        div.innerHTML = `<span class="user-avatar">${escapeHtml(group.avatar || '👥')}</span>
            <div style="flex:1;"><div class="user-name">${escapeHtml(group.name)}</div><div style="font-size:11px;color:var(--text-secondary);">${group.members.length} участн.</div></div>
            <button class="friend-request-btn" data-id="${group._id}" data-name="${escapeHtml(group.name)}">Вступить</button>`;
        container.appendChild(div);
    });
    document.querySelectorAll('#publicGroupResults .friend-request-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const res = await fetch(`/api/groups/${btn.dataset.id}/join`, { method: 'POST', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } });
            const data = await res.json();
            if (res.ok) { btn.innerText = '✓'; btn.disabled = true; socket.emit('join_group_room', btn.dataset.id); loadGroups(); switchGroupChat(btn.dataset.id, btn.dataset.name); }
            else meshtActionError(data?.error);
        });
    });
});

async function showGroupInfo() {
    if (!currentGroupId) return;
    const token = localStorage.getItem('token');
    const groups = await (await fetch('/api/groups', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const group = groups.find(g => String(g._id) === String(currentGroupId));
    if (!group) return;
    const isOwner = group.owner === currentUser.username;

    document.getElementById('groupInfoAvatar').innerText = group.avatar || '👥';
    document.getElementById('groupInfoName').innerText = group.name;
    document.getElementById('groupInfoType').innerText = group.type === 'public' ? '🌍 Публичная' : '🔒 Закрытая';
    document.getElementById('groupInfoCode').innerText = group.inviteCode;

    const descEl = document.getElementById('groupInfoDesc');
    if (group.description) {
        descEl.innerText = group.description;
        descEl.style.display = 'block';
    } else {
        descEl.style.display = 'none';
    }

    document.getElementById('gpManageBtn').style.display = isOwner ? 'flex' : 'none';
    document.getElementById('gpLeaveBtn').style.display = !isOwner ? 'flex' : 'none';
    document.getElementById('gpAddMemberBtn').style.display = isOwner ? 'flex' : 'none';
    document.getElementById('gpMembersCount').innerText = group.members.length;

    // Fetch online status
    let userMap = {};
    try {
        const allUsers = await (await fetch('/api/users/all', { headers: { 'Authorization': `Bearer ${token}` } })).json();
        (Array.isArray(allUsers) ? allUsers : []).forEach(u => userMap[u.username] = u);
    } catch(e) {}

    document.getElementById('groupInfoMembers').innerHTML = group.members.map(m => {
        const u = userMap[m] || {};
        const avatar = u.avatar || '😀';
        const online = u.online;
        const isM = m === group.owner;
        const displayName = u.displayName || m;
        return `<div class="gp-member-item" style="cursor:pointer;" onclick="closeGroupInfoModal();openUserProfile('${escapeHtml(m)}')">
            <div class="gp-member-avatar${online ? ' online' : ''}">${renderAvatar(avatar, 36)}</div>
            <div class="gp-member-info">
                <span class="gp-member-name" style="color:${u.color || 'var(--text-primary)'};">${escapeHtml(displayName)}</span>
                <span class="gp-member-status">${online ? 'в сети' : 'не в сети'}</span>
            </div>
            ${isM ? '<span class="gp-member-role owner">владелец</span>' : ''}
        </div>`;
    }).join('');

    // Update mute button state
    const muteBtn = document.getElementById('gpMuteBtn');
    if (muteBtn) updateMuteBtn(muteBtn, mutedGroups.has(String(currentGroupId)));
    applyProfileBanner(document.querySelector('#groupInfoModal .gp-banner'), '', group.bannerColor);
    document.getElementById('groupInfoModal').classList.add('open');
}
function closeGroupInfoModal() { document.getElementById('groupInfoModal').classList.remove('open'); }
async function deleteGroup() {
    const id=currentGroupId;if(!id)return;
    const name=document.getElementById('groupInfoName')?.textContent?.trim()||'';
    const ok=await protectedMeshtAction('group-delete:'+id, {
        title:meshtUi('Удалить группу?','Delete group?'),
        message:meshtUi(`Группа «${name}» и её история будут удалены для всех участников навсегда.`,`The group “${name}” and its history will be permanently deleted for all members.`)
    },'/api/groups/'+encodeURIComponent(id));
    if(!ok)return;
    if(String(currentGroupId)===String(id)){closeGroupSettings();closeGroupInfoModal();closeChat();}
    loadGroups();
}
async function leaveGroup() {
    const id=currentGroupId;if(!id)return;
    const name=document.getElementById('groupInfoName')?.textContent?.trim()||'';
    const ok=await protectedMeshtAction('group-leave:'+id,{
        title:meshtUi('Выйти из группы?','Leave group?'),danger:false,
        message:meshtUi(`Вы перестанете получать сообщения из группы «${name}». Для возврата в закрытую группу понадобится приглашение.`,`You will stop receiving messages from “${name}”. A private group requires an invitation to rejoin.`),
        accept:meshtUi('Выйти','Leave')
    },'/api/groups/'+encodeURIComponent(id)+'/leave',{method:'POST'});
    if(!ok)return;
    if(String(currentGroupId)===String(id)){closeGroupInfoModal();closeChat();}
    loadGroups();
}

// ========== Профиль ==========
async function loadProfile() {
    const token = localStorage.getItem('token');
    const data = await (await fetch('/api/me', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const preview = document.getElementById('avatarPreview');
    if (preview) {
        if (isImgAvatar(data.avatar)) {
            preview.innerHTML = `<img src="${escapeHtml(data.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
            preview.dataset.photoUrl = data.avatar;
        } else {
            preview.innerText = data.avatar || '😀';
            delete preview.dataset.photoUrl;
        }
    }
    showNicknameColor(data.color || '#6ab0f3');
    const dn = document.getElementById('displayNameInput');
    if (dn) dn.value = data.displayName || '';
    const bio = document.getElementById('bioInput');
    if (bio) { bio.value = data.bio || ''; document.getElementById('bioCounter').textContent = `${(data.bio||'').length}/200`; }
    const bd = document.getElementById('birthdateInput');
    if (bd) bd.value = data.birthdate || '';
    const bdv = document.getElementById('birthdateVisible');
    if (bdv) bdv.checked = !!data.birthdateVisible;
}

async function updateProfile(avatar, color) {
    const token = localStorage.getItem('token');
    const displayName = document.getElementById('displayNameInput')?.value.trim() || '';
    const bio = document.getElementById('bioInput')?.value.trim() || '';
    const birthdate = document.getElementById('birthdateInput')?.value || '';
    const birthdateVisible = document.getElementById('birthdateVisible')?.checked || false;
    const res = await fetch('/api/me/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ avatar, color, displayName, bio, birthdate, birthdateVisible })
    });
    if (res.ok) {
        currentUser.avatar = avatar;
        currentUser.color = color;
        currentUser.displayName = displayName;
        // Update own entry in friends cache too
        if (window._friendsCache) {
            const self = window._friendsCache.find(f => f.username === currentUser.username);
            if (self) { self.displayName = displayName; self.avatar = avatar; }
        }
        document.querySelectorAll('.message.own .msg-sender').forEach(el => el.style.color = color);
        // Update friend list display names
        document.querySelectorAll('[data-chat-key]').forEach(el => {
            if (el.dataset.chatKey === `dm_${currentUser.username}`) {
                const nameEl = el.querySelector('.user-item-name');
                if (nameEl) nameEl.textContent = displayName || currentUser.username;
            }
        });
        showToast('Профиль обновлён');
    } else {
        showToast('Ошибка обновления', true);
    }
}

// ========== Emoji ==========
const emojiCategories = [
    { icon: '🕐', name: 'Недавние', emojis: [] }, // filled dynamically
    { icon: '😀', name: 'Смайлы', emojis: ['😀','😃','😄','😁','😆','😅','😂','🤣','🥲','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🤫','🤔','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬','🤥','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🤧','🥵','🥶','🥴','😵','🤯','🤠','🥳','🥸','😎','🤓','🧐','😕','🫤','😟','🙁','☹️','😮','😯','😲','😳','🥺','🫣','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','☠️','💩','🤡','👹','👺','👻','👽','👾','🤖'] },
    { icon: '👋', name: 'Жесты', emojis: ['👋','🤚','🖐️','✋','🖖','🤙','💪','🦾','🖕','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','✍️','💅','🤳','💪','🦵','🦶','👂','🦻','👃','🫀','🫁','🧠','🦷','🦴','👀','👁️','👅','👄'] },
    { icon: '🐶', name: 'Животные', emojis: ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐽','🐸','🐵','🙈','🙉','🙊','🐒','🦆','🐔','🐧','🐦','🐤','🦅','🦉','🦇','🐺','🐗','🐴','🦄','🐝','🐛','🦋','🐌','🐞','🐜','🦟','🦗','🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦞','🦀','🐡','🐟','🐬','🐳','🦈','🐊','🐅','🐆','🦓','🦍','🐘','🦛','🦏','🐪','🐫','🦒','🦘','🦬','🐃','🐂','🐄','🐎','🐖','🐏','🐑','🦙','🐐','🦌','🐕','🐩','🦮','🐈','🐓','🦃','🦤','🦚','🦜','🦢','🦩','🕊️','🐇','🦝','🦨','🦡','🦦','🦥','🐁','🐀','🐿️','🦔'] },
    { icon: '🍎', name: 'Еда', emojis: ['🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🍆','🥑','🥦','🥬','🥒','🌶️','🫑','🌽','🥕','🧄','🧅','🥔','🍠','🥐','🥯','🍞','🥖','🥨','🧀','🥚','🍳','🧈','🥞','🧇','🥓','🥩','🍗','🍖','🌭','🍔','🍟','🍕','🫓','🥙','🥗','🥘','🫕','🍝','🍜','🍲','🍛','🍣','🍱','🥟','🦪','🍤','🍙','🍚','🍘','🍥','🥮','🍢','🧆','🥜','🫘','🌰','🍡','🧁','🎂','🍰','🍮','🍭','🍬','🍫','🍿','🍩','🍪','🌰','🍯','🧃','🥤','🧋','☕','🍵','🧉','🍺','🍻','🥂','🍷','🥃','🍸','🍹','🍾'] },
    { icon: '⚽', name: 'Спорт', emojis: ['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🥏','🎱','🪀','🏓','🏸','🏒','🥊','🥋','🎽','🛹','🛼','🛷','⛸️','🏂','🪂','🏋️','🤸','🤺','🏇','⛷️','🏊','🚴','🏆','🥇','🥈','🥉','🏅','🎗️','🎟️','🎫','🎮','🕹️','🎲','♟️','🎯','🎳','🎰','🎪'] },
    { icon: '🚗', name: 'Транспорт', emojis: ['🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🏍️','🛵','🚲','🛴','🛺','🚨','🚔','🚍','🚘','🚖','✈️','🚀','🛸','🚁','🛶','⛵','🚤','🛥️','🛳️','⛴️','🚢','🚂','🚃','🚄','🚅','🚆','🚇','🚈','🚉','🚊','🚝','🚞','🚋','🚌','🚍','🚎','🏁','🚏','🛣️','🛤️'] },
    { icon: '💡', name: 'Объекты', emojis: ['💡','🔦','🕯️','🪔','💰','💴','💵','💶','💷','💸','💳','🪙','💹','✉️','📧','📨','📩','📪','📫','📬','📭','📮','🗳️','✏️','✒️','🖋️','🖊️','📝','📁','📂','🗂️','📅','📆','🗒️','🗓️','📇','📈','📉','📊','📋','📌','📍','🗺️','📎','🖇️','📏','📐','✂️','🗃️','🗄️','🗑️','🔒','🔓','🔏','🔐','🔑','🗝️','🔨','🪓','⛏️','🔧','🔩','🪛','🔫','🛡️','🪚','🔬','🔭','📡','💊','💉','🩺','🩹','🩻','🩼','🪜','🧲','🔮','🧿','🪬','🪄','🎩','🎭','🎨','🖼️','🎰','🎯','🎳','🎮','🕹️'] },
    { icon: '❤️', name: 'Символы', emojis: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','☮️','✝️','☪️','🕉️','✡️','🔯','🕎','☯️','☦️','🛐','⛎','♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓','🆔','⚛️','🉑','☢️','☣️','📴','📳','🈶','🈚','🈸','🈺','🈷️','✴️','🆚','💮','🉐','㊙️','㊗️','🈴','🈵','🈹','🈲','🅰️','🅱️','🆎','🆑','🅾️','🆘','❌','⭕','🛑','⛔','📛','🚫','💯','❗','❕','❓','❔','‼️','⁉️','🔅','🔆','〽️','⚠️','🚸','🔱','⚜️','🔰','♻️','✅','🈯','💹','❎','🌐','💠','Ⓜ️','🌀','💤','🏧','🚾','♿','🅿️','🛗','🈳','🈹','🚳','🚭','🚯','🚱','🚷','📵','🔞','🔕','🔇','🔈','🔉','🔊','📣','📢','💬','💭','🗯️','♐','🔔','🔕','🎵','🎶','✨','🌟','⭐','🔥','💫','🌈'] },
];

const recentEmojis = JSON.parse(localStorage.getItem('recentEmojis') || '[]');

function addRecentEmoji(emoji) {
    const idx = recentEmojis.indexOf(emoji);
    if (idx > -1) recentEmojis.splice(idx, 1);
    recentEmojis.unshift(emoji);
    if (recentEmojis.length > 24) recentEmojis.pop();
    localStorage.setItem('recentEmojis', JSON.stringify(recentEmojis));
    emojiCategories[0].emojis = recentEmojis;
}

function initEmojiPicker() {
    const panel = document.getElementById('emojiPickerPanel');
    const toggleBtn = document.getElementById('emojiToggleBtn');
    const input = document.getElementById('messageInput');

    // Rebuild panel HTML for TG-style
    panel.innerHTML = `
        <div class="ep-cats" id="epCats"></div>
        <div class="ep-body" id="epBody"></div>
    `;

    emojiCategories[0].emojis = recentEmojis;

    const catsEl = document.getElementById('epCats');
    const bodyEl = document.getElementById('epBody');

    // Build category buttons
    emojiCategories.forEach((cat, i) => {
        const btn = document.createElement('button');
        btn.className = 'ep-cat-btn' + (i === 0 ? ' active' : '');
        btn.title = cat.name;
        btn.innerText = cat.icon;
        btn.onclick = () => {
            const section = bodyEl.querySelector(`[data-cat="${i}"]`);
            if (section) section.scrollIntoView({ behavior: MeshtPreferences.chooseMotion() ? 'instant' : 'smooth', block: 'start' });
            document.querySelectorAll('.ep-cat-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        };
        catsEl.appendChild(btn);
    });

    // Build scrollable body with sections
    emojiCategories.forEach((cat, i) => {
        const section = document.createElement('div');
        section.className = 'ep-section';
        section.dataset.cat = i;

        if (cat.emojis.length === 0 && i === 0) {
            section.innerHTML = '<div class="ep-empty">Нет недавних</div>';
        } else {
            const label = document.createElement('div');
            label.className = 'ep-section-label';
            label.innerText = cat.name;
            section.appendChild(label);

            const grid = document.createElement('div');
            grid.className = 'ep-grid';
            cat.emojis.forEach(emoji => {
                const span = document.createElement('span');
                interactiveRow(span);
                span.innerText = emoji;
                span.onclick = () => {
                    input.value += emoji;
                    input.focus();
                    addRecentEmoji(emoji);
                };
                grid.appendChild(span);
            });
            section.appendChild(grid);
        }
        bodyEl.appendChild(section);
    });

    // Scroll spy - update active cat button
    bodyEl.addEventListener('scroll', () => {
        const sections = bodyEl.querySelectorAll('.ep-section');
        let current = 0;
        sections.forEach((s, i) => {
            if (s.offsetTop <= bodyEl.scrollTop + 10) current = i;
        });
        document.querySelectorAll('.ep-cat-btn').forEach((b, i) => b.classList.toggle('active', i === current));
    }, { passive: true });

    // Toggle
    toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        panel.classList.toggle('open');
        if (panel.classList.contains('open')) {
            // Refresh recent
            emojiCategories[0].emojis = recentEmojis;
            const firstSection = bodyEl.querySelector('[data-cat="0"]');
            if (firstSection) {
                const grid = firstSection.querySelector('.ep-grid');
                if (grid) {
                    grid.innerHTML = '';
                    recentEmojis.forEach(emoji => {
                        const span = document.createElement('span');
                        interactiveRow(span);
                        span.innerText = emoji;
                        span.onclick = () => { input.value += emoji; input.focus(); addRecentEmoji(emoji); };
                        grid.appendChild(span);
                    });
                } else if (recentEmojis.length > 0) {
                    firstSection.innerHTML = '';
                    const label = document.createElement('div'); label.className = 'ep-section-label'; label.innerText = emojiCategories[0].name;
                    const grid2 = document.createElement('div'); grid2.className = 'ep-grid';
                    recentEmojis.forEach(emoji => { const span = document.createElement('span'); interactiveRow(span); span.innerText = emoji; span.onclick = () => { input.value += emoji; input.focus(); addRecentEmoji(emoji); }; grid2.appendChild(span); });
                    firstSection.appendChild(label); firstSection.appendChild(grid2);
                }
            }
        }
    });
    document.addEventListener('click', (e) => { if (!panel.contains(e.target) && e.target !== toggleBtn) panel.classList.remove('open'); });
}


function initAvatarPicker() {
    const avatarPreview = document.getElementById('avatarPreview');
    const pickerBtn = document.getElementById('pickAvatarBtn');
    const panel = document.getElementById('avatarEmojiPanel');
    const catsContainer = document.getElementById('avatarEmojiCategories');
    const grid = document.getElementById('avatarEmojiGrid');
    if (!avatarPreview || !pickerBtn) return;

    // Rebuild avatar emoji panel TG-style
    panel.innerHTML = `
        <div class="ep-cats" id="avEpCats"></div>
        <div class="ep-body" id="avEpBody"></div>
    `;
    const avCats = document.getElementById('avEpCats');
    const avBody = document.getElementById('avEpBody');
    emojiCategories.forEach((cat, i) => {
        const btn = document.createElement('button');
        btn.className = 'ep-cat-btn' + (i === 0 ? ' active' : '');
        btn.title = cat.name; btn.innerText = cat.icon;
        btn.onclick = () => {
            document.querySelectorAll('#avEpCats .ep-cat-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            avBody.querySelector(`[data-acat="${i}"]`)?.scrollIntoView({ behavior: MeshtPreferences.chooseMotion() ? 'instant' : 'smooth', block: 'start' });
        };
        avCats.appendChild(btn);
    });
    emojiCategories.forEach((cat, i) => {
        const sec = document.createElement('div');
        sec.dataset.acat = i;
        if (cat.emojis.length === 0) { sec.innerHTML = '<div class="ep-empty">Нет недавних</div>'; avBody.appendChild(sec); return; }
        const lbl = document.createElement('div'); lbl.className = 'ep-section-label'; lbl.innerText = cat.name;
        const g = document.createElement('div'); g.className = 'ep-grid';
        cat.emojis.forEach(e => {
            const span = document.createElement('span'); span.innerText = e;
            span.onclick = () => {
                avatarPreview.innerHTML = '';
                avatarPreview.innerText = e;
                delete avatarPreview.dataset.photoUrl;
                panel.classList.remove('open');
            };
            g.appendChild(span);
        });
        sec.appendChild(lbl); sec.appendChild(g); avBody.appendChild(sec);
    });
    avBody.addEventListener('scroll', () => {
        const secs = avBody.querySelectorAll('[data-acat]');
        let cur = 0;
        secs.forEach((s, i) => { if (s.offsetTop <= avBody.scrollTop + 10) cur = i; });
        document.querySelectorAll('#avEpCats .ep-cat-btn').forEach((b, i) => b.classList.toggle('active', i === cur));
    }, { passive: true });

    pickerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = panel.style.display === 'flex';
        panel.style.display = isOpen ? 'none' : 'flex';
    });
    document.addEventListener('click', (e) => {
        if (!panel.contains(e.target) && e.target !== pickerBtn) panel.style.display = 'none';
    });

    // Photo upload - open file dialog via JS, no label wrapper
    const photoBtn = document.getElementById('uploadPhotoBtn');
    const photoInput = document.getElementById('avatarPhotoInput');
    if (photoBtn && photoInput) {
        photoBtn.addEventListener('click', () => photoInput.click());
        photoInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            photoInput.value = ''; // reset so same file can be re-selected
            const reader = new FileReader();
            reader.onload = (ev) => openAvatarCropper(ev.target.result, (dataUrl) => {
                avatarPreview.innerHTML = `<img src="${dataUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
                avatarPreview.dataset.photoUrl = dataUrl;
            });
            reader.readAsDataURL(file);
        });
    }
}

// ========== Утилиты ==========
function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
}
// ===== Photo Cropper (TG-style) =====
function openAvatarCropper(src, onDone) {
    document.getElementById('avatarCropperOverlay')?.close();
    const overlay = document.createElement('dialog');
    overlay.id = 'avatarCropperOverlay';
    overlay.setAttribute('aria-labelledby','cropHeading');
    overlay.innerHTML = `
        <section><small>MESHT / ФОТОАТЕЛЬЕ</small><h2 id="cropHeading">Кадрирование</h2>
            <div id="cropViewport" tabindex="0" role="group" aria-label="Область кадрирования: перемещайте фото пальцем или стрелками">
                <canvas id="cropCanvas"></canvas><i aria-hidden="true"></i>
            </div>
            <label for="cropZoom">Масштаб</label><input type="range" id="cropZoom" min="0" max="100" value="0">
            <footer><button type="button" id="cropCancel">Отмена</button><button type="button" id="cropApply" disabled>Применить</button></footer>
        </section>`;
    document.body.appendChild(overlay);overlay.showModal();
    overlay.addEventListener('close',()=>overlay.remove(),{once:true});
    overlay.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
    overlay.addEventListener('cancel',e=>{ e.preventDefault();document.getElementById('cropCancel')?.click(); });

    const viewport = document.getElementById('cropViewport');
    const canvas = document.getElementById('cropCanvas');
    const zoomSlider = document.getElementById('cropZoom');
    const ctx = canvas.getContext('2d');

    const imgEl = new Image();
    imgEl.onload = () => {init();overlay.querySelector('#cropApply').disabled=false;};
    imgEl.src = src;

    // State — all in "canvas pixel" space (canvas is square, 512x512)
    const OUT = 512;
    canvas.width = OUT; canvas.height = OUT;

    let iw, ih, minScale, scale, tx, ty;
    let dragging = false, lastX, lastY;

    function init() {
        iw = imgEl.naturalWidth; ih = imgEl.naturalHeight;
        // minScale: image fills the square
        minScale = Math.max(OUT / iw, OUT / ih);
        scale = minScale;
        // center
        tx = (OUT - iw * scale) / 2;
        ty = (OUT - ih * scale) / 2;
        draw();
    }

    function clamp() {
        const dw = iw * scale, dh = ih * scale;
        tx = Math.min(0, Math.max(tx, OUT - dw));
        ty = Math.min(0, Math.max(ty, OUT - dh));
    }

    function draw() {
        clamp();
        ctx.clearRect(0, 0, OUT, OUT);
        ctx.drawImage(imgEl, tx, ty, iw * scale, ih * scale);
    }

    zoomSlider.addEventListener('input', () => {
        const maxScale = minScale * 3;
        const t = zoomSlider.value / 100;
        const newScale = minScale + (maxScale - minScale) * t;
        // zoom towards center
        const cx = OUT / 2, cy = OUT / 2;
        tx = cx - (cx - tx) * (newScale / scale);
        ty = cy - (cy - ty) * (newScale / scale);
        scale = newScale;
        draw();
    });

    function getPos(e) {
        const r=viewport.getBoundingClientRect();return [(e.clientX-r.left)*OUT/r.width,(e.clientY-r.top)*OUT/r.height];
    }
    viewport.onpointerdown = e => { if(!iw)return; e.preventDefault(); dragging=true; viewport.setPointerCapture(e.pointerId);[lastX,lastY]=getPos(e); };
    viewport.onpointermove = e => { if(!dragging)return;const [x,y]=getPos(e);tx+=x-lastX;ty+=y-lastY;lastX=x;lastY=y;draw(); };
    viewport.onpointerup = viewport.onpointercancel = ()=>{ dragging=false; };
    viewport.onkeydown = e => {
        if(!iw||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
        e.preventDefault();const step=e.shiftKey?16:4;
        if(e.key==='ArrowLeft')tx-=step;if(e.key==='ArrowRight')tx+=step;
        if(e.key==='ArrowUp')ty-=step;if(e.key==='ArrowDown')ty+=step;draw();
    };
    document.getElementById('cropCancel').onclick = () => overlay.close();
    document.getElementById('cropApply').onclick = () => {
        // Output 256x256
        const out = document.createElement('canvas');
        out.width = 256; out.height = 256;
        const octx = out.getContext('2d');
        // Draw from our main canvas (already cropped square)
        octx.drawImage(canvas, 0, 0, 256, 256);
        const dataUrl = out.toDataURL('image/jpeg', 0.9);
        overlay.close(); onDone(dataUrl);
    };
}

function isImgAvatar(avatar) {
    return avatar && (avatar.startsWith('data:') || avatar.startsWith('http') || avatar.startsWith('/'));
}
function renderAvatar(avatar, size = 40) {
    if (isImgAvatar(avatar)) {
        return `<img src="${escapeHtml(avatar)}" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;flex-shrink:0;" alt="">`;
    }
    return `<span class="user-avatar" style="font-size:${Math.round(size*0.5)}px;width:${size}px;height:${size}px;">${escapeHtml(avatar || '😀')}</span>`;
}

function notify() { document.title = '✉️ Новое'; setTimeout(() => document.title = 'Мессенджер', 2000); }

// ========== Typing ==========
let typingTimer;
document.getElementById('messageInput').addEventListener('input', () => {
    if (typingTimer) clearTimeout(typingTimer);
    if (!socket) return;
    if (currentGroupId) socket.emit('typing', { groupId: currentGroupId });
    else if (currentChat) socket.emit('typing', { to: currentChat });
    typingTimer = setTimeout(() => {}, 1500);
});

// ========== Вкладки ==========
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tabId = btn.dataset.tab;
        updateSection(tabId);
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        document.getElementById(`${tabId}-tab`).classList.add('active');
        if (tabId === 'friends') loadFriends();
        if (tabId === 'requests') loadFriendRequests();
        if (tabId === 'groups') loadGroups();
        if (tabId === 'settings') initThemePanel();
    });
});
// ===== TOAST =====
function showToast(text, isError = false) {
    const existing = document.getElementById('toastMsg');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.id = 'toastMsg';
    t.innerText = text;
    t.style.cssText = `position:fixed; bottom:28px; left:50%; transform:translateX(-50%);
        background:${isError ? '#ef4444' : 'var(--accent)'}; color:#fff;
        padding:10px 22px; border-radius:20px; font-size:13px; font-weight:500;
        z-index:99999; box-shadow:0 4px 20px rgba(0,0,0,0.3);
        animation:fadeInUp 0.2s ease;`;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2500);
}
// Only the colour is edited in settings. Profile fields have their own editor.
const colorInput = document.getElementById('colorInput');
const nickColorHex = document.getElementById('nickColorHex');
const nickColorChannels = ['nickRed','nickGreen','nickBlue'].map(id => document.getElementById(id));
function nicknameHex(value) {
    const raw = value.trim().replace(/^#/, '').toLowerCase();
    return /^[0-9a-f]{6}$/.test(raw) ? '#' + raw : '';
}
function showNicknameColor(value, preserveHex = false) {
    value = nicknameHex(value) || '#6ab0f3';
    if (colorInput.value !== value) colorInput.value = value;
    if (!preserveHex) nickColorHex.value = value;
    nickColorHex.removeAttribute('aria-invalid');
    nickColorChannels.forEach((slider, i) => { slider.value = parseInt(value.slice(1+i*2,3+i*2),16); });
    document.querySelector('#settingsPanel .color-preview').style.background = value;
    document.querySelector('#settingsPanel .color-hex').textContent = value;
    document.querySelectorAll('#settingsPanel .color-preset').forEach(swatch => {
        const active = swatch.dataset.color === value;
        swatch.classList.toggle('active', active);
        swatch.setAttribute('aria-pressed', String(active));
    });
}
colorInput.addEventListener('input', () => showNicknameColor(colorInput.value));
nickColorHex.addEventListener('input', () => {
    const color = nicknameHex(nickColorHex.value);
    if (color) showNicknameColor(color, true);
    else nickColorHex.setAttribute('aria-invalid', 'true');
});
nickColorHex.addEventListener('change', () => {
    const color = nicknameHex(nickColorHex.value);
    if (color) showNicknameColor(color);
});
nickColorChannels.forEach(slider => slider.addEventListener('input', () => {
    showNicknameColor('#' + nickColorChannels.map(ch => Number(ch.value).toString(16).padStart(2,'0')).join(''));
}));
document.querySelectorAll('#settingsPanel .color-preset').forEach(swatch => {
    interactiveRow(swatch);
    swatch.setAttribute('aria-label', 'Цвет ' + swatch.dataset.color);
    swatch.onclick = () => showNicknameColor(swatch.dataset.color);
});
document.getElementById('saveProfileBtn').addEventListener('click', async () => {
    const color = nicknameHex(nickColorHex.value);
    if (!color) {
        nickColorHex.focus();
        return showToast('Введите шесть знаков цвета, например #6ab0f3', true);
    }
    const response = await apiFetch('/api/me/update', { method: 'POST', body: JSON.stringify({ color }) });
    if (!response?.ok) return showToast('Не удалось сохранить цвет', true);
    if (currentUser) currentUser.color = color;
    showToast('Цвет ника сохранён');
});

// ========== Загрузка файла ==========
document.getElementById('imageUploadInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) { sendImage(file); e.target.value = ''; }
});

// ========== Старт ==========
// ========== ТЕМЫ ==========
function initThemePanel() {
    const {themes, select} = window.MeshtThemes;
    const english = currentLang === 'en';
    window.MeshtWallpapers?.mount(english);
    for (const id of ['themeGrid', 'themeGrid2']) {
        const grid = document.getElementById(id);
        if (!grid) continue;
        // Both views retain their keyboard focus, expanded group and selection on re-entry.
        if (grid.dataset.lang === currentLang) continue;
        const previous = grid.querySelector('details');
        const active = document.documentElement.dataset.theme;
        const earlier = document.createElement('details');
        earlier.className = 'theme-legacy';
        earlier.open = previous ? previous.open : themes.some(theme => theme.id === active && !theme.collection);
        const summary = document.createElement('summary');
        summary.textContent = english ? 'Earlier themes · 6' : 'Прежние темы · 6';
        const shelf = document.createElement('div');
        shelf.className = 'theme-legacy-grid';
        earlier.append(summary, shelf);
        const all = document.createDocumentFragment();
        for (const theme of themes) {
            const card = document.createElement('button');
            card.type = 'button';
            if (theme.collection) {
                card.dataset.edition = theme.id;
                card.style.setProperty('--sample-plate', `url('/plates/${theme.id}.svg')`);
            }
            card.dataset.theme = card.dataset.themeId = theme.id;
            card.className = 'theme-card' + (theme.id === active ? ' active' : '');
            card.setAttribute('aria-pressed', String(theme.id === active));
            card.addEventListener('click', () => select(theme.id));
            for (const prop of ['side','page','ink']) card.style.setProperty('--sample-' + prop, theme[prop]);
            const preview = document.createElement('span');
            preview.className = 'theme-preview';
            preview.setAttribute('aria-hidden', 'true');
            preview.innerHTML = '<span class="theme-preview-sidebar"></span><span class="theme-preview-main"><span class="theme-preview-msg other"></span><span class="theme-preview-msg own"></span></span>';
            const label = document.createElement('span');
            label.className = 'theme-name';
            label.textContent = english ? theme.english : theme.name;
            card.append(preview, label);
            (theme.collection ? all : shelf).append(card);
        }
        all.append(earlier);
        grid.replaceChildren(all);
        grid.setAttribute('aria-label', english ? 'Appearance' : 'Тема оформления');
        grid.dataset.lang = currentLang;
    }
}

window.onload = () => {
    document.getElementById('splashScreen')?.remove();
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    if (token && savedUser) {
        currentUser = JSON.parse(savedUser);
        authDiv.style.display = 'none'; chatDiv.style.display = 'flex';
        initSocket(token); loadFriends(); loadFriendRequests(); loadGroups(); loadProfile(); loadUnread();
        const isAdmin = currentUser.isAdmin === true;
const userInfoEl = document.getElementById('userInfo');
if (userInfoEl) userInfoEl.innerHTML = `👤 ${currentUser.username}`;
if (isAdmin) {
    document.getElementById('burgerUsername').textContent = (currentUser.displayName || currentUser.username) + ' ⚙️';
}        document.querySelector('.chat-title').innerText = 'Выберите чат';
        document.getElementById('messageInput').placeholder = 'Выберите чат...';
        initAvatarPicker();
        initThemePanel();
        if (window.innerWidth <= 768) sidebar.classList.add('open');
        // On mobile, show sidebar (chat list) on startup
        if (window.innerWidth <= 768) {
            document.getElementById('noChatSelected').style.display = 'none';
        }
    }
    // Only the explicit opt-in button in Settings may request system notification permission.
    restoreSoundPref();
    initEmojiPicker();

};

document.getElementById('sendBtn').onclick = sendMessage;
document.getElementById('messageInput').addEventListener('keydown', (e) => {
    if (MeshtPreferences.sendWithEnter(e) && !editingMsgId) { e.preventDefault(); sendMessage(); }
});
document.getElementById('logoutBtn').onclick = logout;

// ========== WebRTC Звонки ==========
let peerConnection = null;
let localStream = null;
let callWith = null;
let isMuted = false;
let iceCandidateQueue = [];

async function loadIceConfig() {
    const fallback = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
    try {
        const res = await apiFetch('/api/rtc-config', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (!res?.ok) return fallback;
        const data = await res.json();
        return Array.isArray(data.iceServers) && data.iceServers.length ? { iceServers: data.iceServers } : fallback;
    } catch { return fallback; }
}

async function flushIceCandidates() {
    while (iceCandidateQueue.length) {
        const c = iceCandidateQueue.shift();
        try { await peerConnection.addIceCandidate(new RTCIceCandidate(c)); } catch(e) {}
    }
}

let callTimerInterval = null;
let callSeconds = 0;

function startCallTimer() {
    callSeconds = 0;
    document.getElementById('callTimer').style.display = 'block';
    callTimerInterval = setInterval(() => {
        callSeconds++;
        const m = Math.floor(callSeconds / 60);
        const s = String(callSeconds % 60).padStart(2, '0');
        document.getElementById('callTimer').innerText = `${m}:${s}`;
    }, 1000);
}

function stopCallTimer() {
    clearInterval(callTimerInterval);
    callTimerInterval = null;
    document.getElementById('callTimer').style.display = 'none';
    document.getElementById('callTimer').innerText = '0:00';
}

function showCallOverlay(username, avatar, status, showAccept) {
    const portrait = document.getElementById('callAvatar');
    const friend = window._friendsCache?.find(person => person.username === username);
    const picture = friend?.avatar || avatar;
    if (isImgAvatar(picture)) {
        const image = new Image(80, 80);
        image.alt = '';
        image.src = picture;
        portrait.replaceChildren(image);
    } else {
        portrait.textContent = picture || '😀';
    }
    const mute = document.getElementById('callMuteBtn');
    document.getElementById('callMuteLabel').textContent = 'Микрофон';
    mute.classList.remove('muted');
    mute.setAttribute('aria-label', 'Выключить микрофон');
    document.getElementById('callUsername').innerText = friend?.displayName || username;
    document.getElementById('callStatus').innerText = status;
    document.getElementById('callAcceptBtn').style.display = showAccept ? 'flex' : 'none';
    document.getElementById('callMuteBtn').style.display = 'none';
    document.getElementById('callTimer').style.display = 'none';
    document.getElementById('callOverlay').style.display = 'flex';
    document.getElementById(showAccept ? 'callAcceptBtn' : 'callEndBtn').focus();
}

function hideCallOverlay() {
    document.getElementById('callOverlay').style.display = 'none';
}

async function startCall(username) {
    iceCandidateQueue = [];
    callWith = username;
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    peerConnection = new RTCPeerConnection(await loadIceConfig());
    localStream.getTracks().forEach(t => peerConnection.addTrack(t, localStream));
    peerConnection.ontrack = (e) => {
        document.getElementById('remoteAudio').srcObject = e.streams[0];
    };
    peerConnection.onicecandidate = (e) => {
        if (e.candidate) socket.emit('call_ice', { to: callWith, candidate: e.candidate });
    };
    peerConnection.onconnectionstatechange = () => {
        const state = peerConnection?.connectionState;
        if (state === 'connected') {
            document.getElementById('callStatus').innerText = '';
            document.getElementById('callMuteBtn').style.display = 'flex';
            startCallTimer();
        }
        if (state === 'failed' || state === 'disconnected') {
            document.getElementById('callStatus').innerText = 'Соединение прервано';
            setTimeout(cleanupCall, 2000);
        }
    };
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    socket.emit('call_user', { to: username, offer });
    showCallOverlay(username, '📞', 'Вызов...', false);
}

async function acceptCall() {
    document.getElementById('callAcceptBtn').style.display = 'none';
    document.getElementById('callEndBtn').focus();
    document.getElementById('callAcceptLabel').style.display = 'none';
    document.getElementById('callMuteLabel').style.display = 'none';
    document.getElementById('callStatus').innerText = 'Соединение...';
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    localStream.getTracks().forEach(t => peerConnection.addTrack(t, localStream));
    peerConnection.ontrack = (e) => {
        document.getElementById('remoteAudio').srcObject = e.streams[0];
    };
    peerConnection.onconnectionstatechange = () => {
        const state = peerConnection?.connectionState;
        if (state === 'connected') {
            document.getElementById('callStatus').innerText = 'Звонок';
            document.getElementById('callMuteBtn').style.display = 'flex';
        }
        if (state === 'failed' || state === 'disconnected') {
            document.getElementById('callStatus').innerText = 'Соединение прервано';
            setTimeout(cleanupCall, 2000);
        }
    };
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    await flushIceCandidates();
    socket.emit('call_answer', { to: callWith, answer });
}

function endCall() {
    if (callWith) socket.emit('call_end', { to: callWith });
    cleanupCall();
}

function cleanupCall() {
    stopCallTimer();
    peerConnection?.close();
    peerConnection = null;
    localStream?.getTracks().forEach(t => t.stop());
    localStream = null;
    callWith = null;
    isMuted = false;
    document.getElementById('remoteAudio').srcObject = null;
    hideCallOverlay();
}

function toggleMute() {
    if (!localStream) return;
    isMuted = !isMuted;
    localStream.getAudioTracks().forEach(t => t.enabled = !isMuted);
    document.getElementById('callMuteBtn').classList.toggle('muted', isMuted);
    document.getElementById('callMuteBtn').setAttribute('aria-label', isMuted ? 'Включить микрофон' : 'Выключить микрофон');
    document.getElementById('callMuteLabel').innerText = isMuted ? 'Без звука' : 'Микрофон';
}

// ========== АДМИН ПАНЕЛЬ ==========
async function openAdminPanel() {
    const token = localStorage.getItem('token');
    const panel = document.getElementById('adminPanel');
    panel.style.display = 'flex';

    // Статистика
    const stats = await (await fetch('/api/admin/stats', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    document.getElementById('adminStats').innerHTML = [
        { label: 'Пользователей', value: stats.usersCount, icon: '👤' },
        { label: 'Групп', value: stats.groupsCount, icon: '👥' },
        { label: 'Сообщений', value: stats.messagesCount, icon: '💬' }
    ].map(s => `
        <div style="background:rgba(255,255,255,0.04); border-radius:10px; padding:12px; text-align:center; border:1px solid rgba(255,255,255,0.06);">
            <div style="font-size:24px;">${s.icon}</div>
            <div style="font-size:20px; font-weight:700; color:var(--text-primary);">${s.value}</div>
            <div style="font-size:11px; color:var(--text-secondary);">${s.label}</div>
        </div>
    `).join('');

    // Пользователи
    const users = await (await fetch('/api/admin/users', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    document.getElementById('adminUsersList').innerHTML = users.map(u => `
        <div style="display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:8px; background:rgba(255,255,255,0.03); margin-bottom:4px;">
            <span style="font-size:20px;">${renderAvatar(u.avatar,32)}</span>
            <span style="flex:1; font-size:13px; color:var(--text-primary);">${escapeHtml(u.username)}</span>
            <span style="font-size:11px; color:${u.online ? '#22c55e' : 'var(--text-secondary)'};">${u.online ? '● online' : 'ofline'}</span>
            ${u.username !== currentUser.username ? `<button onclick="adminDeleteUser('${escapeHtml(u.username)}')" style="background:rgba(239,68,68,0.1); border:none; color:#ef4444; border-radius:6px; padding:3px 8px; cursor:pointer; font-size:12px;">🗑</button>` : '<span style="font-size:11px; color:gold;">👑</span>'}
        </div>
    `).join('');

    // Группы
    const groups = await (await fetch('/api/admin/groups', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    document.getElementById('adminGroupsList').innerHTML = groups.length === 0 ? '<div style="color:var(--text-secondary); font-size:13px;">Нет групп</div>' : groups.map(g => `
        <div style="display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:8px; background:rgba(255,255,255,0.03); margin-bottom:4px;">
            <span style="font-size:20px;">${g.avatar || '👥'}</span>
            <span style="flex:1; font-size:13px; color:var(--text-primary);">${escapeHtml(g.name)}</span>
            <span style="font-size:11px; color:var(--text-secondary);">${g.members?.length || 0} уч.</span>
            <button onclick="adminDeleteGroup('${g._id}')" style="background:rgba(239,68,68,0.1); border:none; color:#ef4444; border-radius:6px; padding:3px 8px; cursor:pointer; font-size:12px;">🗑</button>
        </div>
    `).join('');
}

async function adminDeleteUser(username) {
    if(await protectedMeshtAction('admin-user:'+username,{
        title:meshtUi('Удалить пользователя?','Delete user?'),
        message:meshtUi(`Аккаунт «${username}» будет удалён. Это действие нельзя отменить.`,`The account “${username}” will be deleted. This cannot be undone.`)
    },'/api/admin/users/'+encodeURIComponent(username)))openAdminPanel();
}
async function adminDeleteGroup(id) {
    if(await protectedMeshtAction('admin-group:'+id,{
        title:meshtUi('Удалить группу?','Delete group?'),
        message:meshtUi('Группа и её история будут удалены для всех участников.','The group and its history will be deleted for all members.')
    },'/api/admin/groups/'+encodeURIComponent(id))){openAdminPanel();loadGroups();}
}

// ===== CHAT DROPDOWN MENU =====
function toggleChatMenu() {
    const dropdown = document.getElementById('chatDropdown');
    const btn = document.getElementById('chatMenuBtn');
    const messages = document.getElementById('messages');
    if (dropdown.classList.contains('open')) {
        dropdown.classList.remove('open');
        messages.classList.remove('menu-open');
        return;
    }
    const rect = btn.getBoundingClientRect();
    dropdown.style.top = (rect.bottom + 6) + 'px';
    dropdown.style.right = (window.innerWidth - rect.right) + 'px';
    dropdown.classList.add('open');
    messages.classList.add('menu-open');
}
function closeChatMenu() {
    document.getElementById('chatDropdown').classList.remove('open');
    document.getElementById('messages').classList.remove('menu-open');
}
document.addEventListener('click', (e) => {
    if (!e.target.closest('#chatMenuWrap')) closeChatMenu();
});

// All application confirmations use the same accessible, themed window.
const meshtUi=(ru,en)=>currentLang==='en'?en:ru;
const protectedMeshtActions=new Set();
function showMeshtProblem(ru,en,title,otherTitle) {
    const message=en?meshtUi(ru,en):ru;
    return MeshtDialog.notice({key:'notice:'+message,title:title?meshtUi(title,otherTitle):meshtUi('Не удалось выполнить действие','Action not completed'),message});
}
async function protectedMeshtAction(key, options, path, init={method:'DELETE'}) {
    const user=localStorage.getItem('token');
    if(!user || protectedMeshtActions.has(key))return false;
    protectedMeshtActions.add(key);
    try{
        const ok=await MeshtDialog.confirm({key,danger:true,accept:meshtUi('Удалить','Delete'),...options});
        if(!ok || user!==localStorage.getItem('token'))return false;
        const res=await apiFetch(path,{...init,signal:AbortSignal.timeout(15000)});
        if(!res?.ok)throw Error();
        return user===localStorage.getItem('token');
    }catch{
        if(user===localStorage.getItem('token'))showMeshtProblem('Сервер не подтвердил действие. Проверьте соединение и текущее состояние, прежде чем повторять.','The server did not confirm the action. Check the connection and the current state before retrying.');
        return false;
    }finally{protectedMeshtActions.delete(key);}
}
function meshtActionError(error) {
    const reason={
        'Group not found':['Группа не найдена. Проверьте код приглашения.','Group not found. Check the invitation code.'],
        'Already a member':['Вы уже состоите в этой группе.','You are already in this group.'],
        'Private group':['Для закрытой группы нужен код приглашения.','A private group requires an invitation code.'],
        'Name required':['Укажите название.','Enter a name.'],
        'Forbidden':['У вашего аккаунта нет доступа к этому действию.','Your account does not have permission for this action.'],
        'Not found':['Запись больше недоступна.','This item is no longer available.']
    }[error];
    return reason?showMeshtProblem(...reason):showMeshtProblem('Действие не выполнено. Обновите страницу или попробуйте ещё раз.','The action was not completed. Refresh the page or try again.');
}
async function clearChatHistory() {
    const partner=currentChat;if(!partner)return;
    const ok=await protectedMeshtAction('chat-clear:'+partner,{
        title:meshtUi('Очистить чат?','Clear chat?'),
        message:meshtUi(`Переписка с «${partner}» будет удалена для обеих сторон. Восстановить её нельзя.`,`Your conversation with “${partner}” will be deleted for both sides. It cannot be restored.`),
        accept:meshtUi('Очистить чат','Clear chat')
    },'/api/messages/clear?with='+encodeURIComponent(partner));
    if(ok && currentChat===partner)fetchHistoryForUser(partner);
}
async function removeFriendCurrent() {
    const partner=currentChat;if(!partner)return;
    const ok=await protectedMeshtAction('friend-remove:'+partner,{
        title:meshtUi('Удалить из друзей?','Remove friend?'),danger:false,
        message:meshtUi(`«${partner}» больше не будет в списке друзей. Чтобы снова добавить пользователя, отправьте запрос.`,`“${partner}” will be removed from your friends. To add them again, send a friend request.`),
        accept:meshtUi('Удалить из друзей','Remove friend')
    },'/api/friend/remove',{method:'POST',body:JSON.stringify({username:partner})});
    if(ok){if(currentChat===partner)closeChat();loadFriends();}
}

// ===== GROUP MENU =====
function toggleGroupMenu() {
    const dropdown = document.getElementById('groupDropdown');
    const btn = document.querySelector('#groupMenuWrap .chat-call-btn');
    const messages = document.getElementById('messages');
    if (dropdown.classList.contains('open')) {
        dropdown.classList.remove('open');
        messages.classList.remove('menu-open');
        return;
    }
    const rect = btn.getBoundingClientRect();
    dropdown.style.top = (rect.bottom + 6) + 'px';
    dropdown.style.right = (window.innerWidth - rect.right) + 'px';
    dropdown.classList.add('open');
    messages.classList.add('menu-open');
}
function closeGroupMenu() {
    document.getElementById('groupDropdown').classList.remove('open');
    document.getElementById('messages').classList.remove('menu-open');
}
document.addEventListener('click', (e) => {
    if (!e.target.closest('#groupMenuWrap')) closeGroupMenu();
});
// ========== ЛОКАЛИЗАЦИЯ ==========
const translations = {
    ru: {
        'Друзья': 'Друзья', 'Группы': 'Группы', 'Поиск': 'Поиск',
        'Запросы': 'Запросы', 'Профиль': 'Профиль', 'Аватар:': 'Аватар:',
        'Цвет ника:': 'Цвет ника:', 'Тема оформления': 'Тема оформления',
        'Сохранить': 'Сохранить', 'Выйти из аккаунта': 'Выйти из аккаунта',
        'Выбрать эмодзи': 'Выбрать эмодзи', 'Выберите чат': 'Выберите чат',
        'Сообщение...': 'Сообщение...', '+ Создать группу': '+ Создать группу',
        'Код приглашения...': 'Код приглашения...', 'Поиск пользователей...': 'Поиск пользователей...',
        'Нет входящих запросов': 'Нет входящих запросов', 'Язык': 'Язык',
        'Позвонить': 'Позвонить', 'Очистить чат': 'Очистить чат',
        'Удалить из друзей': 'Удалить из друзей', 'О группе': 'О группе',
    },
    en: {
        'Личное сообщение': 'Direct message', 'Новое личное сообщение': 'New direct message',
        'Открыть чат': 'Open chat', 'Закрыть уведомление': 'Dismiss notification',
        'Голосовое сообщение': 'Voice message', 'Фотография': 'Photo', 'Вложение': 'Attachment',
        'Друзья': 'Friends', 'Группы': 'Groups', 'Поиск': 'Search',
        'Запросы': 'Requests', 'Профиль': 'Profile', 'Аватар:': 'Avatar:',
        'Цвет ника:': 'Nick color:', 'Тема оформления': 'Theme',
        'Пять изданий Mesht. Выбор сохраняется в этом браузере.': 'Five editions of Mesht. Your choice is saved in this browser.',
        'Сохранить': 'Save', 'Выйти из аккаунта': 'Log out',
        'Выбрать эмодзи': 'Pick emoji', 'Выберите чат': 'Select a chat',
        'Сообщение...': 'Message...', '+ Создать группу': '+ Create group',
        'Код приглашения...': 'Invite code...', 'Поиск пользователей...': 'Search users...',
        'Нет входящих запросов': 'No incoming requests', 'Язык': 'Language',
        'Позвонить': 'Call', 'Очистить чат': 'Clear chat',
        'Удалить из друзей': 'Remove friend', 'О группе': 'Group info',
    }
};

let currentLang = localStorage.getItem('lang')==='en'?'en':'ru';

function t(key) {
    return translations[currentLang][key] || key;
}

function applyLang() {
    document.documentElement.lang=currentLang==='en'?'en':'ru';
    document.querySelectorAll('[data-mesht-ru]').forEach(el=>{el.textContent=currentLang==='en'?el.dataset.meshtEn:el.dataset.meshtRu;});
    // Все элементы с data-i18n атрибутом
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (el.tagName === 'INPUT') el.placeholder = t(key);
        else el.innerText = t(key);
    });
    // Плейсхолдер поля ввода сообщения
    const msgInput = document.getElementById('messageInput');
    if (msgInput && !currentChat && !currentGroupId) msgInput.placeholder = t('Сообщение...');
    // Кнопки дропдауна
    document.querySelectorAll('.chat-dropdown-item[data-i18n]').forEach(el => {
        el.childNodes[el.childNodes.length - 1].textContent = ' ' + t(el.getAttribute('data-i18n'));
    });
}

function toggleLang() {
    currentLang = currentLang === 'ru' ? 'en' : 'ru';
    localStorage.setItem('lang', currentLang);
    applyLang();
    initThemePanel();
    document.getElementById('langToggleBtn').innerText = currentLang === 'ru' ? 'EN' : 'RU';
}

// Инициализация при загрузке
document.addEventListener('DOMContentLoaded', () => {
    applyLang();
    const btn = document.getElementById('langToggleBtn');
    if (btn) btn.innerText = currentLang === 'ru' ? 'EN' : 'RU';
});


// ========== PWA Service Worker ==========
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('SW registered:', reg.scope))
      .catch(err => console.log('SW error:', err));
  });
}

// ========== Голосовые сообщения ==========

let voiceRecorder = null;
let voiceChunks = [];
let voiceTimerInterval = null;
let voiceSeconds = 0;
let voiceIsRecording = false;

function toggleVoiceRecord() {
    if (voiceIsRecording) {
        stopVoiceRecord();
    } else {
        startVoiceRecord();
    }
}

async function startVoiceRecord() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        voiceChunks = [];
        voiceIsRecording = true;

        // Показываем панель записи
        document.getElementById('voiceRecordingBar').style.display = 'flex';
        document.getElementById('messageInput').style.display = 'none';
        document.getElementById('voiceBtn').classList.add('recording');

        // Таймер
        voiceSeconds = 0;
        document.getElementById('voiceTimer').textContent = '0:00';
        voiceTimerInterval = setInterval(() => {
            voiceSeconds++;
            const m = Math.floor(voiceSeconds / 60);
            const s = voiceSeconds % 60;
            document.getElementById('voiceTimer').textContent = `${m}:${s.toString().padStart(2,'0')}`;
        }, 1000);

        // Анимация волн по уровню звука
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const analyser = audioCtx.createAnalyser();
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        analyser.fftSize = 32;
        const dataArr = new Uint8Array(analyser.frequencyBinCount);
        const waves = document.querySelectorAll('.vwave');
        function animateWaves() {
            if (!voiceIsRecording) return;
            analyser.getByteFrequencyData(dataArr);
            const avg = dataArr.reduce((a,b) => a+b,0) / dataArr.length;
            waves.forEach((w, i) => {
                const scale = 0.3 + (avg / 255) * 1.5 * (i === 2 ? 1 : 0.6 + Math.random() * 0.4);
                w.style.transform = `scaleY(${Math.min(scale, 2)})`;
                w.style.opacity = 0.6 + (avg / 255) * 0.4;
            });
            requestAnimationFrame(animateWaves);
        }
        if (!MeshtPreferences.chooseMotion()) animateWaves();

        voiceRecorder = new MediaRecorder(stream);
        voiceRecorder.ondataavailable = e => voiceChunks.push(e.data);
        voiceRecorder.onstop = async () => {
            stream.getTracks().forEach(t => t.stop());
            audioCtx.close();
            const blob = new Blob(voiceChunks, { type: 'audio/webm' });
            console.log('[VOICE] blob size:', blob.size);
            if (blob.size < 100) return;
            const formData = new FormData();
            formData.append('image', blob, 'voice.webm');
            const token = localStorage.getItem('token');
            const res = await fetch('/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: formData });
            const data = await res.json();
            console.log('[VOICE] upload response:', JSON.stringify(data));
            console.log('[VOICE] currentChat:', currentChat, 'currentGroupId:', currentGroupId);
            if (!data.imageUrl) { console.error('[VOICE] no imageUrl!'); return; }
            console.log('[VOICE] emitting with audioUrl:', data.imageUrl);
            const replyData = (typeof currentReplyId !== 'undefined' && currentReplyId) ? { messageId: currentReplyId, from: currentReplyFrom, text: currentReplyText } : null;
            if (currentGroupId) {
                socket.emit('send_group_message', { groupId: currentGroupId, text: '', audioUrl: data.imageUrl, audioDuration: voiceSeconds, replyTo: replyData });
            } else if (currentChat) {
                socket.emit('send_message', { to: currentChat, text: '', audioUrl: data.imageUrl, audioDuration: voiceSeconds, replyTo: replyData });
            }
            clearReply();
        };
        voiceRecorder.start(100);
    } catch (e) {
        showMeshtProblem('Разрешите Mesht доступ к микрофону в браузере или настройках устройства.','Allow Mesht to use the microphone in the browser or device settings.','Нет доступа к микрофону','Microphone unavailable');
        resetVoiceUI();
    }
}

function stopVoiceRecord() {
    if (voiceRecorder && voiceRecorder.state === 'recording') {
        voiceRecorder.stop();
    }
    resetVoiceUI();
}

function cancelVoiceRecord() {
    if (voiceRecorder && voiceRecorder.state === 'recording') {
        voiceRecorder.ondataavailable = null;
        voiceRecorder.onstop = null;
        voiceRecorder.stop();
    }
    voiceChunks = [];
    resetVoiceUI();
}

function resetVoiceUI() {
    voiceIsRecording = false;
    clearInterval(voiceTimerInterval);
    document.getElementById('voiceRecordingBar').style.display = 'none';
    document.getElementById('messageInput').style.display = '';
    document.getElementById('voiceBtn').classList.remove('recording');
    document.getElementById('voiceTimer').textContent = '0:00';
}

// ===== Voice Player =====
function vpToggle(id) {
    const el = document.getElementById(id);
    const audio = el.querySelector('audio');
    const btn = el.querySelector('.vp-play');
    if (audio.paused) {
        // Остановить все другие
        document.querySelectorAll('.voice-player audio').forEach(a => { if (a !== audio) { a.pause(); const b = a.closest('.voice-player')?.querySelector('.vp-play'); if(b) b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M8 5v14l11-7z"/></svg>'; }});
        audio.play();
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
    } else {
        audio.pause();
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M8 5v14l11-7z"/></svg>';
    }
}
function vpUpdate(id, audio) {
    const el = document.getElementById(id);
    if (!el) return;
    const dur = isFinite(audio.duration) ? audio.duration : 0;
    const pct = dur ? (audio.currentTime / dur * 100) : 0;
    el.querySelector('.vp-progress').style.width = pct + '%';
    // Пока играет — показываем текущее время, иначе длительность
    el.querySelector('.vp-time').textContent = audio.paused ? vpFmt(dur) : vpFmt(audio.currentTime);
}
function vpMeta(id, audio) {
    const el = document.getElementById(id);
    if (!el) return;
    const fallback = parseInt(audio.dataset.duration || '0');
    const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallback;
    if (dur) el.querySelector('.vp-time').textContent = vpFmt(dur);
}
function vpEnded(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.querySelector('.vp-play').innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M8 5v14l11-7z"/></svg>';
    el.querySelector('.vp-progress').style.width = '0%';
    const audio = el.querySelector('audio');
    if (audio) { audio.currentTime = 0; el.querySelector('.vp-time').textContent = vpFmt(audio.duration); }
}
function vpSeek(id, e) {
    const el = document.getElementById(id);
    const audio = el.querySelector('audio');
    const bar = el.querySelector('.vp-bar');
    const rect = bar.getBoundingClientRect();
    audio.currentTime = ((e.clientX - rect.left) / rect.width) * audio.duration;
}
function vpFmt(s) {
    if (!s || !isFinite(s) || isNaN(s)) return '0:00';
    const m = Math.floor(s/60), sec = Math.floor(s%60);
    return `${m}:${sec.toString().padStart(2,'0')}`;
}

function updateFriendPreview(username, msg) {
    const item = document.querySelector(`.user-item[data-chat-key="dm_${username}"]`);
    if (!item) return;
    const isOwn = msg.from === currentUser?.username;
    const prefix = isOwn ? 'Вы: ' : '';
    const txt = msg.audioUrl ? 'Голосовое сообщение' : msg.imageUrl ? 'Фото' : (msg.text || '').slice(0, 35);
    const t = new Date(msg.timestamp || Date.now());
    const now = new Date();
    const timeStr = t.toDateString() === now.toDateString()
        ? t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : t.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
    let el = item.querySelector('.friend-last-msg');
    if (!el) {
        el = document.createElement('div');
        el.className = 'friend-last-msg';
        item.querySelector('.friend-info')?.appendChild(el);
    }
    const isReadLive = isOwn && msg.readBy && msg.readBy.includes(username);
    const checkLive = isOwn ? `<span style="font-size:10px;color:${isReadLive ? 'var(--accent)' : 'var(--text-secondary)'};">${isReadLive ? '✓✓' : '✓'}</span>` : '';
    el.innerHTML = `<span class="last-msg-text">${prefix}${escapeHtml(txt)}</span><span class="last-msg-time-wrap">${checkLive}<span class="last-msg-time">${timeStr}</span></span>`;
}

// ===== Бургер меню =====
function toggleBurgerMenu() {
    const d = document.getElementById('burgerDropdown');
    d.style.display = d.style.display === 'none' ? 'block' : 'none';
    document.getElementById('burgerBtn').setAttribute('aria-expanded', String(d.style.display === 'block'));
    if (d.style.display === 'block') {
        if (currentUser) {
            const burgerAv = document.getElementById('burgerAvatar');
            if (burgerAv) {
                if (isImgAvatar(currentUser.avatar)) {
                    burgerAv.innerHTML = `<img src="${escapeHtml(currentUser.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
                } else {
                    burgerAv.textContent = currentUser.avatar || '😀';
                }
            }
            document.getElementById('burgerUsername').textContent = currentUser.displayName || currentUser.username;
            document.getElementById('burgerStatus').textContent = 'онлайн';
        }
        document.addEventListener('click', closeBurgerOnOutside);
    }
}
function closeBurgerMenu() {
    document.getElementById('burgerBtn').setAttribute('aria-expanded', 'false');
    document.getElementById('burgerDropdown').style.display = 'none';
    document.removeEventListener('click', closeBurgerOnOutside);
}
function closeBurgerOnOutside(e) {
    const d = document.getElementById('burgerDropdown');
    const b = document.getElementById('burgerBtn');
    if (!d.contains(e.target) && !b.contains(e.target)) closeBurgerMenu();
}
function onSidebarSearch(val) {
    const query = val.trim().toLowerCase();
    const rows = document.querySelectorAll('#friendsList .user-item');
    let matches = 0;
    rows.forEach(row => {
        const name = row.querySelector('.user-name').textContent;
        const match = (row.dataset.chatKey.slice(3) + ' ' + name).toLowerCase().includes(query);
        row.hidden = !match;
        if (match) matches++;
    });
    document.getElementById('noMatches').hidden = !rows.length || matches > 0;
}

// ===== Избранное (сообщения самому себе) =====
function openFavorites() {
    if (!currentUser) return;
    switchChat(currentUser.username);
    document.querySelector('.chat-title').innerText = '⭐ Избранное';
}

function closeChat() {
    window.MeshtRoom?.setPeer(null);
    resetMessageActions();
    endTimeline();
    currentChat = null;
    currentGroupId = null;
    // Also close channel if open
    if (currentChannelId) {
        clearPostImage();
        currentChannelId = null;
        currentChannelOwner = null;
        const panel = document.getElementById('channelViewPanel');
        if (panel) panel.style.display = 'none';
        const cv = document.getElementById('channelView');
        if (cv) cv.style.display = 'none';
        const ch = document.getElementById('chatHeader');
        if (ch) ch.style.display = '';
        const chBack = document.getElementById('channelBackBtn');
        if (chBack) chBack.style.display = 'none';
    }
    document.getElementById('inputArea').style.display = 'none';
    document.getElementById('backBtn').style.display = 'none';
    document.getElementById('chatMenuWrap').style.display = 'none';
    document.getElementById('groupMenuWrap').style.display = 'none';
    document.querySelector('.chat-title').innerText = 'Выберите чат';
    document.getElementById('messages').innerHTML = '';
    document.querySelectorAll('.user-item').forEach(el => el.classList.remove('active-chat'));
    if (window.innerWidth <= 768) {
        // On mobile: open sidebar, hide the "select chat" placeholder
        sidebar.classList.add('open');
        document.getElementById('noChatSelected').style.display = 'none';
    } else {
        document.getElementById('noChatSelected').style.display = 'flex';
    }
}

function findPeople() {
    document.querySelector('[data-tab="search"]').click();
    document.getElementById('searchUserInput').focus();
}
function updateSection(tabId) {
    const labels = { friends: 'Чаты', groups: 'Группы', search: 'Поиск', channels: 'Каналы', requests: 'Запросы' };
    document.querySelector('.sidebar-title').textContent = labels[tabId] || 'Чаты';
    document.querySelectorAll('.tab-btn').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.tab === tabId)));
}
updateSection('friends');

function switchToTab(tabId) {
    updateSection(tabId);
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    // Hide channel view when switching away
    if (tabId !== 'channels') {
        const panel = document.getElementById('channelViewPanel');
        if (panel) panel.style.display = 'none';
        currentChannelId = null;
        const ch3 = document.getElementById('chatHeader');
        if (ch3) ch3.style.display = '';
        if (!currentChat && !currentGroupId) {
            document.getElementById('noChatSelected').style.display = 'flex';
        }
    }
    const tab = document.getElementById(`${tabId}-tab`);
    if (tab) tab.classList.add('active');
    const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
    if (btn) btn.classList.add('active');
    if (tabId === 'settings') initThemePanel();
    if (tabId === 'friends') loadFriends();
}

let settingsOpener;
function openSettingsPanel() {
    settingsOpener = document.activeElement.closest('#burgerDropdown')
        ? document.getElementById('burgerBtn') : document.activeElement;
    chatDiv.inert = true;
    const panel = document.getElementById('settingsPanel');
    panel.style.display = 'block';
    requestAnimationFrame(() => {
        panel.classList.add('open');
        panel.querySelector('.settings-back-btn').focus();
    });
    if (currentUser) {
        const settingsAv = document.getElementById('settingsAvatar');
        if (settingsAv) {
            if (isImgAvatar(currentUser.avatar)) {
                settingsAv.innerHTML = `<img src="${escapeHtml(currentUser.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
            } else {
                settingsAv.textContent = currentUser.avatar || '😀';
            }
        }
        document.getElementById('settingsUsername').textContent = currentUser.displayName || currentUser.username;
    }
    initThemePanel();
    ensureStorageControls();
    MeshtPreferences.sync();
    updateNotificationControls();
}
function formatMeshtBytes(bytes) {
    if(!bytes)return '0 Б';
    const units=['Б','КиБ','МиБ','ГиБ'], e=Math.min(units.length-1,Math.floor(Math.log(bytes)/Math.log(1024)));
    return new Intl.NumberFormat('ru',{maximumFractionDigits:1}).format(bytes/1024**e)+' '+units[e];
}
function ensureStorageControls() {
    const parent=document.getElementById('settingsStorage');
    if(!parent || parent.querySelector('#meshtStorage'))return;
    const block=document.createElement('details');block.id='meshtStorage';
    block.innerHTML=`<summary>Данные и память</summary>
        <p>Память на этом устройстве: кэш оформления Mesht, без истории и настроек.</p>
        <p id="meshtLocalUsage" class="mesht-flow-status" role="status"></p>
        <button type="button" class="secondary-btn">Очистить кэш оформления</button>
        <hr><p><strong>Файлы аккаунта на сервере</strong></p>
        <p id="meshtCloudUsage" class="mesht-flow-status" role="status"></p>
        <p>Учитываются загрузки после этого обновления. Пересылка хранит ссылку на тот же файл, а не вторую копию.</p>`;
    const local=block.querySelector('#meshtLocalUsage'), cloud=block.querySelector('#meshtCloudUsage'), button=block.querySelector('button');
    const allKeys=async()=>typeof caches==='undefined'?[]:(await caches.keys()).filter(key=>/^mesht-/.test(key));
    async function showLocal(){
        try{
            let bytes=0,files=0;
            for(const key of await allKeys()){
                const cache=await caches.open(key);
                for(const query of await cache.keys()){const r=await cache.match(query);if(r){files++;bytes+=(await r.blob()).size;}}
            }
            local.textContent=formatMeshtBytes(bytes)+' · файлов: '+files;
            button.disabled=!files;
        }catch{local.textContent='Не удалось прочитать локальный кэш.';button.disabled=true;}
    }
    block.addEventListener('toggle',async()=>{
        if(!block.open)return;
        local.textContent='Считаем кэш…';cloud.textContent='Проверяем файлы…';button.disabled=true;
        const account=currentUser?.username;
        void showLocal();
        try{
            const res=await apiFetch('/api/storage/summary');
            if(!res?.ok)throw Error();
            const result=await res.json();
            if(account!==currentUser?.username)return;
            cloud.textContent=formatMeshtBytes(result.bytes)+' · загрузок: '+result.uploads+' · на файл до '+formatMeshtBytes(result.perFileLimit);
        }catch{cloud.textContent='Серверный объём сейчас недоступен.';}
    });
    button.addEventListener('click',async()=>{
        button.disabled=true;
        try{
            for(const key of await allKeys())await caches.delete(key);
            showToast('Кэш оформления очищен. Сообщения и настройки не изменились.');
        }catch{showToast('Не удалось очистить кэш.',true);}
        await showLocal();
    });
    parent.append(block);
}
function closeSettingsPanel() {
    const storage=document.getElementById('meshtStorage'); if(storage){storage.open=false;storage.querySelector('#meshtCloudUsage').textContent='';}
    const panel = document.getElementById('settingsPanel');
    panel.classList.remove('open');
    chatDiv.inert = false;
    settingsOpener?.focus();
    settingsOpener = null;
    setTimeout(() => { if (!panel.classList.contains('open')) panel.style.display = 'none'; }, 200);
}

// ========== CHANNELS ==========
let currentChannelId = null;
let currentChannelOwner = null;
let currentChannelBanner = '';
let currentPostId = null;

async function loadChannels() {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/channels', { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return;
    const channels = await res.json();
    const list = document.getElementById('channelsList');
    if (!list) return;
    list.innerHTML = '';
    // If no channel open, make sure panel is hidden
    if (!currentChannelId) {
        const panel = document.getElementById('channelViewPanel');
        if (panel) panel.style.display = 'none';
    }
    if (channels.length === 0) {
        list.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-secondary); font-size:13px;">Каналов пока нет</div>';
        return;
    }
    channels.forEach(ch => {
        const div = document.createElement('div');
        div.className = 'channel-item';
        div.innerHTML = `
            <span class="channel-avatar">${ch.avatar || '📢'}</span>
            <div class="channel-info">
                <div class="channel-name">${escapeHtml(ch.name)}</div>
                <div class="channel-desc">${escapeHtml(ch.description || '')}</div>
            </div>
            <div class="channel-meta">
                <span class="channel-subs">${ch.subscribers.length} подп.</span>
            </div>`;
        div.dataset.id = ch._id;
        interactiveRow(div);
        div.onclick = () => openChannel(ch);
        list.appendChild(div);
    });
}

function openCreateChannelModal() {
    document.getElementById('channelNameInput').value = '';
    document.getElementById('channelDescInput').value = '';
    document.getElementById('channelAvatarInput').value = '📢';
    const prev = document.getElementById('channelAvatarPreview');
    if (prev) prev.textContent = '📢';
    const panel = document.getElementById('channelAvatarPanel');
    if (panel) panel.style.display = 'none';
    initChannelEmojiPicker();
    document.getElementById('createChannelModal').classList.add('open');
}

async function createChannel() {
    const token = localStorage.getItem('token');
    const name = document.getElementById('channelNameInput').value.trim();
    const description = document.getElementById('channelDescInput').value.trim();
    const avatar = (document.getElementById('channelAvatarPreview')?.textContent.trim()) || document.getElementById('channelAvatarInput').value.trim() || '📢';
    if (!name) return;
    const res = await fetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ name, description, avatar })
    });
    if (res.ok) {
        closeModal('createChannelModal');
        loadChannels();
    }
}

function channelAudience(count) {
    const forms = { one: 'подписчик', few: 'подписчика', many: 'подписчиков' };
    return count + ' ' + forms[new Intl.PluralRules('ru').select(count)];
}

function channelMuteKey() { return 'mesht-channel-mute:'+currentUser?.username; }
function channelMuteSet() {
    try { return new Set(JSON.parse(localStorage.getItem(channelMuteKey())||'[]')); }
    catch { return new Set(); }
}
function isChannelMuted(id){return channelMuteSet().has(String(id));}
function configureChannelDelivery() {
    const peer=document.getElementById('channelSubBtn');
    let mute=document.getElementById('meshtChannelMute');
    if(!mute){
        mute=document.createElement('button');mute.id='meshtChannelMute';mute.type='button';mute.className='secondary-btn mesht-channel-mute';
        mute.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20h4"/><path class="mute-strike" d="M4 20 20 4"/></svg>';
        peer.before(mute);
        mute.addEventListener('click',()=>{
            if(!currentChannelId||!currentUser)return;
            const key=String(currentChannelId), set=channelMuteSet();
            if(set.has(key))set.delete(key);else set.add(key);
            try{localStorage.setItem(channelMuteKey(),JSON.stringify([...set]));}
            catch{showToast('Браузер не смог сохранить настройку.',true);return;}
            configureChannelDelivery();
        });
    }
    const muted=isChannelMuted(currentChannelId);
    mute.setAttribute('aria-pressed',String(muted));
    mute.setAttribute('aria-label',muted?'Включить уведомления канала':'Отключить уведомления канала');
    mute.title=mute.getAttribute('aria-label');
}
async function openChannel(ch) {
    window.MeshtRoom?.setPeer(null);
    if (currentChannelId !== ch._id) {
        resetMessageActions();
        saveDraft();
        clearPostImage();
    }
    currentChannelId = ch._id;
    currentChat = null;
    currentGroupId = null;
    currentChannelOwner = ch.owner;
    currentChannelBanner = ch.bannerColor || '';

    // Mark active
    document.querySelectorAll('.channel-item').forEach(el => el.classList.remove('active-channel'));
    const activeEl = document.querySelector(`.channel-item[data-id="${ch._id}"]`);
    if (activeEl) {
        activeEl.classList.add('active-channel');
        const badge = activeEl.querySelector('.unread-badge');
        if (badge) badge.remove();
    }

    document.getElementById('channelViewAvatar').textContent = ch.avatar || '📢';
    document.getElementById('channelViewName').textContent = ch.name;
    document.getElementById('channelViewSubs').textContent = channelAudience(ch.subscribers.length);

    const isOwner = currentUser && ch.owner === currentUser.username;
    const isSubbed = currentUser && ch.subscribers.includes(currentUser.username);
    const subBtn = document.getElementById('channelSubBtn');
    subBtn.textContent = isSubbed ? 'Отписаться' : 'Подписаться';
    subBtn.className = isSubbed ? 'secondary-btn' : 'primary-btn';
    subBtn.style.display = isOwner ? 'none' : 'flex';
    configureChannelDelivery();
    // 3-dot menu only for owner
    const menuWrap = document.getElementById('channelMenuWrap');
    if (menuWrap) menuWrap.style.display = isOwner ? 'block' : 'none';
    // Post editor always visible for owner (Telegram style), hidden for subscribers
    document.getElementById('postEditor').style.display = isOwner ? 'flex' : 'none';
    if (isOwner) initPostEmojiPicker();

    // Show channel in .main area
    document.getElementById('noChatSelected').style.display = 'none';
    document.getElementById('inputArea').style.display = 'none';
    const chatHeader = document.getElementById('chatHeader');
    if (chatHeader) chatHeader.style.display = 'none';
    document.getElementById('channelViewPanel').style.display = 'flex';
    document.getElementById('channelView').style.display = 'flex';
    // Close sidebar on mobile
    if (window.innerWidth <= 768) {
        sidebar.classList.remove('open');
        document.getElementById('backBtn').style.display = 'flex';
        const chBack = document.getElementById('channelBackBtn');
        if (chBack) chBack.style.display = 'flex';
    }
    triggerChatOpenAnim();
    await loadChannelPosts();
}

async function loadChannelPosts() {
    if(currentChannelId)return beginTimeline('channel',currentChannelId);
}

const REACTION_EMOJIS = ['❤️','🔥','👍','😂','😮','😢','👏','🎉'];

const CHANNEL_EMOJIS = ['📢','📡','📻','🎙️','🔔','💬','🗣️','📣','🌐','🔥','⭐','💡','🎯','🚀','🎮','🎵','🏆','❤️','🎉','🌈','💎','🦁','🐉','🌙','☀️','🌊','🤖','🎨','📚','🍕','⚽','🐶','🌺','🦋','🎸','🏠','✨','🎭','🦊','🐉'];

function initPostEmojiPicker() {
    const toggleBtn = document.getElementById('postEmojiToggleBtn');
    const panel = document.getElementById('postEmojiPickerPanel');
    const grid = document.getElementById('postEmojiGrid');
    const catsContainer = document.getElementById('postEmojiCategories');
    const input = document.getElementById('postTextInput');
    if (!input._keyHandlerSet) {
        input._keyHandlerSet = true;
        input.addEventListener('keydown', (e) => {
            if (MeshtPreferences.sendWithEnter(e)) { e.preventDefault(); submitPost(); }
        });
    }
    if (!toggleBtn || panel._postPickerInit) return;
    panel._postPickerInit = true;

    emojiCategories.forEach((cat, i) => {
        const btn = document.createElement('button');
        btn.className = 'emoji-cat-btn' + (i === 0 ? ' active' : '');
        btn.innerText = cat.icon;
        btn.addEventListener('click', () => {
            document.querySelectorAll('#postEmojiCategories .emoji-cat-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderPostGrid(cat.emojis);
        });
        catsContainer.appendChild(btn);
    });

    function renderPostGrid(emojis) {
        grid.innerHTML = '';
        emojis.forEach(e => {
            const span = document.createElement('span');
            interactiveRow(span);
            span.innerText = e;
            span.addEventListener('click', () => {
                const pos = input.selectionStart || input.value.length;
                input.value = input.value.slice(0, pos) + e + input.value.slice(pos);
                input.focus();
                panel.classList.remove('open');
            });
            grid.appendChild(span);
        });
    }
    renderPostGrid(emojiCategories[0].emojis.length ? emojiCategories[0].emojis : emojiCategories[1].emojis);
    toggleBtn.addEventListener('click', (ev) => { ev.stopPropagation(); panel.classList.toggle('open'); });
    document.addEventListener('click', (ev) => { if (!panel.contains(ev.target) && ev.target !== toggleBtn) panel.classList.remove('open'); });
}

function initChannelEmojiPicker() {
    const btn = document.getElementById('pickChannelAvatarBtn');
    const panel = document.getElementById('channelAvatarPanel');
    const preview = document.getElementById('channelAvatarPreview');
    const grid = document.getElementById('channelEmojiGrid');
    if (!btn || !panel || !preview || !grid) return;
    // prevent double-init
    if (btn._channelPickerInit) return;
    btn._channelPickerInit = true;
    grid.innerHTML = '';
    CHANNEL_EMOJIS.forEach(e => {
        const span = document.createElement('span');
        span.textContent = e;
        span.style.cssText = 'font-size:22px;cursor:pointer;text-align:center;padding:5px;border-radius:8px;display:flex;align-items:center;justify-content:center;transition:background 0.12s;';
        span.onmouseover = () => span.style.background = 'rgba(85,136,204,0.2)';
        span.onmouseout = () => span.style.background = '';
        span.addEventListener('click', () => {
            preview.textContent = e;
            document.getElementById('channelAvatarInput').value = e;
            panel.style.display = 'none';
        });
        grid.appendChild(span);
    });
    btn.onclick = (e) => {
        e.stopPropagation();
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    };
    document.addEventListener('click', (e) => {
        if (!panel.contains(e.target) && e.target !== btn) panel.style.display = 'none';
    });
}

function observeChannelImpression(element) {
    const state=currentTimeline, id=element.dataset.id;
    if(state?.kind!=='channel'||!('IntersectionObserver' in window))return;
    if(!state.views){
        state.viewed=new Set();
        state.views=new IntersectionObserver(rows=>{
            for(const row of rows){
                if(!row.isIntersecting)continue;
                const postId=row.target.dataset.id;
                state.views.unobserve(row.target);
                if(state.viewed.has(postId)||state!==currentTimeline)continue;
                state.viewed.add(postId);
                apiFetch('/api/posts/'+encodeURIComponent(postId)+'/view',{method:'POST'}).catch(()=>{});
            }
        },{root:state.list,threshold:.10});
    }
    if(!state.viewed.has(id))state.views.observe(element);
}
function renderPost(post, container, {historical=false}={}) {
    const isOwner = currentUser && currentChannelOwner === currentUser.username;
    const isLiked = currentUser && (post.likes||[]).includes(currentUser.username);
    const time = new Date(post.createdAt).toLocaleString('ru', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' });
    const reactions = post.reactions || [];
    const reactionsHtml = reactions.filter(r => r.users.length > 0).map(r => {
        const mine = currentUser && r.users.includes(currentUser.username);
        return `<button class="post-reaction-pill ${mine ? 'mine' : ''}" onclick="toggleReaction('${post._id}', '${r.emoji}', this)">${r.emoji} <span>${r.users.length}</span></button>`;
    }).join('');

    const div = document.createElement('div');
    div.className = 'channel-post';
    div.dataset.id = post._id;
    if(!historical && !MeshtPreferences.chooseMotion())div.style.cssText='opacity:0;transform:translateY(8px);transition:opacity .22s ease,transform .22s ease;';
    const chanName = document.getElementById('channelViewName')?.textContent || '';
    const chanAvatar = document.getElementById('channelViewAvatar')?.textContent || '📢';
    div.innerHTML = `
        <div class="post-row">
            <span class="post-channel-avatar" data-channel-avatar="${currentChannelId}">${escapeHtml(chanAvatar)}</span>
            <div class="post-right">
                <div class="post-bubble">
                    <div class="post-channel-name">${escapeHtml(chanName)}</div>
                    ${post.imageUrl ? MeshtPreferences.photo(post.imageUrl,'post') : ''}
                    ${post.text ? `<div class="post-bubble-text">${escapeHtml(post.text)}</div>` : ''}
                    <div class="post-bubble-footer">
                        ${reactionsHtml ? `<div class="post-reactions">${reactionsHtml}</div>` : ''}
                        <span class="post-bubble-views">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                            ${post.views || 0}
                        </span>
                        <span class="post-bubble-time">${time}</span>
                    </div>
                </div>
                <button class="post-comment-bar" onclick="openComments('${post._id}')">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
                    <span id="commentCount_${post._id}">${post.commentCount>0?post.commentCount:'Комментировать'}</span>
                </button>
            </div>
        </div>`;

    // Правый клик — контекстное меню как у сообщений
    div.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openPostMenu(post, div, isOwner, e);
    });

    container.appendChild(div);
    if(!historical && !MeshtPreferences.chooseMotion())requestAnimationFrame(()=>{ div.style.opacity='1';div.style.transform='translateY(0)'; });
    observeChannelImpression(div);
}

function toggleReactionPicker(postId, btn) {
    document.querySelectorAll('.post-reaction-picker').forEach(p => p.remove());
    const picker = document.createElement('div');
    picker.className = 'post-reaction-picker';
    picker.innerHTML = REACTION_EMOJIS.map(e => `<button onclick="toggleReaction('${postId}', '${e}', this.closest('.channel-post').querySelector('.post-reactions') || null); this.closest('.post-reaction-picker').remove();">${e}</button>`).join('');
    btn.parentNode.insertBefore(picker, btn.nextSibling);
    setTimeout(() => document.addEventListener('click', function h(e) {
        if (!picker.contains(e.target) && e.target !== btn) { picker.remove(); document.removeEventListener('click', h); }
    }), 10);
}

async function toggleReaction(postId, emoji, refEl) {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/posts/${postId}/react`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ emoji }) });
    if (!res.ok) return;
    const data = await res.json();
    // Re-render reactions on post
    const postEl = document.querySelector(`.channel-post[data-id="${postId}"]`);
    if (!postEl) return;
    let reactDiv = postEl.querySelector('.post-reactions');
    const newReactions = data.reactions.filter(r => r.users.length > 0);
    if (newReactions.length === 0) { if (reactDiv) reactDiv.remove(); return; }
    if (!reactDiv) {
        reactDiv = document.createElement('div');
        reactDiv.className = 'post-reactions';
        postEl.querySelector('.post-text, .post-image')?.after(reactDiv) || postEl.querySelector('.post-footer').before(reactDiv);
    }
    reactDiv.innerHTML = newReactions.map(r => {
        const mine = currentUser && r.users.includes(currentUser.username);
        return `<button class="post-reaction-pill ${mine ? 'mine' : ''}" onclick="toggleReaction('${postId}', '${r.emoji}', this)">${r.emoji} <span>${r.users.length}</span></button>`;
    }).join('');
}

async function deletePost(postId, row) {
    const ok=await protectedMeshtAction('channel-post-delete:'+postId,{
        title:meshtUi('Удалить публикацию?','Delete post?'),
        message:meshtUi('Публикация и её комментарии будут удалены из канала навсегда.','The post and its comments will permanently be removed from the channel.')
    },'/api/posts/'+encodeURIComponent(postId));
    if(ok)(row?.closest('.channel-post')||document.querySelector(`.channel-post[data-id="${postId}"]`))?.remove();
}
async function deleteChannel() {
    const id=currentChannelId;if(!id)return;
    const name=document.getElementById('channelViewName')?.textContent?.trim()||'';
    const ok=await protectedMeshtAction('channel-delete:'+id,{
        title:meshtUi('Удалить канал?','Delete channel?'),
        message:meshtUi(`Канал «${name}» и его публикации будут удалены для всех подписчиков. Это нельзя отменить.`,`The channel “${name}” and its posts will be deleted for all subscribers. This cannot be undone.`)
    },'/api/channels/'+encodeURIComponent(id));
    if(!ok)return;
    if(String(currentChannelId)===String(id)){closeChannelManage();closeChat();}
    loadChannels();
}

function toggleChannelMenu() {
    const dropdown = document.getElementById('channelDropdown');
    const btn = document.querySelector('#channelMenuWrap button');
    if (!dropdown || !btn) return;
    if (dropdown.classList.contains('open')) { closeChannelMenu(); return; }
    const rect = btn.getBoundingClientRect();
    dropdown.style.top = (rect.bottom + 6) + 'px';
    dropdown.style.right = (window.innerWidth - rect.right) + 'px';
    dropdown.style.left = 'auto';
    dropdown.classList.add('open');
    setTimeout(() => document.addEventListener('click', function h(e) {
        if (!e.target.closest('#channelMenuWrap')) {
            closeChannelMenu();
            document.removeEventListener('click', h);
        }
    }), 10);
}
function closeChannelMenu() {
    const dropdown = document.getElementById('channelDropdown');
    if (dropdown) dropdown.classList.remove('open');
}

async function clearChannelHistory() {
    const id=currentChannelId;if(!id)return;
    const ok=await protectedMeshtAction('channel-clear:'+id,{
        title:meshtUi('Очистить историю канала?','Clear channel history?'),
        message:meshtUi('Все публикации и их комментарии будут удалены. Канал и подписчики останутся.','All posts and their comments will be deleted. The channel and its subscribers will remain.'),
        accept:meshtUi('Очистить историю','Clear history')
    },'/api/channels/'+encodeURIComponent(id)+'/posts/clear');
    if(ok&&String(currentChannelId)===String(id))loadChannelPosts();
}

async function openChannelStats() {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/channels/${currentChannelId}/stats`, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return;
    const s = await res.json();
    const body = document.getElementById('channelStatsBody');
    body.innerHTML = `
        <div class="stats-row"><span>Подписчиков</span><strong>${s.subscribers}</strong></div>
        <div class="stats-row"><span>Постов</span><strong>${s.posts}</strong></div>
        <div class="stats-row"><span>Просмотров</span><strong>${s.totalViews}</strong></div>
        <div class="stats-row"><span>Лайков</span><strong>${s.totalLikes}</strong></div>
        <div class="stats-row"><span>Комментариев</span><strong>${s.totalComments}</strong></div>`;
    document.getElementById('channelStatsModal').classList.add('open');
}

async function toggleLike(postId, btn) {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/posts/${postId}/like`, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return;
    const data = await res.json();
    btn.classList.toggle('liked', data.liked);
    btn.querySelector('svg').setAttribute('fill', data.liked ? 'currentColor' : 'none');
    btn.querySelector('span').textContent = data.count;
}

async function toggleSubscribe() {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/channels/${currentChannelId}/subscribe`, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return;
    const data = await res.json();
    const btn = document.getElementById('channelSubBtn');
    btn.textContent = data.subscribed ? 'Отписаться' : 'Подписаться';
    btn.className = data.subscribed ? 'secondary-btn' : 'primary-btn';
    document.getElementById('channelViewSubs').textContent = channelAudience(data.count);
    loadChannels();
}

function openPostEditor() {
    const ed = document.getElementById('postEditor');
    ed.style.display = ed.style.display === 'none' ? 'block' : 'none';
}

let channelPublishing=false;
async function submitPost() {
    const account=currentUser?.username, channel=String(currentChannelId||'');
    const input=document.getElementById('postTextInput'), original=input.value, text=original.trim();
    const file=document.getElementById('postImageInput').files[0];
    if(channelPublishing||!account||!channel||(!text&&!file))return;
    if(file?.size>10*1024*1024)return showToast('Фото должно быть меньше 10 МиБ.',true);
    channelPublishing=true;
    try{
        let imageUrl=null;
        if(file){
            const form=new FormData();form.append('image',file);
            const upload=await fetch('/api/upload',{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('token')},body:form});
            const data=await upload.json();
            if(!upload.ok)throw Error(data.error||'Фото не загрузилось; публикация сохранена в поле.');
            imageUrl=data.imageUrl;
        }
        if(account!==currentUser?.username)return;
        const res=await apiFetch('/api/channels/'+encodeURIComponent(channel)+'/posts',{method:'POST',body:JSON.stringify({text,imageUrl})});
        if(!res?.ok)throw Error('Не удалось опубликовать. Проверьте соединение и права.');
        const post=await res.json();
        if(channel===String(currentChannelId)){
            if(input.value===original)input.value='';
            if(document.getElementById('postImageInput').files[0]===file)clearPostImage();
            appendChannelPost(post);
        }
        showToast('Публикация добавлена.');
    }catch(error){showToast(error.message==='Failed to fetch'?'Нет соединения. Не удалось подтвердить публикацию.':error.message,true);}
    finally{channelPublishing=false;}
}

async function openComments(postId) {
    currentPostId = postId;
    const panel = document.getElementById('commentsPanel');
    const inner = document.getElementById('commentsPanelInner');
    document.getElementById('commentInput').value = '';
    panel.style.display = 'flex';
    requestAnimationFrame(() => { inner.style.transform = 'translateX(0)'; });
    // Setup Enter key (only once)
    const input = document.getElementById('commentInput');
    if (!input._commentHandler) {
        input._commentHandler = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitComment(); } };
        input.addEventListener('keydown', input._commentHandler);
    }
    // Setup emoji picker
    initCommentsEmojiPicker();
    await loadComments();
}

function closeComments() {
    const panel = document.getElementById('commentsPanel');
    const inner = document.getElementById('commentsPanelInner');
    inner.style.transform = 'translateX(100%)';
    setTimeout(() => { panel.style.display = 'none'; }, 250);
}

function toggleCommentsEmoji() {
    const p = document.getElementById('commentsEmojiPickerPanel');
    p.classList.toggle('open');
}

function initCommentsEmojiPicker() {
    const panel = document.getElementById('commentsEmojiPickerPanel');
    if (panel._init) return;
    panel._init = true;
    const catsContainer = document.createElement('div');
    catsContainer.className = 'emoji-categories';
    const grid = document.createElement('div');
    grid.className = 'emoji-grid';
    panel.appendChild(catsContainer);
    panel.appendChild(grid);
    const input = document.getElementById('commentInput');
    emojiCategories.forEach((cat, i) => {
        const btn = document.createElement('button');
        btn.className = 'emoji-cat-btn' + (i === 0 ? ' active' : '');
        btn.innerText = cat.icon;
        btn.onclick = () => {
            catsContainer.querySelectorAll('.emoji-cat-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderGrid(cat.emojis);
        };
        catsContainer.appendChild(btn);
    });
    function renderGrid(emojis) {
        grid.innerHTML = '';
        emojis.forEach(e => {
            const span = document.createElement('span');
            span.innerText = e;
            span.onclick = () => {
                const pos = input.selectionStart || input.value.length;
                input.value = input.value.slice(0, pos) + e + input.value.slice(pos);
                input.focus();
                panel.classList.remove('open');
            };
            grid.appendChild(span);
        });
    }
    renderGrid(emojiCategories[0].emojis);
    document.addEventListener('click', (ev) => {
        const btn = document.getElementById('commentsEmojiBtn');
        if (!panel.contains(ev.target) && ev.target !== btn) panel.classList.remove('open');
    });
}

async function loadComments() {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/posts/${currentPostId}/comments`, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return;
    const comments = await res.json();
    const list = document.getElementById('commentsList');
    const countEl = document.getElementById('commentsCount');
    if (countEl) countEl.textContent = comments.length > 0 ? comments.length + ' коммент.' : '';
    list.innerHTML = '';
    if (comments.length === 0) {
        list.innerHTML = '<div style="text-align:center;color:var(--text-muted);font-size:13px;padding:32px 16px;">Комментариев пока нет.<br>Будьте первым!</div>';
        return;
    }
    let lastDate = null;
    comments.forEach(c => {
        // Date separator
        const cDate = new Date(c.createdAt);
        const dateKey = cDate.toDateString();
        if (dateKey !== lastDate) {
            lastDate = dateKey;
            const sep = document.createElement('div');
            sep.className = 'date-separator';
            sep.innerHTML = `<span>${formatDateLabel(cDate)}</span>`;
            list.appendChild(sep);
        }
        const div = document.createElement('div');
        div.className = 'cmt-item';
        const cachedC = window._friendsCache?.find(f => f.username === c.from);
        const cAvatar = cachedC?.avatar || c.avatar || '😀';
        const cName = cachedC?.displayName || c.displayName || c.from;
        const time = new Date(c.createdAt).toLocaleTimeString('ru', {hour:'2-digit',minute:'2-digit'});
        div.innerHTML = `
            <div class="cmt-avatar" onclick="closeComments();openUserProfile('${escapeHtml(c.from)}')" style="cursor:pointer;">${renderAvatar(cAvatar, 36)}</div>
            <div class="cmt-body">
                <div class="cmt-header">
                    <span class="cmt-name" style="color:${c.color||'var(--accent)'}">${escapeHtml(cName)}</span>
                    <span class="cmt-time">${time}</span>
                </div>
                <div class="cmt-text">${escapeHtml(c.text)}</div>
            </div>`;
        list.appendChild(div);
    });
    list.scrollTop = list.scrollHeight;
}

async function submitComment() {
    const token = localStorage.getItem('token');
    const input = document.getElementById('commentInput');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    const res = await fetch(`/api/posts/${currentPostId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ text })
    });
    if (res.ok) await loadComments();
}

// Подгружаем каналы при переключении на таб
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.dataset.tab === 'channels') loadChannels();
        });
    });
});

function clearPostImage() {
    document.getElementById('postImageInput').value = '';
    document.getElementById('postImageName').textContent = '';
    document.getElementById('postImagePreview').removeAttribute('src');
    document.querySelector('.post-attachment').hidden = true;
}

function previewPostImage(input) {
    const file = input.files[0];
    if (!file) return;
    document.getElementById('postImageName').textContent = file.name;
    const reader = new FileReader();
    reader.onload = e => {
        if (input.files[0] !== file) return;
        document.querySelector('.post-attachment').hidden = false;
        const img = document.getElementById('postImagePreview');
        img.src = e.target.result;
        img.style.display = 'block';
    };
    reader.readAsDataURL(file);
}

// Search filter buttons
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.search-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.search-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const input = document.getElementById('searchUserInput');
            if (input.value.trim()) input.dispatchEvent(new Event('input'));
        });
    });
});

// ===== Own Profile (burger click) =====
function applyProfileBanner(element, image = '', color = '') {
    if (!element) return;
    element.style.removeProperty('background');
    if (/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(image)) {
        element.style.background = `url("${image}") center/cover no-repeat`;
    } else if (isBannerColor(color)) {
        element.style.background = color;
    }
}

function isBannerColor(value) {
    return typeof value === 'string' && /^(?:#[0-9a-f]{3,8}|linear-gradient\([0-9a-f#%.,\sdeg+-]+\))$/i.test(value);
}

function ownProfileStatus(text) {
    const status = document.getElementById('opProfileStatus');
    status.textContent = text;
    if (text) status.scrollIntoView({block:'nearest'});
}

async function changeOwnProfile(fields) {
    const res = await fetch('/api/me/update', {
        method: 'POST', headers: {'Content-Type':'application/json', Authorization:'Bearer ' + localStorage.getItem('token')},
        body: JSON.stringify(fields)
    });
    if (!res.ok) throw new Error('profile update');
}

const OP_EMOJIS = ['😀','😎','🤩','🥰','😜','🤗','🦊','🐯','🦁','🐉','🌟','🔥','💎','🚀','🎯','🎮','🎵','🏆','🌈','🌊','🤖','🎨','🦄','🐺','🐼'];

async function openOwnProfile() {
    if (!currentUser) return;
    const modal = document.getElementById('ownProfileModal');
    const card = document.getElementById('ownProfileCard');
    if (!modal) return;

    modal.style.display = 'flex';
    card.style.transform = 'scale(1)';
    card.style.opacity = '1';
    window.MeshtMobile?.open(modal, closeOwnProfile, '.mp-profile-close');
    cancelOpName();
    cancelOpBio();
    ownProfileStatus('');
    document.getElementById('opDisplayName').textContent = currentUser.displayName || currentUser.username;

    let data;
    try {
        const res = await fetch('/api/me', {headers:{Authorization:'Bearer ' + localStorage.getItem('token')}});
        if (!res.ok) throw new Error('profile load');
        data = await res.json();
    } catch {
        ownProfileStatus('Не удалось загрузить профиль. Попробуйте открыть его снова.');
        return;
    }
    if (modal.style.display === 'none') return;

    // Avatar
    const avEl = document.getElementById('opAvatar');
    if (isImgAvatar(data.avatar)) {
        avEl.innerHTML = `<img src="${escapeHtml(data.avatar)}" style="width:100%;height:100%;object-fit:cover;">`;
    } else {
        avEl.textContent = data.avatar || '😀';
    }

    applyProfileBanner(document.getElementById('opBanner'), data.bannerImage, data.bannerColor);

    // Name
    document.getElementById('opDisplayName').textContent = data.displayName || data.username;
    document.getElementById('opUsername').textContent = '@' + data.username;

    // Bio
    document.getElementById('opBioText').textContent = data.bio || 'Нажмите карандаш чтобы добавить';

    // Birthdate
    document.getElementById('opBdInput').value = data.birthdate || '';
    document.getElementById('opBdVisible').checked = !!data.birthdateVisible;

    // The accessible portrait studio opens on demand, leaving old photos intact.
}

function closeOwnProfile() {
    const modal = document.getElementById('ownProfileModal');
    const card = document.getElementById('ownProfileCard');
    card.style.transform = 'scale(0.94)'; card.style.opacity = '0';
    modal.style.display = 'none';
    window.MeshtMobile?.closed(modal, document.getElementById('burgerBtn'));
}


function openOpAvatarPicker() {
    if (!currentUser) return;
    window.MeshtPortraitStudio.open(currentUser.avatar, saveOpAvatar);
}

async function saveOpAvatar(avatar) {
    const owner = currentUser?.username;
    if (!owner) return false;
    const res = await apiFetch('/api/me/update', {method:'POST', body:JSON.stringify({avatar})});
    if (!res?.ok || owner !== currentUser?.username) return false;
    currentUser.avatar = avatar;
    localStorage.setItem('user', JSON.stringify(currentUser));
    window._userAvatarCache[owner] = avatar;
    const self = window._friendsCache?.find(p => p.username === owner);
    if (self) self.avatar = avatar;
    for (const id of ['opAvatar','settingsAvatar','burgerAvatar']) {
        const el = document.getElementById(id);
        if (!el) continue;
        const img = new Image();
        img.src = avatar; img.alt = '';
        img.style.cssText = 'width:100%;height:100%;border-radius:50%;object-fit:cover';
        el.replaceChildren(img);
    }
    return true;
}

// Name editing
function startEditOpName() {
    document.getElementById('opNameView').style.display='none';
    const edit = document.getElementById('opNameEdit'); edit.style.display='flex';
    document.getElementById('opNameInput').value = document.getElementById('opDisplayName').textContent;
    document.getElementById('opNameInput').focus();
}
function cancelOpName() { document.getElementById('opNameView').style.display='flex'; document.getElementById('opNameEdit').style.display='none'; }
async function saveOpName() {
    const val = document.getElementById('opNameInput').value.trim();
    if (!val) return;
    try {
        await changeOwnProfile({displayName: val});
        document.getElementById('opDisplayName').textContent = val;
        currentUser.displayName = val;
        if (document.getElementById('settingsUsername')) document.getElementById('settingsUsername').textContent = val;
        if (document.getElementById('burgerUsername')) document.getElementById('burgerUsername').textContent = val;
        cancelOpName();
        ownProfileStatus('Имя сохранено.');
    } catch {
        ownProfileStatus('Не удалось сохранить имя. Правка не потерялась.');
    }
}

// Bio editing
function startEditOpBio() {
    document.getElementById('opBioView').style.display='none';
    const edit = document.getElementById('opBioEdit'); edit.style.display='flex';
    document.getElementById('opBioInput').value = document.getElementById('opBioText').textContent === 'Нажмите карандаш чтобы добавить' ? '' : document.getElementById('opBioText').textContent;
    document.getElementById('opBioInput').focus();
}
function cancelOpBio() { document.getElementById('opBioView').style.display='block'; document.getElementById('opBioEdit').style.display='none'; }
async function saveOpBio() {
    const val = document.getElementById('opBioInput').value.trim();
    try {
        await changeOwnProfile({bio: val});
        document.getElementById('opBioText').textContent = val || 'Нажмите карандаш чтобы добавить';
        cancelOpBio();
        ownProfileStatus('Описание сохранено.');
    } catch {
        ownProfileStatus('Не удалось сохранить описание. Правка не потерялась.');
    }
}

// Birthdate
async function saveOpBirthdate() {
    const birthdate = document.getElementById('opBdInput').value;
    const birthdateVisible = document.getElementById('opBdVisible').checked;
    try {
        await changeOwnProfile({birthdate, birthdateVisible});
        ownProfileStatus('Дата рождения сохранена.');
    } catch {
        ownProfileStatus('Не удалось сохранить дату рождения.');
    }
}

// ===== Channel Profile Panel =====
function openChannelProfile() {
    if (!currentChannelId) return;
    const panel = document.getElementById('channelProfilePanel');
    const inner = document.getElementById('channelProfileInner');
    // Fill data
    document.getElementById('cpAvatar').textContent = document.getElementById('channelViewAvatar').textContent;
    document.getElementById('cpName').textContent = document.getElementById('channelViewName').textContent;
    document.getElementById('cpSubs').textContent = document.getElementById('channelViewSubs').textContent;
    // Owner section
    const isOwner = currentUser && currentChannelOwner === currentUser.username;
    document.getElementById('cpManageBtn').style.display = isOwner ? 'flex' : 'none';
    document.getElementById('cpLeaveBtn').style.display = isOwner ? 'none' : 'flex';
    applyProfileBanner(inner.querySelector('.cp-banner'), '', currentChannelBanner);
    // Update mute button state
    const cpMuteBtn = document.getElementById('cpMuteBtn');
    if (cpMuteBtn) updateMuteBtn(cpMuteBtn, mutedChannels.has(String(currentChannelId)));
    panel.style.display = 'flex';
    requestAnimationFrame(() => { requestAnimationFrame(() => { inner.style.transform = 'scale(1)'; inner.style.opacity = '1'; }); });
}
function closeChannelProfile() {
    const panel = document.getElementById('channelProfilePanel');
    const inner = document.getElementById('channelProfileInner');
    inner.style.transform = 'scale(0.92)';
inner.style.opacity = '0';
setTimeout(() => panel.style.display = 'none', 220);
}
async function unsubscribeChannel() {
    if (!currentChannelId) return;
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/channels/${currentChannelId}/unsubscribe`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token }
    });
    if (res.ok) {
        closeChannelProfile();
        currentChannelId = null; currentChannelOwner = null;
        document.getElementById('channelViewPanel').style.display = 'none';
        document.getElementById('channelView').style.display = 'none';
        loadChannels();
        if (window.innerWidth <= 768) { sidebar.classList.add('open'); document.getElementById('noChatSelected').style.display = 'none'; }
        else document.getElementById('noChatSelected').style.display = 'flex';
    }
}
function openChannelManage() {
    if (!currentChannelId) return;
    _selectedChannelBanner = null;
    const avatar = document.getElementById('channelViewAvatar')?.textContent || '📢';
    const name = document.getElementById('channelViewName')?.textContent || '';
    document.getElementById('cmAvatarPreview').innerText = avatar;
    document.getElementById('cmNameInput').value = name;
    document.getElementById('cmDescInput').value = '';
    document.getElementById('cmAvatarPanel').style.display = 'none';
    const CM_EMOJIS = ['📢','📡','📻','🎙️','🔔','💬','🌐','🔥','⭐','💡','🎯','🚀','🎮','🎵','🏆','❤️','🎉','🌈','💎','🦁','🐉','🌙','☀️','🌊','🤖','🎨','📚','🍕','🎪','🎭'];
    document.getElementById('cmAvatarGrid').innerHTML = CM_EMOJIS.map(e =>
        `<button onclick="selectCmAvatar('${e}')" style="font-size:22px;background:none;border:none;cursor:pointer;padding:4px;border-radius:8px;transition:background 0.15s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='none'">${e}</button>`
    ).join('');
    // Banner colors
    const BANNER_COLORS = [
        { label: 'По умолчанию', value: '' },
        { label: '', value: 'linear-gradient(135deg, #cc5588 0%, #af6e7c 100%)' },
        { label: '', value: 'linear-gradient(135deg, #5588cc 0%, #7c6eaf 100%)' },
        { label: '', value: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)' },
        { label: '', value: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' },
        { label: '', value: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)' },
        { label: '', value: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)' },
        { label: '', value: 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)' },
        { label: '', value: 'linear-gradient(135deg, #111 0%, #333 100%)' },
    ];
    const currentColor = currentChannelBanner;
    document.getElementById('cmBannerColors').innerHTML = BANNER_COLORS.map(c =>
        `<button onclick="selectBannerColor(this, '${c.value}', 'channel')"
            style="width:32px;height:32px;border-radius:50%;border:3px solid ${currentColor===c.value?'var(--accent)':'transparent'};cursor:pointer;background:${c.value||'var(--glass-input)'};transition:border 0.15s;flex-shrink:0;"
            title="${c.label||c.value}"></button>`
    ).join('');
    document.getElementById('channelManageModal').classList.add('open');
}
function closeChannelManage() {
    document.getElementById('channelManageModal').classList.remove('open');
}
function toggleCmAvatarPanel() {
    const p = document.getElementById('cmAvatarPanel');
    p.style.display = p.style.display === 'none' ? 'block' : 'none';
}
function selectCmAvatar(emoji) {
    document.getElementById('cmAvatarPreview').innerText = emoji;
    document.getElementById('cmAvatarPanel').style.display = 'none';
}
let _selectedChannelBanner = null;
let _selectedGroupBanner = null;
function selectBannerColor(btn, color, type) {
    const container = btn.parentElement;
    container.querySelectorAll('button').forEach(b => b.style.borderColor = 'transparent');
    btn.style.borderColor = 'var(--accent)';
    if (type === 'channel') _selectedChannelBanner = color;
    else _selectedGroupBanner = color;
}
async function saveChannelManage() {
    const token = localStorage.getItem('token');
    const avatar = document.getElementById('cmAvatarPreview').innerText;
    const name = document.getElementById('cmNameInput').value.trim();
    const description = document.getElementById('cmDescInput').value.trim();
    if (!name) { showMeshtProblem('Введите название и повторите.','Enter a name and try again.','Нужно название','Name required'); return; }
    const bannerColor = _selectedChannelBanner ?? undefined;
    const res = await fetch(`/api/channels/${currentChannelId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ avatar, name, description, bannerColor })
    });
    if (res.ok) {
        document.getElementById('channelViewAvatar').textContent = avatar;
        document.getElementById('channelViewName').textContent = name;
        document.getElementById('cpAvatar').textContent = avatar;
        document.getElementById('cpName').textContent = name;
        const item = document.querySelector(`.channel-item[data-id="${currentChannelId}"] .channel-avatar`);
        if (item) item.textContent = avatar;
        document.querySelectorAll(`.post-channel-avatar[data-channel-avatar="${currentChannelId}"]`).forEach(el => el.textContent = avatar);
        if (bannerColor !== undefined) {
            currentChannelBanner = bannerColor;
            applyProfileBanner(document.querySelector('#channelProfileInner .cp-banner'), '', bannerColor);
        }
        _selectedChannelBanner = null;
        closeChannelManage();
    } else { showMeshtProblem('Не удалось сохранить. Проверьте соединение и повторите.','Could not save your changes. Check the connection and try again.'); }
}

// Mute toggles
function toggleGroupMute(btn) {
    if (!currentGroupId) return;
    const muted = mutedGroups.has(currentGroupId);
    if (muted) { mutedGroups.delete(currentGroupId); } else { mutedGroups.add(currentGroupId); }
    localStorage.setItem('mutedGroups', JSON.stringify([...mutedGroups]));
    updateMuteBtn(btn, !muted);
}
function toggleChannelMute(btn) {
    if (!currentChannelId) return;
    const muted = mutedChannels.has(currentChannelId);
    if (muted) { mutedChannels.delete(currentChannelId); } else { mutedChannels.add(currentChannelId); }
    localStorage.setItem('mutedChannels', JSON.stringify([...mutedChannels]));
    updateMuteBtn(btn, !muted);
}
function updateMuteBtn(btn, muted) {
    const svg = btn.querySelector('svg');
    if (muted) {
        btn.style.opacity = '0.5';
        // Add strikethrough line to bell
        if (svg) svg.innerHTML = '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/><line x1="2" y1="2" x2="22" y2="22" stroke="currentColor" stroke-width="2"/>';
    } else {
        btn.style.opacity = '1';
        if (svg) svg.innerHTML = '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/>';
    }
}
async function setChannelAvatar(emoji) {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/channels/${currentChannelId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ avatar: emoji })
    });
    if (res.ok) {
        document.getElementById('channelViewAvatar').textContent = emoji;
        document.getElementById('cpAvatar').textContent = emoji;
        // Обнови в списке
        const item = document.querySelector(`.channel-item[data-id="${currentChannelId}"] .channel-avatar`);
        if (item) item.textContent = emoji;
        document.querySelectorAll(`.post-channel-avatar[data-channel-avatar="${currentChannelId}"]`).forEach(el => {
    el.textContent = emoji;
});
    }
}

// ========== Group Settings ==========
const GS_EMOJIS = ['👥','🔥','💬','🎮','🎵','📚','🏆','⚡','🌟','💎','🚀','🎯','🌈','🦁','🐯','🦊','🐺','🦅','🐉','🌊','🎭','🎪','🎸','🎤','🏀','⚽','🎲','🃏','🌙','☀️','💡','🔮','🛡️','⚔️','🎓','🏛️','🌺','🍀','💰','🎁'];

async function openGroupSettings() {
    if (!currentGroupId) return;
    _selectedGroupBanner = null;
    const token = localStorage.getItem('token');
    const groups = await (await fetch('/api/groups', { headers: { 'Authorization': `Bearer ${token}` } })).json();
    const group = groups.find(g => String(g._id) === String(currentGroupId));
    if (!group) return;

    document.getElementById('gsAvatarPreview').innerText = group.avatar || '👥';
    document.getElementById('gsNameInput').value = group.name || '';
    document.getElementById('gsDescInput').value = group.description || '';
    document.getElementById('gsAvatarPanel').style.display = 'none';

    // Build emoji grid
    const grid = document.getElementById('gsAvatarGrid');
    grid.innerHTML = GS_EMOJIS.map(e =>
        `<button onclick="selectGsAvatar('${e}')" style="font-size:22px;background:none;border:none;cursor:pointer;padding:4px;border-radius:8px;transition:background 0.15s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='none'">${e}</button>`
    ).join('');

    // Banner colors
    const BANNER_COLORS = [
        { value: '' },
        { value: 'linear-gradient(135deg, #5588cc 0%, #7c6eaf 100%)' },
        { value: 'linear-gradient(135deg, #cc5588 0%, #af6e7c 100%)' },
        { value: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)' },
        { value: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' },
        { value: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)' },
        { value: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)' },
        { value: 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)' },
        { value: 'linear-gradient(135deg, #111 0%, #333 100%)' },
    ];
    const currentColor = group.bannerColor || '';
    document.getElementById('gsBannerColors').innerHTML = BANNER_COLORS.map(c =>
        `<button onclick="selectBannerColor(this, '${c.value}', 'group')"
            style="width:32px;height:32px;border-radius:50%;border:3px solid ${currentColor===c.value?'var(--accent)':'transparent'};cursor:pointer;background:${c.value||'var(--glass-input)'};transition:border 0.15s;flex-shrink:0;"></button>`
    ).join('');

    document.getElementById('groupSettingsModal').classList.add('open');
}

function closeGroupSettings() {
    document.getElementById('groupSettingsModal').classList.remove('open');
}

function toggleGsAvatarPanel() {
    const p = document.getElementById('gsAvatarPanel');
    p.style.display = p.style.display === 'none' ? 'block' : 'none';
}

function selectGsAvatar(emoji) {
    document.getElementById('gsAvatarPreview').innerText = emoji;
    document.getElementById('gsAvatarPanel').style.display = 'none';
}

async function saveGroupSettings() {
    const token = localStorage.getItem('token');
    const name = document.getElementById('gsNameInput').value.trim();
    const description = document.getElementById('gsDescInput').value.trim();
    const avatar = document.getElementById('gsAvatarPreview').innerText;

    if (!name) { showMeshtProblem('Введите название группы.','Enter a group name.','Нужно название','Name required'); return; }

    const bannerColor = _selectedGroupBanner ?? undefined;
    const res = await fetch(`/api/groups/${currentGroupId}`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, avatar, bannerColor })
    });

    if (res.ok) {
        const updated = await res.json();
        // Update header
        document.querySelector('.chat-title').innerText = updated.name;
        // Update sidebar item
        const item = document.querySelector(`.group-item[data-id="${currentGroupId}"]`);
        if (item) {
            const nameEl = item.querySelector('.group-name');
            if (nameEl) nameEl.innerText = updated.name;
            const avatarEl = item.querySelector('.group-avatar');
            if (avatarEl) avatarEl.innerText = updated.avatar;
        }
        applyProfileBanner(document.querySelector('#groupInfoModal .gp-banner'), '', updated.bannerColor);
        _selectedGroupBanner = null;
        closeGroupSettings();
    } else {
        showMeshtProblem('Не удалось сохранить. Проверьте соединение и повторите.','Could not save your changes. Check the connection and try again.');
    }
}

// Handle group_updated socket event - registered after socket init
function registerGroupUpdatedHandler() {
    if (!socket) return;
    socket.on('group_updated', ({ group }) => {
        if (!group) return;
        if (currentGroupId === String(group._id)) {
            document.querySelector('.chat-title').innerText = group.name;
        }
        const item = document.querySelector(`.group-item[data-id="${group._id}"]`);
        if (item) {
            const nameEl = item.querySelector('.group-name');
            if (nameEl) nameEl.innerText = group.name;
            const avatarEl = item.querySelector('.group-avatar');
            if (avatarEl) avatarEl.innerText = group.avatar;
        }
    });
}

// ═══════════════════════════════════════════════
// NOTIFICATIONS
// ═══════════════════════════════════════════════
function updateNotificationControls() {
    const button=document.getElementById('notifPermBtn'), status=document.getElementById('meshtNoticeStatus');
    if(!button||!status)return;
    const permission='Notification' in window?Notification.permission:'unsupported';
    const enabled=MeshtPreferences.get('os');
    const texts={
        granted:enabled?meshtUi('Разрешено браузером. Mesht показывает системные уведомления только в фоне.','Allowed. Mesht only shows system notifications in the background.'):
            meshtUi('Разрешение браузера есть, но уведомления отключены в Mesht.','Browser permission is granted, but Mesht notifications are paused.'),
        denied:meshtUi('Браузер заблокировал уведомления. Измените разрешение сайта в настройках браузера.','The browser blocked notifications. Change the site permission in browser settings.'),
        unsupported:meshtUi('В этом браузере нет поддержки системных уведомлений.','This browser does not support system notifications.'),
        default:meshtUi('Разрешение ещё не запрошено.','Permission has not been requested.')
    };
    status.textContent=texts[permission]||texts.default;button.hidden=permission!=='default';
}
async function requestNotifPermission() {
    // This explicit action still opens the browser's real permission UI.
    if(!('Notification' in window))return updateNotificationControls();
    try{if(Notification.permission==='default')await Notification.requestPermission();}
    catch{showMeshtProblem('Браузер не смог открыть запрос разрешения.','The browser could not show the permission request.');}
    updateNotificationControls();
}
document.addEventListener('mesht-preference',event=>{
    if(event.detail?.name==='os')updateNotificationControls();
    if(event.detail?.name==='banners'){
        if(!MeshtPreferences.get('banners'))dmQueue.clear();
        renderDmNotice();
    }
});

// Sound notification
const _notifAudioCtx = { ctx: null };
function playNotifSound() {
    if (!document.getElementById('soundToggle')?.checked) return;
    try {
        if (!_notifAudioCtx.ctx) _notifAudioCtx.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const ctx = _notifAudioCtx.ctx;
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const gain = ctx.createGain();
        o1.connect(gain); o2.connect(gain); gain.connect(ctx.destination);
        o1.type = 'sine'; o2.type = 'sine';
        o1.frequency.setValueAtTime(880, ctx.currentTime);
        o1.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.12);
        o2.frequency.setValueAtTime(1100, ctx.currentTime + 0.08);
        o2.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.2);
        gain.gain.setValueAtTime(0, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
        o1.start(ctx.currentTime); o1.stop(ctx.currentTime + 0.28);
        o2.start(ctx.currentTime + 0.08); o2.stop(ctx.currentTime + 0.28);
    } catch(e) {}
}

function saveSoundPref(val) { localStorage.setItem('soundEnabled', val ? '1' : '0'); }

function restoreSoundPref() {
    const saved = localStorage.getItem('soundEnabled');
    const toggle = document.getElementById('soundToggle');
    if (toggle && saved !== null) toggle.checked = saved === '1';
}

function showSystemNoticeIfEnabled(text) {
    if (!MeshtPreferences.get('os') || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
    try {
        const n = new Notification('Mesht', {body: text, icon: '/logo.png'});
        setTimeout(() => n.close(), 5000);
    } catch { /* Some mobile browsers do not support the Notification constructor. */ }
}

function showNotification(text) {
    playNotifSound();
    showSystemNoticeIfEnabled(text);
    showToast(text);
}

// Direct-message cards are local UI: no payloads in storage, worker, title or OS notification.
const seenDmEvents = new Set();
const dmQueue = new Map(); // In arrival order, coalesce each sender without changing the displayed target.
const dmCard = document.getElementById('dmNotice');
const dmLive = document.getElementById('dmNoticeLive'); // Present before the first event for assistive technology.
const dmOpen = dmCard.querySelector('.dm-notice-open');
const dmClose = dmCard.querySelector('.dm-notice-close');
let dmReturnFocus = null;
const dmPreview = (text, fallback) => {
    const clean = typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : '';
    const chars = Array.from(clean);
    return clean ? chars.slice(0, 100).join('') + (chars.length > 100 ? '…' : '') : t(fallback);
};

function renderDmNotice() {
    const next = dmQueue.entries().next().value;
    if (!MeshtPreferences.get('banners') || !next || !currentUser || document.hidden) {
        dmCard.hidden = true;
        dmLive.textContent = '';
        delete dmCard.dataset.sender;
        dmCard.querySelector('.dm-notice-name').textContent = '';
        dmCard.querySelector('.dm-notice-excerpt').textContent = '';
        return;
    }
    const [username, item] = next;
    dmCard.dataset.sender = username;
    dmCard.setAttribute('aria-label', t('Личное сообщение'));
    dmCard.querySelector('.dm-notice-kicker').textContent = t('Личное сообщение');
    dmCard.querySelector('.dm-notice-name').textContent = item.name;
    dmCard.querySelector('.dm-notice-excerpt').textContent = item.preview;
    dmOpen.textContent = t('Открыть чат');
    dmOpen.setAttribute('aria-label', t('Открыть чат') + ': ' + item.name);
    dmClose.setAttribute('aria-label', t('Закрыть уведомление'));
    dmCard.hidden = false;
    const announcement = t('Новое личное сообщение') + ': ' + item.name + '. ' + item.preview;
    if (dmLive.textContent !== announcement) dmLive.textContent = announcement;
}

function offerDmNotice(msg) {
    if (!MeshtPreferences.get('banners') || msg.deleted || !msg.from || msg.readBy?.includes(currentUser?.username)) return;
    const fallback = msg.audioUrl ? 'Голосовое сообщение' : msg.imageUrl ? 'Фотография' : 'Вложение';
    // Cap queue memory; never change the first (actionable) target under the user's pointer.
    if (!dmQueue.has(msg.from) && dmQueue.size >= 12) dmQueue.delete([...dmQueue.keys()][1]);
    dmQueue.set(msg.from, {
        id: msg._id, fallback, preview: dmPreview(msg.text, fallback),
        name: window._friendsCache?.find(f => f.username === msg.from)?.displayName || msg.from
    });
    if (dmQueue.keys().next().value === msg.from) renderDmNotice();
}

function dismissDmNotice(sender) {
    if (!dmQueue.has(sender)) return;
    const wasFirst = dmQueue.keys().next().value === sender;
    dmQueue.delete(sender);
    if (wasFirst) renderDmNotice();
}

function reviseDmNotice(id, newText) {
    for (const [sender, item] of dmQueue) if (item.id === id) {
        if (newText === null) dismissDmNotice(sender);
        else {
            item.preview = dmPreview(newText, item.fallback);
            if (dmQueue.keys().next().value === sender) renderDmNotice();
        }
        break;
    }
}

function resetDmNotices() {
    dmQueue.clear(); seenDmEvents.clear(); dmReturnFocus = null;
    renderDmNotice();
}

dmCard.addEventListener('focusin', e => {
    if (e.relatedTarget && !dmCard.contains(e.relatedTarget)) dmReturnFocus = e.relatedTarget;
});
function dismissDisplayedNotice() {
    const focused = dmCard.contains(document.activeElement);
    dismissDmNotice(dmCard.dataset.sender);
    if (focused && dmCard.hidden) {
        const previous = dmReturnFocus?.isConnected && dmReturnFocus.getClientRects().length && dmReturnFocus;
        (previous || document.getElementById('burgerBtn')).focus({preventScroll:true});
    }
}
dmCard.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn || !currentUser || dmCard.hidden) return;
    if (btn === dmClose) return dismissDisplayedNotice();
    if (btn !== dmOpen) return;
    const target = dmCard.dataset.sender;
    if (!dmQueue.has(target) || dmQueue.keys().next().value !== target) return;
    closeBurgerMenu();
    if (document.getElementById('settingsPanel').classList.contains('open')) closeSettingsPanel();
    switchChat(target);
    document.querySelector('#chatHeader .chat-title-wrap').focus({preventScroll:true});
});
dmCard.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismissDisplayedNotice(); }
});
document.addEventListener('visibilitychange', renderDmNotice);

function showToast(text) {
    let toast = document.getElementById('appToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'appToast';
        toast.setAttribute('role', 'status');
        toast.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%) translateY(20px);background:#1e1e2e;border:1px solid rgba(255,255,255,0.12);color:#e8e8e8;padding:10px 18px;border-radius:12px;font-size:13px;z-index:9990;opacity:0;transition:all 0.25s ease;pointer-events:none;max-width:320px;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,0.4);';
        document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(-50%) translateY(20px)';
    }, 3000);
}

// ═══════════════════════════════════════════════
// DELETE ACCOUNT
// ═══════════════════════════════════════════════
async function confirmDeleteAccount() {
    const account=currentUser?.username;if(!account)return;
    const ok=await protectedMeshtAction('account-delete:'+account,{
        title:meshtUi('Удалить аккаунт?','Delete account?'),
        message:meshtUi(`Аккаунт «${account}», связанная переписка, созданные вами группы и каналы будут удалены. Это необратимо.`,`The account “${account}”, its conversations, and groups and channels you created will be removed. This cannot be undone.`),
        accept:meshtUi('Удалить аккаунт','Delete account')
    },'/api/me');
    if(ok){localStorage.clear();location.reload();}
}

// ═══════════════════════════════════════════════
// ONBOARDING
// ═══════════════════════════════════════════════
let _onboardStep = 1;
const _onboardTotal = 4;

function showOnboarding() {
    if (!currentUser || currentChat || currentGroupId || currentChannelId || localStorage.getItem('onboardingDone')) return;
    _onboardStep = 1;
    const overlay = document.getElementById('onboardingOverlay');
    if (!overlay) return;
    overlay.style.display = 'flex';
    overlay.querySelector('.secondary-btn').focus();
    const card = document.getElementById('onboardingCard');
    requestAnimationFrame(() => requestAnimationFrame(() => { card.style.opacity = '1'; card.style.transform = 'scale(1) translateY(0)'; }));
    _renderOnboardDots();
    _renderOnboardStep();
}

function _renderOnboardStep() {
    document.querySelectorAll('.onboarding-step').forEach(s => s.classList.remove('active'));
    const step = document.querySelector(`.onboarding-step[data-step="${_onboardStep}"]`);
    if (step) step.classList.add('active');
    const btn = document.getElementById('onboardingNextBtn');
    if (btn) btn.textContent = _onboardStep === _onboardTotal ? 'Начать' : 'Далее';
    _renderOnboardDots();
}

function _renderOnboardDots() {
    const dots = document.getElementById('onboardingDots');
    if (!dots) return;
    dots.innerHTML = Array.from({length: _onboardTotal}, (_, i) =>
        `<span class="onboarding-dot ${i + 1 === _onboardStep ? 'active' : ''}"></span>`
    ).join('');
}

function onboardingNext() {
    if (_onboardStep >= _onboardTotal) { onboardingSkip(); return; }
    _onboardStep++;
    _renderOnboardStep();
}

function onboardingSkip() {
    localStorage.setItem('onboardingDone', '1');
    const overlay = document.getElementById('onboardingOverlay');
    const card = document.getElementById('onboardingCard');
    if (card) { card.style.opacity = '0'; card.style.transform = 'scale(0.92) translateY(20px)'; }
    setTimeout(() => { if (overlay) overlay.style.display = 'none'; }, 250);
}

// ═══════════════════════════════════════════════
// SKELETON LOADING
// ═══════════════════════════════════════════════
function showSkeletons(containerId, count = 4) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const tmpl = document.getElementById('skeletonFriend');
    if (!tmpl) return;
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
        container.appendChild(tmpl.content.cloneNode(true));
    }
}

// Patch loadFriends to show skeletons first
const _origLoadFriends = window.loadFriends;
window.loadFriends = async function() {
    showSkeletons('friendsList', 5);
    return _origLoadFriends ? _origLoadFriends.apply(this, arguments) : undefined;
};

// Init on login success
const _origLoginSuccess = window.loginSuccess;
window.loginSuccess = function(token, user) {
    if (_origLoginSuccess) _origLoginSuccess.apply(this, arguments);
    // Init sound pref
    restoreSoundPref();
    // Show onboarding for new users
    setTimeout(showOnboarding, 1200);
    updateNotificationControls();
};

// Keep the list and the active conversation reachable across orientation changes.
const compactLayout = window.matchMedia('(max-width: 768px)');
compactLayout.addEventListener('change', ({ matches }) => {
    const active = currentChat || currentGroupId || currentChannelId;
    sidebar.classList.toggle('open', matches && !active);
    document.getElementById('noChatSelected').style.display = matches || active ? 'none' : 'flex';
    document.getElementById('backBtn').style.display = matches && active ? 'flex' : 'none';
    document.getElementById('channelBackBtn').style.display = matches && currentChannelId ? 'flex' : 'none';
    if (!matches) document.querySelector('.main').style.height = '';
});

// ========== User Profile Modal ==========
async function openUserProfile(username) {
    if (!username) return;
    const token = localStorage.getItem('token');
    const modal = document.getElementById('userProfileModal');
    const card = document.getElementById('userProfileCard');
    if (!modal) return;

    modal.style.display = 'flex';
    requestAnimationFrame(() => requestAnimationFrame(() => {
        card.style.transform = 'scale(1)';
        card.style.opacity = '1';
    }));

    try {
        const data = await (await fetch(`/api/users/${encodeURIComponent(username)}/profile`, {
            headers: { Authorization: 'Bearer ' + token }
        })).json();

        applyProfileBanner(document.getElementById('upBanner'), data.bannerImage, data.bannerColor);

        // Cache avatar for use in message rendering
        if (data.username && data.avatar) {
            window._userAvatarCache[data.username] = data.avatar;
        }

        // Avatar
        const avEl = document.getElementById('upAvatar');
        if (isImgAvatar(data.avatar)) {
            avEl.innerHTML = `<img src="${escapeHtml(data.avatar)}" style="width:100%;height:100%;object-fit:cover;">`;
        } else {
            avEl.textContent = data.avatar || '😀';
        }

        // Name & username
        document.getElementById('upDisplayName').textContent = data.displayName || data.username;
        document.getElementById('upUsername').textContent = `@${data.username}`;

        // Online
        const onlineEl = document.getElementById('upOnlineStatus');
        if (data.online) {
            onlineEl.innerHTML = `<span style="color:var(--accent);">● в сети</span>`;
        } else if (data.lastSeen) {
            onlineEl.textContent = formatLastSeen(data.lastSeen);
            onlineEl.style.color = 'var(--text-secondary)';
        } else {
            onlineEl.textContent = '';
        }

        // Bio
        const bioWrap = document.getElementById('upBioWrap');
        if (data.bio) {
            document.getElementById('upBio').textContent = data.bio;
            bioWrap.style.display = 'block';
        } else {
            bioWrap.style.display = 'none';
        }

        // Birthdate
        const bdWrap = document.getElementById('upBdWrap');
        if (data.birthdate) {
            document.getElementById('upBirthdate').textContent = formatBirthdate(data.birthdate);
            bdWrap.style.display = 'block';
        } else {
            bdWrap.style.display = 'none';
        }

        // Actions
        const actions = document.getElementById('upActions');
        actions.innerHTML = '';
        if (username !== currentUser?.username) {
            if (data.isFriend) {
                // Friend: show Write button
                const msgBtn = document.createElement('button');
                msgBtn.className = 'primary-btn';
                msgBtn.style.cssText = 'flex:1;margin-bottom:0;padding:10px;';
                msgBtn.textContent = 'Написать';
                msgBtn.onclick = () => { closeUserProfile(); switchChat(username); };
                actions.appendChild(msgBtn);
            } else {
                // Not friend: show Add button
                const addBtn = document.createElement('button');
                addBtn.className = 'primary-btn';
                addBtn.style.cssText = 'flex:1;margin-bottom:0;padding:10px;';
                addBtn.textContent = '+ Добавить в друзья';
                addBtn.dataset.sendFr = username;
                addBtn.onclick = async () => {
                    await sendFriendRequest(username);
                    addBtn.textContent = '✓ Запрос отправлен';
                    addBtn.disabled = true;
                };
                actions.appendChild(addBtn);
            }
        }
    } catch(e) {
        console.error('Profile load error', e);
    }
}

function closeUserProfile() {
    const modal = document.getElementById('userProfileModal');
    const card = document.getElementById('userProfileCard');
    if (!modal) return;
    card.style.transform = 'scale(0.94)';
    card.style.opacity = '0';
    setTimeout(() => { modal.style.display = 'none'; }, 200);
}

function formatBirthdate(str) {
    if (!str) return '';
    const d = new Date(str);
    if (isNaN(d)) return str;
    const months = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    const now = new Date();
    const age = now.getFullYear() - d.getFullYear() - (now < new Date(now.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()} (${age} лет)`;
}

// Bio counter
document.addEventListener('DOMContentLoaded', () => {
    const bio = document.getElementById('bioInput');
    const counter = document.getElementById('bioCounter');
    if (bio && counter) {
        bio.addEventListener('input', () => { counter.textContent = `${bio.value.length}/200`; });
    }
});

// ========== @Mention autocomplete ==========
(function() {
    const input = document.getElementById('messageInput');
    if (!input) return;

    let mentionBox = null;
    let mentionQuery = '';
    let mentionStart = -1;

    function getMentionMembers() {
        // Friends + group members — deduplicated by username, excluding self
        const map = new Map();
        (window._friendsCache || []).forEach(f => {
            if (f.username !== currentUser?.username)
                map.set(f.username, { username: f.username, displayName: f.displayName || f.username, avatar: f.avatar });
        });
        // If in group, also collect members from rendered messages (may not be friends)
        document.querySelectorAll('.msg-sender[onclick]').forEach(el => {
            const m = el.getAttribute('onclick')?.match(/openUserProfile\('([^']+)'\)/);
            if (m && m[1] !== currentUser?.username && !map.has(m[1])) {
                map.set(m[1], { username: m[1], displayName: m[1], avatar: '😀' });
            }
        });
        return [...map.values()];
    }

    function showMentions(query) {
        hideMentions();
        const members = getMentionMembers().filter(m =>
            m.username.toLowerCase().includes(query.toLowerCase()) ||
            m.displayName.toLowerCase().includes(query.toLowerCase())
        ).slice(0, 6);
        if (!members.length) return;

        mentionBox = document.createElement('div');
        mentionBox.id = 'mentionSuggest';
        mentionBox.style.cssText = 'position:absolute;bottom:100%;left:8px;right:8px;background:var(--glass-card);border:1px solid var(--border);border-radius:14px;overflow:hidden;z-index:500;box-shadow:0 8px 24px rgba(0,0,0,0.4);margin-bottom:4px;';
        members.forEach(m => {
            const item = document.createElement('div');
            item.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 12px;cursor:pointer;transition:background 0.1s;';
            item.innerHTML = `${renderAvatar(m.avatar, 32)}<div><div style="font-size:13px;font-weight:600;color:var(--text-primary);">${escapeHtml(m.displayName)}</div><div style="font-size:11px;color:var(--text-secondary);">@${escapeHtml(m.username)}</div></div>`;
            item.onmouseenter = () => item.style.background = 'rgba(255,255,255,0.07)';
            item.onmouseleave = () => item.style.background = '';
            item.onmousedown = (e) => {
                e.preventDefault();
                const val = input.value;
                const before = val.slice(0, mentionStart);
                const after = val.slice(mentionStart + mentionQuery.length + 1);
                input.value = before + '@' + m.username + ' ' + after;
                input.focus();
                const pos = (before + '@' + m.username + ' ').length;
                input.setSelectionRange(pos, pos);
                hideMentions();
            };
            mentionBox.appendChild(item);
        });
        input.parentElement.style.position = 'relative';
        input.parentElement.appendChild(mentionBox);
    }

    function hideMentions() {
        if (mentionBox) { mentionBox.remove(); mentionBox = null; }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const inp = document.getElementById('messageInput');
        if (!inp) return;
        inp.addEventListener('input', () => {
            const val = inp.value;
            const cursor = inp.selectionStart;
            const before = val.slice(0, cursor);
            const atIdx = before.lastIndexOf('@');
            if (atIdx === -1 || (atIdx > 0 && /\S/.test(before[atIdx - 1]))) { hideMentions(); return; }
            const q = before.slice(atIdx + 1);
            if (/\s/.test(q)) { hideMentions(); return; }
            mentionQuery = q;
            mentionStart = atIdx;
            showMentions(q);
        });
        inp.addEventListener('blur', () => setTimeout(hideMentions, 150));
        inp.addEventListener('keydown', (e) => {
            if (!mentionBox) return;
            const items = mentionBox.querySelectorAll('div[style*="cursor:pointer"]');
            if (e.key === 'Escape') { hideMentions(); e.preventDefault(); }
        });
    });
})();

// ===================== BANNER PAINT =====================
(function () {
    const PALETTE = ['#fffdf7','#26221e','#8d2b35','#b4623d','#cb9f50','#596646','#106473','#244c7a','#776291','#b37993'];
    const BG_PRESETS = [
        {label:'Слоновая кость', v:'#efe2c7'},
        {label:'Винная бумага', v:'linear-gradient(135deg,#682738,#b45e65)'},
        {label:'Лён', v:'linear-gradient(135deg,#8a775a,#d5c7a4)'},
        {label:'Чернила', v:'linear-gradient(135deg,#162137,#254c70)'},
        {label:'Шалфей', v:'linear-gradient(135deg,#313c30,#7c8b5a)'},
        {label:'Уголь', v:'#171616'},
    ];

    // ---- State ----
    let _canvas, _ctx, _wrap;
    let _tool = 'brush';
    let _painting = false;
    let _history = [];
    let _currentColor = '#ffffff';
    let _brightness = 1.0;
    let _spectrumHue = 0;
    let _startX = 0, _startY = 0;
    let _snapshot = null, _pointer = null, _generation = 0, _ready = false;

    // ---- Init ----
    function _init() {
        if (_canvas) return;
        _canvas = document.getElementById('bpCanvas');
        _ctx = _canvas.getContext('2d');
        _wrap = document.getElementById('bpCanvasWrap');
        _initCanvasEvents();
        _initSpectrumCanvas();
        _initBrightnessCanvas();
        _initPalette();
        _initBgPresets();
        _initSliders();
        _initKeyboard();
        _updateColorUI(_currentColor);
    }

    // ---- Canvas Events ----
    function _getPos(e) {
        const r = _canvas.getBoundingClientRect();
        const sx = _canvas.width / r.width;
        const sy = _canvas.height / r.height;
        const src = e;
        return { x: (src.clientX - r.left) * sx, y: (src.clientY - r.top) * sy };
    }

    function _initCanvasEvents() {
        const c = _canvas;
        const cursor = document.getElementById('bpCursorPreview');

        // cursor preview
        _wrap.addEventListener('mousemove', (e) => {
            const r = _wrap.getBoundingClientRect();
            const size = +document.getElementById('bpSize').value;
            const displaySize = size * (_wrap.offsetWidth / _canvas.width);
            cursor.style.display = 'block';
            cursor.style.left = (e.clientX - r.left) + 'px';
            cursor.style.top = (e.clientY - r.top) + 'px';
            cursor.style.width = displaySize + 'px';
            cursor.style.height = displaySize + 'px';
            cursor.style.borderColor = _tool === 'eraser' ? 'rgba(255,100,100,0.8)' : 'rgba(255,255,255,0.8)';
        });
        _wrap.addEventListener('mouseleave', () => { cursor.style.display = 'none'; });

        const down = (e) => {
            if (!_ready || _pointer !== null || e.button !== 0 || !e.isPrimary) return;
            e.preventDefault();
            const pos = _getPos(e);
            _startX = pos.x; _startY = pos.y;
            if (_tool === 'fill') { _floodFill(pos.x, pos.y, _currentColor); return; }
            _saveHistory();
            _snapshot = _ctx.getImageData(0, 0, _canvas.width, _canvas.height);
            _painting = true;
            _pointer = e.pointerId;
            c.setPointerCapture(e.pointerId);
            if (_tool === 'brush' || _tool === 'eraser') {
                _ctx.beginPath();
                _ctx.moveTo(pos.x, pos.y);
                // draw a dot on click
                _ctx.arc(pos.x, pos.y, _brushSize() / 2, 0, Math.PI * 2);
                _applyStyle();
                _ctx.fill();
                _ctx.beginPath();
                _ctx.moveTo(pos.x, pos.y);
            }
        };
        const move = (e) => {
            if (!_painting || _pointer !== e.pointerId) return;
            e.preventDefault();
            const pos = _getPos(e);
            if (_tool === 'brush' || _tool === 'eraser') {
                _applyStyle();
                _ctx.lineTo(pos.x, pos.y);
                _ctx.stroke();
                _ctx.beginPath();
                _ctx.moveTo(pos.x, pos.y);
            } else if (_snapshot) {
                _ctx.putImageData(_snapshot, 0, 0);
                _drawShape(_startX, _startY, pos.x, pos.y);
            }
        };
        const up = (e) => {
            if (!_painting || _pointer !== e.pointerId) return;
            _painting = false;
            _pointer = null;
            if (_snapshot && e.type === 'pointerup' && (_tool === 'line' || _tool === 'rect' || _tool === 'circle')) {
                const pos = _getPos(e);
                _ctx.putImageData(_snapshot, 0, 0);
                _drawShape(_startX, _startY, pos.x, pos.y);
            }
            _ctx.beginPath();
            _snapshot = null;
        };

        c.addEventListener('pointerdown', down);
        c.addEventListener('pointermove', move);
        c.addEventListener('pointerup', up);
        c.addEventListener('pointercancel', up);
        c.addEventListener('lostpointercapture', up);
    }

    function _brushSize() { return +document.getElementById('bpSize').value; }
    function _opacityVal() { return (+document.getElementById('bpOpacity').value) / 100; }

    function _applyStyle() {
        const ctx = _ctx;
        const size = _brushSize();
        ctx.lineWidth = size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (_tool === 'eraser') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.strokeStyle = 'rgba(0,0,0,1)';
            ctx.fillStyle = 'rgba(0,0,0,1)';
        } else {
            ctx.globalCompositeOperation = 'source-over';
            const hex = _currentColor;
            const r = parseInt(hex.slice(1,3),16);
            const g = parseInt(hex.slice(3,5),16);
            const b = parseInt(hex.slice(5,7),16);
            const a = _opacityVal();
            ctx.strokeStyle = `rgba(${r},${g},${b},${a})`;
            ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
        }
    }

    function _drawShape(x1, y1, x2, y2) {
        _applyStyle();
        _ctx.beginPath();
        if (_tool === 'line') {
            _ctx.moveTo(x1, y1);
            _ctx.lineTo(x2, y2);
            _ctx.stroke();
        } else if (_tool === 'rect') {
            _ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
        } else if (_tool === 'circle') {
            const rx = (x2 - x1) / 2, ry = (y2 - y1) / 2;
            _ctx.ellipse(x1 + rx, y1 + ry, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI * 2);
            _ctx.stroke();
        }
    }

    // ---- Flood fill ----
    function _floodFill(px, py, fillColor) {
        _saveHistory();
        const idata = _ctx.getImageData(0, 0, _canvas.width, _canvas.height);
        const data = idata.data;
        const x = Math.round(px), y = Math.round(py);
        const w = _canvas.width, h = _canvas.height;
        const idx = (y * w + x) * 4;
        const tr = data[idx], tg = data[idx+1], tb = data[idx+2], ta = data[idx+3];
        const fc = _hexToRgb(fillColor);
        if (!fc) return;
        if (tr === fc.r && tg === fc.g && tb === fc.b && ta === 255) return;
        const stack = [[x, y]];
        const visited = new Uint8Array(w * h);
        while (stack.length) {
            const [cx, cy] = stack.pop();
            if (cx < 0 || cx >= w || cy < 0 || cy >= h) continue;
            const i = (cy * w + cx) * 4;
            if (visited[cy * w + cx]) continue;
            if (data[i] !== tr || data[i+1] !== tg || data[i+2] !== tb || data[i+3] !== ta) continue;
            visited[cy * w + cx] = 1;
            data[i] = fc.r; data[i+1] = fc.g; data[i+2] = fc.b; data[i+3] = 255;
            stack.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);
        }
        _ctx.putImageData(idata, 0, 0);
    }

    function _hexToRgb(hex) {
        const r = parseInt(hex.slice(1,3),16);
        const g = parseInt(hex.slice(3,5),16);
        const b = parseInt(hex.slice(5,7),16);
        return isNaN(r) ? null : { r, g, b };
    }

    // ---- Spectrum (RGB rainbow) ----
    function _initSpectrumCanvas() {
        const sc = document.getElementById('bpSpectrum');
        const sctx = sc.getContext('2d');
        const grad = sctx.createLinearGradient(0, 0, sc.width, 0);
        for (let i = 0; i <= 360; i += 30) grad.addColorStop(i/360, `hsl(${i},100%,50%)`);
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, sc.width, sc.height);

        const thumb = document.getElementById('bpSpectrumThumb');
        const pick = (e) => {
            const r = sc.getBoundingClientRect();
            const x = Math.max(0, Math.min(e.clientX - r.left, sc.offsetWidth));
            const pct = x / sc.offsetWidth;
            _spectrumHue = pct * 360;
            thumb.style.left = x + 'px';
            _updateBrightnessCanvas();
            _setColorFromHueBrightness();
        };
        let down = false;
        sc.addEventListener('mousedown', (e) => { down = true; pick(e); });
        document.addEventListener('mousemove', (e) => { if (down) pick(e); });
        document.addEventListener('mouseup', () => { down = false; });
        sc.addEventListener('touchstart', (e) => { pick(e.touches[0]); }, { passive: true });
        sc.addEventListener('touchmove', (e) => { pick(e.touches[0]); e.preventDefault(); }, { passive: false });
    }

    function _initBrightnessCanvas() {
        _updateBrightnessCanvas();
        const bc = document.getElementById('bpBrightness');
        let down = false;
        const pick = (e) => {
            const r = bc.getBoundingClientRect();
            const x = Math.max(0, Math.min(e.clientX - r.left, bc.offsetWidth));
            _brightness = x / bc.offsetWidth;
            _setColorFromHueBrightness();
        };
        bc.addEventListener('mousedown', (e) => { down = true; pick(e); });
        document.addEventListener('mousemove', (e) => { if (down) pick(e); });
        document.addEventListener('mouseup', () => { down = false; });
        bc.addEventListener('touchstart', (e) => { pick(e.touches[0]); }, { passive: true });
        bc.addEventListener('touchmove', (e) => { pick(e.touches[0]); e.preventDefault(); }, { passive: false });
    }

    function _updateBrightnessCanvas() {
        const bc = document.getElementById('bpBrightness');
        const bctx = bc.getContext('2d');
        const grad = bctx.createLinearGradient(0, 0, bc.width, 0);
        grad.addColorStop(0, '#000');
        grad.addColorStop(0.5, `hsl(${_spectrumHue},100%,50%)`);
        grad.addColorStop(1, '#fff');
        bctx.fillStyle = grad;
        bctx.fillRect(0, 0, bc.width, bc.height);
    }

    function _setColorFromHueBrightness() {
        const l = _brightness < 0.5
            ? _brightness * 100
            : 50 + (_brightness - 0.5) * 100;
        const s = _brightness < 0.5 ? 100 : 100 - (_brightness - 0.5) * 200;
        const hex = _hslToHex(_spectrumHue, Math.max(0, s), Math.min(100, l));
        _setColor(hex);
    }

    function _hslToHex(h, s, l) {
        s /= 100; l /= 100;
        const a = s * Math.min(l, 1 - l);
        const f = n => {
            const k = (n + h / 30) % 12;
            const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
            return Math.round(255 * c).toString(16).padStart(2, '0');
        };
        return '#' + f(0) + f(8) + f(4);
    }

    // ---- Palette ----
    function _initPalette() {
        const p = document.getElementById('bpPalette');
        PALETTE.forEach(col => {
            const sw = document.createElement('button');
            sw.type = 'button';
            sw.className = 'bp-swatch';
            sw.setAttribute('aria-label', 'Цвет ' + col);
            sw.setAttribute('aria-pressed','false');
            sw.style.background = col;
            sw.dataset.color = col;
            sw.onclick = () => { _setColor(col); _updateSwatchSelected(col); };
            p.appendChild(sw);
        });
    }
    function _updateSwatchSelected(col) {
        document.querySelectorAll('.bp-swatch').forEach(s => {
            const chosen = s.dataset.color === col;
            s.classList.toggle('selected', chosen);
            s.setAttribute('aria-pressed', String(chosen));
        });
    }

    // ---- BG Presets ----
    function _initBgPresets() {
        const list = document.getElementById('bpBgColors');
        BG_PRESETS.forEach(preset => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bp-bg-btn';
            btn.setAttribute('aria-label', preset.label);
            btn.style.background = preset.v;
            btn.title = preset.label;
            btn.onclick = () => _applyBg(preset.v);
            list.appendChild(btn);
        });
    }

    function _applyBg(bg) {
        if (!isBannerColor(bg)) return;
        if (_ready) _saveHistory();
        const ctx = _ctx;
        ctx.globalCompositeOperation = 'source-over';
        const matches = bg.match(/#[0-9a-fA-F]{3,8}/g);
        if (bg.includes('gradient') && matches && matches.length >= 2) {
            if (matches.length >= 3) {
                const grad = ctx.createLinearGradient(0, 0, _canvas.width, _canvas.height);
                grad.addColorStop(0, matches[0]);
                grad.addColorStop(0.5, matches[1]);
                grad.addColorStop(1, matches[2]);
                ctx.fillStyle = grad;
            } else {
                const grad = ctx.createLinearGradient(0, 0, _canvas.width, _canvas.height);
                grad.addColorStop(0, matches[0]);
                grad.addColorStop(1, matches[1]);
                ctx.fillStyle = grad;
            }
        } else {
            ctx.fillStyle = bg;
        }
        ctx.fillRect(0, 0, _canvas.width, _canvas.height);
    }

    // ---- Sliders ----
    function _initSliders() {
        const sizeInput = document.getElementById('bpSize');
        const sizeVal = document.getElementById('bpSizeVal');
        sizeInput.oninput = () => { sizeVal.textContent = sizeInput.value; };
    }

    // ---- Color helpers ----
    function _setColor(hex) {
        _currentColor = hex;
        _updateColorUI(hex);
    }

    function _updateColorUI(hex) {
        document.getElementById('bpColorPreview').style.background = hex;
        document.getElementById('bpColorHex').value = hex;
        document.getElementById('bpColorHidden').value = hex;
    }

    window.onBpColorPicker = function(hex) { _setColor(hex); _updateSwatchSelected(hex); };
    window.onBpHexInput = function(val) {
        if (/^#[0-9a-fA-F]{6}$/.test(val)) { _setColor(val); _updateSwatchSelected(val); }
    };

    // ---- Tools ----
    window.setBpTool = function(tool) {
        _tool = tool;
        ['brush','line','rect','circle','fill','eraser'].forEach(t => {
            const btn = document.getElementById('bpTool' + t.charAt(0).toUpperCase() + t.slice(1));
            if (btn) {
                btn.classList.toggle('active', t === tool);
                btn.setAttribute('aria-pressed', String(t === tool));
            }
        });
        document.getElementById('bpCanvasWrap').style.cursor = tool === 'fill' ? 'cell' : 'crosshair';
    };

    // ---- History ----
    function _saveHistory() {
        _history.push(_ctx.getImageData(0, 0, _canvas.width, _canvas.height));
        if (_history.length > 40) _history.shift();
    }

    // ---- Keyboard ----
    function _initKeyboard() {
        document.addEventListener('keydown', (e) => {
            if (document.getElementById('bannerPaintModal').style.display !== 'flex') return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.matches('input, textarea, [contenteditable=true]')) { undoBpCanvas(); e.preventDefault(); }
        });
    }

    // ---- Public API ----
    window.openBannerPaint = async function() {
        _init();
        const modal = document.getElementById('bannerPaintModal');
        const status = document.getElementById('bpStatus');
        const save = document.getElementById('bpSaveBtn');
        const generation = ++_generation;
        window.MeshtBannerGallery?.reset();
        modal.style.display = 'flex';
        modal.querySelector('.bp-body').scrollTop = 0;
        window.MeshtMobile?.open(modal, closeBannerPaint, '.bp-close');
        _tool = 'brush';
        _painting = false;
        _pointer = null;
        setBpTool('brush');
        _setColor(window.MeshtThemes.resolve(document.documentElement.dataset.theme).ink);
        _updateSwatchSelected(_currentColor);
        _history = [];
        _ready = false;
        save.disabled = true;
        status.textContent = 'Загрузка баннера…';
        _ctx.clearRect(0, 0, _canvas.width, _canvas.height);
        _ctx.globalCompositeOperation = 'source-over';
        try {
            const res = await fetch('/api/me', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
            if (!res.ok) throw new Error('banner load');
            const data = await res.json();
            if (generation !== _generation) return;
            if (data.bannerImage) {
                const img = new Image();
                img.src = data.bannerImage;
                await img.decode();
                if (generation !== _generation) return;
                _ctx.drawImage(img, 0, 0, _canvas.width, _canvas.height);
            } else if (isBannerColor(data.bannerColor)) {
                _applyBg(data.bannerColor);
            }
            _ready = true;
            save.disabled = false;
            status.textContent = '';
        } catch {
            if (generation === _generation) status.textContent = 'Баннер не загрузился. Закройте редактор и откройте его снова.';
        }
    };

    window.closeBannerPaint = function() {
        const modal = document.getElementById('bannerPaintModal');
        ++_generation;
        _ready = false;
        modal.style.display = 'none';
        window.MeshtMobile?.closed(modal);
    };

    window.applyBpBannerPlate = function(id) {
        const gallery = window.MeshtBannerGallery;
        if (!_ready || _painting || !gallery?.available(id)) return false;
        _saveHistory();
        _ctx.globalCompositeOperation = 'source-over';
        gallery.draw(_canvas);
        return true;
    };

    window.clearBpCanvas = function() {
        if (!_ready) return;
        _saveHistory();
        _ctx.globalCompositeOperation = 'source-over';
        _ctx.clearRect(0, 0, _canvas.width, _canvas.height);
    };

    window.undoBpCanvas = function() {
        if (!_ready || !_history.length) return;
        _ctx.putImageData(_history.pop(), 0, 0);
    };

    window.toggleBpEraser = function() { setBpTool(_tool === 'eraser' ? 'brush' : 'eraser'); };

    window.saveBannerPaint = async function() {
        const saveBtn = document.getElementById('bpSaveBtn');
        if (!_ready || saveBtn.disabled) return;
        const status = document.getElementById('bpStatus');
        const generation = _generation;
        saveBtn.disabled = true;
        status.textContent = 'Сохраняем…';
        const pixels = _ctx.getImageData(0, 0, _canvas.width, _canvas.height).data;
        const hasDrawing = pixels.some((channel, index) => index % 4 === 3 && channel !== 0);
        // A detailed opaque plate can exceed the server's 100 KiB JSON budget.
        // Keep simple and transparent drawings lossless; compress only if needed.
        let dataUrl = hasDrawing ? _canvas.toDataURL('image/png') : '';
        if (dataUrl.length > 96000) {
            for (const q of [.90, .76, .60, .46]) {
                const smaller = _canvas.toDataURL('image/webp', q);
                if (smaller.startsWith('data:image/webp;') && smaller.length < dataUrl.length) dataUrl = smaller;
                if (dataUrl.length <= 96000) break;
            }
        }
        try {
            await changeOwnProfile({bannerImage: dataUrl, bannerColor: ''});
            applyProfileBanner(document.getElementById('opBanner'), dataUrl);
            if (generation !== _generation) return;
            closeBannerPaint();
            ownProfileStatus('Баннер сохранён.');
        } catch {
            if (generation === _generation) status.textContent = 'Не удалось сохранить. Рисунок остался на холсте.';
        } finally {
            if (generation === _generation) saveBtn.disabled = false;
        }
    };
})();
