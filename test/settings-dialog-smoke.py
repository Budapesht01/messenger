"""Isolated product QA: settings and in-site confirmations on a synthetic phone browser."""
import os,pathlib,subprocess,tempfile,secrets,sys,json,importlib.util
from contextlib import ExitStack
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright,expect
sys.dont_write_bytecode=True
root=pathlib.Path(__file__).resolve().parents[1];t=root/'test/dm-notice-smoke.py';spec=importlib.util.spec_from_file_location('notice',t);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with ExitStack() as st:
    tmp=pathlib.Path(st.enter_context(tempfile.TemporaryDirectory(prefix='mesht-settings-smoke-')))
    (tmp/'db').mkdir();mp,ap=m.port(),m.port();base='http://127.0.0.1:'+str(ap)
    env={'HOME':str(tmp),'PATH':os.environ['PATH'],'TMPDIR':str(tmp),'NODE_ENV':'test','MONGODB_URI':'mongodb://127.0.0.1:%s/mesht_test_%s'%(mp,secrets.token_hex(8)),'SITE_URL':base,'JWT_SECRET':secrets.token_urlsafe(36),'PORT':str(ap),'QA_PASSWORD':secrets.token_urlsafe(22)}
    m.start(st,'mongo',[os.environ['MONGOD_BIN'],'--dbpath',str(tmp/'db'),'--port',str(mp),'--bind_ip','127.0.0.1','--nounixsocket'],tmp,env);m.wait_until(lambda:'Waiting for connections' in (tmp/'mongo.log').read_text())
    subprocess.run(['node','-e',m.seed],cwd=root,env=env,check=True)
    m.start(st,'mesht',['node','--require',str(root/'test/fixtures/isolated-mail.cjs'),str(root/'server.js')],tmp,env)
    opener=build_opener(ProxyHandler({}));m.wait_until(lambda:opener.open(base+'/healthz',timeout=.5).status==200)
    with sync_playwright() as pp:
        browser=pp.chromium.launch(executable_path=os.environ.get('BROWSER_BIN','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
        ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block',reduced_motion='reduce')
        ext_count=[]; native=[]; errs=[]; requests=[]
        def route(r):
            if r.request.url.startswith(base+'/'):r.continue_()
            else:ext_count.append(r.request.url);r.abort()
        ctx.route('**/*',route)
        ctx.add_init_script("""localStorage.setItem('onboardingDone','1'); window.nativeRequests=0; window.osNotices=[];
            window.Notification=class {
              static permission='default';
              static requestPermission(){window.nativeRequests++;Notification.permission='granted';return Promise.resolve('granted');}
              constructor(_,opts){window.osNotices.push(opts.body)}close(){}
            };""")
        a=ctx.new_page();a.on('request',lambda r:requests.append((r.method,r.url)))
        a.on('pageerror',lambda e:errs.append(str(e)))
        def on_native(d):
            native.append(d.type);d.dismiss()
        a.on('dialog',on_native);a.set_default_timeout(12000);a.goto(base)
        a.locator('#loginEmail').fill('qafoil@example.invalid');a.locator('#loginPassword').fill(env['QA_PASSWORD']);a.locator('#loginForm').get_by_text('Войти',exact=True).click();a.wait_for_function('socket?.connected === true')
        dialog=a.locator('#meshtDialog'); okay=a.locator('#meshtDialogAccept');cancel=a.locator('#meshtDialogCancel')
        # Group creation now gives actionable inline feedback; an invalid invitation remains an in-site notice.
        a.locator('.tab-btn[data-tab="groups"]').tap()
        opener=a.locator('#groups-tab').get_by_role('button',name='Создать группу',exact=True);opener.tap()
        a.locator('#mgSubmit').tap();expect(a.locator('#mgCreateStatus')).to_have_text('Укажите название группы.')
        expect(a.locator('#newGroupName')).to_be_focused();expect(dialog).to_be_hidden()
        a.keyboard.press('Escape');expect(a.locator('#createGroupModal')).to_be_hidden();expect(opener).to_be_focused()
        a.locator('#joinCodeInput').fill('INVALIDTEST');join=a.locator('#groups-tab .join-code-btn');join.tap()
        expect(dialog).to_be_visible();expect(dialog).to_contain_text('Группа не найдена')
        expect(okay).to_be_focused();expect(cancel).to_be_hidden()
        a.keyboard.press('Escape');expect(dialog).to_be_hidden();expect(join).to_be_focused()
        print('PASS actual create-group inline validation and invitation notice; Escape and focus restoration; no native alert')

        # Open app settings with native buttons, test scrollability and all section controls.
        a.locator('#burgerBtn').tap()
        a.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').tap()
        panel=a.locator('#settingsPanel')
        expect(panel).to_be_visible()
        assert panel.locator('.mesht-settings-section').count()==5
        a.locator('[data-settings-target=settingsChat]').tap()
        a.locator('#settingsEnterSend').uncheck()
        a.locator('#settingsCompact').check()
        a.locator('#settingsTextSize').select_option('large')
        a.locator('#settingsMediaPreviews').uncheck()
        a.locator('#settingsReduceMotion').check()
        assert a.locator('html').get_attribute('data-mesht-size')=='large'
        assert a.locator('html').get_attribute('data-mesht-compact')=='true'
        assert a.locator('html').get_attribute('data-mesht-reduce-motion')=='true'
        assert a.locator('.mesht-chat-sample-in').evaluate("e=>getComputedStyle(e).fontSize")== '21px'
        a.locator('[data-settings-target=settingsNotifications]').tap()
        expect(a.locator('#meshtNoticeStatus')).to_contain_text('не запрошено')
        assert a.evaluate("window.nativeRequests")==0
        a.locator('#notifPermBtn').tap()
        expect(a.locator('#meshtNoticeStatus')).to_contain_text('Разрешено браузером')
        assert a.evaluate("window.nativeRequests")==1
        a.locator('#settingsOsNotices').uncheck()
        expect(a.locator('#meshtNoticeStatus')).to_contain_text('отключены')
        a.evaluate("""()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});showSystemNoticeIfEnabled('test');delete document.hidden;}""")
        assert a.evaluate('window.osNotices.length')==0
        a.locator('#settingsDmBanners').uncheck()
        a.evaluate("()=>offerDmNotice({_id:'qa-local-banner',from:'qaink',text:'Local',readBy:[]})")
        expect(a.locator('#dmNotice')).to_be_hidden()
        a.locator('[data-settings-target=settingsStorage]').tap()
        a.locator('#meshtStorage summary').tap()
        expect(a.locator('#meshtCloudUsage')).to_contain_text('загрузок: 0')
        assert panel.evaluate("e=>e.scrollWidth<=innerWidth")
        a.locator('#settingsPanel .settings-back-btn').tap()
        a.reload();a.wait_for_function('socket?.connected === true')
        assert a.locator('html').get_attribute('data-mesht-size')=='large'
        assert a.evaluate("MeshtPreferences.get('enter')===false&&MeshtPreferences.get('media')===false&&MeshtPreferences.get('banners')===false")
        print('PASS settings 5 sections, four persisted chat controls, real media and notification gates, zero unsolicited browser prompts')

        a.locator('.tab-btn[data-tab="friends"]').tap()
        a.locator('[data-chat-key="dm_qaink"]').tap()
        input=a.locator('#messageInput'); input.fill('Не отправится по одному Enter')
        input.press('Enter');assert input.input_value().endswith('\n')
        expect(a.locator('#messages .message')).to_have_count(0)
        input.press('Control+Enter');expect(a.locator('#messages .message')).to_have_count(1)
        assert a.locator('#messages .message-text').first.evaluate("e=>getComputedStyle(e).fontSize")=='21px'
        import struct,zlib
        def chunk(name,data):return struct.pack('!I',len(data))+name+data+struct.pack('!I',zlib.crc32(name+data))
        png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!IIBBBBB',80,72,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+b'\x89\x51\x23'*80)*72))+chunk(b'IEND',b'')
        a.locator('#imageUploadInput').set_input_files({'name':'test.png','mimeType':'image/png','buffer':png})
        photo=a.locator('#messages .mesht-photo-placeholder')
        expect(photo).to_be_visible()
        assert not any(url.startswith(base+'/uploads/') for method,url in requests)
        photo.tap();a.wait_for_function("document.querySelector('#imageModalImg')?.naturalWidth===80")
        a.locator('#imageModal button').tap()
        print('PASS real Enter/newline vs Ctrl+Enter, live 21px chat, uploads blocked until manual photo click')

        # Confirm actual HTTP mutation only after acceptance, including Escape and failure-retry.
        def clear():
            a.locator('#chatMenuBtn').tap();a.locator('#chatDropdown').get_by_role('button',name='Очистить чат',exact=True).tap()
            expect(dialog).to_be_visible()
            expect(cancel).to_be_focused()
        delete_events=lambda:[url for method,url in requests if method=='DELETE' and url.startswith(base+'/api/messages/clear')]
        clear();a.keyboard.press('Escape')
        expect(dialog).to_be_hidden();expect(a.locator('#messages .message')).to_have_count(2);assert not delete_events()
        clear();a.keyboard.press('Shift+Tab');expect(okay).to_be_focused()
        a.keyboard.press('Tab');expect(cancel).to_be_focused()
        a.route('**/api/messages/clear?**',lambda route:route.fulfill(status=503,content_type='application/json',body='{}'))
        okay.tap();expect(dialog).to_contain_text('Сервер не подтвердил действие');expect(a.locator('#messages .message')).to_have_count(2)
        okay.tap();a.unroute('**/api/messages/clear?**')
        clear();okay.tap();expect(a.locator('#messages .message')).to_have_count(0)
        assert len(delete_events())==2
        print('PASS dangerous confirmation defaults to Cancel; Escape makes no request; 503 preserves chat; one accepted retry clears it')

        a.evaluate("""()=>{window.dialogResults=[];
            MeshtDialog.confirm({key:'fixture-one',title:'Первая',message:'<b>Не разметка</b>',danger:true}).then(x=>window.dialogResults.push(['one',x]));
            MeshtDialog.notice({key:'fixture-two',title:'Вторая',message:'Текст'}).then(x=>window.dialogResults.push(['two',x]));
        }""")
        expect(dialog).to_contain_text('<b>Не разметка</b>');assert not dialog.locator('#meshtDialogMessage b').count()
        widths=(320,390,1280);themes=('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose')
        for width in widths:
            a.set_viewport_size({'width':width,'height':700})
            for theme in themes:
                info=dialog.evaluate("""(d,t)=>{document.documentElement.dataset.theme=t;
                  const r=d.getBoundingClientRect(),b=d.querySelector('#meshtDialogAccept').getBoundingClientRect();
                  return {fits:r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight,touch:b.height>=44,color:getComputedStyle(d).backgroundColor};
                }""",theme)
                assert info['fits'] and info['touch'],(width,theme,info)
        cancel.click();expect(dialog).to_contain_text('Вторая');okay.click();expect(dialog).to_be_hidden()
        assert a.evaluate("window.dialogResults") == [['one',False],['two',True]]
        a.evaluate("()=>{document.documentElement.lang='en';void MeshtDialog.notice({message:'English'});}")
        expect(okay).to_have_text('OK');okay.click()
        assert not native,native
        assert not errs,errs
        print('PASS sequenced queue, literal text, English buttons, themes 11 × resolutions 3, no browser alert/confirm/prompt or JS errors')
        browser.close()
