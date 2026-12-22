"""Loopback-only acceptance of the editorial desk and reader experience on real Chromium.
MONGOD_BIN=... BROWSER_BIN=... MESHT_PRESS_CAPTURE=... python test/channel-editorial-smoke.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from room_fixture import isolated

def run(base,password,_,width,theme):
    capture=os.getenv('MESHT_PRESS_CAPTURE')
    if capture:Path(capture).mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN','/tmp/chromium'),args=['--disable-dev-shm-usage','--disable-background-networking'])
        if width:
            errors=[]
            def member(user):
                ctx=browser.new_context(viewport={'width':width,'height':800},is_mobile=width<600,has_touch=width<600,reduced_motion='reduce',service_workers='block')
                ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                ctx.add_init_script(f"localStorage.setItem('onboardingDone','1'); localStorage.setItem('theme','{theme}')")
                p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(base);p.set_default_timeout(6500)
                p.locator('#loginEmail').fill(user+'@example.invalid');p.locator('#loginPassword').fill(password);p.locator('#loginForm button[type=submit]').click()
                p.wait_for_function('socket?.connected === true');return ctx,p
            def shot(p,name):
                if capture:p.screenshot(path=str(Path(capture)/f'{width}-{name}.png'),animations='disabled')
            def fits(p,sel):
                e=p.locator(sel)
                assert e.evaluate('e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.width>0&&e.scrollWidth<=e.clientWidth+1}'), (width,sel)
            co,owner=member('qaamber');cr,reader=member('qablue')
            chname='Полевые записи '+str(width)
            owner.locator('[data-tab=channels]').click();owner.locator('.channel-create-btn').click();d=owner.locator('#createChannelModal')
            expect(d).to_be_visible();d.locator('button[type=submit]').click();expect(owner.locator('#channelNameInput')).to_be_focused()
            owner.locator('#channelNameInput').fill(chname);owner.locator('#channelDescInput').fill('Личный журнал о жизни и находках.')
            owner.locator('#channelSectionsInput').fill('Снимки, Снимки');d.locator('button[type=submit]').click()
            expect(owner.locator('#channelSectionsInput')).to_be_focused()
            owner.locator('#channelSectionsInput').fill('Снимки, Архив')
            owner.locator('#pickChannelAvatarBtn').click();studio=owner.locator('#portraitStudio')
            expect(studio).to_be_visible();studio.locator('[data-choice="2"]').click();studio.locator('#portraitSave').click()
            expect(d).to_be_visible();mark=owner.locator('#channelAvatarInput').input_value();assert '/channel/' in mark
            d.locator('.press-finishing summary').first.click();owner.locator('#channelPlateInput').select_option('B03')
            d.locator('.press-finishing summary').first.click();owner.locator('.press-sheet-scroll').first.evaluate('e=>e.scrollTop=0')
            fits(owner,'#createChannelModal');expect(owner.locator('#channelFormStatus')).to_be_empty();shot(owner,'create')
            d.locator('button[type=submit]').click();expect(owner.locator('#channelViewName')).to_have_text(chname)
            owner.locator('#postTextInput').fill('Номер без рубрики');owner.locator('#postSendBtn').click()
            expect(owner.locator('.channel-post')).to_have_count(1)
            owner.locator('#channelSectionSelect').select_option('Снимки');owner.locator('#postTextInput').fill('Из походного блокнота');owner.locator('#postSendBtn').click()
            expect(owner.locator('.channel-post')).to_have_count(2)
            n=owner.locator('#channelSectionNav');n.get_by_text('Снимки').click();expect(owner.locator('.channel-post')).to_have_count(1)
            expect(owner.locator('.press-post-section')).to_have_text('Снимки')
            n.get_by_text('Архив').click();expect(owner.locator('.channel-post')).to_have_count(0);expect(owner.locator('.mesht-no-history')).to_contain_text('этой рубрике')
            n.get_by_text('Все выпуски').click();expect(owner.locator('.channel-post')).to_have_count(2);shot(owner,'desk')
            owner.locator('#channelMenuWrap>button').click();owner.get_by_role('button',name='Настроить издание').click()
            expect(owner.locator('#cmDescInput')).to_have_value('Личный журнал о жизни и находках.');expect(owner.locator('#cmPlateInput')).to_have_value('B03')
            owner.locator('#cmSectionsInput').fill('Архив, Афиша');owner.locator('#channelManageModal button[type=submit]').click();expect(owner.locator('#channelManageModal')).not_to_be_visible()
            expect(n.get_by_text('Афиша')).to_be_visible();expect(owner.locator('.press-post-section')).to_have_text('Снимки')
            reader.locator('[data-tab=search]').click();reader.locator('#searchUserInput').fill(chname)
            reader.locator('#searchResults .search-result-item').filter(has_text=chname).click();expect(reader.locator('#channelViewName')).to_have_text(chname)
            expect(reader.locator('#postEditor')).not_to_be_visible();expect(reader.locator('#channelMenuWrap')).not_to_be_visible()
            expect(reader.locator('#channelPostsList .channel-post')).to_have_count(2);reader.locator('#channelSubBtn').click();expect(reader.locator('#channelSubBtn')).to_have_text('Отписаться')
            reader.locator('.press-header-title').click();expect(reader.locator('#channelProfileDesc')).to_have_text('Личный журнал о жизни и находках.')
            expect(reader.locator('#cpManageBtn')).not_to_be_visible()
            assert reader.locator('#channelProfileInner .cp-banner').evaluate('e=>getComputedStyle(e).backgroundImage').find('bureau-')>=0
            reader.locator('#channelProfileInner button[aria-label]').first.click();expect(reader.locator('#channelProfilePanel')).not_to_be_visible();shot(reader,'reader')
            for sel in ['#channelView','#channelPostsList','.channel-post:first-of-type .post-bubble']:
                fits(reader,sel)
            reader.locator('.post-comment-bar').last.click();reader.locator('#commentInput').fill('Сегодня прочитал')
            if width==320:
                def offline(route):
                    if route.request.method=='POST':route.fulfill(status=503,content_type='application/json',body='{}')
                    else:route.continue_()
                reader.route('**/api/posts/*/comments',offline)
                reader.locator('#commentsPanel button[onclick="submitComment()"]').click()
                expect(reader.locator('#pressCommentStatus')).to_contain_text('Текст остался');expect(reader.locator('#commentInput')).to_have_value('Сегодня прочитал')
                reader.unroute('**/api/posts/*/comments',offline)
            reader.locator('#commentsPanel button[onclick="submitComment()"]').click()
            expect(reader.locator('#commentsList')).to_contain_text('Сегодня прочитал')
            reader.locator('#commentsPanel button[onclick="closeComments()"]').click()
            owner.locator('.press-post-more').last.click();owner.locator('#msgContextMenu').get_by_text('Удалить').click();owner.locator('#meshtDialogCancel').click()
            expect(owner.locator('.channel-post')).to_have_count(2)
            owner.locator('.press-post-more').last.click();owner.locator('#msgContextMenu').get_by_text('Удалить').click();owner.locator('#meshtDialogAccept').click()
            expect(owner.locator('.channel-post')).to_have_count(1)
            if width==390:
                owner.locator('.press-post-more').click();owner.locator('#msgContextMenu').get_by_text('Удалить').click();owner.locator('#meshtDialogAccept').click()
                expect(owner.locator('.mesht-no-history')).to_contain_text('пока нет публикаций')
            assert not errors,errors;co.close();cr.close()
            print(f'PASS {width}px {theme}: channels create, live preview, emblem, plate, role, owner publish/manage, read filtered/unfiltered, back-catalog, comments, deletion.',flush=True)
        browser.close()
if __name__=='__main__':
    for w,t in [(320,'manuscript'),(390,'paper'),(430,'binding'),(1280,'archive')]:
        isolated(lambda b,p,x:run(b,p,x,w,t))
