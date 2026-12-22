"""Both production creation forms, including the native channel sheet; isolated DB only."""
import base64, os
from playwright.sync_api import sync_playwright,expect
from room_fixture import A,isolated

def run(base,password,photos,width):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN'),chromium_sandbox=True,
                                   args=['--disable-background-networking'])
        errors=[]
        context=browser.new_context(viewport={'width':width,'height':750},has_touch=True,
                                    reduced_motion='reduce',service_workers='block')
        context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        context.add_init_script("localStorage.setItem('onboardingDone','1')")
        page=context.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_default_timeout(6500)
        page.goto(base)
        page.locator('#loginEmail').fill(A+'@example.invalid')
        page.locator('#loginPassword').fill(password)
        page.locator('#loginForm').get_by_text('Войти',exact=True).click()
        page.wait_for_function('socket?.connected === true')
        for kind in ['group','channel']:
            if kind=='group': tab,form,pick,preview,field,save='groups','createGroupModal','pickGroupAvatarBtn','groupAvatarPreview','newGroupName','#mgSubmit'
            else: tab,form,pick,preview,field,save='channels','createChannelModal','pickChannelAvatarBtn','channelAvatarPreview','channelNameInput','#createChannelModal button[type=submit]'
            page.locator('button[data-tab="'+tab+'"]').click()
            page.locator('button[onclick="openCreate'+kind.title()+'Modal()"]').click()
            sheet=page.locator('#'+form)
            expect(sheet).to_be_visible()
            name=f'Оттиск {kind} {width}'
            page.locator('#'+field).fill(name)
            page.locator('#'+pick).click()
            studio=page.locator('#portraitStudio')
            expect(studio).to_be_visible()
            assert studio.evaluate('e=>e.matches(":modal")')
            for i,n in enumerate([8,2,6]):
                studio.locator(f'[data-portrait-tab="{i}"]').click()
                studio.locator(f'[data-choice="{n}"]').press('Enter')
            desired=f'/api/marks/v1/{kind}/8-2-6.svg'
            expect(studio.locator('#portraitPreview')).to_have_attribute('src',desired)
            page.locator('#portraitFile').set_input_files({'name':'test.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(photos[0])})
            expect(page.locator('#avatarCropperOverlay')).to_be_visible()
            page.locator('#cropCancel').click()
            expect(studio.locator('#portraitPreview')).to_have_attribute('src',desired)
            expect(studio.locator('#portraitUpload')).to_be_focused()
            studio.locator('#portraitSave').tap()
            expect(studio).to_have_count(0)
            expect(page.locator('#'+pick)).to_be_focused()
            expect(page.locator('#'+preview+' img')).to_have_attribute('src',desired)
            expect(page.locator('#'+field)).to_have_value(name)
            assert sheet.evaluate('e=>e.scrollWidth<=e.clientWidth')
            with page.expect_response(lambda r:r.url==base+'/api/'+tab and r.request.method=='POST') as pending:
                page.locator(save).click()
            response=pending.value
            assert response.ok,(name,response.status,response.text())
            page.reload()
            page.wait_for_function('socket?.connected === true')
            page.locator('button[data-tab="'+tab+'"]').click()
            art=page.locator('img[src="'+desired+'"]').first
            expect(art).to_be_visible()
            art.evaluate('e=>e.decode()')
            listed=page.request.get(base+'/api/'+tab,headers={'Authorization':'Bearer '+page.evaluate('localStorage.token')});assert listed.ok,listed.status
            data=listed.json()
            assert any(x['name']==name and x['avatar']==desired for x in data)
        context.close()
        browser.close()
        assert not errors,errors
        print(f'PASS {width}: native overlay, original draft after cancelled crop, touch/keyboard/focus, real form post, reload, list and persisted group + channel emblems')

if __name__=='__main__':
    for width in (320,390,1280):
        isolated(lambda base,password,photos:run(base,password,photos,width))
