"""Loopback integration: real profile, Android emulated pointers, banner persistence.
MONGOD_BIN=/path/to/mongod BROWSER_BIN=/path/to/chromium python -B test/mobile-banner-smoke.py
"""
from contextlib import ExitStack
from pathlib import Path
import importlib.util
import os, secrets, shutil, tempfile
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright, expect
root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('notice', root/'test/dm-notice-smoke.py')
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)

def browser_check(b, base, pw):
    errors=[]
    with b.new_context(viewport={'width':320,'height':640},is_mobile=True,has_touch=True,
                       reduced_motion='reduce',service_workers='block') as c:
        c.route('**/*',lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        c.add_init_script("localStorage.setItem('onboardingDone','1')")
        p=c.new_page(); p.on('pageerror',lambda e: errors.append(str(e)))
        p.set_default_timeout(10000);p.goto(base)
        p.locator('#loginEmail').fill('qafoil@example.invalid')
        p.locator('#loginPassword').fill(pw)
        p.locator('#loginForm').get_by_text('Войти',exact=True).click()
        p.wait_for_function('socket?.connected === true')
        def own():
            p.locator('#burgerBtn').tap()
            p.locator('#burgerDropdown .burger-profile').tap()
            expect(p.locator('#opUsername')).to_have_text('@qafoil')
        def open_desk():
            p.get_by_role('button',name='Баннер',exact=True).tap()
            expect(p.locator('#bpSaveBtn')).to_be_enabled()
        def account():
            return p.evaluate("""async()=>await (await fetch('/api/me',{headers:{authorization:'Bearer '+localStorage.token}})).json()""")
        own()
        p.get_by_role('button',name='Редактировать имя').tap()
        p.locator('#opNameInput').fill('Тестовый читатель')
        p.locator('#opNameEdit').get_by_text('Сохранить',exact=True).tap()
        expect(p.locator('#opDisplayName')).to_have_text('Тестовый читатель')
        assert account()['displayName']=='Тестовый читатель'
        p.get_by_role('button',name='Редактировать описание').tap()
        p.locator('#opBioInput').fill('До сохранения')
        p.locator('#opBioEdit').get_by_text('Отмена',exact=True).tap()
        assert account()['bio']==''
        open_desk()
        themes=('paper','manuscript','archive','cyanotype','binding')
        skins={}
        for theme in themes:
            p.evaluate('(theme)=>MeshtThemes.select(theme)',theme)
            skins[theme]=p.evaluate("""()=>['#opBanner','#bpCanvasWrap','#bpSaveBtn'].map(s=>{
                const style=getComputedStyle(document.querySelector(s));
                return [style.backgroundImage,style.backgroundColor]
            })""")
        assert len({str(skin) for skin in skins.values()})==5
        p.evaluate("MeshtThemes.select('paper')")
        p.get_by_role('button',name='Линия',exact=True).tap()
        cdp=c.new_cdp_session(p)
        px=p.locator('#bpCanvas')
        def drag():
            p.evaluate("()=>document.querySelector('.bp-body').scrollTop=0")
            p.wait_for_timeout(120)
            points = px.evaluate("""e=>{const r=e.getBoundingClientRect();return [
                {x:r.x+r.width*.15,y:r.y+r.height*.25},{x:r.x+r.width*.85,y:r.y+r.height*.7}
            ]}""")
            assert p.evaluate('(pt)=>document.elementFromPoint(pt.x,pt.y)?.id',points[0])=='bpCanvas', p.evaluate('(pt)=>[pt,document.elementsFromPoint(pt.x,pt.y).map(e=>[e.id,e.className]),document.querySelector(".bp-body").scrollTop]',points[0])
            for kind,coords in (('touchStart',[points[0]]),('touchMove',[points[1]]),('touchEnd',[])):
                cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':coords})
                p.wait_for_timeout(45)
        blank=px.evaluate('e=>e.toDataURL()')
        drag()
        drawing=px.evaluate('e=>e.toDataURL()')
        assert drawing!=blank, 'emulated finger did not draw'
        p.get_by_role('button',name='Отменить штрих').tap()
        assert px.evaluate('e=>e.toDataURL()')==blank
        drag()
        drawing=px.evaluate('e=>e.toDataURL()')
        assert drawing!=blank
        failure=base+'/api/me/update'
        p.route(failure,lambda r:r.fulfill(status=503,content_type='application/json',body='{}'))
        p.locator('#bpSaveBtn').tap()
        expect(p.locator('#bpStatus')).to_contain_text('Не удалось сохранить')
        assert account()['bannerImage']=='' and px.evaluate('e=>e.toDataURL()')==drawing
        p.unroute(failure)
        p.locator('#bpSaveBtn').tap()
        expect(p.locator('#bannerPaintModal')).to_be_hidden()
        assert account()['bannerImage']==drawing
        expect(p.get_by_role('button',name='Баннер',exact=True)).to_be_focused()
        p.reload();p.wait_for_function('socket?.connected')
        own();open_desk()
        assert px.evaluate('e=>e.toDataURL()')==drawing
        p.evaluate("MeshtThemes.select('archive')")
        assert px.evaluate('e=>e.toDataURL()')==drawing and account()['bannerImage']==drawing
        p.get_by_role('button',name='На чистый лист').tap()
        p.get_by_role('button',name='Отмена',exact=True).tap()
        assert account()['bannerImage']==drawing
        open_desk()
        p.get_by_role('button',name='На чистый лист').tap()
        p.locator('#bpSaveBtn').tap()
        expect(p.locator('#bannerPaintModal')).to_be_hidden()
        assert account()['bannerImage']==''
        p.keyboard.press('Escape')
        expect(p.locator('#ownProfileModal')).to_be_hidden()
        expect(p.locator('#burgerBtn')).to_be_focused()
        assert not errors, errors
    print('PASS: real login/profile entry, name + cancelled bio, five cover themes, touch shape, undo, failed save retains draft, save/reload/theme/cancel/reset, close and focus restore')

with ExitStack() as st:
    tmp=Path(st.enter_context(tempfile.TemporaryDirectory(prefix='mesht-mobile-qa-')))
    (tmp/'db').mkdir();mp,ap=h.port(),h.port();assert mp!=ap
    base=f'http://127.0.0.1:{ap}'
    env={'PATH':os.environ['PATH'],'HOME':str(tmp),'TMPDIR':str(tmp),'NODE_ENV':'test',
         'MONGODB_URI':f'mongodb://127.0.0.1:{mp}/mesht_test_{secrets.token_hex(8)}',
         'SITE_URL':base,'JWT_SECRET':secrets.token_urlsafe(34),'PORT':str(ap),'QA_PASSWORD':secrets.token_urlsafe(18)}
    h.start(st,'mongo',[str(Path(os.getenv('MONGOD_BIN') or shutil.which('mongod')).resolve()),
           '--port',str(mp),'--dbpath',str(tmp/'db'),'--bind_ip','127.0.0.1','--nounixsocket'],tmp,env)
    h.wait_until(lambda:'Waiting for connections' in (tmp/'mongo.log').read_text())
    h.subprocess.run(['node','-e',h.seed],cwd=root,env=env,check=True)
    h.start(st,'mesht',['node','--require',str(root/'test/fixtures/isolated-mail.cjs'),str(root/'server.js')],tmp,env)
    op=build_opener(ProxyHandler({}));h.wait_until(lambda:op.open(base+'/healthz',timeout=.5).status==200)
    pw=st.enter_context(sync_playwright())
    b=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),
         chromium_sandbox=True,args=['--disable-dev-shm-usage','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
    st.callback(b.close)
    browser_check(b,base,env['QA_PASSWORD'])
