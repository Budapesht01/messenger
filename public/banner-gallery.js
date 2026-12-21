/* Each local folio contains ten original 680×170 plates. Only the chosen
   collection is loaded. Previews never mutate or save the user's draft. */
(() => {
  'use strict';
  function mount() {
    const shelf=document.getElementById('bpTemplateGallery'), catalog=window.MeshtBannerCatalog;
    if(!shelf||!Array.isArray(catalog)||catalog.length!==10)return;
    const sel=document.getElementById('bpTemplateCollection'), grid=document.getElementById('bpTemplateGrid'),
      preview=document.getElementById('bpTemplatePreview'), name=document.getElementById('bpTemplateName'),
      live=document.getElementById('bpTemplateLive'), apply=document.getElementById('bpTemplateApply'),
      count=document.getElementById('bpTemplateCount'), retry=document.getElementById('bpTemplateRetry');
    const cache=new Map();let task=0,folio=null,group=-1,tile=0;
    for(const [i,c] of catalog.entries())sel.add(new Option(String(i+1).padStart(2,'0')+' / '+c.title,String(i)));
    function paint(canvas,image,idx){const g=canvas.getContext('2d');g.drawImage(image,0,idx*170,680,170,0,0,canvas.width,canvas.height)}
    function imageFor(category) {
      if(cache.has(category))return cache.get(category);
      const img=new Image();img.decoding='async';
      const wait=new Promise((res,rej)=>{img.onload=()=>img.naturalWidth===680&&img.naturalHeight===1700?res(img):rej(Error('size'));img.onerror=()=>rej(Error('load'))});
      img.src='/banner-plates/folio-'+String(category+1).padStart(2,'0')+'.webp';
      if(cache.size>=2)cache.delete(cache.keys().next().value);
      cache.set(category,wait);return wait;
    }
    function choose(idx){
      tile=idx; const item=catalog[group].items[tile];
      paint(preview,folio,idx);
      name.textContent=item.name;
      count.textContent='№ '+item.id+' / 100';
      for(const b of grid.querySelectorAll('button[data-template-id]'))b.setAttribute('aria-pressed',String(b.dataset.templateId===item.id));
      live.textContent='Предпросмотр: '+item.name;apply.disabled=false;
    }
    async function show(idx){
      const gen=++task;group=idx;tile=0;folio=null;apply.disabled=true;retry.hidden=true;
      name.textContent='Загружаем лист…';count.textContent='';grid.replaceChildren();
      preview.getContext('2d').clearRect(0,0,preview.width,preview.height);
      try {
        const image=await imageFor(idx);if(gen!==task||!shelf.open)return;
        folio=image;
        for(const [n,it] of catalog[idx].items.entries()){
          const b=document.createElement('button');b.type='button';b.dataset.templateId=it.id;b.setAttribute('aria-label',it.name+' · № '+it.id);
          const thumb=document.createElement('canvas');thumb.width=216;thumb.height=54;thumb.setAttribute('aria-hidden','true');paint(thumb,image,n);
          const cap=document.createElement('span');cap.textContent=it.name;b.append(thumb,cap);grid.appendChild(b);
          b.onclick=()=>choose(n);
        }
        choose(0);grid.scrollTop=0;
      } catch {
        if(gen!==task)return;cache.delete(idx);name.textContent='Не удалось загрузить коллекцию';
        live.textContent='Не удалось загрузить. Можно продолжить рисовать или попробовать ещё раз.';retry.hidden=false;
      }
    }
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
      available(id){return !!(shelf.open&&folio&&catalog[group]?.items[tile]?.id===id)},
      draw(canvas){paint(canvas,folio,tile)},
      reset(){shelf.open=false;apply.disabled=true;task++;folio=null}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
