/* Mesht · group folio. All private reads are scoped to one current group and account. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {const e=document.createElement(tag); if(cls)e.className=cls; if(text!=null)e.textContent=text; return e;};
  const text = (id, value) => {$(id).textContent=value;};
  const openLayer = (id,close,selector) => {const box=$(id); box.classList.add('open'); window.MeshtMobile?.open(box,close,selector);};
  const closeLayer = id => {const box=$(id); box.classList.remove('open'); window.MeshtMobile?.closed(box);};
  const noun = n => n%10===1 && n%100!==11?'участник':(n%10>=2 && n%10<=4 && !(n%100>=12 && n%100<=14)?'участника':'участников');
  const netErr='Не удалось связаться с сервером. Попробуйте ещё раз.';
  const groupPath = (id,suffix='')=>'/api/groups/'+encodeURIComponent(id)+suffix;
  async function req(path, data, method='GET') {
    const r=await fetch(path,{method,headers:{Authorization:'Bearer '+localStorage.getItem('token'),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(15000)});
    const json=await r.json(); if(!r.ok){const e=new Error(json?.error||netErr);e.status=r.status;throw e;} return json;
  }
  const msg=e=>e?.status ? e.message : netErr;
  const defaultMark=()=>window.MeshtEmblems?.defaultValue('group') || '👥';
  function paintMark(id,value) {
    const host=typeof id==='string'?$(id):id;
    host.dataset.mark=value || defaultMark();
    if(window.MeshtEmblems)window.MeshtEmblems.paint(host,host.dataset.mark,'group');
    else host.innerHTML=renderAvatar(host.dataset.mark,48);
  }
  function chooseMark(id,button) {
    const opener=$(button);
    if(!window.MeshtEmblems)return showMeshtProblem('Гербы не загрузились. Обновите страницу.','Reload this page to load emblems.');
    window.MeshtEmblems.open({kind:'group',current:$(id).dataset.mark,onSelect:v=>paintMark(id,v),opener});
  }
  let createEpoch=0, friendsEpoch=0, profileEpoch=0, editEpoch=0, createBusy=false, editBusy=false, editId=null, rosterState='idle';
  function preview() {
    const name=$('newGroupName').value, n=$('groupMemberCheckboxes').querySelectorAll('input:checked').length;
    text('mgProofName',name.trim() || 'Ваша группа');
    text('mgProofMeta',($('groupTypeSelect').checked?'Закрытая группа':'Публичная группа')+' · '+(n+1)+' '+noun(n+1));
    text('mgSelectedCount',String(n));text('mgNameCount',name.length+' / 80');
    $('newGroupName').removeAttribute('aria-invalid');text('mgCreateStatus','');
  }
  function filterFriends(){
    if(rosterState!=='ready')return;
    const q=$('mgMemberSearch').value.toLocaleLowerCase().trim();
    const rows=[...$('groupMemberCheckboxes').children];for(const row of rows)row.hidden=!row.dataset.search.includes(q);
    text('mgMembersStatus',!rows.length?'Друзей пока нет. Их можно пригласить позже по коду.':rows.every(r=>r.hidden)?'Совпадений нет. Измените запрос.':'');
  }
  async function friends(){
    const id=++friendsEpoch; rosterState='pending';
    const container=$('groupMemberCheckboxes');container.replaceChildren();text('mgMembersStatus','Загрузка друзей…');
    try{
      const data=await req('/api/friends');if(id!==friendsEpoch)return;
      const frag=document.createDocumentFragment();
      for(const f of data){
        const label=el('label','mg-person');label.dataset.search=[f.username,f.displayName||''].join(' ').toLocaleLowerCase();
        const check=el('input');check.type='checkbox';check.value=f.username;
        const av=el('span','mg-small-portrait');av.innerHTML=renderAvatar(f.avatar,27);
        label.append(check,av,el('span',null,f.displayName&&f.displayName!==f.username?f.displayName+' · '+f.username:f.username));frag.append(label);
      }
      container.replaceChildren(frag);rosterState='ready';filterFriends();preview();
    }catch{if(id===friendsEpoch){rosterState='failed';text('mgMembersStatus','Не удалось получить список. ');const b=el('button','mg-textbtn','Повторить');b.type='button';b.onclick=friends;$('mgMembersStatus').append(b);}}
  }
  async function openFoundGroup(g, action){
    if(action.disabled)return;
    const token=localStorage.getItem('token');
    action.disabled=true;
    try{
      if(!g.joined)await req(groupPath(g._id,'/join'),{},'POST');
      if(token!==localStorage.getItem('token'))return;
      action.textContent='Открыть';g.joined=true;
      switchToTab('groups');
      await loadGroups();
      if(token===localStorage.getItem('token'))switchGroupChat(g._id,g.name);
    }catch(e){showMeshtProblem(msg(e),'Could not open group.');}
    finally{action.disabled=false;}
  }
  function openCreate(){
    if($('createGroupModal').classList.contains('open'))return;
    ++createEpoch;createBusy=false;$('mgSubmit').disabled=false;$('groupCreateForm').reset();
    const select=$('mgCreatePlate');
    select.closest('details').open=false;
    const plates=window.MeshtBureauBanners;select.closest('details').hidden=!plates?.list?.length;
    select.replaceChildren(new Option('В цвет темы',''),...(plates?.list||[]).map(p=>new Option(p.name,p.id)));
    select.onchange=()=>{const out=$('mgCreatePreview');out.hidden=!select.value;plates?.apply(out,select.value);};
    select.onchange();
    $('groupMemberCheckboxes').replaceChildren();
    $('groupCreateForm').querySelector('.mg-scroll').scrollTop=0;
    paintMark('groupAvatarPreview',defaultMark());preview();openLayer('createGroupModal',closeCreate,'.modal-close');friends();
  }
  function closeCreate(){if(createBusy)return;++createEpoch;++friendsEpoch; closeLayer('createGroupModal'); }
  async function create(){
    if(createBusy)return;
    const name=$('newGroupName').value.trim(),description=$('newGroupDesc').value.trim();
    if(!name){$('newGroupName').setAttribute('aria-invalid','true');text('mgCreateStatus','Укажите название группы.');$('newGroupName').focus();return;}
    const members=[...$('groupMemberCheckboxes').querySelectorAll('input:checked')].map(e=>e.value);
    const id=createEpoch,account=localStorage.getItem('token');createBusy=true;$('mgSubmit').disabled=true;text('mgCreateStatus','Создание…');
    try{
      const {group}=await req('/api/groups',{name,description,type:$('groupTypeSelect').checked?'private':'public',avatar:$('groupAvatarPreview').dataset.mark,bannerPlate:$('mgCreatePlate').value,members},'POST');
      if(id!==createEpoch||account!==localStorage.getItem('token'))return;
      createBusy=false;closeCreate();
      socket?.emit('join_group_room',group._id);
      await loadGroups();await switchGroupChat(group._id,group.name);showInviteCode(group.inviteCode,group.name,group.type);
    }catch(e){if(id===createEpoch)text('mgCreateStatus',msg(e));}
    finally{if(id===createEpoch){createBusy=false;$('mgSubmit').disabled=false;}}
  }
  const colours=[['В цвет темы',''],['Индиго','linear-gradient(135deg, #5588cc 0%, #7c6eaf 100%)'],['Кармин','linear-gradient(135deg, #cc5588 0%, #af6e7c 100%)'],['Зелень','linear-gradient(135deg, #22c55e 0%, #16a34a 100%)'],['Охра','linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'],['Киноварь','linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)'],['Фиолет','linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)'],['Лазурь','linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)'],['Уголь','linear-gradient(135deg, #111 0%, #333 100%)']];
  function plate(host,value){
    const div=host.querySelector(':scope > .mg-banner-plate') || el('span','mg-banner-plate');div.setAttribute('aria-hidden','true');
    if(!div.parentNode) host.prepend(div);
    window.MeshtBureauBanners?.apply(div,value||'');div.hidden=!value||!window.MeshtBureauBanners;
  }
  function editProof(){text('mgEditProof',$('gsNameInput').value.trim()||'Ваша группа');}
  function previewPlate(){
    const value=$('mgEditPlate').value, host=$('mgEditPlatePreview');host.hidden=!value;window.MeshtBureauBanners?.apply(host,value||'');
  }
  async function edit(){
    const id=currentGroupId,epoch=++editEpoch;if(!id)return;
    try{
      const {group}=await req(groupPath(id,'/profile'));
      if(epoch!==editEpoch||currentGroupId!==id||group.owner!==currentUser?.username)return;
      editId=id;editBusy=false;_selectedGroupBanner=null;$('mgSettingsForm').querySelector('.mg-scroll').scrollTop=0;
      $('gsNameInput').value=group.name;$('gsDescInput').value=group.description||'';text('mgSettingsStatus','');
      paintMark('gsAvatarPreview',group.avatar);editProof();
      const colors=$('gsBannerColors');colors.replaceChildren();
      for(const [name,value] of colours){
        const b=el('button','mg-swatch');b.type='button';b.title=name;b.setAttribute('aria-label',name);
        b.setAttribute('aria-pressed',String((group.bannerColor||'')===value));b.style.setProperty('--swatch',value||'var(--ed-surface)');
        b.onclick=()=>{_selectedGroupBanner=value;for(const c of colors.children)c.setAttribute('aria-pressed',String(c===b));};colors.append(b);
      }
      const api=window.MeshtBureauBanners, select=$('mgEditPlate');select.replaceChildren(new Option('Без эстампа',''));
      for(const p of api?.list||[])select.add(new Option(p.name,p.id));
      $('mgEditPlateField').hidden=!api?.list?.length;select.value=group.bannerPlate||'';previewPlate();
      $('mgSettingsForm').querySelector('.mg-danger').open=false;
      $('mgSettingsSave').disabled=false;openLayer('groupSettingsModal',closeEdit,'.modal-close');
    }catch(e){if(currentGroupId===id && epoch===editEpoch)showMeshtProblem(msg(e),'Could not open group settings.');}
  }
  function closeEdit(){if(editBusy)return;++editEpoch;editId=null;closeLayer('groupSettingsModal');}
  async function saveEdit(){
    if(editBusy||!editId||editId!==currentGroupId)return;
    const id=editId,epoch=editEpoch,name=$('gsNameInput').value.trim();
    if(!name){text('mgSettingsStatus','Укажите название.');$('gsNameInput').focus();return;}
    editBusy=true;$('mgSettingsSave').disabled=true;text('mgSettingsStatus','Сохранение…');
    try{
      const update={name,description:$('gsDescInput').value.trim(),avatar:$('gsAvatarPreview').dataset.mark,
        ...(_selectedGroupBanner==null?{}:{bannerColor:_selectedGroupBanner}),...($('mgEditPlateField').hidden?{}:{bannerPlate:$('mgEditPlate').value})};
      const g=await req(groupPath(id),update,'PATCH');if(epoch!==editEpoch || id!==currentGroupId)return;
      updateRow(g);editBusy=false;closeEdit();await openProfile();
    }catch(e){if(epoch===editEpoch)text('mgSettingsStatus',msg(e));}
    finally{if(epoch===editEpoch){editBusy=false;$('mgSettingsSave').disabled=false;}}
  }
  function updateRow(g){
    if(!g?._id)return;const row=document.querySelector('[data-chat-key="group_'+CSS.escape(String(g._id))+'"]');
    if(row){row.dataset.avatar=g.avatar||defaultMark();const label=row.querySelector('.user-name');if(label)label.textContent=g.name;
      const a=row.querySelector('.mg-list-mark');if(a)paintMark(a,g.avatar);row.onclick=()=>switchGroupChat(g._id,g.name);}
    if(String(currentGroupId)===String(g._id)){document.querySelector('.chat-title').textContent=g.name;setThreadHeader(g.avatar||defaultMark(),false);}
  }
  async function openProfile(){
    const id=currentGroupId,epoch=++profileEpoch;if(!id)return;
    try{
      const {group,roster}=await req(groupPath(id,'/profile'));if(id!==currentGroupId||epoch!==profileEpoch)return;
      const owner=group.owner===currentUser?.username;
      text('groupInfoName',group.name);text('groupInfoCode',group.inviteCode||'');$('groupInfoCode').dataset.type=group.type;
      text('groupInfoType',group.type==='public'?'Публичная · видна в поиске':'Закрытая · по приглашению');
      paintMark('groupInfoAvatar',group.avatar);text('groupInfoDesc',group.description||'');$('groupInfoDesc').style.display=group.description?'block':'none';
      $('gpManageBtn').style.display=owner?'flex':'none';$('gpLeaveBtn').style.display=owner?'none':'flex';
      $('gpAddMemberBtn').style.display=owner?'flex':'none';text('gpMembersCount',group.members.length+' '+noun(group.members.length));
      const byName=new Map(roster.map(u=>[u.username,u])), list=$('groupInfoMembers');list.replaceChildren();
      for(const name of group.members){const u=byName.get(name)||{};const r=el('button','gp-member-item');r.type='button';r.onclick=()=>{hideProfile();openUserProfile(name);};
        const av=el('span','gp-member-avatar'+(u.online?' online':''));av.innerHTML=renderAvatar(u.avatar,36);
        const info=el('span','gp-member-info');info.append(el('span','gp-member-name',u.displayName||name),el('span','gp-member-status',u.online?'в сети':'не в сети'));
        r.append(av,info);if(name===group.owner)r.append(el('span','gp-member-role owner','владелец'));list.append(r);}
      updateMuteBtn($('gpMuteBtn'),mutedGroups.has(String(id)));
      const banner=$('groupInfoModal').querySelector('.gp-banner');applyProfileBanner(banner,'',group.bannerColor);plate(banner,group.bannerPlate);
      openLayer('groupInfoModal',hideProfile,'.gp-close');
    }catch(e){if(epoch===profileEpoch && id===currentGroupId)showMeshtProblem(msg(e),'Could not open group profile.');}
  }
  function hideProfile(){++profileEpoch;closeLayer('groupInfoModal');}

  // The dialog keeps its own draft and revision. A remote change never overwrites an open draft.
  let board=null, generation=0, refreshTicket=0, busy=false, dirty=false, stale=false, source=null;
  const dialog=$('mgAgenda');
  function active(epoch,id){return epoch===generation && dialog.open && id===currentGroupId && board?.id===id && board?.account===localStorage.getItem('token');}
  function sync(){
    const cards=board?.cards||[], editable=!!board?.canEdit, ready=board?.revision!=null;
    if(!dirty)$('mgAgendaDiscard').hidden=true;
    $('mgAgendaAdd').hidden=!editable;$('mgAgendaAdd').disabled=busy||cards.length>=5;
    $('mgAgendaSave').hidden=!editable;$('mgAgendaSave').disabled=busy||!dirty||stale;
    $('mgAgendaReload').hidden=!(stale||!ready);$('mgAgendaReload').disabled=busy;
    text('mgAgendaCounter',ready?cards.filter(c=>c.done).length+' из '+cards.length+' решено':'');
  }
  function changedDraft(){$('mgAgendaDiscard').hidden=true;dirty=true;if(!stale)text('mgAgendaStatus','Не сохранено');sync();}
  function renderBoard(){
    const list=$('mgAgendaCards');list.replaceChildren();if(!board)return;
    const editable=board.canEdit;
    text('mgAgendaName',board.name||'');
    text('mgAgendaIntro',editable?'Выберите до пяти тем для участников. Отмечайте решённые, остальные останутся на виду.':'Общие темы разговора. Изменять список может владелец группы.');
    if(!board.cards.length){const empty=el('li','mg-empty');empty.append(el('strong',null,'Чистый лист.'),el('small',null,editable?'Добавьте первый вопрос для группы.':'Пока нет тем для обсуждения.'));list.append(empty);}
    board.cards.forEach((card,i)=>{
      const row=el('li','mg-topic'+(card.done?' is-done':''));row.append(el('span','mg-number',String(i+1).padStart(2,'0')));
      if(editable){
        const input=el('textarea','mg-topic-input');input.rows=2;input.maxLength=140;input.value=card.text;input.placeholder='О чём договориться?';input.setAttribute('aria-label','Тема '+(i+1));input.disabled=busy;
        input.oninput=()=>{card.text=input.value;input.removeAttribute('aria-invalid');changedDraft();};
        const controls=el('div','mg-topic-tools'), done=el('button','mg-state',card.done?'Решено':'В работе'), remove=el('button','mg-remove','Удалить');
        done.type=remove.type='button';done.disabled=remove.disabled=busy;done.setAttribute('aria-pressed',String(card.done));done.setAttribute('aria-label','Тема '+(i+1)+': отметить решение');
        done.onclick=()=>{card.done=!card.done;done.setAttribute('aria-pressed',String(card.done));done.textContent=card.done?'Решено':'В работе';row.classList.toggle('is-done',card.done);changedDraft();};
        remove.setAttribute('aria-label','Удалить тему '+(i+1));remove.onclick=()=>{board.cards.splice(i,1);changedDraft();renderBoard();($('mgAgendaCards').querySelectorAll('textarea')[i]||$('mgAgendaAdd')).focus();};controls.append(done,remove);row.append(input,controls);
      }else{
        const body=el('div','mg-read-topic');body.append(el('strong',null,card.text),el('small',null,card.done?'Решено':'В работе'));row.append(body);
      }
      list.append(row);
    });sync();
  }
  async function reloadBoard(){
    if(!board||busy)return;
    const {id}=board, epoch=generation,ticket=++refreshTicket;
    busy=true;sync();text('mgAgendaStatus','Загрузка…');
    try{const data=await req(groupPath(id,'/agenda'));if(!active(epoch,id)||ticket!==refreshTicket)return;
      Object.assign(board,data);dirty=stale=false;busy=false;text('mgAgendaStatus','');renderBoard();
    }catch(e){if(!active(epoch,id))return;
      if(e.status===403||e.status===404){Object.assign(board,{canEdit:false,cards:[],name:'',revision:null});dirty=false;renderBoard();$('mgAgendaCards').replaceChildren();}
      stale=true;text('mgAgendaStatus',msg(e));}
    finally{if(active(epoch,id)&&ticket===refreshTicket){busy=false;sync();}}
  }
  function openAgenda(opener){
    const id=currentGroupId;if(!id || dialog.open)return;
    ++generation;source=opener||document.querySelector('#groupMenuWrap button');board={id,account:localStorage.getItem('token'),revision:null,cards:[],name:''};
    dirty=busy=stale=false;$('mgAgendaCards').replaceChildren();text('mgAgendaName','');text('mgAgendaIntro','Темы, которые группа не хочет потерять.');
    dialog.showModal();$('mgAgendaClose').focus();reloadBoard();
  }
  function closeAgenda(){
    if(busy && dirty)return;
    if(dirty && $('mgAgendaDiscard').hidden){
      $('mgAgendaDiscard').hidden=false;text('mgAgendaStatus','Есть несохранённые изменения. Можно продолжить редактирование или выйти без сохранения.');
      $('mgAgendaDiscard').focus();return;
    }
    if(!dirty)dialog.close();
  }
  $('mgAgendaDiscard').onclick=()=>{if(!busy)dialog.close();};
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeAgenda();});
  dialog.addEventListener('close',()=>{++generation;++refreshTicket;board=null;dirty=stale=busy=false;$('mgAgendaCards').replaceChildren();if(source?.isConnected)source.focus({preventScroll:true});source=null;});
  $('mgAgendaClose').onclick=closeAgenda;
  $('mgAgendaAdd').onclick=()=>{if(!board?.canEdit||busy||board.cards.length>=5)return;board.cards.push({text:'',done:false});changedDraft();renderBoard();$('mgAgendaCards').querySelector('li:last-child textarea')?.focus();};
  $('mgAgendaReload').onclick=reloadBoard;
  $('mgAgendaSave').onclick=async()=>{
    if(!board?.canEdit||!dirty||busy||stale)return;
    const empty=board.cards.findIndex(c=>!c.text.trim());if(empty>=0){
      text('mgAgendaStatus','Напишите тему или удалите пустую строку.');const input=$('mgAgendaCards').querySelectorAll('textarea')[empty];input.setAttribute('aria-invalid','true');input.focus();return;}
    const {id,revision,cards}=board, epoch=generation;busy=true;renderBoard();text('mgAgendaStatus','Сохранение…');
    try{const data=await req(groupPath(id,'/agenda'),{revision,cards},'PUT');if(!active(epoch,id))return;
      Object.assign(board,data);dirty=stale=false;text('mgAgendaStatus','Повестка сохранена.');
    }catch(e){if(active(epoch,id)){stale=e.status===409;text('mgAgendaStatus',msg(e));}}
    finally{if(active(epoch,id)){busy=false;renderBoard();}}
  };
  function changed(e){if(!board||!dialog.open||String(e?.groupId)!==String(board.id)||e.revision<=board.revision||busy)return;
    if(dirty){stale=true;text('mgAgendaStatus','Лист обновлён в другом окне. Обновить заменит ваш черновик.');sync();}else reloadBoard();}
  $('groupCreateForm').onsubmit=e=>{e.preventDefault();create();};
  $('mgSettingsForm').onsubmit=e=>{e.preventDefault();saveEdit();};
  $('newGroupName').oninput=preview;$('gsNameInput').oninput=editProof;
  $('groupCreateForm').onchange=preview;$('mgMemberSearch').oninput=filterFriends;$('mgEditPlate').onchange=previewPlate;
  $('pickGroupAvatarBtn').onclick=()=>chooseMark('groupAvatarPreview','pickGroupAvatarBtn');
  function reset(){
    createBusy=editBusy=false;
    closeCreate();closeEdit();hideProfile();
    if(dialog.open)dialog.close();
    if($('inviteCodeModal').classList.contains('open'))closeInviteModal();
    for(const id of ['groupInfoMembers','groupMemberCheckboxes','groupInfoCode','inviteCodeDisplay','mgAgendaCards','groupsList'])$(id).replaceChildren();
  }
  window.MeshtGroups=Object.freeze({reset,openFoundGroup,openCreate,closeCreate,create,friends,paintMark,chooseMark,openProfile,hideProfile,edit,closeEdit,saveEdit,openAgenda,changed,updateRow});
})();
