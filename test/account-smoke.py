"""Local UI integration: MONGOD_BIN=... BROWSER_BIN=... python test/account-smoke.py.
Needs Python Playwright, Node dependencies and local MongoDB; never touches remote accounts.
"""
import os, re, secrets, shutil, socket, subprocess, tempfile, time
from pathlib import Path
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        return s.getsockname()[1]
def smoke():
    mongoport,webport=port(),port()
    assert mongoport != webport
    url=f'http://127.0.0.1:{webport}'
    opener=build_opener(ProxyHandler({}))
    email='qamesht@example.invalid'
    codefile=None
    with tempfile.TemporaryDirectory(prefix='mesht-account-test-') as tmp:
        tmp=Path(tmp); codefile=tmp/'code'; db=tmp/'db'; db.mkdir()
        with (tmp/'mongo.log').open('wb') as ml, (tmp/'app.log').open('wb') as al:
            mongod=subprocess.Popen([os.environ.get('MONGOD_BIN','mongod'),'--dbpath',str(db),'--port',str(mongoport),'--bind_ip','127.0.0.1','--nounixsocket'],stdout=ml,stderr=ml)
            app=None
            try:
                for _ in range(120):
                    try:
                        with socket.create_connection(('127.0.0.1',mongoport),.2): break
                    except OSError: time.sleep(.1)
                env={**os.environ,'NODE_ENV':'test','MONGODB_URI':f'mongodb://127.0.0.1:{mongoport}/mesht_test_'+secrets.token_hex(8),'PORT':str(webport),'JWT_SECRET':secrets.token_hex(32),'SITE_URL':url,'RESEND_API_KEY':'local-test-only','RESEND_FROM':'local@example.invalid','QA_INBOX':str(tmp),'TURN_API_TOKEN':'','TURN_KEY_ID':''}
                app=subprocess.Popen(['node','--require',str(ROOT/'test/fixtures/isolated-mail.cjs'),str(ROOT/'server.js')],cwd=tmp,env=env,stdout=al,stderr=al)
                for _ in range(100):
                    try:
                        if opener.open(url+'/healthz',timeout=.5).status==200: break
                    except OSError: time.sleep(.1)
                else: raise RuntimeError('Local health check failed')
                with sync_playwright() as pw:
                    browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
                    try:
                        width=int(os.getenv('QA_WIDTH','390'))
                        ctx=browser.new_context(viewport={'width':width,'height':844},service_workers='block')
                        ctx.route('**/*',lambda route: route.continue_() if route.request.url.startswith(url+'/') else route.abort())
                        page=ctx.new_page();page.set_default_timeout(10000);page.goto(url)
                        p1,p2,p3=('qa'+secrets.token_hex(10) for _ in range(3))
                        def click(text,container=None): (container or page).get_by_role('button',name=text,exact=True).click()
                        def field(id,val): page.locator('#'+id).fill(val)
                        def getcode():
                            value=codefile.read_text().strip();codefile.unlink();assert re.fullmatch(r'\d{6}',value);return value
                        click('Регистрация');field('regEmail',email.upper());click('Получить код',page.locator('#regStep1'))
                        expect(page.locator('#regCode')).to_be_visible();field('regCode',getcode());field('regUsername','MeshtLocalQA');field('regPassword',p1);click('Создать аккаунт')
                        expect(page.locator('#chat')).to_be_visible()
                        if width <= 768: expect(page.locator('#sidebar')).to_have_class(re.compile(r'\bopen\b'))
                        print(f'PASS: registration, verification email through local stub, chat list ({width}px)')
                        click('Пропустить',page.locator('#onboardingOverlay'))
                        # Leave directly after registration: no reload required and no registration screen remains.
                        page.locator('#burgerBtn').click();click('Выйти',page.locator('#burgerDropdown'))
                        expect(page.locator('#loginForm')).to_be_visible();expect(page.locator('#regStep2')).to_be_hidden()
                        field('loginEmail',email);field('loginPassword',p1);click('Войти',page.locator('#loginForm'))
                        expect(page.locator('#chat')).to_be_visible()
                        print('PASS: logout directly after signup and login again without reloading')
                        # Start a second signed-in browser tab. It should leave its account after change.
                        second=ctx.new_page();second.goto(url);expect(second.locator('#chat')).to_be_visible()
                        page.locator('#burgerBtn').click();page.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').click()
                        click('Сменить пароль',page.locator('#settingsPanel'));field('changePwdCurrent',p1);field('changePwdNew',p2);click('Сохранить',page.locator('#changePwdForm'))
                        expect(page.locator('#loginForm')).to_be_visible();expect(second.locator('#loginForm')).to_be_visible()
                        def login(addr,pw): field('loginEmail',addr);field('loginPassword',pw);click('Войти',page.locator('#loginForm'))
                        login(email,p1); expect(page.locator('#authError')).to_have_text('Неверный email или пароль')
                        login(email.upper(),p2);expect(page.locator('#chat')).to_be_visible()
                        print('PASS: current-password change via Settings, other tab logged out, prior password rejected, case-insensitive email login')
                        page.locator('#burgerBtn').click();page.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').click()
                        click('Сменить пароль',page.locator('#settingsPanel'));click('Не помню пароль',page.locator('#changePwdForm'))
                        field('forgotEmail',email.upper());click('Получить код',page.locator('#forgotStep1'));expect(page.locator('#resetCode')).to_be_visible()
                        field('resetCode',getcode());field('resetNewPassword',p3);click('Сохранить пароль',page.locator('#forgotStep2'));expect(page.locator('#loginForm')).to_be_visible()
                        login(email,p2);expect(page.locator('#authError')).to_have_text('Неверный email или пароль')
                        login(email,p3);expect(page.locator('#chat')).to_be_visible()
                        print('PASS: email password recovery and sign-in with new password; no real mail sent')
                        second.get_by_role('link',name='Забыл пароль').click()
                        second.locator('#forgotEmail').fill(email)
                        second.locator('#forgotStep1').get_by_role('button',name='Получить код').click()
                        expect(second.locator('#resetCode')).to_be_visible()
                        p4='qa'+secrets.token_hex(10)
                        second.locator('#resetCode').fill(getcode()); second.locator('#resetNewPassword').fill(p4)
                        second.locator('#forgotStep2').get_by_role('button',name='Сохранить пароль').click()
                        expect(second.locator('#loginForm')).to_be_visible()
                        expect(page.locator('#loginForm')).to_be_visible()
                        login(email,p4);expect(page.locator('#chat')).to_be_visible()
                        print('PASS: signed-out Forgot Password flow and existing session revoked after recovery')
                    finally: browser.close()
            finally:
                for child in (app,mongod):
                    if child and child.poll() is None: child.terminate(); child.wait(timeout=20)
if __name__=='__main__': smoke()
