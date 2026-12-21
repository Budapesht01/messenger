/* Account controls for the owner only. Rotates other sessions; this browser keeps
 * its new token. Connected windows are a live count, not a list of devices. */
window.MeshtAccount=(()=>{
'use strict';
const by=id=>document.getElementById(id);
function txt(ru,en){return(localStorage.getItem('lang')==='en'?en:ru);}
async function open(){
 if(!currentUser||by('accountPass'))return;
 const owner=currentUser.username;
 const d=document.createElement('dialog');d.id='accountPass';d.setAttribute('aria-labelledby','apTitle');d.innerHTML=`<article><header><div><small>MESHT / ACCOUNT</small><h2 id="apTitle"></h2></div><button id="apClose" type="button">×</button></header><dl><div><dt id="apNickLabel"></dt><dd id="apNick"></dd></div><div><dt id="apEmailLabel"></dt><dd id="apEmail"></dd></div><div><dt id="apCountLabel"></dt><dd id="apCount">…</dd></div></dl><p id="apExplanation"></p><form><label for="apPassword" id="apPassLabel"></label><input id="apPassword" type="password" maxlength="256" required autocomplete="current-password"><p id="apFeedback" role="status"></p><button id="apSubmit" type="submit"></button></form></article>`;document.body.appendChild(d);
 let busy=false;const feedback=by('apFeedback'),input=by('apPassword'),btn=by('apSubmit'),closer=by('apClose');
 by('apTitle').textContent=txt('Паспорт аккаунта','Account record');by('apNickLabel').textContent=txt('Пользователь','Username');by('apEmailLabel').textContent=txt('Почта для входа','Sign-in email');by('apCountLabel').textContent=txt('Подключено окон сейчас','Currently connected windows');by('apNick').textContent='@'+owner;by('apEmail').textContent='…';
 by('apExplanation').textContent=txt('Забыли выйти на другом устройстве? Здесь можно завершить все остальные сеансы. Этот браузер останется авторизованным; его вкладки используют общий вход.','Signed in somewhere else? End every other session. This browser will stay signed in; its tabs share a sign-in.');
 by('apPassLabel').textContent=txt('Текущий пароль для подтверждения','Current password to confirm');btn.textContent=txt('Завершить другие сеансы','End other sessions');closer.setAttribute('aria-label',txt('Закрыть','Close'));
 d.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
 closer.onclick=()=>{if(!busy)d.close();};d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 d.addEventListener('close',()=>{input.value='';d.remove();});
 d.showModal();closer.focus();
 try{
  const a=await apiFetch('/api/me/sessions');if(!d.isConnected||owner!==currentUser?.username)return;
  if(!a?.ok)throw Error();const v=await a.json();
  by('apEmail').textContent=v.email||'—';by('apCount').textContent=String(v.connectedWindows);
 }catch{if(d.isConnected)feedback.textContent=txt('Не удалось получить сведения.','Could not load account information.');}
 if(!d.isConnected)return;
 d.querySelector('form').onsubmit=async e=>{
  e.preventDefault();if(busy||!input.value)return;
  if(!socket?.connected){feedback.textContent=txt('Дождитесь подключения к Mesht.','Please wait for Mesht to reconnect.');return;}
  const old=localStorage.getItem('token'),socketId=socket.id;
  busy=true;btn.disabled=true;closer.disabled=true;feedback.textContent='';
  try{
   const res=await fetch('/api/me/sessions/end-others',{method:'POST',headers:{Authorization:'Bearer '+old,'Content-Type':'application/json'},body:JSON.stringify({password:input.value,socketId})});
   input.value='';if(!res.ok){const v=await res.json().catch(()=>({}));throw Error(v.error||txt('Не удалось завершить сеансы.','Could not end sessions.'));}
   const v=await res.json();
   if(owner!==currentUser?.username)throw Error(txt('Войдите снова.','Sign in again.'));
   localStorage.setItem('token',v.token);localStorage.setItem('user',JSON.stringify(currentUser));socket.auth={...socket.auth,token:v.token};
   if(!socket.connected)socket.connect();
   by('apCount').textContent='1';feedback.textContent=txt('Остальные сеансы завершены. Вы остались в этом окне.','Other sessions ended. This window stays signed in.');
  }catch(err){feedback.textContent=err.message;input.value='';}
  finally{busy=false;btn.disabled=false;closer.disabled=false;}
 };
}
return Object.freeze({open});
})();
