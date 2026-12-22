"""Loopback-only Mesht 1.7 profile test. MONGOD_BIN=... BROWSER_BIN=... python test/community-marks-smoke.py"""
from pathlib import Path
import base64, os
from playwright.sync_api import sync_playwright, expect
from room_fixture import A, B, isolated

themes = ['paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose']
output = os.getenv('MESHT_MARK_PROOFS')


def run(base, password, photos):
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN'), chromium_sandbox=True,
                                     args=['--disable-background-networking'])
        def login(name):
            context = browser.new_context(viewport={'width':390,'height':844}, service_workers='block',
                                          reduced_motion='reduce', has_touch=True)
            context.route('**/*', lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            context.add_init_script("localStorage.setItem('onboardingDone','1')")
            page = context.new_page()
            page.set_default_timeout(6500)
            page.on('pageerror', lambda e:errors.append(str(e)))
            page.goto(base)
            page.locator('#loginEmail').fill(name+'@example.invalid')
            page.locator('#loginPassword').fill(password)
            page.locator('#loginForm').get_by_text('Войти',exact=True).click()
            page.wait_for_function('socket?.connected === true')
            return page

        def settings(page):
            page.locator('#burgerBtn').click()
            page.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').click()
            page.locator('#settingsAvatar').tap()
            expect(page.locator('#portraitStudio')).to_be_visible()

        a = login(A)
        b = login(B)
        settings(a)
        a.locator('[data-portrait-series=marks]').tap()
        for tab,idx in enumerate([5,2,6]):
            a.locator(f'[data-portrait-tab="{tab}"]').tap()
            a.locator(f'[data-choice="{idx}"]').press('Enter')
            expect(a.locator(f'[data-choice="{idx}"]')).to_be_focused()
        desired = '/api/marks/v1/user/5-2-6.svg'
        expect(a.locator('#portraitPreview')).to_have_attribute('src',desired)
        expect(a.locator('#portraitName')).to_have_text('Наутилус')
        a.locator('[data-portrait-tab="0"]').tap()
        a.wait_for_function("[...document.querySelectorAll('#portraitStudio img')].every(e=>e.complete && e.naturalWidth>0)")
        for width,height,proof in [(320,570,'paper'),(390,844,'cyanotype'),(430,800,'forest'),(1280,840,'manuscript')]:
            a.set_viewport_size({'width':width,'height':height})
            for theme in themes:
                metrics=a.locator('#portraitStudio').evaluate("""(d,t)=>{
                 document.documentElement.dataset.theme=t;
                 const r=d.getBoundingClientRect();
                 return [r.left>=0 && r.right<=innerWidth, r.top>=0 && r.bottom<=innerHeight,
                    d.scrollWidth<=d.clientWidth, d.querySelector('.pt-scroll').scrollWidth<=d.querySelector('.pt-scroll').clientWidth,
                    [...d.querySelectorAll('button')].filter(el=>el.offsetWidth).every(el=>el.offsetHeight>=44),
                    parseFloat(getComputedStyle(d.querySelector('.pt-choice img')).transitionDuration)<=.001];
                }""", theme)
                assert all(metrics), (width,theme,metrics)
                if output and theme==proof:
                    a.screenshot(path=str(Path(output)/f'mark-{width}-{theme}.png'))
        print('PASS 4 widths × 11 themes, keyboard, touch, reduced motion and responsive controls',flush=True)
        a.keyboard.press('Escape')
        expect(a.locator('#settingsAvatar')).to_be_focused()
        a.locator('#settingsAvatar').click()
        a.locator('[data-portrait-series=marks]').click()
        for tab,idx in enumerate([5,2,6]):
            a.locator(f'[data-portrait-tab="{tab}"]').click()
            a.locator(f'[data-choice="{idx}"]').click()
        a.route('**/api/me/update',lambda r:r.fulfill(status=503,json={'error':'Fixture unavailable'}),times=1)
        a.locator('#portraitSave').click()
        expect(a.locator('#portraitStudio .pt-info')).to_contain_text('Не удалось сохранить')
        expect(a.locator('#portraitPreview')).to_have_attribute('src',desired)
        a.locator('#portraitSave').click()
        expect(a.locator('#portraitStudio')).to_have_count(0)
        expect(a.locator('#settingsAvatar img')).to_have_attribute('src',desired)
        a.reload()
        a.wait_for_function('socket?.connected === true')
        settings(a)
        expect(a.locator('#portraitName')).to_have_text('Наутилус')
        expect(a.locator('#portraitSave')).to_be_disabled()
        b.reload()
        b.wait_for_function('socket?.connected === true')
        peer=b.locator(f'[data-chat-key="dm_{A}"] img')
        expect(peer).to_have_attribute('src',desired)
        peer.evaluate('el=>el.decode()')
        auth={'Authorization':'Bearer '+a.evaluate('localStorage.token')}
        for kind in ['user','group','channel']:
            r=a.request.get(base+desired.replace('/user/',f'/{kind}/'))
            assert r.status==200 and r.headers['content-type'].startswith('image/svg+xml')
            assert 'immutable' in r.headers['cache-control'] and 'sandbox' in r.headers['content-security-policy']
        for bad in [desired+'?token=bad', desired.replace('/v1/', '/v3/'), desired.replace('-2-', '-10-')]:
            assert a.request.get(base+bad).status==404
        for bad in [desired+'?token=bad', desired.replace('/user/', '/channel/'), 'https://example.invalid/icon.png', 'javascript:void(0)', {}]:
            assert a.request.post(base+'/api/me/update',headers=auth,data={'avatar':bad}).status==400
        assert a.request.get(base+'/api/me',headers=auth).json()['avatar']==desired
        a.locator('[data-portrait-series=emoji]').click()
        a.locator('[data-choice="2"]').click()
        a.locator('#portraitSave').click()
        expect(a.locator('#settingsAvatar')).to_have_text('🎨')
        # Read-only backward compatibility: an actual upload from the isolated
        # media store resolves under its old URL, without passing the write allowlist.
        photo=base64.b64decode(photos[0])
        uploaded=a.request.post(base+'/api/upload',headers=auth,multipart={'image':{'name':'existing.jpg','mimeType':'image/jpeg','buffer':photo}})
        assert uploaded.ok,uploaded.status
        old=uploaded.json()['imageUrl']
        good=a.evaluate("""async old=>{
          const el=document.createElement('span');MeshtEmblems.paint(el,old,'user');
          const im=el.querySelector('img');await im.decode();return [im.getAttribute('src'),im.naturalWidth]
        }""",old)
        assert good[0]==old and good[1]>0
        assert a.request.post(base+'/api/me/update',headers=auth,data={'avatar':old}).status==400
        # While cropping, the picker is suspended. A revoked/account-ended
        # session must not leave the draft behind for the next local login.
        a.locator('#settingsAvatar').click()
        a.locator('#portraitFile').set_input_files({'name':'picture.jpg','mimeType':'image/jpeg','buffer':photo})
        expect(a.locator('#avatarCropperOverlay')).to_be_visible()
        a.evaluate('logout()')
        expect(a.locator('#portraitStudio')).to_have_count(0)
        expect(a.locator('#avatarCropperOverlay')).to_have_count(0)
        assert not errors,errors
        print('PASS save retry, reload, peer avatar, emoji, HTTP response policy, canonical paths and kind validation')
        browser.close()


if __name__=='__main__':
    isolated(run)
