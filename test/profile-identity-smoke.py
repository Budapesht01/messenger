"""Loopback-only test of normal handles, historical colours and valid saved colour."""
import json, os
from pathlib import Path
from urllib.request import build_opener, ProxyHandler, Request
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright
from room_fixture import isolated,A

def run(base,password,_):
    assert base.startswith('http://127.0.0.1:')
    http=build_opener(ProxyHandler({}))
    def api(path,token=None,body=None,expect=200):
        h={'Content-Type':'application/json'}
        if token:h['Authorization']='Bearer '+token
        r=Request(base+path,data=None if body is None else json.dumps(body).encode(),headers=h)
        try: reply=http.open(r,timeout=6)
        except HTTPError as e:reply=e
        with reply:
            assert reply.status==expect,(path,reply.status,expect)
            return json.load(reply)
    s=api('/api/login',body={'email':A+'@example.invalid','password':password})
    t=s['token']
    for value in ('#AbC210','#001122','#AA77EE'):
        api('/api/me/update',t,{'color':value});assert api('/api/me',t)['color']==value
    for value in ('blue','#123',24,None,''):
        api('/api/me/update',t,{'color':value},400)
    assert api('/api/me',t)['color']=='#AA77EE'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('BROWSER_BIN','/tmp/chromium'),chromium_sandbox=True,
                                   args=['--disable-dev-shm-usage','--disable-background-networking'])
        ctx=browser.new_context(service_workers='block',viewport={'width':390,'height':844})
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        ctx.add_init_script('localStorage.setItem("token",'+json.dumps(t)+');localStorage.setItem("user",'+json.dumps(json.dumps(s['user']))+');localStorage.setItem("onboardingDone","1")')
        p=ctx.new_page();p.goto(base);p.wait_for_function('socket?.connected === true')
        result=p.evaluate("""() => {
            const box=document.createElement('div'),id='0123456789ab0123456789ab';
            const name="Lou d’Argent O'Neil & Co.",real=openUserProfile;let selected;
            try {
                openUserProfile=who=>{selected=who;};
                addMessageToChat({_id:id,from:name,text:'Привет!',timestamp:new Date(),avatar:'🍊',color:'old olive',readBy:[]},{target:box,historical:true});
                const sender=box.querySelector('.msg-sender');sender.click();
                return [sender.textContent,selected,sender.style.color,box.querySelectorAll('[onclick]').length,
                        displayNicknameColor('#A1a1b2'),displayNicknameColor(null)];
            } finally {openUserProfile=real;}
        }""")
        assert result==["Lou d’Argent O'Neil & Co.","Lou d’Argent O'Neil & Co.",'rgb(106, 176, 243)',0,'#A1a1b2','#6ab0f3'],result
        browser.close()
    print('PASS 3 stored colours, 5 invalid inputs preserve colour, historic fallback and quoted/multilingual display & profile click in Chromium')
isolated(run)
