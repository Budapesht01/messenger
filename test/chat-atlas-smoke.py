"""Loopback-only real login → Settings theme/wallpaper → open a conversation → verify.
Requires Chromium, Playwright and MongoDB. Controls can be exercised at each width.
Set ATLAS_SCREENSHOTS to an existing directory to save synthetic chat captures.
"""
import os, sys, re, importlib.util, tempfile, secrets, subprocess, shutil
from contextlib import ExitStack
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright
from pathlib import Path
from playwright.sync_api import expect
sys.dont_write_bytecode=True
fixture=Path(__file__).with_name('dm-notice-smoke.py')
spec=importlib.util.spec_from_file_location('notice',fixture);t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
def checks(browser,base,pw,width):
    ids=['paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose']
    count=0;minratio=21
    c=browser.new_context(viewport={'width':width,'height':844},has_touch=width<600,is_mobile=width<600,service_workers='block',reduced_motion='reduce')
    try:
        c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        c.add_init_script("localStorage.setItem('onboardingDone','1')")
        p=c.new_page();p.set_default_timeout(10000);errors=[];p.on('pageerror',lambda e: errors.append(str(e)))
        p.goto(base);p.locator('#loginEmail').fill('qafoil@example.invalid');p.locator('#loginPassword').fill(pw)
        p.locator('#loginForm').get_by_text('Войти',exact=True).click();p.wait_for_function('socket?.connected === true')
        s=p.locator('#settingsPanel')
        def settings():
            if width<600:
                if p.evaluate('!!currentChat'):
                    p.locator('#backBtn').click()
                expect(p.locator('#sidebar')).to_have_class(re.compile(r'\bopen\b'))
                p.locator('.quick-settings').click()
            else:
                p.locator('.rail-settings').click()
            expect(s).to_be_visible()
        def close_and_chat():
            s.get_by_role('button',name='Закрыть настройки').click()
            expect(s).to_be_hidden()
            row=p.locator('[data-chat-key="dm_qaink"]')
            if row.is_visible():row.click()
            expect(p.locator('#messageInput')).to_be_visible()
        def actual(expected):
            vals=p.evaluate("""()=>['messages','channelPostsList'].map(id=>getComputedStyle(document.getElementById(id)).backgroundImage)""")
            if expected=='plain':assert vals==['none','none'],vals
            else: assert all('/wallpapers/'+expected+'.webp' in x and '/wallpapers/'+expected+'.svg' in x for x in vals),vals
            p.wait_for_function('document.documentElement.scrollWidth <= innerWidth',timeout=1500)
            assert p.locator('#messages').evaluate("e => getComputedStyle(e).animationName")=='none'
        def choose_theme(i):
            card=s.locator(f'#themeGrid button[data-theme="{i}"]')
            # A closed <details> can briefly report a laid-out child in Chromium.
            legacy = s.locator('#themeGrid details')
            if i in ids[5:] and not legacy.evaluate('e => e.open'):
                legacy.locator('summary').click()
                expect(legacy).to_have_attribute('open','')
            card.click()
            assert p.evaluate("document.documentElement.dataset.theme")==i
        for i in ids:
            settings();choose_theme(i);close_and_chat();actual(i)
            if i=='paper':
                p.locator('#messageInput').fill('Привет! Проверяем фоны.');p.locator('#sendBtn').click();expect(p.locator('#messages .message.own').last).to_be_visible()
            assert p.evaluate("async id=>{let r=await fetch('/wallpapers/'+id+'.svg');let t=await r.text();return r.ok && new DOMParser().parseFromString(t,'image/svg+xml').documentElement.nodeName==='svg'}",i)
            assert p.evaluate("""async id=>{const img=new Image();img.src='/wallpapers/'+id+'.webp';await img.decode();return img.naturalWidth>=265&&img.naturalHeight>=150}""",i)
            # Contrast at maximum wallpaper impact: the real bubble backgrounds
            # must be opaque. Chromium provides the owned and received colors.
            expect(p.locator('#messages .message.own').last).to_be_visible()
            expect(p.locator('#messages .message:not(.own)').last).to_be_visible()
            result=p.evaluate(r"""()=>Array.from(document.querySelectorAll('#messages .message .message-text')).map(t=>{
              const bubble=t.closest('.message-bubble'), fg=getComputedStyle(t).color, bg=getComputedStyle(bubble).backgroundColor;
              const rgb=s=>s.match(/[.\d]+/g).map(Number);
              const [fgV,bgV]=[rgb(fg),rgb(bg)]; const lum=n=>n.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
              const [l,h]=[lum(fgV),lum(bgV)].sort((a,b)=>a-b);
              return [(h+.05)/(l+.05),fgV[3]??1,bgV[3]??1,fg,bg];
            })""")
            assert len(result)>=2 and all(x[0]>=4.5 and x[1]==1 and x[2]==1 for x in result),(width,i,result)
            minratio=min(minratio,min(x[0] for x in result))
            if os.getenv('ATLAS_SCREENSHOTS') and width==390:
                expect(p.locator('#messages .message.own').last).to_be_visible();p.screenshot(path=str(Path(os.getenv('ATLAS_SCREENSHOTS'))/(i+'.png')))
            count+=1
        settings();sel=s.locator('select[data-mesht-wallpaper]');assert sel.locator('option').count()==13
        sel.select_option('cyanotype');choose_theme('paper');close_and_chat();actual('cyanotype')
        p.reload();p.wait_for_function('socket?.connected === true');p.locator('[data-chat-key="dm_qaink"]').click();actual('cyanotype')
        settings();sel.select_option('plain');choose_theme('dark');close_and_chat();actual('plain')
        settings();sel.select_option('auto');close_and_chat();actual('dark')
        # Open an actual channel as well, not just its inactive feed style.
        made=p.evaluate("""async()=>{const r=await fetch('/api/channels',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+localStorage.token},body:JSON.stringify({name:'Atlas test',description:'Loopback fixture'})});return r.ok}""")
        assert made
        if width<600:p.locator('#backBtn').click()
        p.locator('.tab-btn[data-tab="channels"]').click()
        p.locator('#channelsList .channel-item').filter(has_text='Atlas test').click()
        expect(p.locator('#channelPostsList')).to_be_visible();actual('dark')
        p.emulate_media(contrast='more')
        actual('plain')
        assert not errors,errors
    finally:c.close()
    print(f'PASS {width}px / {count} theme/chat combinations; custom persistence, plain and automatic; min text contrast {minratio:.2f}:1, no page errors.',flush=True)
