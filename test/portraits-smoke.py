"""Loopback exclusive. MONGOD_BIN=... BROWSER_BIN=... python test/portraits-smoke.py"""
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
  a=user('qafoil',320);peer=user('qaink',390)
  def open_(p):
   p.locator('#burgerBtn').click();p.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').click();p.locator('#settingsAvatar').click();expect(p.locator('#portraitStudio')).to_be_visible()
  def val():return a.evaluate("async()=>(await(await fetch('/api/me',{headers:{authorization:'Bearer '+localStorage.token}})).json()).avatar")
  open_(a);expect(a.locator('#portraitLegacy')).to_have_text('✉');expect(a.locator('#portraitSave')).to_be_disabled()
  for tab,idx in enumerate([8,3,1]):
   a.locator(f'[data-portrait-tab="{tab}"]').click();assert a.locator('#portraitStudio [data-choice]').count()==10
   a.locator(f'[data-choice="{idx}"]').click()
  assert a.evaluate("document.getElementById('portraitStudio').scrollWidth<=innerWidth")
  a.locator('#portraitCancel').click();assert val()=='✉'
  a.locator('#settingsAvatar').click()
  for tab,idx in enumerate([8,3,1]):
   a.locator(f'[data-portrait-tab="{tab}"]').click();a.locator(f'[data-choice="{idx}"]').click()
  if out:=os.environ.get('PORTRAIT_SCREENSHOT'):a.screenshot(path=out)
  a.locator('#portraitSave').click();expect(a.locator('#portraitStudio')).to_have_count(0)
  desired='/portraits/v1/8-3-1.svg';assert val()==desired
  a.reload();a.wait_for_function('socket?.connected===true');open_(a);expect(a.locator('#portraitName')).to_have_text('Олень');expect(a.locator('#portraitSave')).to_be_disabled()
  peer.reload();peer.wait_for_function('socket?.connected===true');expect(peer.locator('[data-chat-key="dm_qafoil"] img')).to_have_attribute('src',desired)
  r=peer.request.get(base+desired);assert r.status==200 and r.headers['content-type'].startswith('image/svg+xml') and 'immutable' in r.headers['cache-control']
  # A real raster upload uses file chooser/cropping; cancelling crop restores draft.
  import base64
  raw=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==')
  file={'name':'test.png','mimeType':'image/png','buffer':raw}
  a.locator('#portraitFile').set_input_files(file);expect(a.locator('#avatarCropperOverlay')).to_be_visible();a.locator('#cropCancel').click()
  expect(a.locator('#portraitStudio')).to_be_visible();expect(a.locator('#portraitSave')).to_be_disabled()
  a.locator('#portraitFile').set_input_files(file);a.locator('#cropApply').click();expect(a.locator('#portraitName')).to_have_text('Ваше фото')
  a.locator('#portraitSave').click();expect(a.locator('#portraitStudio')).to_have_count(0);assert val().startswith('data:image/jpeg;base64,')
  a.locator('#settingsAvatar').click();expect(a.locator('#portraitSave')).to_be_disabled();expect(a.locator('#portraitName')).to_have_text('Ваше фото')
  print('PASS 320/390px: 3 × 10, cancel, save/reload, peer-visible SVG, JPEG crop/cancel/save and photo retention')
if __name__=='__main__':run()
