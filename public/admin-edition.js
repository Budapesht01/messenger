/* Mesht · Бюро переписки. The server alone verifies the session and admin role.
   Render the selected register only; do not make background requests for other sheets. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const own = (tag, cls, txt) => {const e=document.createElement(tag); if(cls)e.className=cls; if(txt!=null)e.textContent=String(txt); return e;};
  const action = (label, cls, f) => {const b=own('button',cls,label); b.type='button'; b.addEventListener('click',f); return b;};
  const modes=['users','groups','messages'];
  const bodies={users:'usersTableBody',groups:'groupsTableBody',messages:'messagesTableBody'};
  const counts={users:'userCount',groups:'groupCount',messages:'msgCount'};
  const cols={users:5,groups:6,messages:6};
  const nf = new Intl.NumberFormat('ru-RU');
  const df = new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'});
  const fmt = date => {const t=new Date(date);return date&&Number.isFinite(t.getTime())?df.format(t):'—';};
  let token=null, who='', mode='users', page=1, sessionRevision=0, sheetRevision=0, summaryRevision=0;
  let records=[], pendingAction=null, toastTimer, loadingLogin=false, confirmSource=null;
  function storageGet(){try{return localStorage.getItem('adminToken')}catch{return null}}
  function storageSet(value){try{if(value)localStorage.setItem('adminToken',value);else localStorage.removeItem('adminToken')}catch{}}
  function announce(msg,err=false){clearTimeout(toastTimer);const box=$('toast');box.hidden=false;box.classList.toggle('error',err);box.textContent=msg;toastTimer=setTimeout(()=>{box.hidden=true},3800);}
  function logout(msg=''){
    sessionRevision++;sheetRevision++;summaryRevision++;token=null;who='';storageSet(null);
    if($('confirmModal').open)$('confirmModal').close();
    pendingAction=null;records=[];mode='users';page=1;$('msgPagination').replaceChildren();$('adminIdentity').textContent='';
    modes.forEach(k=>{$(bodies[k]).replaceChildren();$(counts[k]).textContent='';});
    ['statUsers','statOnline','statGroups','statMessages'].forEach(id=>$(id).textContent='—');
    $('groupSearch').value=$('userSearch').value=$('loginPassword').value='';$('toast').hidden=true;$('refreshBtn').disabled=false;
    $('adminPanel').hidden=true;$('loginScreen').hidden=false;$('loginErr').textContent=msg;$('loginEmail').focus({preventScroll:true});
  }
  async function get(url,opts={}){
    const revision=sessionRevision;
    const r=await fetch(url,{cache:'no-store',...opts,headers:{Authorization:'Bearer '+token,...opts.headers}});
    if(revision!==sessionRevision)throw new Error('stale');
    if(r.status===401||r.status===403){logout('Для доступа нужен действующий сеанс администратора.');throw new Error('unauthorized');}
    if(!r.ok)throw new Error('request');
    return await r.json();
  }
  async function showPanel(username){
    $('loginPassword').value='';who=username;$('adminIdentity').textContent='@'+username;
    $('loginScreen').hidden=true;$('adminPanel').hidden=false;$('loginErr').textContent='';
    setMode('users');await refreshStats();
  }
  $('adminLoginForm').addEventListener('submit',async e=>{
    e.preventDefault();if(loadingLogin)return;loadingLogin=true;const btn=$('loginSubmit');btn.disabled=true;$('loginErr').textContent='Проверяем доступ…';
    try{
      const r=await fetch('/api/login',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('loginEmail').value.trim(),password:$('loginPassword').value})});
      if(!r.ok){$('loginErr').textContent=r.status===429?'Слишком много попыток. Попробуйте позже.':'Не удалось войти. Проверьте почту и пароль.';return;}
      const d=await r.json();if(!d.token||d.user?.isAdmin!==true){$('loginErr').textContent='У этого аккаунта нет доступа к реестру.';return;}
      token=d.token;storageSet(token);sessionRevision++;await showPanel(d.user.username);
    }catch{$('loginErr').textContent='Сервер недоступен. Попробуйте снова.'}
    finally{btn.disabled=false;loadingLogin=false;}
  });
  async function restore(){
    token=storageGet();if(!token)return;
    const rev=sessionRevision;
    try{const me=await get('/api/me');if(rev!==sessionRevision)return;if(me?.isAdmin!==true){logout('У этого аккаунта нет доступа к реестру.');return;}await showPanel(me.username);}
    catch{if(rev===sessionRevision)logout('Сеанс не подтверждён. Войдите ещё раз.');}
  }
  async function refreshStats(){
    const version=++summaryRevision;
    try{const d=await get('/api/admin/stats');if(version!==summaryRevision)return;
      [['statUsers','usersCount'],['statOnline','onlineCount'],['statGroups','groupsCount'],['statMessages','messagesCount']].forEach(([id,k])=>$(id).textContent=nf.format(d[k]));
      $('topbarTime').textContent='Сводка на '+new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'}).format(new Date());
    }catch{if(version===summaryRevision&&token)$('topbarTime').textContent='Не удалось обновить сводку';}
  }
  function showState(k,msg){
    const td=own('td','empty',msg);td.colSpan=cols[k];const tr=own('tr');tr.append(td);$(bodies[k]).replaceChildren(tr);
  }
  function setMode(k){
    if(!modes.includes(k))return;mode=k;page=1;records=[];
    modes.forEach(s=>{$('tab-'+s).hidden=s!==k;});
    document.querySelectorAll('.tab').forEach(b=>{const selected=b.dataset.tab===k;b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    return loadSheet();
  }
  async function loadSheet(){
    const v=++sheetRevision,k=mode;const targetPage=page;
    showState(k,'Загрузка…');$(counts[k]).textContent='';if(k==='messages')$('msgPagination').replaceChildren();records=[];
    try{const d=await get('/api/admin/'+k+(k==='messages'?'?page='+targetPage:''));
      if(v!==sheetRevision)return;
      if(k==='messages'&&targetPage>(d.pages||1)){page=d.pages||1;return loadSheet();}
      records=k==='messages'?d.messages:d;renderRows(k);
      if(k==='messages'){$(counts[k]).textContent='Всего: '+nf.format(d.total);pagination(d.pages);}
    }catch{if(v===sheetRevision&&token){showState(k,'Нет ответа от сервера. Нажмите «Обновить», чтобы попробовать снова.');}}
  }
  function identity(avatar, name, sub=''){
    const wrap=own('div','entity'), portrait=own('span','identity',String(name||'—').slice(0,1).toLocaleUpperCase('ru')), words=own('div');
    portrait.setAttribute('aria-hidden','true');
    // Keep third-party URLs out of this privileged page. Same-origin portraits and previous local bitmap avatars are supported.
    if(typeof avatar==='string' && (/^\/api\/marks\/v1\/(?:user|group|channel)\/\d-\d-\d\.svg$/.test(avatar)||/^\/portraits\/v(?:1\/\d-\d-\d|2\/\d-\d-[0-7])\.svg$/.test(avatar)||/^\/uploads\/[\w-]+\.(?:png|jpe?g|webp)$/i.test(avatar)||/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(avatar))){
      const img=own('img');img.alt='';img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>img.remove());img.src=avatar;portrait.replaceChildren(img);
    } else if(typeof avatar==='string' && avatar.length<=8 && /\p{Extended_Pictographic}/u.test(avatar)){portrait.textContent=avatar;}
    words.append(own('strong',null,name));if(sub)words.append(own('small',null,sub));wrap.append(portrait,words);return wrap;
  }
  const state=(txt, cls='')=>own('span','badge '+cls,txt);
  function put(tr,label,content,cls){
    const td=own('td',cls);td.dataset.label=label;
    if(content instanceof Node)td.append(content);else td.textContent=content==null?'—':String(content);
    tr.append(td);return td;
  }
  function controls(items){const wrap=own('div','entry-actions');items.forEach(item=>{const b=action(item[0],item[1],item[2]);if(item[3]) b.setAttribute('aria-label',item[3]);wrap.append(b);});return wrap;}
  function row(k,r){
    const tr=own('tr');
    if(k==='users'){
      const name=r.username;
      put(tr,'Имя',identity(r.avatar,name,name===who?'Администратор':''));
      put(tr,'Статус',state(r.online?'В сети':'Не в сети',r.online?'good':''));put(tr,'Друзья',r.friends?.length||0);put(tr,'Последний визит',fmt(r.lastSeen));
      const a=[['Очистить сообщения','critical',()=>confirmAction('Очистить сообщения?', 'Все сообщения, отправленные пользователем «'+name+'», будут удалены без возможности восстановления.','Очистить','/api/admin/users/'+encodeURIComponent(name)+'/messages'), 'Очистить сообщения пользователя '+name]];
      if(name!==who)a.push(['Удалить','critical',()=>confirmAction('Удалить пользователя?', 'Аккаунт «'+name+'» и его переписка будут удалены без возможности восстановления.','Удалить','/api/admin/users/'+encodeURIComponent(name)),'Удалить пользователя '+name]);
      put(tr,'Действия',controls(a),'actions');
    }else if(k==='groups'){
      put(tr,'Название',identity(r.avatar,r.name,r.description));put(tr,'Доступ',r.type==='public'?'Открытая':'Закрытая');put(tr,'Владелец',r.owner);put(tr,'Участники',r.members?.length||0);put(tr,'Код входа',r.inviteCode||'—');
      put(tr,'Действия',controls([['Удалить','critical',()=>confirmAction('Удалить группу?', 'Группа «'+r.name+'» и все её сообщения будут удалены. Участники потеряют доступ к переписке.','Удалить','/api/admin/groups/'+encodeURIComponent(r._id)),'Удалить группу '+r.name]]),'actions');
    }else{
      put(tr,'Отправитель',r.from);put(tr,'Получатель',r.groupId?'Группа':r.to||'—');put(tr,'Содержание',r.deleted?'Удалено':(r.text||'Без текста'));put(tr,'Время',fmt(r.timestamp));
      const st=own('div');st.append(state(r.deleted?'Удалено':'Активно',r.deleted?'critical':'good'));if(r.edited)st.append(state('Изменено'));put(tr,'Статус',st);
      put(tr,'Действия',controls([['Удалить','critical',()=>confirmAction('Удалить сообщение?', 'Сообщение будет удалено без возможности восстановления.','Удалить','/api/admin/messages/'+encodeURIComponent(r._id)),'Удалить сообщение от '+r.from]]),'actions');
    }
    return tr;
  }
  function renderRows(k){
    const key=k==='users'?'username':'name';
    const term=k==='messages'?'':$(k==='users'?'userSearch':'groupSearch').value.trim().toLocaleLowerCase('ru');
    const filtered=term?records.filter(r=>String(r[key]||'').toLocaleLowerCase('ru').includes(term)):records;
    if(k!=='messages')$(counts[k]).textContent=term?'Найдено: '+nf.format(filtered.length)+' / '+nf.format(records.length):'Всего: '+nf.format(records.length);
    if(!filtered.length){showState(k,term?'Ничего не найдено':k==='messages'?'Сообщений нет':'Пока нет записей');return;}
    const fragment=document.createDocumentFragment();filtered.forEach(r=>fragment.append(row(k,r)));$(bodies[k]).replaceChildren(fragment);
  }
  function pagination(pages){
    const nav=$('msgPagination');nav.replaceChildren();if(pages<=1)return;
    const nums=[...new Set([1,page-1,page,page+1,pages].filter(n=>n>0&&n<=pages))].sort((a,b)=>a-b);
    nums.forEach((n,i)=>{if(i&&n>nums[i-1]+1)nav.append(own('span','muted','…'));const b=action(String(n),'page-btn',()=>{page=n;loadSheet();});b.setAttribute('aria-label','Страница '+n);if(n===page)b.setAttribute('aria-current','page');nav.append(b);});
  }
  async function refresh(){
    if(!token)return;const b=$('refreshBtn');b.disabled=true;const rev=sessionRevision;
    try{await Promise.all([loadSheet(),refreshStats()]);}finally{if(sessionRevision===rev)b.disabled=false;}
  }
  function confirmAction(title,text,label,url){
    if(!token||$('confirmModal').open)return;
    pendingAction={url,rev:sessionRevision};confirmSource=document.activeElement;$('confirmTitle').textContent=title;$('confirmText').textContent=text;$('confirmBtn').textContent=label;
    $('confirmModal').showModal();$('cancelBtn').focus({preventScroll:true});
  }
  $('confirmModal').addEventListener('close',()=>{pendingAction=null;const b=confirmSource;confirmSource=null;if(b?.isConnected)b.focus({preventScroll:true});});
  $('cancelBtn').addEventListener('click',()=>$('confirmModal').close());
  $('confirmBtn').addEventListener('click',async ()=>{
    const a=pendingAction;pendingAction=null;$('confirmModal').close();if(!a||a.rev!==sessionRevision||!token)return;
    try{await get(a.url,{method:'DELETE'});if(a.rev!==sessionRevision)return;announce('Изменения сохранены.');await refresh();}
    catch{if(a.rev===sessionRevision&&token)announce('Не удалось выполнить действие. Обновите реестр.',true);}
  });
  $('cleanupBtn').addEventListener('click',()=>confirmAction('Очистить удалённые?', 'Все сообщения с отметкой «Удалено» будут окончательно удалены из реестра.','Очистить','/api/admin/messages/cleanup/deleted'));
  $('refreshBtn').addEventListener('click',refresh);$('logoutBtn').addEventListener('click',()=>logout());
  document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.tab)));
  $('userSearch').addEventListener('input',()=>{if(mode==='users')renderRows(mode)});$('groupSearch').addEventListener('input',()=>{if(mode==='groups')renderRows(mode)});
  restore();
})();
