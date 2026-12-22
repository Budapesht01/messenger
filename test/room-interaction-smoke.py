"""Isolated ROOM fine-pointer, real touch jitter, object sync & keyboard navigation regression."""
from pathlib import Path
import hashlib, importlib.util, os, shutil
from playwright.sync_api import expect, sync_playwright
from room_fixture import A, B, isolated
spec = importlib.util.spec_from_file_location('room_smoke', Path(__file__).with_name('room-smoke.py'))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
btn, room, shot = base.btn, base.room, base.shot
LABEL = 'Завтра встречаем рассвет у старой пристани. ' * 6

def run(a, b, photos):
    issues = []
    def check(value, note):
        if not value: issues.append(note)
        print(('PASS ' if value else 'ISSUE ') + note, flush=True)
    base.open_room(a, B)
    btn(a,'Отправить приглашение').tap()
    base.open_room(b, A)
    btn(b,'Принять').tap()
    base.add(a, 'note', LABEL.strip())
    expect(btn(b,'Все вещи · 1')).to_be_visible()
    a.set_viewport_size({'width':390, 'height':844})
    surface = room(a).locator('canvas')
    surface.scroll_into_view_if_needed()
    a.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    bounds = surface.bounding_box()
    X,Y,W,H = bounds['x'],bounds['y'],bounds['width'],bounds['height']
    cdp = a.context.new_cdp_session(a)
    def gesture(events):
        # A same-timestamp CDP jump and release produces a Chromium fling; the
        # next native tap can cancel that fling rather than click its target.
        # Sample a finger path over real frames, without delaying any app action.
        def frames():
            a.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        last=None
        for kind,x,y in events:
            points=[(x,y)]
            if kind=='touchMove' and last is not None:
                lx,ly=last
                points=[(lx+(x-lx)*i/5, ly+(y-ly)*i/5) for i in range(1,6)]
            for xx,yy in points:
                if kind!='touchStart': frames()
                cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':([] if kind=='touchEnd' else
                             [{'x':X+W*xx,'y':Y+H*yy,'radiusX':5,'radiusY':5,'id':1}])})
            last=(x,y)
        frames()
    gesture([('touchStart',.5,.60),('touchMove',.5+3/W,.60+2/H),('touchEnd',0,0)])
    check(room(a).locator('.room-writing').is_visible(), 'ordinary 3px touch jitter opens the object')
    if not room(a).locator('.room-writing').is_visible():
        btn(a,'Все вещи · 1').tap(); room(a).locator('.room-item').tap()
    expect(room(a).locator('.room-writing')).to_have_text(LABEL.strip())
    for width,height in [(320,568),(390,844),(1280,800)]:
        a.set_viewport_size({'width':width,'height':height})
        for theme in ('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'):
            a.evaluate('v=>MeshtThemes.select(v)',theme)
            base.dimensions(a)
        a.evaluate("MeshtThemes.select('paper')")
        base.shot(a,'long-note-'+str(width))
    a.set_viewport_size({'width':320,'height':568})
    r=room(a).locator('.room-scroll')
    r.evaluate('e=>e.scrollTop=e.scrollHeight')
    pos=r.evaluate('e=>e.scrollTop')
    assert pos>40
    base.add(b,'plant')
    # Wait for the newly occupied floor cell to leave the select, not an arbitrary sleep.
    expect(room(a).locator('select option')).to_have_count(24)
    check(abs(r.evaluate('e=>e.scrollTop')-pos)<=2,'remote item does not jump to top while reading long Russian note')
    btn(a,'Назад').tap()
    btn(a,'Все вещи · 2').tap()
    target=room(a).locator('.room-item').filter(has_text='Записка')
    target.focus()
    base.add(b,'gift','Посылка с Севера')
    expect(room(a).locator('.room-item')).to_have_count(3)
    check(target.evaluate('el=>el===document.activeElement'),'keyboard focus stays on selected inventory row after peer update')
    target.press('Enter')
    expect(room(a).locator('.room-writing')).to_have_text(LABEL.strip())
    a.keyboard.press('Escape')
    a.set_viewport_size({'width':390,'height':844})
    # First note at C3: move it one cell towards D3 on the fixed 45-degree initial view.
    surface.scroll_into_view_if_needed()
    a.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    bounds=surface.bounding_box(); X,Y,W,H=bounds['x'],bounds['y'],bounds['width'],bounds['height']
    scale=min(W/7.71,H/7.08)
    gesture([('touchStart',.5,.60),('touchMove',.5+.707*scale/W,.60+.368*scale/H),('touchEnd',0,0)])
    btn(b,'Все вещи · 3').tap()
    expect(room(b).locator('.room-item').filter(has_text='Записка')).to_contain_text('D3')
    btn(b,'Назад').tap()
    snapshot = lambda: hashlib.sha256(surface.screenshot()).hexdigest()
    before = snapshot()
    gesture([('touchStart',.5,.12),('touchMove',.67,.12),('touchEnd',0,0)])
    check(snapshot()!=before,'horizontal touch on the background changes perspective')
    print('PASS true touch drag C3→D3 is visible on the second account',flush=True)
    for width,height in [(320,568),(390,844),(1280,800)]:
        a.set_viewport_size({'width':width,'height':height})
        for theme in ('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'):
            a.evaluate('v=>MeshtThemes.select(v)',theme); base.dimensions(a)
            if theme in ('paper','archive','manuscript','binding','cyanotype'):
                base.shot(a,'stage-'+theme+'-'+str(width))
    print('PASS 33 viewport/theme combinations on a furnished scene, 33 on long note; touch targets >=44px; no overflow',flush=True)
    a.evaluate('socket.disconnect()')
    expect(room(a)).to_contain_text('Связь прервалась')
    a.evaluate('socket.connect()')
    expect(btn(a,'Все вещи · 3')).to_be_visible()
    btn(a,'Выйти и удалить комнату').tap(); btn(a,'Удалить у обоих').tap()
    expect(room(b)).to_contain_text('Доступ закрыт')
    assert not issues, issues


