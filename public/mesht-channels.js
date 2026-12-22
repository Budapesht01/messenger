/* The press desk. Channel collections remain independent from group and DM state. */
let pressChannel=null, pressFilter='';
const pressNode=id=>document.getElementById(id);
function pressMarkHtml(value){
    const safe=window.MeshtEmblems;
    return safe ? safe.html(value,'channel') : escapeHtml(value==='📢'?'📢':'◉');
}
function pressPaint(el,value){
    if(!el)return;
    if(window.MeshtEmblems)window.MeshtEmblems.paint(el,value,'channel');
    else el.textContent='◉';
}
function pressChooseMark(edit,opener){
    const prefix=edit?'cm':'channel',input=pressNode(prefix+'AvatarInput');
    if(!window.MeshtEmblems){showToast('Мастер знаков не загрузился. Обновите страницу.');return;}
    window.MeshtEmblems.open({kind:'channel',current:input.value,opener,onSelect:value=>{
        input.value=value;pressCover(edit);
    }});
}
function pressCover(edit){
    const prefix=edit?'cm':'channel';
    pressNode(prefix+'CoverName').textContent=pressNode(prefix+'NameInput').value.trim()||'Без названия';
    pressPaint(pressNode(prefix+'AvatarPreview'),pressNode(prefix+'AvatarInput').value);
    const art=pressNode(prefix+'PlatePreview'),plate=pressNode(prefix+'PlateInput').value;
    const color=edit ? (_selectedChannelBanner??currentChannelBanner) : '';
    art.style.removeProperty('background');
    if(!plate && color && window.MeshtBureauBanners?.isColor(color))art.style.background=color;
    window.MeshtBureauBanners?.apply(art,plate);
    if(edit)for(const btn of pressNode('cmBannerColors').children)btn.setAttribute('aria-pressed',String(!plate && btn.dataset.color===color));
}
function pressFields(edit){
    const ch=edit?pressChannel:{},prefix=edit?'cm':'channel';
    const get=key=>pressNode(prefix+key);
    get('NameInput').value=ch?.name||'';
    get('DescInput').value=ch?.description||'';
    get('SectionsInput').value=(ch?.sections||[]).join(', ');
    get('AvatarInput').value=ch?.avatar||window.MeshtEmblems?.defaultValue('channel')||'📢';
    const catalogue=window.MeshtBureauBanners?.list||[];
    get('PlateInput').replaceChildren(new Option('Наборная сетка',''),...catalogue.map(p=>new Option(p.name,p.id)));
    get('PlateInput').value=ch?.bannerPlate||'';
    const dialog=pressNode(edit?'channelManageModal':'createChannelModal');
    dialog.querySelectorAll('details').forEach(d=>d.open=false);
    get('FormStatus').textContent='';
    if(!dialog.dataset.editorEvents){
        dialog.dataset.editorEvents='1';
        dialog.addEventListener('input',()=>{
            if(!dialog.querySelector('button[type=submit]').disabled)get('FormStatus').textContent='';
        });
    }
    if(dialog.querySelector('button[type=submit]').disabled){showToast('Сохранение ещё не завершено.');return;}
    pressCover(edit);
    // Keep Restore focus native; prevent the software keyboard from obscuring the cover on open.
    if(!dialog.open)dialog.showModal();
    dialog.querySelector('.press-close').focus({preventScroll:true});
    dialog.querySelector('.press-sheet-scroll').scrollTop=0;
}
function closeChannelSheet(){pressNode('createChannelModal').close();}
async function pressSubmit(edit){
    const prefix=edit?'cm':'channel', dialog=pressNode(edit?'channelManageModal':'createChannelModal');
    const get=key=>pressNode(prefix+key);
    const btn=dialog.querySelector('button[type=submit]');
    if(btn.disabled)return;
    const topic=get('SectionsInput').value.trim(), account=currentUser?.username;
    const sections=topic?topic.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean):[];
    const invalid=(el,msg)=>{get('FormStatus').textContent=msg;el.focus();};
    const name=get('NameInput').value.trim();
    if(!name)return invalid(get('NameInput'),'Как называется издание? Введите название.');
    if(sections.length>6||sections.some(v=>v.length>24)||new Set(sections.map(v=>v.toLocaleLowerCase('ru'))).size!==sections.length)
      return invalid(get('SectionsInput'),'Нужно до шести разных рубрик, по 24 знака или меньше.');
    const payload={name,description:get('DescInput').value.trim(),sections,avatar:get('AvatarInput').value,bannerPlate:get('PlateInput').value};
    if(edit&&_selectedChannelBanner!==null)payload.bannerColor=_selectedChannelBanner;
    const channel=pressChannel?._id;
    btn.disabled=true;get('FormStatus').textContent=edit?'Сохраняем изменения…':'Готовим издание…';
    try{
        const res=await apiFetch(edit?'/api/channels/'+encodeURIComponent(channel):'/api/channels',{method:edit?'PATCH':'POST',body:JSON.stringify(payload)});
        const data=await res?.json();
        if(!res?.ok)throw Error(data?.error||'Не удалось сохранить.');
        if(account!==currentUser?.username)return;
        const stillOpen=dialog.open;
        if(stillOpen)dialog.close();
        loadChannels();
        if(!stillOpen)return;
        if(edit&&String(currentChannelId)!==String(channel))return;
        if(!edit || String(data._id)===String(currentChannelId)){
            if(edit){
                const profile=pressNode('channelProfilePanel');
                if(profile.style.display==='flex')closeChannelProfile();
            }
            await openChannel(data);
        }
        showToast(edit?'Издание обновлено.':'Канал создан.');
    }catch(error){get('FormStatus').textContent=error.message==='Failed to fetch'?'Нет соединения. Поля сохранены здесь, попробуйте ещё раз.':error.message;}
    finally{btn.disabled=false;}
}
function pressDesk(ch,owner){
    const same=String(pressChannel?._id)===String(ch._id);
    const input=pressNode('postTextInput');
    if(!same && pressChannel?.owner===currentUser?.username) {
        const previous=String(pressChannel._id);
        if(input.value)pressDrafts.set(previous,{text:input.value,section:pressNode('channelSectionSelect').value});
        else pressDrafts.delete(previous);
    }
    const draft=owner?pressDrafts.get(String(ch._id)):null;
    pressChannel=ch;
    if(!same||!ch.sections?.includes(pressFilter))pressFilter='';
    const nav=pressNode('channelSectionNav'), select=pressNode('channelSectionSelect');
    const prev=same?select.value:draft?.section;
    select.replaceChildren(new Option('Без рубрики',''),...(ch.sections||[]).map(label=>new Option(label,label)));
    if(ch.sections?.includes(prev))select.value=prev;
    pressNode('pressComposerTag').hidden=!owner;
    pressNode('channelRole').textContent=owner?'Редакция / Канал':'Читальный зал / Канал';
    pressNode('channelProfileDesc').textContent=ch.description||'';
    const imprint=pressNode('channelImprint'), art=pressNode('channelImprintArt');
    imprint.hidden=!ch.description&&!ch.bannerPlate;
    art.hidden=!ch.bannerPlate;window.MeshtBureauBanners?.apply(art,ch.bannerPlate||'');
    pressNode('channelImprintExcerpt').textContent=ch.description||'Титульный лист';
    nav.replaceChildren();
    for(const label of ['',...(ch.sections||[])]){
        const b=document.createElement('button');b.type='button';b.textContent=label||'Все выпуски';b.dataset.section=label;
        b.setAttribute('aria-pressed',String(label===pressFilter));
        b.onclick=()=>{if(label===pressFilter)return;pressFilter=label;
            for(const x of nav.children)x.setAttribute('aria-pressed',String(x===b));
            loadChannelPosts();
        };nav.append(b);
    }
    if(!same)input.value=draft?.text||'';
    pressPaint(pressNode('channelViewAvatar'),ch.avatar);
}
function pressProfileCover(){
    const el=document.querySelector('#channelProfileInner .cp-banner');
    window.MeshtBureauBanners?.apply(el,'');applyProfileBanner(el,'',currentChannelBanner);
    if(pressChannel?.bannerPlate)window.MeshtBureauBanners?.apply(el,pressChannel.bannerPlate);
}

