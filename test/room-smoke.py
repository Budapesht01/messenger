"""Run with MONGOD_BIN=/path/to/mongod python -B test/room-smoke.py.
Optional ROOM_QA_DIR stores screenshots of the local synthetic users only.
"""
import base64
import os
from pathlib import Path
import shutil
from playwright.sync_api import expect, sync_playwright
from room_fixture import A, B, C, isolated

ART = os.getenv('ROOM_QA_DIR')


def shot(p, label):
    if ART:
        Path(ART).mkdir(exist_ok=True, parents=True)
        p.screenshot(path=str(Path(ART) / (label + '.png')))


def room(p):
    return p.locator('#meshtRoom')


def btn(p, text):
    return room(p).get_by_role('button', name=text, exact=True)


def open_room(p, peer):
    p.locator(f'[data-chat-key="dm_{peer}"]').tap()
    expect(p.locator('#roomOpen')).to_be_visible()
    p.locator('#roomOpen').tap()
    expect(room(p)).to_be_visible()


def add(p, kind, value='', file=None):
    btn(p, '＋ Добавить').tap()
    room(p).locator(f'[data-kind="{kind}"]').tap()
    if file:
        room(p).locator('input[type=file]').set_input_files(file)
        expect(room(p).locator('.room-print')).to_be_visible()
    if value:
        room(p).locator('textarea').fill(value)
    btn(p,'Поставить в комнату').tap()
    expect(btn(p,'＋ Добавить')).to_be_visible()


def dimensions(p):
    result = room(p).evaluate("""e => {
        const rect = e.getBoundingClientRect();
        const all = [...e.querySelectorAll('button,textarea,select,input')].filter(el=>el.getClientRects().length);
        return {
            width:document.documentElement.scrollWidth <= innerWidth && rect.left>=0 && rect.right<=innerWidth,
            content:e.querySelector('.room-scroll').scrollWidth<=e.querySelector('.room-scroll').clientWidth+1,
            touch:all.every(el=>el.getBoundingClientRect().height>=44 && el.getBoundingClientRect().width>=44),
            height:rect.height<=innerHeight+1
        };
    }""")
    assert all(result.values()), result


def launch(scenario, names):
    def run(base,password,photos):
        with sync_playwright() as pp:
            browser = pp.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),
                args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
                      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'])
            errors, pages = [], []
            try:
                for i, user in enumerate(names):
                    c = browser.new_context(viewport={'width':390 if i else 320,'height':844 if i else 568},
                        has_touch=True, is_mobile=True, device_scale_factor=1, reduced_motion='reduce',
                        service_workers='allow' if i == 0 and scenario == together else 'block', locale='ru-RU')
                    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                    c.add_init_script("localStorage.setItem('onboardingDone','1')")
                    p = c.new_page()
                    p.on('pageerror',lambda e: errors.append(str(e)))
                    p.on('response', lambda res: errors.append('rate limit '+res.url) if res.status==429 else None)
                    p.set_default_timeout(6500)
                    pages.append(p)
                    p.goto(base)
                    p.locator('#loginEmail').fill(user+'@example.invalid')
                    p.locator('#loginPassword').fill(password)
                    p.locator('#loginForm').get_by_text('Войти',exact=True).tap()
                    p.wait_for_function('socket?.connected === true')
                    p.evaluate("window.events=[]; for (const k of ['room_presence','room_changed']) socket.on(k,e=>events.push(e))")
                scenario(*pages, photos=photos)
                assert not errors, errors
            except Exception:
                for i,p in enumerate(pages):
                    shot(p,'failure-'+str(i))
                    print(p.locator('#meshtRoom').inner_text()[:360] if room(p).is_visible() else 'dialog closed')
                print('Page errors',errors)
                raise
            finally:
                browser.close()
    isolated(run)