if __name__=='__main__':
    port,start,root,wait_until=t.port,t.start,t.root,t.wait_until
    seed=t.seed.replace('  await db.disconnect();', """
      await db.connection.collection('messages').insertOne({
        from:'qaink',to:'qafoil',text:'Вижу, фон не мешает читать.',
        timestamp:new Date(),readBy:['qafoil'],avatar:'✉',deleted:false,groupId:null
      });
      await db.disconnect();
    """)
    for width in map(int,os.getenv('ATLAS_WIDTHS','320,390,1280').split(',')):
      with ExitStack() as st:
        tmp=Path(st.enter_context(tempfile.TemporaryDirectory(prefix='mesht-atlas-')))
        (tmp/'db').mkdir();mp,ap=port(),port();assert mp!=ap
        base='http://127.0.0.1:'+str(ap)
        env={'HOME':str(tmp),'PATH':os.environ['PATH'],'TMPDIR':str(tmp),
             'NODE_ENV':'test','MONGODB_URI':'mongodb://127.0.0.1:%s/mesht_test_%s'%(mp,secrets.token_hex(8)),
             'SITE_URL':base,'JWT_SECRET':secrets.token_urlsafe(36),'PORT':str(ap),'QA_PASSWORD':secrets.token_urlsafe(22)}
        start(st,'mongo',[os.getenv('MONGOD_BIN','mongod'),'--dbpath',str(tmp/'db'),'--port',str(mp),'--bind_ip','127.0.0.1','--nounixsocket'],tmp,env)
        wait_until(lambda: 'Waiting for connections' in (tmp/'mongo.log').read_text())
        subprocess.run(['node','-e',seed],cwd=root,env=env,check=True)
        start(st,'mesht',['node','--require',str(root/'test/fixtures/isolated-mail.cjs'),str(root/'server.js')],tmp,env)
        opener=build_opener(ProxyHandler({}));wait_until(lambda:opener.open(base+'/healthz',timeout=.5).status==200)
        with sync_playwright() as pp:
            browser=pp.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),
                args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
            try: checks(browser,base,env['QA_PASSWORD'],width)
            finally: browser.close()
