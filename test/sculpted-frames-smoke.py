"""Loopback exclusive. MONGOD_BIN=... BROWSER_BIN=... python test/sculpted-frames-smoke.py"""
from pathlib import Path
from contextlib import ExitStack
from urllib.request import build_opener,ProxyHandler
import importlib.util,os,secrets,shutil,tempfile,subprocess
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('notice',ROOT/'test/dm-notice-smoke.py');h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
def run():
 with ExitStack() as st:
  tmp=Path(st.enter_context(tempfile.TemporaryDirectory()));(tmp/'db').mkdir();mp,port=h.port(),h.port();base=f'http://127.0.0.1:{port}';assert mp!=port
  env=dict(PATH=os.environ['PATH'],HOME=str(tmp),PORT=str(port),NODE_ENV='test',SITE_URL=base,MONGODB_URI=f'mongodb://127.0.0.1:{mp}/mesht_test_{secrets.token_hex(4)}',QA_PASSWORD=secrets.token_urlsafe(16),JWT_SECRET=secrets.token_urlsafe(40))
  h.start(st,'mongo',[str(Path(os.environ['MONGOD_BIN']).resolve()),'--port',str(mp),'--dbpath',str(tmp/'db'),'--bind_ip','127.0.0.1','--nounixsocket'],tmp,env)
  h.wait_until(lambda:'Waiting for connections' in (tmp/'mongo.log').read_text())
  subprocess.run(['node','-e',h.seed],cwd=ROOT,env=env,check=True)
  h.start(st,'server',['node','--require',str(ROOT/'test/fixtures/isolated-mail.cjs'),str(ROOT/'server.js')],tmp,env)
  op=build_opener(ProxyHandler({}));h.wait_until(lambda:op.open(base+'/healthz',timeout=.5).status==200)
  pw=st.enter_context(sync_playwright());b=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),chromium_sandbox=True,args=['--disable-dev-shm-usage','--disable-background-networking']);st.callback(b.close)
  def user(name,width):
   c=b.new_context(viewport={'width':width,'height':750},service_workers='block',reduced_motion='reduce')
   c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort());c.add_init_script("localStorage.setItem('onboardingDone','1')")
   p=c.new_page();p.goto(base);p.locator('#loginEmail').fill(name+'@example.invalid');p.locator('#loginPassword').fill(env['QA_PASSWORD']);p.locator('#loginForm').get_by_text('Войти',exact=True).click();p.wait_for_function('socket?.connected === true');return p
  a=user('qafoil',320);peer=user('qaink',390);errors=[]
  a.on('pageerror',lambda e: errors.append(str(e)))
  def open_(p):
   p.locator('#burgerBtn').click();p.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').click();p.locator('#settingsAvatar').click();expect(p.locator('#portraitStudio')).to_be_visible()
  def val():return a.evaluate("async()=>(await(await fetch('/api/me',{headers:{authorization:'Bearer '+localStorage.token}})).json()).avatar")
  open_(a)
  expect(a.locator('#portraitLegacy')).to_have_text('✉')
  for tab,idx in enumerate([8,3,1]):
   a.locator(f'[data-portrait-tab="{tab}"]').click();assert a.locator('#portraitStudio [data-choice]').count()==10
   a.locator(f'[data-choice="{idx}"]').click()
  a.locator('[data-frame-shelf="sculpted"]').click();assert a.locator('#portraitStudio [data-choice]').count()==8
  urls=[];rim=[]
  for idx in range(10,18):
   a.locator(f'[data-choice="{idx}"]').click();pr=a.locator('#portraitPreview')
   url=f'/portraits/v2/8-3-{idx-10}.svg'
   expect(pr).to_have_attribute('src',url);urls.append(url)
   result=pr.evaluate("""async el=>{
    await el.decode();let c=document.createElement('canvas');c.width=c.height=120;
    let ctx=c.getContext('2d');ctx.drawImage(el,0,0);
    return Array.from({length:9},(_,i)=>Array.from(ctx.getImageData(56+i,4,1,1).data).join(',')).join(' ');
   }""")
   rim.append(result)
  assert len(set(rim))==8,rim
  a.locator('[data-frame-shelf="classic"]').click();assert a.locator('#portraitStudio [data-choice]').count()==10
  assert val()=='✉'
  a.locator('[data-frame-shelf="sculpted"]').click();a.locator('[data-choice="10"]').click()
  a.locator('#portraitPreview').evaluate('el=>el.decode()')
  a.wait_for_function("[...document.querySelectorAll('.pt-choice img')].every(e=>e.complete && e.naturalWidth>0)")
  assert a.evaluate("""()=>{let d=document.querySelector('#portraitStudio'),r=d.getBoundingClientRect();return d.scrollWidth<=r.width && r.right<=innerWidth;}""")
  if out:=os.environ.get('PORTRAIT_SCREENSHOT'):a.screenshot(path=out)
  a.locator('#portraitCancel').click();assert val()=='✉'
  a.locator('#settingsAvatar').click();a.locator('[data-portrait-tab="2"]').click();a.locator('[data-frame-shelf="sculpted"]').click()
  a.locator('[data-choice="11"]').click()
  a.locator('#portraitSave').click();expect(a.locator('#portraitStudio')).to_have_count(0)
  desired='/portraits/v2/0-0-1.svg';assert val()==desired
  a.reload();a.wait_for_function('socket?.connected===true');open_(a)
  expect(a.locator('#portraitDetails')).to_contain_text('Медь');expect(a.locator('#portraitSave')).to_be_disabled()
  a.locator('[data-portrait-tab="2"]').click();expect(a.locator('[data-frame-shelf="sculpted"]')).to_have_attribute('aria-pressed','true')
  expect(a.locator('[data-choice="11"]')).to_have_attribute('aria-pressed','true')
  peer.reload();peer.wait_for_function('socket?.connected===true');rendered=peer.locator('[data-chat-key="dm_qafoil"] img');expect(rendered).to_have_attribute('src',desired);rendered.evaluate('el=>el.decode()')
  for path in urls:
   r=peer.request.get(base+path);assert r.status==200 and r.headers['content-type'].startswith('image/svg+xml') and 'immutable' in r.headers['cache-control']
  assert peer.request.get(base+'/portraits/v2/0-0-8.svg').status==404
  auth={'Authorization':'Bearer '+a.evaluate('localStorage.token')}
  assert a.request.post(base+'/api/me/update',headers=auth,data={'avatar':'/portraits/v2/0-0-8.svg'}).status==400
  assert a.request.post(base+'/api/me/update',headers=auth,data={'avatar':'/portraits/v2/0-0-1.svg?bad=true'}).status==400
  assert val()==desired and not errors,errors
  print('PASS 320/390px: 8 sculpted rims rasterize, classic kept, cancel/save/reload, peer-visible v2, malformed routes/data rejected')
if __name__=='__main__':run()
