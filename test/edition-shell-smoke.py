"""Loopback-only Mesht Editions interface test; never uses real accounts/uploads.
MONGOD_BIN=... BROWSER_BIN=... EDITION_QA_DIR=/tmp/mesht-screens python -B test/edition-shell-smoke.py
"""
import os
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright
from room_fixture import isolated

def run(base,password,photos):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),
            args=['--disable-background-networking','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
        for width,height in [(320,568),(390,844),(1280,800)]:
            mobile=width<769
            c=browser.new_context(viewport={'width':width,'height':height},is_mobile=mobile,has_touch=mobile,reduced_motion='reduce',service_workers='block',locale='ru-RU')
            c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            c.add_init_script("localStorage.setItem('onboardingDone','1')")
            p=c.new_page();p.set_default_timeout(5500);errs=[]
            p.on('pageerror',lambda e:errs.append(str(e)))
            p.goto(base);p.evaluate("document.fonts.ready")
            def shot(slug):
                if os.getenv('EDITION_QA_DIR'):
                    folder=Path(os.environ['EDITION_QA_DIR']);folder.mkdir(parents=True,exist_ok=True)
                    p.screenshot(path=str(folder/f'{slug}-{width}.png'))
            def fit():
                assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),width
            expect(p.get_by_role('heading',name='Mesht.',exact=True)).to_be_visible()
            fit();shot('auth')
            p.locator('#loginForm').get_by_role('button',name='Регистрация').click()
            expect(p.locator('#regEmail')).to_be_visible();p.locator('#regStep1').get_by_role('button',name='Назад').click()
            p.locator('#loginForm a').click();expect(p.locator('#forgotEmail')).to_be_visible();p.locator('#forgotStep1').get_by_role('button',name='Назад').click()
            p.locator('#loginEmail').fill('qaamber@example.invalid');p.locator('#loginPassword').fill(password)
            p.locator('#loginForm').get_by_role('button',name='Войти',exact=True).click()
            p.wait_for_function('socket?.connected === true')
            expect(p.locator('[data-chat-key="dm_qablue"]')).to_be_visible()
            fit();shot('inbox')
            if not mobile:
                expect(p.get_by_role('heading',name='Кому напишем?')).to_be_visible()
                p.get_by_role('button',name='Найти собеседника').click();expect(p.locator('#searchUserInput')).to_be_focused()
                p.locator('.tab-btn[data-tab="friends"]').click()
            p.locator('#sidebarSearch').fill('несуществующий');expect(p.locator('#noMatches')).to_be_visible();p.locator('#sidebarSearch').fill('')
            p.locator('[data-chat-key="dm_qablue"]').click();expect(p.locator('#roomOpen')).to_be_visible()
            p.locator('#messageInput').fill('Черновик без отправки')
            for theme in ['paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose']:
                p.evaluate('(t)=>MeshtThemes.select(t)',theme)
                expect(p.locator('#messageInput')).to_have_value('Черновик без отправки')
                fit()
                for selector in ('#sendBtn','#roomOpen','#messageInput'):
                    b=p.locator(selector).bounding_box()
                    assert b and b['x']>=-1 and b['x']+b['width']<=width+1 and b['y']+b['height']<=height+1,(selector,width,b)
                if theme in ('paper','archive'):shot('dialog-'+theme)
            p.locator('#roomOpen').click();expect(p.locator('#meshtRoom')).to_be_visible();p.locator('#roomClose').click()
            expect(p.locator('#messageInput')).to_have_value('Черновик без отправки')
            p.locator('#messageInput').fill('');p.locator('#burgerBtn' if not mobile else '#backBtn').click()
            if not mobile:p.locator('#burgerBtn').click()
            for tab,target in [('groups','#groups-tab'),('search','#searchUserInput'),('channels','#channelsList'),('requests','#requests-tab'),('friends','#sidebarSearch')]:
                p.locator('.tab-btn[data-tab="'+tab+'"]').click();expect(p.locator(target)).to_be_attached();fit()
            assert not errs,errs;c.close()
            print(f'PASS {width}x{height}: auth/recovery/registration, navigation, search, draft, Room, 11 editions.',flush=True)
        browser.close()
if __name__=='__main__':isolated(run)