def desktop(url, password, photos):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('BROWSER_BIN') or shutil.which('chromium'),
            args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
                  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
        pages = []
        errors = []
        for user,peer in ((A,B),(B,A)):
            ctx=browser.new_context(viewport={'width':1280,'height':800},is_mobile=False,has_touch=False,
                reduced_motion='no-preference',locale='ru-RU',service_workers='block')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') else r.abort())
            ctx.add_init_script("localStorage.setItem('onboardingDone','1')")
            p=ctx.new_page(); p.on('pageerror',lambda e: errors.append(str(e)))
            p.goto(url); p.set_default_timeout(6500)
            p.locator('#loginEmail').fill(user+'@example.invalid'); p.locator('#loginPassword').fill(password)
            p.locator('#loginPassword').press('Enter')
            p.wait_for_function('socket?.connected === true')
            p.locator(f'[data-chat-key="dm_{peer}"]').click()
            p.locator('#roomOpen').press('Enter')
            pages.append(p)
        a,b=pages
        btn(a,'Отправить приглашение').press('Enter')
        btn(b,'Принять').press('Enter')
        for p in (a,b): expect(btn(p,'＋ Добавить')).to_be_visible()
        btn(a,'＋ Добавить').press('Enter'); btn(a,'Пластинка').press('Enter')
        room(a).locator('textarea').fill('Декабрь на бумаге')
        btn(a,'Поставить в комнату').press('Enter')
        btn(a,'Все вещи · 1').press('Enter'); room(a).locator('.room-item').press('Enter')
        btn(b,'＋ Добавить').click(); btn(b,'Кресло').click()
        btn(a,'Послушать').press('Enter')
        btn(b,'Поставить в комнату').click()
        expect(room(a).locator('select option')).to_have_count(24)
        expect(btn(a,'Остановить')).to_be_visible()
        btn(a,'Остановить').press('Enter')
        a.keyboard.press('Escape')
        for key in ['Tab']*9+['Shift+Tab']*9:
            a.keyboard.press(key)
            assert a.evaluate("document.getElementById('meshtRoom').contains(document.activeElement) || document.activeElement===document.body")
        for theme in ('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'):
            a.evaluate("v=>MeshtThemes.select(v)",theme); base.dimensions(a)
        base.shot(a,'desktop-fine-1280')
        btn(a,'Выйти и удалить комнату').press('Enter')
        btn(a,'Удалить у обоих').press('Enter')
        expect(room(b)).to_contain_text('Доступ закрыт')
        btn(a,'Закрыть комнату').press('Enter')
        expect(a.locator('#roomOpen')).to_be_focused()
        assert not errors, errors
        print('PASS desktop with mouse and keyboard, all 11 themes, modal navigation, playback survives peer edits, focus returns to the DM',flush=True)
        browser.close()

if __name__=='__main__':
    base.launch(run,(A,B))
    isolated(desktop)
