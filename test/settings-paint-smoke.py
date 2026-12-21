"""Loopback integration: Settings color and themes under Android WebView geometry.
MONGOD_BIN=/path/to/mongod BROWSER_BIN=/path/to/chromium python -B test/settings-paint-smoke.py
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
    for width in (320,390,430,1280):
        with b.new_context(viewport={'width':width,'height':844 if width<600 else 820},
            is_mobile=width<600,has_touch=width<600,service_workers='block',device_scale_factor=2 if width<600 else 1,
            user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A.240105.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/134.0.0.0 Mobile Safari/537.36' if width<600 else None) as c:
            c.route('**/*',lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())
            c.add_init_script("localStorage.setItem('onboardingDone','1')")
            p=c.new_page(); p.on('pageerror',lambda e: errors.append(str(e)))
            p.set_default_timeout(10000);p.goto(base)
            p.locator('#loginEmail').fill('qafoil@example.invalid')
            p.locator('#loginPassword').fill(pw)
            p.locator('#loginForm').get_by_text('Войти',exact=True).click()
            p.wait_for_function('socket?.connected === true')
            quick=p.get_by_role('button',name='Настройки',exact=True).filter(visible=True).first
            quick.click()
            panel=p.locator('#settingsPanel')
            expect(panel).to_be_visible()
            grid=panel.locator('#themeGrid')
            grid.locator('button[data-theme=binding]').click()
            expect(grid.locator('button[data-theme=binding]')).to_have_attribute('aria-pressed','true')
            def server_color():
                return p.evaluate("""async()=>(await (await fetch('/api/me',{headers:{authorization:'Bearer '+localStorage.token}})).json()).color""")
            save=panel.locator('#saveProfileBtn')
            hex_input=panel.locator('#nickColorHex')
            if width<600:
                expect(hex_input).to_be_visible()
                expect(panel.locator('#colorInput')).to_be_hidden()
                assert p.evaluate("""()=>{const q=s=>getComputedStyle(document.querySelector(s));
                    return q('#settingsPanel .settings-overlay-inner').transform==='none' &&
                           q('#settingsPanel .settings-overlay-inner').overflowY==='auto' &&
                           q('#settingsPanel .settings-overlay-content').overflowY==='visible' &&
                           q('#themeGrid .theme-preview-sidebar').backgroundImage==='none' &&
                           q('#chat').visibility==='hidden'}""")
                hex_input.fill('z0')
                expect(hex_input).to_have_attribute('aria-invalid','true')
                old_color=server_color(); save.click()
                assert server_color()==old_color, 'invalid color was saved'
                hex_input.fill('#123abc');save.click()
                expect(p.get_by_text('Цвет ника сохранён',exact=True)).to_be_visible()
                assert server_color()=='#123abc'
                panel.get_by_text('Свой оттенок',exact=True).click()
                panel.locator('#nickRed').fill('55')
                expect(hex_input).to_have_value('#373abc')
                panel.get_by_text('Свой оттенок',exact=True).click()
                hex_input.focus()
                p.set_viewport_size({'width':width,'height':420})
                p.wait_for_timeout(300)
                assert hex_input.evaluate("""e=>{const r=e.getBoundingClientRect();return e===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)}""")
                p.set_viewport_size({'width':width,'height':844})
            else:
                expect(hex_input).to_be_hidden()
                expect(panel.locator('#colorInput')).to_be_visible()
            panel.get_by_role('button',name='Цвет #6ab0f3',exact=True).click()
            expect(panel.get_by_role('button',name='Цвет #6ab0f3',exact=True)).to_have_attribute('aria-pressed','true')
            save.click();expect(p.get_by_text('Цвет ника сохранён',exact=True)).to_be_visible()
            assert server_color()=='#6ab0f3'
            grid.locator('summary').click()
            expect(grid.get_by_role('button')).to_have_count(11)
            for theme in ('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose','binding'):
                card=grid.locator(f'button[data-theme={theme}]')
                card.click()
                expect(card).to_have_attribute('aria-pressed','true')
                assert p.evaluate('document.documentElement.dataset.theme')==theme
                assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if os.getenv('QA_CAPTURE') and width<600:
                grid.evaluate("e=>e.scrollIntoView({block:'center'})")
                p.screenshot(path=str(Path(os.environ['QA_CAPTURE'])/f'binding-{width}.png'))
            panel.get_by_role('button',name='Закрыть настройки').click()
            expect(panel).to_be_hidden()
            p.reload();p.wait_for_function('socket?.connected')
            quick.click()
            expect(panel.get_by_role('button',name='Цвет #6ab0f3',exact=True)).to_have_attribute('aria-pressed','true')
            expect(grid.locator('button[data-theme=binding]')).to_have_attribute('aria-pressed','true')
            print(f'PASS {width}px: Binding, visible color chooser, eleven accessible themes, save and reload',flush=True)
    assert not errors, errors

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
         args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
    st.callback(b.close)
    browser_check(b,base,env['QA_PASSWORD'])
