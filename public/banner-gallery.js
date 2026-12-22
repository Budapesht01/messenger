/* Only the active 680 px sheet loads. Selecting an impression never touches
   the profile or its draft until the user expressly applies it. */
(() => {
  'use strict';
  function mount() {
    const shelf=document.getElementById('bpTemplateGallery');
    if (!shelf) return;
    const archive=window.MeshtBannerCatalog, plates=window.MeshtBureauBanners?.list;
    if (!Array.isArray(archive)||archive.length!==10||plates?.length!==20) return;
    const editions=Array.from({length:4},(_,i)=>{
      const items=plates.slice(5*i,5*i+5);
      return {title:items[0].series,items,file:'bureau-0'+(i+1)};
    });
    const catalog=archive.concat(editions);
    const sel=document.getElementById('bpTemplateCollection'), grid=document.getElementById('bpTemplateGrid'),
      preview=document.getElementById('bpTemplatePreview'), name=document.getElementById('bpTemplateName'),
      live=document.getElementById('bpTemplateLive'), apply=document.getElementById('bpTemplateApply'),
      count=document.getElementById('bpTemplateCount'), retry=document.getElementById('bpTemplateRetry');
    const compare=document.getElementById('bpTemplateCompare'), draft=document.getElementById('bpCanvas');
    const cache=new Map();let task=0,folio=null,group=-1,tile=0;
    const lastChoice=new Map();
    for(const [label,start,end] of [['Объёмные эстампы',10,14],['Атлас обложек',0,10]]) {
      const section=document.createElement('optgroup');section.label=label;
      for(let i=start;i<end;i++)section.append(new Option(catalog[i].title+' · '+catalog[i].items.length,String(i)));
      sel.append(section);
    }
    function paint(canvas,image,idx){const g=canvas.getContext('2d');g.drawImage(image,0,idx*170,680,170,0,0,canvas.width,canvas.height)}
    function imageFor(category) {
      if(cache.has(category))return cache.get(category);
      const img=new Image();img.decoding='async';
      const wait=new Promise((res,rej)=>{img.onload=()=>img.naturalWidth===680&&img.naturalHeight===catalog[category].items.length*170?res(img):rej(Error('size'));img.onerror=()=>rej(Error('load'))});
      const file=catalog[category].file||'folio-'+String(category+1).padStart(2,'0');
      img.src='/banner-plates/'+file+'.webp';
      if(cache.size>=2)cache.delete(cache.keys().next().value);
      cache.set(category,wait);return wait;
    }
    function releaseComparison(){compare.setAttribute('aria-pressed','false');compare.textContent='Мой холст';}
    function choose(idx){
      releaseComparison();
      tile=idx; const item=catalog[group].items[tile];
      paint(preview,folio,idx);
      name.textContent=item.name;
      count.textContent='№ '+item.id;
      lastChoice.set(group,idx);
      for(const b of grid.querySelectorAll('button[data-template-id]'))b.setAttribute('aria-pressed',String(b.dataset.templateId===item.id));
      preview.setAttribute('aria-label',item.name);
      live.textContent='Выбрана обложка «'+item.name+'».';
      compare.disabled=apply.disabled=document.getElementById('bpSaveBtn').disabled;
    }
    async function show(idx){
      const gen=++task;group=idx;tile=0;folio=null;releaseComparison();compare.disabled=apply.disabled=true;retry.hidden=true;
      name.textContent='Загружаем лист…';live.textContent=name.textContent;count.textContent='';grid.replaceChildren();
      preview.removeAttribute('aria-label');
      preview.getContext('2d').clearRect(0,0,preview.width,preview.height);
      try {
        const image=await imageFor(idx);if(gen!==task||!shelf.open)return;
        folio=image;
        for(const [n,it] of catalog[idx].items.entries()){
          const b=document.createElement('button');b.type='button';b.dataset.templateId=it.id;b.setAttribute('aria-label',it.name+' · № '+it.id);
          const thumb=document.createElement('canvas');thumb.width=376;thumb.height=94;thumb.setAttribute('aria-hidden','true');paint(thumb,image,n);
          const cap=document.createElement('span');cap.textContent=it.name;b.append(thumb,cap);grid.appendChild(b);
          b.onclick=()=>choose(n);
        }
        choose(lastChoice.get(idx)||0);
        const selected=grid.children[tile];
        grid.scrollTop=selected.offsetTop - grid.children[0].offsetTop;
      } catch {
        cache.delete(idx);if(gen!==task)return;name.textContent='Не удалось загрузить коллекцию';
        live.textContent='Не удалось загрузить. Можно продолжить рисовать или попробовать ещё раз.';retry.hidden=false;
      }
    }
    compare.onclick=()=>{
      if(!folio||!shelf.open)return;
      if(compare.getAttribute('aria-pressed')==='true'){choose(tile);return;}
      const ctx=preview.getContext('2d');
      ctx.clearRect(0,0,preview.width,preview.height);
      ctx.drawImage(draft,0,0,preview.width,preview.height);
      compare.setAttribute('aria-pressed','true');compare.textContent='Вернуть макет';apply.disabled=true;
      name.textContent='Ваш холст';count.textContent='ДО';
      preview.setAttribute('aria-label','Текущий холст без выбранного макета');
      live.textContent='Показан ваш холст. Макет не нанесён.';
    };
    shelf.ontoggle=()=>{if(shelf.open)show(Number(sel.value));else{task++;folio=null;apply.disabled=true;}};
    sel.onchange=()=>show(Number(sel.value));retry.onclick=()=>show(Number(sel.value));
    apply.onclick=()=>{
      if(!folio||!shelf.open)return;
      if(window.applyBpBannerPlate?.(catalog[group].items[tile].id)){
        shelf.open=false;shelf.querySelector('summary').focus({preventScroll:true});
        shelf.closest('.bp-body').scrollTop=0;document.getElementById('bpStatus').textContent='Макет перенесён на холст. Можно рисовать поверх или отменить.';
      }
    };
    window.MeshtBannerGallery=Object.freeze({
      ready(){if(shelf.open&&folio)compare.disabled=apply.disabled=false;},
      available(id){return !!(shelf.open&&folio&&catalog[group]?.items[tile]?.id===id)},
      draw(canvas){paint(canvas,folio,tile)},
      reset(){shelf.open=false;apply.disabled=true;task++;folio=null}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