def together(a,b,c,photos):
    a.wait_for_function('!!navigator.serviceWorker.controller',timeout=12000)
    open_room(a,B)
    expect(btn(a,'Отправить приглашение')).to_be_visible()
    shot(a,'invite-320')
    dimensions(a)
    btn(a,'Отправить приглашение').tap()
    expect(btn(a,'Отозвать приглашение')).to_be_visible()
    expect(b.locator('.room-badge')).to_be_visible()
    open_room(b,A)
    expect(btn(b,'Принять')).to_be_visible()
    dimensions(b)
    shot(b,'accept-390')
    btn(b,'Принять').tap()
    for p in (a,b):
        expect(btn(p,'Показать меня')).to_be_visible()
        expect(room(p).get_by_text('Вас не видно',exact=True)).to_be_visible()
        dimensions(p)
    shot(a,'empty-320')
    rid=a.evaluate("events.at(-1).roomId")
    assert c.evaluate("rid=>new Promise(r=>socket.emit('room_presence',{roomId:rid,here:true},r))",rid)=={'ok':False}
    btn(a,'Показать меня').tap()
    expect(room(b).get_by_text('Рядом · @'+A,exact=True)).to_be_visible()
    btn(b,'Показать меня').tap()
    expect(room(a).get_by_text('Рядом · @'+B,exact=True)).to_be_visible()
    print('PASS DM entry, invitation, acceptance, opt-in and third-party presence denial')
    literal = '<b>Утро у моря</b> & "письмо"'
    add(a,'note',literal)
    expect(btn(b,'Все вещи · 1')).to_be_visible()
    canvas = room(b).locator('canvas')
    box = canvas.bounding_box()
    # Tap the first note in the centre of the default isometric floor (C3).
    canvas.tap(position={'x':box['width']*.50, 'y':box['height']*.60})
    expect(room(b).locator('.room-writing')).to_have_text(literal)
    assert room(b).locator('.room-writing b').count()==0
    expect(room(b).locator('h3')).to_contain_text('C3')
    room(b).locator('select').select_option(label='A3')
    btn(b,'Переставить').tap()
    expect(room(b).locator('h3')).to_contain_text('A3')
    btn(b,'Назад').tap()
    btn(a,'Все вещи · 1').tap()
    expect(room(a).locator('.room-item')).to_contain_text('A3')
    btn(a,'Назад').tap()
    add(a,'photo','Вечер',{'name':'qa.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(photos[0])})
    add(b,'moment','Первый снег')
    add(a,'record','Наш вальс')
    btn(b,'Все вещи · 4').tap()
    room(b).locator('.room-item').filter(has_text='Наш вальс').tap()
    btn(b,'Послушать').tap()
    btn(b,'Остановить').tap()
    btn(b,'Назад').tap()
    print('PASS literal text, two-way moves, JPEG, moments and record playback controls')
    a.evaluate('socket.disconnect()')
    expect(room(a)).to_contain_text('Связь прервалась')
    expect(room(b).get_by_text('Вас видно у окна',exact=True)).to_be_visible()
    add(b,'gift','С днём рождения')
    a.evaluate('socket.connect()')
    expect(btn(a,'Все вещи · 5')).to_be_visible()
    expect(btn(a,'Показать меня')).to_be_visible()
    a.reload()
    a.wait_for_function('socket?.connected === true')
    open_room(a,B)
    btn(a,'Все вещи · 5').tap()
    room(a).locator('.room-item').filter(has_text='Вечер').tap()
    expect(room(a).locator('img')).to_be_visible()
    assert room(a).locator('img').evaluate("e => e.src.startsWith('data:image/jpeg;base64,') && e.naturalWidth===16")
    btn(a,'Назад').tap()
    assert c.evaluate('events.length')==0
    urls = a.evaluate('''async () => {
        const all = await Promise.all((await caches.keys()).map(async key => (await caches.open(key)).keys()));
        return all.flat().map(r => new URL(r.url).pathname);
    }''')
    assert '/room.js' in urls and '/room-scene.js' in urls
    assert not any(url.startswith('/api/') or url.startswith('/uploads/') for url in urls)
    print('PASS service worker activated, static ROOM assets cached, no private API or media in caches')
    shot(a,'reload-320')
    btn(a,'Все вещи · 5').tap()
    room(a).locator('.room-item').filter(has_text='Наш вальс').tap()
    btn(a,'Убрать вещь').tap()
    btn(a,'Удалить у обоих').tap()
    expect(btn(b,'Все вещи · 4')).to_be_visible()
    shot(b,'reload-390')
    print('PASS disconnect, reconnect, reload, private photo and outsider event isolation')
    btn(b,'Выйти и удалить комнату').tap()
    btn(b,'Удалить у обоих').tap()
    for p in (a,b):
        expect(room(p).locator('canvas')).to_have_count(0)
        expect(room(p)).to_contain_text('Доступ закрыт')
        btn(p,'Закрыть комнату').tap()
        expect(p.locator('#roomOpen')).to_be_focused()
        assert p.locator('#messages .message').count()==0
    print('PASS immediate revoke on both screens, focus and unchanged DMs')


def mobile(a,b,photos):
    a.locator(f'[data-chat-key="dm_{B}"]').tap()
    expect(a.locator('#roomOpen')).to_be_visible()
    expect(a.locator('#chatHeader .chat-title')).to_have_text(B)
    a.evaluate('document.fonts.ready')
    a.wait_for_function("!document.querySelector('.main.chat-opening') && document.querySelectorAll('#chatHeader button').length>0")
    a.evaluate('Promise.all(document.getAnimations().filter(x=>x.effect.getTiming().iterations!==Infinity).map(x=>x.finished.catch(()=>{})))')
    assert a.locator('#chatHeader').evaluate('e=>[...e.querySelectorAll("button")].every(b=>!b.offsetWidth || b.getBoundingClientRect().right<=innerWidth)')
    shot(a,'entry-320')
    a.route('**/api/room/'+B,lambda r:r.abort(),times=1)
    a.locator('#roomOpen').tap()
    expect(room(a)).to_contain_text('Не удалось')
    shot(a,'offline-320')
    btn(a,'Обновить').tap()
    btn(a,'Отправить приглашение').tap()
    expect(btn(a,'Отозвать приглашение')).to_be_visible()
    b.reload()
    b.wait_for_function('socket?.connected === true')
    expect(b.locator('.room-badge')).to_be_visible()
    open_room(b,A)
    btn(b,'Принять').tap()
    expect(btn(a,'＋ Добавить')).to_be_visible()
    btn(a,'＋ Добавить').tap()
    dimensions(a)
    shot(a,'catalogue-320')
    btn(a,'Записка').tap()
    field = room(a).locator('textarea')
    field.tap()
    field.fill('Тихий час')
    a.set_viewport_size({'width':320,'height':310})
    a.wait_for_function("document.querySelector('#meshtRoom').clientHeight<=310")
    dimensions(a)
    expect(field).to_be_in_viewport()
    expect(btn(a,'Поставить в комнату')).to_be_in_viewport(ratio=.95)
    shot(a,'keyboard-320')
    add(b,'chair')
    expect(room(a).locator('option[value="12"]')).to_have_count(0)
    expect(room(a)).to_contain_text('Место уже заняли')
    expect(field).to_have_value('Тихий час')
    a.set_viewport_size({'width':320,'height':568})
    submit=btn(a,'Поставить в комнату')
    submit.evaluate('b=>{b.click(); b.click()}')
    expect(btn(a,'Все вещи · 2')).to_be_visible()
    expect(btn(b,'Все вещи · 2')).to_be_visible()
    print('PASS network retry, invite on reload, 320px keyboard-height emulation, retained draft, repeated submit')
    btn(a,'Все вещи · 2').tap()
    room(a).locator('.room-item').filter(has_text='Тихий час').tap()
    btn(a,'Убрать вещь').tap()
    btn(a,'Отмена').tap()
    btn(a,'Назад').tap()
    btn(b,'＋ Добавить').tap()
    btn(b,'Записка').tap()
    room(b).locator('textarea').tap()
    b.set_viewport_size({'width':390,'height':350})
    b.wait_for_function("document.querySelector('#meshtRoom').clientHeight<=350")
    dimensions(b)
    expect(btn(b,'Поставить в комнату')).to_be_in_viewport(ratio=.95)
    shot(b,'keyboard-390')
    b.set_viewport_size({'width':390,'height':844})
    btn(b,'Назад').tap()
    btn(b,'Назад').tap()
    for kind in ('plant','lamp','gift'):
        add(a,kind)
    for p in (a,b):
        for theme in ('paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'):
            p.evaluate('theme=>MeshtThemes.select(theme)',theme)
            dimensions(p)
            if theme in ('paper','cyanotype','dark'):
                shot(p,theme+'-'+str(p.viewport_size['width']))
        assert room(p).evaluate("d=>d.getAnimations({subtree:true}).length===0")
    btn(a,'Все вещи · 5').tap()
    a.keyboard.press('Escape')
    expect(btn(a,'＋ Добавить')).to_be_visible()
    a.keyboard.press('Escape')
    expect(room(a)).to_be_hidden()
    assert a.evaluate('currentChat')==B
    print('PASS 320/390 × 11 themes, compact keyboards, reduced motion, touch sizes, nested Escape')
    btn(b,'Выйти и удалить комнату').tap()
    btn(b,'Удалить у обоих').tap()
    expect(room(b)).to_contain_text('Доступ закрыт')


if __name__ == '__main__':
    launch(together,(A,B,C))
    launch(mobile,(A,B))
