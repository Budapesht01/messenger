"""Private group folio end-to-end: loopback-only browser and synthetic accounts."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from room_fixture import A, B, C, isolated


def run(base,password,_,width,theme):
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or 'chromium',
            args=['--disable-dev-shm-usage','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
        def login(width,user,theme):
            c=browser.new_context(viewport={'width':width,'height':750},has_touch=width<500,is_mobile=width<500,
                                  reduced_motion='reduce',service_workers='block',locale='ru-RU')
            c.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
            c.add_init_script("localStorage.setItem('onboardingDone','1');localStorage.setItem('theme',"+repr(theme)+");")
            p=c.new_page();p.set_default_timeout(5000);p.goto(base)
            p.locator('#loginEmail').fill(user+'@example.invalid');p.locator('#loginPassword').fill(password)
            p.locator('#loginForm').get_by_text('Войти',exact=True).click()
            p.wait_for_function('socket?.connected === true')
            p.locator('[data-tab=groups]').click();return c,p

        def shot(p,i,width):
            if os.getenv('GROUP_SHOTS'):
                path=Path(os.environ['GROUP_SHOTS']);path.mkdir(exist_ok=True,parents=True)
                p.screenshot(path=str(path/(str(width)+'-'+i+'.png')),animations='disabled')

        def fit(p,sel):
            assert p.locator(sel).evaluate('''el=>{const r=el.getBoundingClientRect();return r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1 && el.scrollWidth<=el.clientWidth+2}'''),sel

        c,p=login(width,A,theme); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        create=p.locator('#groups-tab').get_by_text('Создать группу',exact=True);create.click()
        expect(p.locator('#groupCreateTitle')).to_be_visible();p.locator('#mgSubmit').click()
        expect(p.locator('#newGroupName')).to_be_focused()
        # Width must remain sound even before the first short real title is entered.
        p.locator('#newGroupName').fill('Ж'*80);expect(p.locator('#mgNameCount')).to_have_text('80 / 80');fit(p,'#groupCreateForm .mg-scroll')
        name='Клуб «Плёнка & зерно» '+str(width)
        p.locator('#newGroupName').fill(name);p.locator('#newGroupDesc').fill('Отбираем фильмы к пятничному показу.')
        expect(p.locator('#mgProofName')).to_have_text(name)
        p.locator('#pickGroupAvatarBtn').click();p.locator('#portraitStudio [data-choice="2"]').click();p.locator('#portraitSave').click()
        avsrc=p.locator('#groupAvatarPreview img').get_attribute('src');assert '/group/2-' in avsrc,avsrc
        p.locator('.mg-jacket summary').click();p.locator('#mgCreatePlate').select_option('B03')
        expect(p.locator('#mgCreatePreview')).to_be_visible();p.locator('.mg-jacket summary').click()
        expect(p.locator('#groupMemberCheckboxes input')).to_have_count(2);p.locator('#mgMemberSearch').fill('nobody');expect(p.locator('#mgMembersStatus')).to_contain_text('Совпадений нет')
        p.locator('#mgMemberSearch').fill(B);p.locator('#groupMemberCheckboxes input[value="'+B+'"]').check()
        expect(p.locator('#mgSelectedCount')).to_have_text('1');expect(p.locator('#mgProofMeta')).to_contain_text('2 участника')
        p.locator('#mgMemberSearch').fill('');p.locator('#groupCreateForm .mg-scroll').evaluate('el=>el.scrollTop=0')
        fit(p,'#groupCreateForm');shot(p,'creation',width)
        p.locator('#mgSubmit').click();expect(p.locator('#inviteCodeGroupName')).to_have_text(name)
        code=p.locator('#inviteCodeDisplay').inner_text();assert len(code)>3
        p.locator('#inviteCodeModal').get_by_role('button',name='Готово').click()
        p.locator('.chat-title-wrap').click();expect(p.locator('#groupInfoName')).to_have_text(name)
        fit(p,'#groupInfoModal .group-profile-card');expect(p.locator('#groupInfoAvatar img')).to_have_attribute('src',avsrc)
        expect(p.locator('#groupInfoModal .bureau-plate')).to_be_visible()
        p.locator('#gpManageBtn').click();expect(p.locator('#mgSettingsTitle')).to_be_visible()
        p.locator('#gsNameInput').fill(name+' — редакция');p.locator('#mgEditPlate').select_option('B20');p.locator('#mgSettingsSave').click()
        expect(p.locator('#groupInfoName')).to_have_text(name+' — редакция');expect(p.locator('#gpMembersCount')).to_have_text('2 участника')
        shot(p,'roster',width)
        p.locator('#gpMoreBtn').click();expect(p.locator('#mgAgendaAdd')).to_be_visible()
        p.locator('#mgAgendaAdd').click();p.locator('#mgAgendaSave').click();expect(p.locator('#mgAgendaStatus')).to_contain_text('Напишите')
        agenda='Выбрать фильм для ноябрьской встречи';p.locator('#mgAgendaCards textarea').fill(agenda)
        p.locator('#mgAgendaCards .mg-state').click();p.locator('#mgAgendaSave').click()
        expect(p.locator('#mgAgendaStatus')).to_have_text('Повестка сохранена.');expect(p.locator('#mgAgendaCounter')).to_have_text('1 из 1 решено')
        gid=p.evaluate('currentGroupId')
        fit(p,'#mgAgenda .mg-sheet');fit(p,'#mgAgenda .mg-head');fit(p,'#mgAgenda .mg-scroll');fit(p,'#mgAgenda .mg-footer')
        fit(p,'#mgAgenda');shot(p,'agenda',width)
        if width==390:
            # Third user goes through the invitation code UI; can read but cannot edit.
            third,reader=login(width,C,theme);reader.locator('#joinCodeInput').fill(code.lower());reader.locator('#joinCodeInput').press('Enter')
            expect(reader.locator('.chat-title')).to_have_text(name+' — редакция')
            reader.locator('.chat-title-wrap').click();expect(reader.locator('#gpManageBtn')).not_to_be_visible()
            reader.locator('#gpMoreBtn').click();expect(reader.locator('#mgAgendaCards')).to_contain_text(agenda)
            expect(reader.locator('#mgAgendaAdd')).not_to_be_visible()
            p.locator('#mgAgendaCards textarea').fill('Передать плёнку для показа');p.locator('#mgAgendaSave').click()
            expect(reader.locator('#mgAgendaCards')).to_contain_text('Передать плёнку для показа')
            # A stale draft in another owner window must not be silently overwritten.
            alt,other=login(width,A,theme);other.locator('[data-chat-key="group_'+gid+'"]').click()
            other.locator('.chat-title-wrap').click();other.locator('#gpMoreBtn').click()
            draft='Черновик для обсуждения';other.locator('#mgAgendaCards textarea').fill(draft)
            p.locator('#mgAgendaCards textarea').fill('Согласовать дату');p.locator('#mgAgendaSave').click()
            expect(other.locator('#mgAgendaReload')).to_be_visible();expect(other.locator('#mgAgendaSave')).to_be_disabled()
            expect(other.locator('#mgAgendaCards textarea')).to_have_value(draft);other.locator('#mgAgendaReload').click()
            expect(other.locator('#mgAgendaCards textarea')).to_have_value('Согласовать дату');alt.close()
            reader.locator('#mgAgendaClose').click();reader.locator('#gpLeaveBtn').click();reader.locator('#meshtDialogAccept').click()
            expect(reader.locator('#groupInfoModal')).not_to_be_visible();expect(reader.locator('[data-chat-key="group_'+gid+'"]')).to_have_count(0)
            third.close()
        p.locator('#mgAgendaClose').click();p.locator('.gp-close').click()
        p.reload();p.wait_for_function('socket?.connected===true');p.locator('[data-tab=groups]').click()
        p.locator('[data-chat-key="group_'+gid+'"]').click();p.locator('#groupMenuWrap .chat-call-btn').click();p.locator('#groupDropdown').get_by_text('Повестка группы').click()
        expect(p.locator('#mgAgendaCards textarea')).to_have_value('Согласовать дату' if width==390 else agenda)
        p.locator('#mgAgendaClose').click()
        # Esc should not silently discard an edited folio. Cancel leaves it intact; explicit discard closes it.
        p.locator('#groupMenuWrap .chat-call-btn').click();p.locator('#groupDropdown').get_by_text('Повестка группы').click()
        p.locator('#mgAgendaCards textarea').fill('Несохранённая правка');p.keyboard.press('Escape')
        expect(p.locator('#mgAgendaDiscard')).to_be_visible();p.locator('#mgAgendaDiscard').click()
        expect(p.locator('#mgAgenda')).not_to_be_visible()
        assert not errors,errors;c.close()
        print(f'PASS {width}px {theme}: creation, mark, printed cover, validation, roster, profile edit, agenda, reload',flush=True)
        browser.close()

if __name__=='__main__':
    for w,t in [(320,'paper'),(390,'manuscript'),(430,'cyanotype'),(1280,'archive')]:
        isolated(lambda b,p,x:run(b,p,x,w,t))
