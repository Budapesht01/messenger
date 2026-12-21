/* Ex libris editor. Only the save action writes a profile. */
(() => {
'use strict';
const plates=window.MeshtPortraits;
const $=s=>document.querySelector(s);
const template=`<article><header><div><small data-t="folio"></small><h2 id="portraitTitle"></h2></div><button id="portraitCancel" type="button" class="pt-close">×</button></header><div class="pt-scroll">
<section class="pt-stage"><img id="portraitPreview" width="124" height="124" alt=""><span id="portraitLegacy" hidden></span><div><small id="portraitNumber"></small><h3 id="portraitName"></h3><span id="portraitDetails"></span></div></section>
<div class="pt-tabs" role="group"></div><div class="pt-shelves" role="group" hidden></div><div class="pt-grid" role="group"></div><p class="pt-info" aria-live="polite"></p>
</div><footer><button type="button" id="portraitUpload" class="pt-upload"></button><input id="portraitFile" type="file" accept="image/png,image/jpeg,image/webp" hidden><button type="button" id="portraitSave" class="pt-save"></button></footer></article>`;
const shelfLabels={ru:{pick:'Коллекции рамок',classic:'Гравюры',sculpted:'Объёмные'},
  en:{pick:'Frame collections',classic:'Engravings',sculpted:'Sculpted'}};
const labels={ru:{folio:'MESHT / БЮРО ЭКСЛИБРИСОВ',title:'Личная эмблема',tabs:['Персонаж','Фон','Рамка'],close:'Отмена',choose:'Выбор слоя',save:'Сохранить',upload:'Загрузить фото',draft:'Предпросмотр. Изменения видны другим только после сохранения.',photo:'Фотография',your:'Ваше фото',saved:'Эмблема сохранена',failed:'Не удалось сохранить. Выбор не потерян, попробуйте ещё раз.',invalid:'Выберите PNG, JPEG или WebP до 8 МБ.',saving:'Сохраняем…',number:'ОТТИСК '},en:{folio:'MESHT / EX LIBRIS STUDIO',title:'Portrait studio',tabs:['Character','Field','Frame'],close:'Cancel',choose:'Choose a layer',save:'Save',upload:'Upload photo',draft:'Preview only. Save to show your new portrait to others.',photo:'Photograph',your:'Your photo',saved:'Portrait saved',failed:'Could not save. Your selection is kept; please try again.',invalid:'Choose a PNG, JPEG or WebP under 8 MB.',saving:'Saving…',number:'PLATE '}};
function make(d,tag,cls){const node=document.createElement(tag);node.className=cls||'';d.append(node);return node;}
function open(initial,save){
 if($('#portraitStudio')?.open)return;
 const lang=(document.documentElement.lang==='en'||localStorage.getItem('lang')==='en')?'en':'ru',L=labels[lang],names=lang==='en'?plates.namesEn:plates.names,
       sculpted=lang==='en'?plates.sculptedNamesEn:plates.sculptedNames,shelfText=shelfLabels[lang];
 const d=document.createElement('dialog'); d.id='portraitStudio'; d.setAttribute('aria-labelledby','portraitTitle'); d.innerHTML=template; document.body.append(d);
 const get=s=>d.querySelector(s),grid=get('.pt-grid'),tabBar=get('.pt-tabs'),shelves=get('.pt-shelves'),preview=get('#portraitPreview'),saveButton=get('#portraitSave'),uploadButton=get('#portraitUpload'),cancel=get('#portraitCancel'),description=get('.pt-info'),input=get('#portraitFile');
 const old=plates.fromPath(initial);
 let key=old||[0,0,0],tab=0,photo=!old && typeof initial==='string' && /^(?:data:image\/(?:jpeg|png|gif|webp);base64,|https?:\/\/|\/(?!\/))/.test(initial)?initial:null;
 let legacy=!old&&!photo?(initial||'😀'):null,dirty=false,busy=false,cropping=false;
 let shelf=old?.[2]>=10?'sculpted':'classic';
 const img=(k)=>k[2]>=10?plates.path(k):'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(plates.image(k));
 const collectionSize=10*10*(10+plates.sculptedCount);
 const src=()=>photo||plates.path(key);
 const ui=()=>{
  const [char,bg,frame]=key;
  const frameName=frame<10?names[2][frame]:sculpted[frame-10];
  const plateNumber=frame<10?char*100+bg*10+frame+1:1000+char*10*plates.sculptedCount+bg*plates.sculptedCount+frame-9;
  get('.pt-stage').classList.toggle('pt-stage-sculpted',!photo&&!legacy&&frame>=10);
  preview.hidden=!!legacy;const legacyView=get('#portraitLegacy');legacyView.hidden=!legacy;legacyView.textContent=legacy||'';
  saveButton.disabled=!dirty||busy;
  if(!legacy)preview.src=photo||img(key);preview.alt=photo?L.your:[names[0][char],names[1][bg],frameName].join(' · ');
  get('#portraitName').textContent=legacy?(lang==='en'?'Current avatar':'Текущий аватар'):photo?L.your:names[0][char];get('#portraitNumber').textContent=legacy?(lang==='en'?'LEGACY':'АРХИВ'):photo?L.photo:L.number+String(plateNumber).padStart(4,'0')+' / '+collectionSize;
  get('#portraitDetails').textContent=photo||legacy?'':names[1][bg]+' · '+frameName;
  tabBar.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)));
  shelves.hidden=tab!==2;
  for(const b of shelves.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.frameShelf===shelf));
  const isSculpted=tab===2&&shelf==='sculpted';
  grid.classList.toggle('pt-grid-sculpted',isSculpted);
  grid.setAttribute('aria-label',isSculpted?shelfText.sculpted:L.tabs[tab]);
  grid.replaceChildren();
  (isSculpted?sculpted:names[tab]).forEach((label,position)=>{
   const i=position+(isSculpted?10:0);
   const k=[...key];k[tab]=i;
   const b=make(grid,'button','pt-choice');b.type='button';b.dataset.choice=i;
   b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(!legacy&&!photo&&i===key[tab]));b.title=label;
   const icon=make(b,'img');icon.width=44;icon.height=44;icon.src=img(k);icon.alt='';icon.decoding='async';
   const caption=make(b,'span');caption.textContent=label;
   b.onclick=()=>{if(busy)return;key=k;photo=null;legacy=null;dirty=src()!==initial;description.textContent=L.draft;ui();grid.children[position].focus({preventScroll:true});};
  });
 };
 get('[data-t="folio"]').textContent=L.folio;get('#portraitTitle').textContent=L.title;cancel.setAttribute('aria-label',L.close);
 tabBar.setAttribute('aria-label',L.choose);saveButton.textContent=L.save;uploadButton.textContent=L.upload;description.textContent=L.draft;
 L.tabs.forEach((name,i)=>{const b=make(tabBar,'button');b.type='button';b.dataset.portraitTab=i;b.textContent=name;b.onclick=()=>{if(!busy){tab=i;ui();}};});
 shelves.setAttribute('aria-label',shelfText.pick);
 for(const [name,count] of [['classic',10],['sculpted',plates.sculptedCount]]){
  const b=make(shelves,'button');b.type='button';b.dataset.frameShelf=name;b.textContent=shelfText[name]+' · '+count;
  b.onclick=()=>{if(!busy){shelf=name;ui();}};
 }
 function close(){if(!busy)d.close();}
 cancel.onclick=close;
 d.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 d.addEventListener('click',e=>{if(e.target===d)close();});
 d.addEventListener('close',()=>{if(!cropping)d.remove();});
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
     openAvatarCropper(reader.result,url=>{photo=url;legacy=null;dirty=src()!==initial;reopen();});
     document.getElementById('cropCancel')?.addEventListener('click',reopen,{once:true});
    };valid.src=reader.result;
   };reader.readAsDataURL(f);
 };
 saveButton.onclick=async()=>{
  if(busy||!dirty)return;busy=true;saveButton.disabled=true;cancel.disabled=true;uploadButton.disabled=true;saveButton.textContent=L.saving;description.textContent='';
  try{if(!await save(src()))throw Error();busy=false;d.close();if(typeof showToast==='function')showToast(L.saved);}
  catch{description.textContent=L.failed;busy=false;saveButton.disabled=false;cancel.disabled=false;uploadButton.disabled=false;saveButton.textContent=L.save;}
 };
 ui();d.showModal();tabBar.children[tab].focus({preventScroll:true});
}
window.MeshtPortraitStudio=Object.freeze({open});
})();
