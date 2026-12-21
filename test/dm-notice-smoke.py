"""Loopback-only test with disposable Mongo, two synthetic users and two real Socket.IO clients.
MONGOD_BIN=/path/to/mongod BROWSER_BIN=/path/to/chromium python test/dm-notice-smoke.py
"""
from contextlib import ExitStack
from pathlib import Path
import os, secrets, shutil, socket, subprocess, tempfile, time
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
def port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]
def wait_until(check):
    for _ in range(160):
        try:
            if check(): return
        except OSError: pass
        time.sleep(.1)
    raise RuntimeError('Local test service did not start')
def start(stack, name, args, folder, env):
    log = stack.enter_context((folder / (name+'.log')).open('wb'))
    p = subprocess.Popen(args, cwd=folder, env=env, stdout=log, stderr=log)
    def stop():
        if p.poll() is None:
            p.terminate()
            try: p.wait(4)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
    stack.callback(stop)

seed = """
(async () => {
  const db = require('mongoose'), bcrypt = require('bcrypt');
  const uri=process.env.MONGODB_URI;
  if (!/^mongodb:\\/\\/127\\.0\\.0\\.1:\\d+\\/mesht_test_[0-9a-f]+$/.test(uri)) throw Error('loopback required');
  await db.connect(uri); const hash=await bcrypt.hash(process.env.QA_PASSWORD, 6);
  await db.connection.collection('users').insertMany(['qafoil','qaink'].map((u,i)=>({
    username:u, email:u+'@example.invalid', displayName:i?'Курьер':'Читатель', emailVerified:true,
    password:hash, friends:[i?'qafoil':'qaink'], tokenVersion:0, avatar:'✉', online:false
  })));
  await db.disconnect();
})().catch(e=>{ console.error(e);process.exit(1); });
"""

