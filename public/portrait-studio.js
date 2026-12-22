/* Ex libris editor. Only the save action writes a profile. */
(() => {
'use strict';
const plates=window.MeshtPortraits;
const $=s=>document.querySelector(s);
const template=`<article><header><div><small data-t="folio"></small><h2 id="portraitTitle"></h2></div><button id="portraitCancel" type="button" class="pt-close">×</button></header><div class="pt-scroll">
<section class="pt-stage"><img id="portraitPreview" width="124" height="124" alt=""><span id="portraitLegacy" hidden></span><div aria-live="polite"><small id="portraitNumber"></small><h3 id="portraitName"></h3><span id="portraitDetails"></span></div></section>
<div class="pt-series" role="group"></div><div class="pt-tabs" role="group"></div><div class="pt-shelves" role="group" hidden></div><div class="pt-grid" role="group"></div><p class="pt-info" aria-live="polite"></p>
</div><footer><button type="button" id="portraitUpload" class="pt-upload"></button><input id="portraitFile" type="file" accept="image/png,image/jpeg,image/webp" hidden><button type="button" id="portraitSave" class="pt-save"></button></footer></article>`;
const catalog = window.MeshtMarkCatalog;
const labels = {
 ru: {
  folio:'MESHT / БЮРО ПЕРЕПИСКИ',
  user:'Личная эмблема', group:'Герб группы', channel:'Знак канала',
  archive:'Портреты', marks:'Гравюры', emoji:'Эмодзи', series:'Коллекции',
  shelf:'Рамки', classic:'Контур', sculpted:'Объёмные',
  layers:['Сюжет','Бумага','Рамка'], previous:['Персонаж','Фон','Рамка'],
  close:'Отмена',choose:'Выбор слоя',save:'Сохранить',apply:'Выбрать',upload:'Загрузить фото',
  draft:'Изменения видны другим только после сохранения.', preview:'Выбранный знак появится в предпросмотре.',
  photo:'Фотография',your:'Ваше фото',saved:'Эмблема сохранена',failed:'Не удалось сохранить. Выбор сохранён в окне, попробуйте ещё раз.',
  invalid:'Выберите PNG, JPEG или WebP до 8 МБ.',saving:'Сохраняем…',number:'ОТТИСК ',current:'Текущий аватар',
  unavailable:'Не удалось загрузить оттиск.', retry:'Повторить'
 },
 en: {
  folio:'MESHT / CORRESPONDENCE BUREAU',
  user:'Portrait studio', group:'Group crest', channel:'Channel emblem',
  archive:'Portraits', marks:'Engravings', emoji:'Emoji', series:'Collection',
  shelf:'Frames', classic:'Outline', sculpted:'Sculpted',
  layers:['Motif','Paper','Frame'], previous:['Character','Field','Frame'],
  close:'Cancel',choose:'Choose a layer',save:'Save',apply:'Choose',upload:'Upload photo',
  draft:'Save to show your new portrait to others.', preview:'Your selection will appear in the preview.',
  photo:'Photograph',your:'Your photo',saved:'Portrait saved',failed:'Could not save. Your selection is kept. Please try again.',
  invalid:'Choose a PNG, JPEG or WebP under 8 MB.',saving:'Saving…',number:'PLATE ',current:'Current avatar',
  unavailable:'Could not load this print.',retry:'Retry'
 }
};
const emoji = {
 user:['😀','✉️','🎨','🐾','🌙','🌱','🪶','🌷','🐳','🌞'],
 group:['👥','🎒','⚽','🎮','🫖','🌳','🪴','🤝','🏠','💬'],
 channel:['📢','🗞️','🎙️','📬','📷','💡','🎧','📚','🎞️','📡']
};
const is = (value,kind) => !!catalog.parse(value,kind);
const isImage = (value,kind) => is(value,kind) ||
   ((!kind || kind==='user') && !!plates.fromPath(value)) || catalog.photo(value) || catalog.legacyUpload(value);

// Never interpolate arbitrary profile strings, external URLs or user-created SVG.
function html(value, kind) {
 if (!catalog.validKind(kind)) return '';
 if (catalog.emoji(value)) return value;
 const url = isImage(value,kind) ? value : catalog.defaultValue(kind);
 return '<img class="mesht-emblem" alt="" decoding="async" src="'+url+'">';
}
function paint(el,value,kind) {
 if (el) el.innerHTML=html(value,kind);
}

function button(parent,label,action,property,index) {
 const b=document.createElement('button');
 b.type='button';
 b.textContent=label;
 b.dataset[property]=index;
 b.onclick=action;
 parent.append(b);
 return b;
}
function pressed(container,value,key) {
 for (const b of container.children) b.setAttribute('aria-pressed',String(b.dataset[key]===String(value)));
}

function open({kind,current,onSelect,opener=document.activeElement,profile=false}) {
 if (!catalog.validKind(kind) || typeof onSelect!=='function' || $('#portraitStudio')) return;
 const en=document.documentElement.lang==='en'||localStorage.getItem('lang')==='en';
 const L=en?labels.en:labels.ru;
 const named=en?catalog.namesEn:catalog.names;
 const names=[named[kind],named.stock,named.edge];
 const archive=en?plates.namesEn:plates.names;
 const sculpted=en?plates.sculptedNamesEn:plates.sculptedNames;
 const d=document.createElement('dialog');
 d.id='portraitStudio';
 d.dataset.kind=kind;
 d.setAttribute('aria-labelledby','portraitTitle');
 d.innerHTML=template;
 document.body.append(d);
 const get=s=>d.querySelector(s), grid=get('.pt-grid'), tabBar=get('.pt-tabs'), shelves=get('.pt-shelves'),
       series=get('.pt-series'), preview=get('#portraitPreview'), saveButton=get('#portraitSave'),
       uploadButton=get('#portraitUpload'), cancel=get('#portraitCancel'), description=get('.pt-info'), input=get('#portraitFile');
 const retry=button(get('.pt-scroll'),L.retry,()=>{preview.src=value;},'retry','');
 retry.hidden=true;
 const initial=catalog.emoji(current)||isImage(current,kind)?current:catalog.defaultValue(kind);
 const old=kind==='user'&&plates.fromPath(initial);
 const mark=catalog.parse(initial,kind);
 const keys={archive:old||[0,0,0], marks:(mark||catalog.parse(catalog.defaultValue(kind))).key};
 let value=initial, tab=0, busy=false, cropping=false;
 let edition=kind==='user'&&!mark?'archive':'marks';
 let shelf=old?.[2]>=10?'sculpted':'classic';
 const draft=profile?L.draft:L.preview;
 const path=(key,mode)=>mode==='archive'?plates.path(key):catalog.path(kind,key);
 const choices=[...emoji[kind]];
 if (catalog.emoji(initial)&&!choices.includes(initial)) choices[0]=initial;

 function showValue() {
  const key=plates.fromPath(value);
  const mark=catalog.parse(value,kind);
  const isEmoji=catalog.emoji(value);
  const legacyView=get('#portraitLegacy');
  const [char,bg,frame]=key||mark?.key||[];
  const name=key?archive[0][char]:mark?names[0][char]:isEmoji?(value===initial?L.current:L.emoji):L.your;
  const details=key?[archive[1][bg],frame<10?archive[2][frame]:sculpted[frame-10]]:mark?[names[1][bg],names[2][frame]]:[];
  const plateNumber=frame<10?char*100+bg*10+frame+1:1000+char*10*plates.sculptedCount+bg*plates.sculptedCount+frame-9;
  get('.pt-stage').classList.toggle('pt-stage-sculpted',frame>=10);
  preview.hidden=isEmoji;
  legacyView.hidden=!isEmoji;
  legacyView.textContent=isEmoji?value:'';
  retry.hidden=true;
  if (!isEmoji) {
   preview.alt=[name,...details].join(' · ');
   if (preview.getAttribute('src')!==value||!preview.naturalWidth) preview.src=value;
  }
  get('#portraitName').textContent=name;
  get('#portraitNumber').textContent=key||mark?L.number+String(plateNumber).padStart(4,'0')+' / '+(key?1800:1000):isEmoji?L.emoji:L.photo;
  get('#portraitDetails').textContent=details.join(' · ');
  saveButton.disabled=busy||value===initial;
 }
 preview.onerror=()=>{
  if (!d.open||preview.hidden) return;
  retry.hidden=false;
  description.textContent=L.unavailable;
  saveButton.disabled=true;
 };
 preview.onload=()=>{
  if (!retry.hidden) {
   retry.hidden=true;
   description.textContent=draft;
   saveButton.disabled=busy||value===initial;
  }
 };

 function ui() {
  showValue();
  const classic=edition==='archive', symbols=edition==='emoji';
  const labels=classic?L.previous:L.layers;
  Array.from(tabBar.children).forEach((el,i)=>el.textContent=labels[i]);
  tabBar.hidden=symbols;
  shelves.hidden=!classic||tab!==2;
  pressed(series,edition,'portraitSeries');
  pressed(tabBar,tab,'portraitTab');
  pressed(shelves,shelf,'frameShelf');
  const isSculpted=!shelves.hidden&&shelf==='sculpted';
  const list=symbols?choices:isSculpted?sculpted:(classic?archive:names)[tab];
  grid.classList.toggle('pt-grid-sculpted',isSculpted);
  grid.setAttribute('aria-label',symbols?L.emoji:isSculpted?L.sculpted:labels[tab]);
  grid.replaceChildren();
  list.forEach((label,position)=>{
   const i=position+(isSculpted?10:0);
   const k=symbols?null:[...keys[edition]];
   if(k) k[tab]=i;
   const candidate=symbols?label:path(k,edition);
   const b=button(grid,'',()=>{
    if (busy) return;
    if(k) keys[edition]=k;
    value=candidate;
    description.textContent=draft;
    showValue();
    pressed(grid,i,'choice');
   },'choice',i);
   b.className='pt-choice';
   b.setAttribute('aria-label',label);
   b.setAttribute('aria-pressed',String(candidate===value));
   b.title=label;
   if(symbols) {
    b.textContent=label;
    b.classList.add('pt-symbol');
   } else {
    const icon=new Image(44,44);
    icon.alt='';
    icon.decoding='async';
    icon.src=candidate;
    const caption=document.createElement('span');
    caption.textContent=label;
    b.append(icon,caption);
   }
  });
 }
 get('[data-t="folio"]').textContent=L.folio;
 get('#portraitTitle').textContent=L[kind];
 cancel.setAttribute('aria-label',L.close);
 series.setAttribute('aria-label',L.series);
 tabBar.setAttribute('aria-label',L.choose);
 saveButton.textContent=profile?L.save:L.apply;
 uploadButton.textContent=L.upload;
 description.textContent=draft;
 for(const mode of kind==='user'?['marks','archive','emoji']:['marks','emoji']) {
  button(series,L[mode],()=>{
   if(busy||edition===mode)return;
   edition=mode;
   tab=0;
   ui();
  },'portraitSeries',mode);
 }
 L.layers.forEach((name,i)=>button(tabBar,name,()=>{
  if(!busy) {tab=i;ui();}
 },'portraitTab',i));
 shelves.setAttribute('aria-label',L.shelf);
 for(const [name,count] of [['classic',10],['sculpted',plates.sculptedCount]]) {
  button(shelves,L[name]+' · '+count,()=>{if(!busy){shelf=name;ui();}},'frameShelf',name);
 }
 function close(){if(!busy)d.close();}
 cancel.onclick=close;
 d.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 d.addEventListener('click',e=>{if(e.target===d)close();});
 d.addEventListener('close',()=>{
  if(cropping||d.open)return;
  d.remove();
  if(opener?.isConnected) opener.focus({preventScroll:true});
 });

 uploadButton.onclick=()=>{if(!busy)input.click();};
 input.onchange=()=>{
   const f=input.files[0];input.value='';if(!f)return;
   if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>8*1024*1024){description.textContent=L.invalid;return;}
   const reader=new FileReader();reader.onerror=()=>{description.textContent=L.invalid;};
   reader.onload=()=>{
    if(!d.isConnected||!d.open)return;
    const valid=new Image();valid.onerror=()=>{description.textContent=L.invalid;};
    valid.onload=()=>{
     if(!d.isConnected||!d.open)return;
     // Leave the native top layer while the existing cropper is open. If cancelled,
     // restore the exact draft rather than replacing the current photo.
     cropping=true; d.close();
     const reopen=()=>{if(!d.isConnected)return;cropping=false;d.showModal();ui();uploadButton.focus();};
     openAvatarCropper(reader.result,url=>{value=url;description.textContent=L.draft;reopen();});
     document.getElementById('cropCancel')?.addEventListener('click',reopen,{once:true});
     // A programmatic close (not Cancel/Apply), e.g. account revocation, must
     // discard the hidden draft instead of blocking the next account's studio.
     document.getElementById('avatarCropperOverlay')?.addEventListener('close',()=>{
      if(cropping&&!d.open)d.remove();
     },{once:true});
    };valid.src=reader.result;
   };reader.readAsDataURL(f);
 };
 saveButton.onclick=async()=>{
  if(busy||value===initial||!retry.hidden)return;
  busy=true;
  saveButton.disabled=cancel.disabled=uploadButton.disabled=true;
  saveButton.textContent=L.saving;
  description.textContent='';
  try{
   if(await onSelect(value)===false) throw Error();
   busy=false;
   d.close();
   if(profile&&typeof showToast==='function')showToast(L.saved);
  }catch{
   description.textContent=L.failed;
   busy=false;
   saveButton.disabled=cancel.disabled=uploadButton.disabled=false;
   saveButton.textContent=profile?L.save:L.apply;
  }
 };
 ui();
 d.showModal();
 series.querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
window.MeshtEmblems=Object.freeze({open,html,paint,defaultValue:catalog.defaultValue,is,isImage});
window.MeshtPortraitStudio=Object.freeze({
 open:(current,onSelect)=>open({kind:'user',current,onSelect,profile:true})
});
})();
