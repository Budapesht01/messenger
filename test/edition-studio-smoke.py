"""Loopback-only UI pass: real entry points for the personal registry and workshops."""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from room_fixture import isolated

def check(base,password,_):
    capture=os.getenv('MESHT_EDITION_CAPTURE')
    if capture:Path(capture).mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN','/tmp/chromium'),
                                   args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking'])
        for width,theme in [(320,'manuscript'),(390,'paper'),(1280,'archive')]:
            context=browser.new_context(viewport={'width':width,'height':800},is_mobile=width<600,has_touch=width<600,
                                        reduced_motion='reduce',service_workers='block')
            context.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
            context.add_init_script(f"localStorage.setItem('onboardingDone','1'); localStorage.setItem('theme','{theme}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(10000);page.goto(base)
            def capture_view(view):
                if capture:
                    page.evaluate("()=>document.fonts.ready")
                    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                    page.screenshot(path=str(Path(capture)/f'{view}-{theme}-{width}.png'),animations='disabled')
            def fit(sel):
                info=page.locator(sel).evaluate("""e=>{const r=e.getBoundingClientRect();return [r.left>=-.5,r.right<=innerWidth+.5,e.scrollWidth<=e.clientWidth+1]}""")
                assert all(info),(width,sel,info)
            page.locator('#loginEmail').fill('qaamber@example.invalid');page.locator('#loginPassword').fill(password)
            page.locator('#loginForm').get_by_text('Войти',exact=True).click();page.wait_for_function('socket?.connected === true')
            page.get_by_role('button',name='Настройки',exact=True).filter(visible=True).first.click()
            expect(page.locator('#settingsPanel')).to_have_class(re.compile(r'\bopen\b'))
            expect(page.locator('#settingsAccountTitle')).to_be_visible()
            expect(page.locator('#settingsIndex [data-settings-target]')).to_have_count(5)
            fit('#settingsPanel .settings-overlay-inner');fit('#settingsIndex');capture_view('settings')
            for pos in ('settingsAppearance','settingsNotifications','settingsChat','settingsStorage','settingsAccount'):
                target=page.locator(f'#settingsIndex [data-settings-target="{pos}"]');target.click()
                expect(page.locator('#'+pos+' h2')).to_be_focused()
                fit('#'+pos);page.locator('#settingsToIndex').click()
                assert page.evaluate("document.querySelector('#settingsIndex').contains(document.activeElement)")
            page.get_by_role('button',name='Закрыть настройки').click()
            page.locator('#burgerBtn').click();page.locator('#burgerDropdown .burger-profile').click()
            expect(page.locator('#opUsername')).to_have_text('@qaamber');fit('#ownProfileCard');capture_view('profile')
            page.locator('#opAvatar').click();page.locator('#portraitStudio [data-choice="2"]').click()
            page.locator('[data-portrait-tab="2"]').click();page.locator('[data-frame-shelf="sculpted"]').click()
            page.locator('#portraitStudio [data-choice="10"]').click()
            fit('#portraitStudio');capture_view('portrait');page.locator('#portraitCancel').click()
            page.get_by_role('button',name='Баннер',exact=True).click()
            page.locator('#bpTemplateGallery summary').click();expect(page.locator('#bpTemplateApply')).to_be_enabled()
            fit('#bpWrap');fit('.bp-body');fit('#bpTemplateGallery');capture_view('banner')
            page.locator('button[aria-label="Закрыть редактор баннера"]').click()
            page.locator('#ownProfileCard button[aria-label="Закрыть профиль"]').click()
            assert not errors,errors;context.close()
            print(f'PASS user-visible controls: {width}px {theme}; index, focus, profiles, portrait and banner workshop',flush=True)
        browser.close()
if __name__=='__main__':isolated(check)