def check_browser(browser, base, pw):
    errors=[]
    contexts=[]
    try:
        for i in range(2):
            c=browser.new_context(viewport={'width':390,'height':844}, service_workers='block', reduced_motion='reduce')
            contexts.append(c)
            c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            c.add_init_script("""localStorage.setItem('onboardingDone','1'); window.__requests=0;window.__os=[];window.__osc=0;
                window.Notification=class {static permission='default';static requestPermission(){window.__requests++;return Promise.resolve('denied')}
                constructor(_,opts){window.__os.push(opts.body)}close(){}};
                const original=AudioContext.prototype.createOscillator;
                AudioContext.prototype.createOscillator=function(){window.__osc++; return original.call(this)};
                """)
            p=c.new_page(); p.on('pageerror',lambda e: errors.append(str(e)))
            p.set_default_timeout(10000); p.goto(base)
            name=('qafoil','qaink')[i]
            p.locator('#loginEmail').fill(name+'@example.invalid')
            p.locator('#loginPassword').fill(pw);p.locator('#loginForm').get_by_text('Войти',exact=True).click()
            p.wait_for_function('socket?.connected === true')
        a,b=[c.pages[0] for c in contexts]; a.bring_to_front()
        b.locator('[data-chat-key="dm_qafoil"]').click()
        row=a.locator('[data-chat-key="dm_qaink"]')
        expect(row).to_be_visible()
        card=a.locator('#dmNotice')
        send=lambda text: (b.locator('#messageInput').fill(text), b.locator('#sendBtn').click())
        def excerpt(text):
            expect(card).to_be_visible()
            expect(card.locator('.dm-notice-excerpt')).to_have_text(text)
        for width in (320,390,1280):
            a.set_viewport_size({'width':width,'height':844})
            token='Тест '+str(width)+' <b>письмо</b> 🐾'
            send(token);excerpt(token); expect(card.locator('.dm-notice-name')).to_have_text('Курьер')
            expect(a.locator('#dmNoticeLive')).to_contain_text(token)
            assert card.locator('.dm-notice-excerpt b').count()==0
            assert a.evaluate("getComputedStyle(document.getElementById('dmNotice')).animationName")== 'none'
            for theme in ('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'):
                metrics=card.evaluate("""(e,theme) => {document.documentElement.dataset.theme=theme;
                    let r=e.getBoundingClientRect();return [r.left>=0 && r.right<=innerWidth,r.top>=0,
                    [...e.querySelectorAll('button')].every(b=>b.getBoundingClientRect().height>=44),document.documentElement.scrollWidth<=innerWidth]}""",theme)
                assert all(metrics), (width,theme,metrics)
            a.locator('#burgerBtn').focus(); dismiss=card.get_by_role('button',name='Закрыть уведомление')
            dismiss.focus();dismiss.press('Escape');expect(card).to_be_hidden()
            assert a.locator('#burgerBtn').evaluate("e=>e===document.activeElement")
        expect(row.locator('.unread-badge')).to_have_text('3')
        print('PASS 320/390/1280×11 themes: sender, literal text, touch size, visibility, badge, Escape, reduced motion')
        # Next two messages from one sender update one card, preserving the stream/badge.
        send('Первое');excerpt('Первое');send('Второе');excerpt('Второе')
        expect(row.locator('.unread-badge')).to_have_text('5')
        assert a.locator('#dmNotice:not([hidden])').count()==1
        # Simulate transport replay of the exact last envelope without another send/write.
        a.evaluate("""()=>{const id=[...seenDmEvents].at(-1);socket.listeners('private_message')[0]({_id:id,from:'qaink',to:'qafoil',text:'дубль'})}""")
        excerpt('Второе');expect(row.locator('.unread-badge')).to_have_text('5')
        card.get_by_role('button',name='Открыть чат: Курьер').focus()
        card.get_by_role('button',name='Открыть чат: Курьер').press('Enter')
        expect(card).to_be_hidden();expect(a.locator('#messages').get_by_text('Второе',exact=True)).to_be_visible()
        expect(a.locator('#chatHeader .chat-title')).to_have_text('Курьер')
        assert a.evaluate('currentChat')=='qaink'
        send('Уже в диалоге');expect(a.locator('#messages').get_by_text('Уже в диалоге',exact=True)).to_be_visible();expect(card).to_be_hidden()
        a.locator('#messageInput').fill('Ответ');a.locator('#sendBtn').click()
        expect(b.locator('#messages').get_by_text('Ответ',exact=True)).to_be_visible();expect(card).to_be_hidden()
        print('PASS coalescing, replay, keyboard opens the sender, chat receives history; no popup for own/open-thread messages')
        a.evaluate("""()=>{document.getElementById('soundToggle').checked=false;saveSoundPref(false);closeChat()}""")
        a.reload();a.wait_for_function("socket?.connected && Array.isArray(window._friendsCache)")
        assert not a.locator('#soundToggle').is_checked()
        a.evaluate("""()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});Notification.permission='granted';document.dispatchEvent(new Event('visibilitychange'));}""")
        send('Только внутри');a.wait_for_function("window.__os.length===1")
        expect(card).to_be_hidden();assert a.evaluate("window.__os")==['Новое личное сообщение']
        a.evaluate("()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}")
        excerpt('Только внутри')
        assert a.evaluate('window.__requests')==0 and a.evaluate('window.__osc')==0
        # Sender changes to the first message in the queue only after the current card is dismissed.
        a.evaluate("""()=>offerDmNotice({_id:'fixture2',from:'qaextra',to:'qafoil',audioUrl:'/not-requested',readBy:[]})""")
        expect(card.get_by_role('button',name='Открыть чат: Курьер')).to_be_visible()
        card.get_by_role('button',name='Закрыть уведомление').click();excerpt('Голосовое сообщение')
        a.evaluate("()=>reviseDmNotice('fixture2','Новая версия')");excerpt('Новая версия')
        a.evaluate("()=>reviseDmNotice('fixture2',null)");expect(card).to_be_hidden()
        a.evaluate("""()=>offerDmNotice({_id:'fixture3',from:'qaink',imageUrl:'/not-requested',readBy:[]})""");excerpt('Фотография')
        a.evaluate("logout()");expect(card).to_be_hidden();expect(a.locator('#loginForm')).to_be_visible()
        assert a.evaluate('dmQueue.size===0 && seenDmEvents.size===0')
        assert not errors, errors
        print('PASS saved mute after reload, zero permission prompts, no private text/name in system event, attachment fallbacks, queue, edit/delete, logout, no JS errors')
    finally:
        for c in contexts: c.close()

if __name__=='__main__':
    with ExitStack() as st:
        tmp=Path(st.enter_context(tempfile.TemporaryDirectory(prefix='mesht-dm-test-')))
        (tmp/'db').mkdir();mp,ap=port(),port();assert mp!=ap
        base='http://127.0.0.1:'+str(ap)
        env={'HOME':str(tmp),'PATH':os.environ['PATH'],'TMPDIR':str(tmp),
             'NODE_ENV':'test','MONGODB_URI':'mongodb://127.0.0.1:%s/mesht_test_%s'%(mp,secrets.token_hex(8)),
             'SITE_URL':base,'JWT_SECRET':secrets.token_urlsafe(36),'PORT':str(ap),'QA_PASSWORD':secrets.token_urlsafe(22)}
        start(st,'mongo',[os.getenv('MONGOD_BIN','mongod'),'--dbpath',str(tmp/'db'),'--port',str(mp),'--bind_ip','127.0.0.1','--nounixsocket'],tmp,env)
        wait_until(lambda: 'Waiting for connections' in (tmp/'mongo.log').read_text())
        subprocess.run(['node','-e',seed],cwd=root,env=env,check=True)
        start(st,'mesht',['node','--require',str(root/'test/fixtures/isolated-mail.cjs'),str(root/'server.js')],tmp,env)
        opener=build_opener(ProxyHandler({}));wait_until(lambda:opener.open(base+'/healthz',timeout=.5).status==200)
        with sync_playwright() as pp:
            browser=pp.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),
                args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
            try: check_browser(browser,base,env['QA_PASSWORD'])
            finally: browser.close()