// Drafts are scoped to this signed-in session. Clear the editor and cached
// channel cards on logout, including when a server revokes the session.
let pressListRequest=0;
const pressDrafts=new Map();
function resetPress(){
    pressListRequest++;
    pressDrafts.clear();
    pressChannel=null;
    pressFilter='';
    for(const id of ['createChannelModal','channelManageModal']){
        const sheet=pressNode(id);
        sheet?.close();
        sheet?.querySelector('form')?.reset();
    }
    pressNode('channelsList')?.replaceChildren();
    pressNode('channelSectionNav')?.replaceChildren();
    pressNode('postTextInput').value='';
    pressNode('channelProfilePanel').style.display='none';
    pressNode('commentsPanel')?.close();
    pressNode('commentInput').value='';
    pressNode('commentsList').replaceChildren();
    currentPostId=null;
}
function pressReactions(id,reactions=[],row){
    if(!/^[a-f0-9]{24}$/.test(id))return;
    const element=row||document.querySelector('.channel-post[data-id="'+id+'"]');
    const footer=element?.querySelector('.post-bubble-footer');
    if(!footer)return;
    footer.querySelector('.post-reactions')?.remove();
    const bar=document.createElement('div');
    bar.className='post-reactions';
    for(const r of reactions){
        if(!REACTION_EMOJIS.includes(r.emoji)||!r.users?.length)continue;
        const btn=document.createElement('button');
        const mine=r.users.includes(currentUser?.username);
        btn.type='button';
        btn.className='post-reaction-pill'+(mine?' mine':'');
        btn.setAttribute('aria-pressed',String(mine));
        btn.textContent=r.emoji+' '+r.users.length;
        btn.onclick=()=>toggleReaction(id,r.emoji);
        bar.append(btn);
    }
    if(bar.childElementCount)footer.prepend(bar);
}
