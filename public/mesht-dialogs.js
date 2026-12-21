(() => {
    'use strict';
    let screen, active, draining=false;
    const queue=[];
    const translate=(ru,en)=>document.documentElement.lang==='en'?en:ru;
    const titleText=()=>translate('Подтверждение','Confirmation');
    function restore(opener) {
        const visible=el=>el?.isConnected&&el.getClientRects().length&&!el.closest('[inert]');
        const fallbacks=['#settingsPanel.open .settings-back-btn','#chat [data-chat-key].active-chat','#burgerBtn'];
        const target=visible(opener)?opener:fallbacks.map(selector=>document.querySelector(selector)).find(visible);
        target?.focus({preventScroll:true});
    }
    function finish(accepted, restoreFocus=true) {
        if(!active)return;
        const entry=active;active=null;
        if(screen.open)screen.close();
        const value=entry.type==='input'?(accepted?screen.querySelector('#meshtDialogInput').value:null):!!accepted;
        screen.querySelector('#meshtDialogInput').value='';
        if(restoreFocus)restore(entry.opener);
        entry.resolve(value);
        schedule();
    }
    function schedule(){
        if(draining)return;draining=true;
        queueMicrotask(()=>{draining=false;reveal();});
    }
    function init(){
        const dialog=document.createElement('dialog');
        dialog.id='meshtDialog';dialog.setAttribute('aria-labelledby','meshtDialogTitle');dialog.setAttribute('aria-describedby','meshtDialogMessage');
        dialog.innerHTML=`
            <form method="dialog" class="mesht-dialog-card">
                <header class="mesht-dialog-header">
                    <div class="mesht-dialog-mark" aria-hidden="true"><svg class="glyph"><use href="#i-mark"/></svg></div>
                    <div class="mesht-dialog-label">MESHT</div>
                    <h2 id="meshtDialogTitle"></h2>
                </header>
                <div class="mesht-dialog-body" tabindex="-1">
                    <p id="meshtDialogMessage" dir="auto"></p>
                    <label class="mesht-dialog-input" hidden><span id="meshtDialogInputLabel"></span><input id="meshtDialogInput" autocomplete="off"></label>
                </div>
                <footer class="mesht-dialog-actions">
                    <button id="meshtDialogCancel" type="button" class="secondary-btn"></button>
                    <button id="meshtDialogAccept" type="submit" class="primary-btn"></button>
                </footer>
            </form>`;
        dialog.querySelector('#meshtDialogCancel').onclick=()=>finish(false);
        dialog.querySelector('form').addEventListener('submit',e=>{e.preventDefault();finish(true);});
        dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
        dialog.addEventListener('close',()=>{if(active && !dialog.open)finish(false);});
        let backdropDown=false;
        dialog.addEventListener('pointerdown',e=>{backdropDown=e.target===dialog;});
        dialog.addEventListener('click',e=>{if(backdropDown&&e.target===dialog)finish(false);backdropDown=false;});
        dialog.addEventListener('keydown',e=>{
            if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);return;}
            if(e.key!=='Tab')return;
            const stops=[...dialog.querySelectorAll('button,input')].filter(el=>el.getClientRects().length&&!el.disabled);
            if(!stops.length)return;
            if(e.shiftKey && (document.activeElement===stops[0] || !stops.includes(document.activeElement))){
                e.preventDefault();stops.at(-1).focus();
            }else if(!e.shiftKey && document.activeElement===stops.at(-1)){
                e.preventDefault();stops[0].focus();
            }
        });
        document.body.append(dialog);
        return dialog;
    }
    function reveal(){
        if(active || !queue.length)return;
        screen ||= init();
        active=queue.shift();
        const input=screen.querySelector('#meshtDialogInput');
        const cancel=screen.querySelector('#meshtDialogCancel');
        const accept=screen.querySelector('#meshtDialogAccept');
        screen.querySelector('#meshtDialogTitle').textContent=active.title||titleText();
        screen.querySelector('#meshtDialogMessage').textContent=active.message||'';
        screen.querySelector('.mesht-dialog-body').scrollTop=0;
        input.closest('label').hidden=active.type!=='input';
        screen.querySelector('#meshtDialogInputLabel').textContent=active.inputLabel||translate('Ответ','Response');
        input.value=active.value||'';
        screen.dataset.kind=active.danger?'danger':active.type;
        cancel.hidden=active.type==='notice';cancel.textContent=active.cancel||translate('Отмена','Cancel');
        accept.textContent=active.accept||(active.type==='notice'?translate('Понятно','OK'):translate('Продолжить','Continue'));
        screen.showModal();
        (active.type==='input'?input:cancel.hidden?accept:cancel).focus({preventScroll:true});
    }
    function add(type, options={}){
        // Multiple taps on the same action never queue a second approval request.
        if(options.key && (active?.key===options.key || queue.some(item=>item.key===options.key)))return Promise.resolve(type==='input'?null:false);
        return new Promise(resolve=>{
            queue.push({...options, type, opener:options.opener||document.activeElement,resolve});
            if(!active)reveal();
        });
    }
    const clear=()=>{
        // Session switch invalidates all pending actions.
        for(const entry of queue.splice(0))entry.resolve(entry.type==='input'?null:false);
        finish(false,false);
    };
    window.MeshtDialog=Object.freeze({
        confirm:options=>add('confirm',options), notice:options=>add('notice',options),
        input:options=>add('input',options), clear
    });
})();
