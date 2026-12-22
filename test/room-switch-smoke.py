"""Loopback-only verification of the off/on release switch; no external mail or account."""
from contextlib import ExitStack
from pathlib import Path
import json, os, secrets, shutil, subprocess, tempfile
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

from playwright.sync_api import sync_playwright, expect
from room_fixture import A, B, C, FIXTURE, ROOT, start, port


def run():
    opener = build_opener(ProxyHandler({}))
    with ExitStack() as stack:
        tmp = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix='mesht-room-switch-')))
        (tmp/'db').mkdir()
        mp, ap = port(), port()
        assert mp != ap
        base = f'http://127.0.0.1:{ap}'
        env = dict(PATH=os.environ['PATH'], HOME=str(tmp), TMPDIR=str(tmp), NODE_ENV='test',
                   PORT=str(ap), SITE_URL=base, MONGODB_URI=f'mongodb://127.0.0.1:{mp}/mesht_test_{secrets.token_hex(8)}',
                   JWT_SECRET=secrets.token_urlsafe(34), QA_PASSWORD=secrets.token_urlsafe(18),
                   QA_INBOX=str(tmp), RESEND_FROM='qa@example.invalid', RESEND_API_KEY='local-stub-only')
        start(stack, 'db', [os.environ['MONGOD_BIN'], '--dbpath', str(tmp/'db'), '--port', str(mp),
                            '--bind_ip', '127.0.0.1', '--nounixsocket'], tmp, env,
              lambda:'Waiting for connections' in (tmp/'db.log').read_text())
        subprocess.check_output(['node','-e',FIXTURE], cwd=ROOT, env=env)
        running = ExitStack()
        stack.callback(running.close)
        def app(value):
            running.close()
            start(running, 'server', ['node', '--require', str(ROOT/'test/fixtures/isolated-mail.cjs'),
                  str(ROOT/'server.js')], tmp, {**env, 'MESHT_ROOM_ENABLED':value},
                  lambda:opener.open(base+'/healthz',timeout=.4).status==200)
        def api(path,token=None,body=None,expect_status=200,method=None):
            headers={'Content-Type':'application/json'}
            if token: headers['Authorization']='Bearer '+token
            req=Request(base+path,data=None if body is None else json.dumps(body).encode(),headers=headers,method=method)
            try: response=opener.open(req,timeout=4)
            except HTTPError as exc: response=exc
            with response:
                assert response.status==expect_status,(path,response.status)
                if path.startswith('/api/room'):
                    assert 'no-store' in response.headers['Cache-Control']
                return json.loads(response.read())
        def create(x,y):
            path='/api/room/'
            invite=api(path+y,t[x],{'action':'invite'})
            return api(path+x,t[y],{k:invite[k] for k in ('roomId','version')}|{'action':'accept'})
        def check_rooms():
            cmd="""const db=require('mongoose'); (async()=>{await db.connect(process.env.MONGODB_URI);
            const c=db.connection.collection('rooms'); console.log(JSON.stringify((await c.find({},
            {projection:{roomId:1}}).toArray()).map(x=>x.roomId))); await db.disconnect()})()"""
            return set(json.loads(subprocess.check_output(['node','-e',cmd],cwd=ROOT,env=env)))

        app('true')
        t={n:api('/api/login',body={'email':n+'@example.invalid','password':env['QA_PASSWORD']})['token'] for n in (A,B,C)}
        ab,ac,bc=create(A,B),create(A,C),create(B,C)
        saved=api('/api/room/'+B,t[A],dict(action='add',kind='note',text='stay across switch',x=0,y=0,
                                             roomId=ab['roomId'],version=ab['version']))
        pw=stack.enter_context(sync_playwright())
        browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),
            args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
                  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
        stack.callback(browser.close)
        ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='allow')
        ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        ctx.add_init_script("localStorage.setItem('onboardingDone','1')")
        page=ctx.new_page()
        page.goto(base)
        page.locator('#loginEmail').fill(A+'@example.invalid');page.locator('#loginPassword').fill(env['QA_PASSWORD'])
        page.locator('#loginForm').get_by_text('Войти',exact=True).click()
        page.wait_for_function('socket?.connected===true && !!navigator.serviceWorker.controller')
        page.locator(f'[data-chat-key="dm_{B}"]').tap();page.locator('#roomOpen').tap()
        expect(page.get_by_role('button',name='Все вещи · 1')).to_be_visible()

        app('false')
        # The opened client is not reloaded: after reconnect even its cached UI must clear the room.
        expect(page.locator('#meshtRoom')).not_to_be_visible(timeout=16000)
        expect(page.locator('#roomOpen')).not_to_be_visible()
        page.wait_for_function('socket?.connected===true')
        assert page.evaluate("id=>new Promise(r=>socket.emit('room_presence',{roomId:id,here:true},r))",ab['roomId'])=={'ok':False}
        for path,body in [('/api/room',None),('/api/room/'+B,None),('/api/room/'+B,{'action':'invite'})]:
            assert set(api(path,t[A],body,404))=={'error'}
        assert api('/api/me',t[A])['username']==A
        page.reload();page.wait_for_function('socket?.connected===true')
        page.locator(f'[data-chat-key="dm_{B}"]').tap();expect(page.locator('#roomOpen')).not_to_be_visible()
        api('/api/friend/remove',t[A],{'username':C})
        api('/api/friend-request',t[A],{'to':C})
        api('/api/friend-request/accept',t[C],{'from':A})
        assert check_rooms()=={ab['roomId'],bc['roomId']}
        api('/api/me',t[C],method='DELETE')
        assert check_rooms()=={ab['roomId']}
        mail='qamesht@example.invalid'
        api('/api/register/send-code',body={'email':mail})
        current=api('/api/register/verify',body={'email':mail,'code':(tmp/'code').read_text().strip(),
                         'username':C,'password':env['QA_PASSWORD']})['token']
        api('/api/me',t[C],expect_status=403);assert api('/api/me',current)['username']==C
        print('PASS disabled: ROOM denied, live PWA cleared on reconnect, opt-in refused, no ROOM button on reload, existing messenger auth retained')
        print('PASS disabled: removing a friend/owner purges just the affected rooms; re-friending retains no previously accepted room')

        app('true')
        expect(page.locator('#roomOpen')).to_be_visible(timeout=16000);page.locator('#roomOpen').tap()
        expect(page.get_by_role('button',name='Все вещи · 1')).to_be_visible()
        assert api('/api/room/'+B,t[A])==saved
        api('/api/me',t[C],expect_status=403);api('/api/room/'+B,t[C],expect_status=403)
        api('/api/room/'+A,current,expect_status=403)
        api('/api/room/'+B,t[A],dict(action='revoke',roomId=ab['roomId']))
        assert check_rooms()==set()
        print('PASS re-enabled: retained room unchanged, prior identity cannot access recreated account, deletion/withdrawal persist')

if __name__=='__main__': run()
