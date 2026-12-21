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
  h.start(st,'server',['node',str(ROOT/'server.js')],tmp,env)
  op=build_opener(ProxyHandler({}));h.wait_until(lambda:op.open(base+'/healthz',timeout=.5).status==200)
  pw=st.enter_context(sync_playwright());b=pw.chromium.launch(executable_path=os.getenv('BROWSER_BIN') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']);st.callback(b.close)
  def user(name,width):
   c=b.new_context(is_mobile=True,has_touch=True,viewport={'width':width,'height':750},service_workers='block',reduced_motion='reduce')
   c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort());c.add_init_script("localStorage.setItem('onboardingDone','1')")
   p=c.new_page();p.goto(base);p.locator('#loginEmail').fill(name+'@example.invalid');p.locator('#loginPassword').fill(env['QA_PASSWORD']);p.locator('#loginForm').get_by_text('Войти',exact=True).click();p.wait_for_function('socket?.connected === true');return p
  a=user('qafoil',320);peer=user('qaink',390)
  errors=[];a.on('pageerror',lambda e: errors.append(str(e)))
  def banner(p):
   p.locator('#burgerBtn').tap();p.locator('#burgerDropdown .burger-profile').tap();p.get_by_role('button',name='Баннер',exact=True).tap();expect(p.locator('#bpSaveBtn')).to_be_enabled()
  def shelf(p):
   p.locator('#bpTemplateGallery summary').tap();expect(p.locator('#bpTemplateApply')).to_be_enabled()
  def close_editor(p):
   p.locator('.bp-footer-actions').get_by_text('Отмена',exact=True).tap();expect(p.locator('#bannerPaintModal')).to_be_hidden()
  def saved(p):
   return p.evaluate("async()=>(await(await fetch('/api/me',{headers:{authorization:'Bearer '+localStorage.token}})).json()).bannerImage")
  banner(a);old=saved(a);shelf(a)
  assert len(a.locator('#bpTemplateCollection option').all())==10
  assert a.evaluate("performance.getEntriesByType('resource').filter(r=>r.name.includes('/banner-plates/')).length") == 1
  ids=set();names=set();previews=set();photo=a.locator('#bpCanvas')
  blank=photo.evaluate('e=>e.toDataURL()')
  for group in range(10):
   a.locator('#bpTemplateCollection').select_option(str(group))
   expect(a.locator('#bpTemplateCount')).to_contain_text(str(group*10+1).zfill(3))
   items=a.locator('#bpTemplateGrid [data-template-id]');assert items.count()==10
   for ind,btn in enumerate(items.all()):
    item=btn.get_attribute('data-template-id');assert item==str(group*10+ind+1).zfill(3)
    ids.add(item);names.add(btn.inner_text());previews.add(btn.locator('canvas').evaluate('e=>e.toDataURL()'))
   assert a.evaluate("document.getElementById('bpTemplateGrid').scrollWidth<=document.getElementById('bpTemplateGrid').clientWidth+1")
  assert len(ids)==len(names)==len(previews)==100
  assert photo.evaluate('e=>e.toDataURL()')==blank and saved(a)==old
  a.locator('#bpTemplateCollection').select_option('0');art=a.locator('[data-template-id="003"]');art.tap()
  a.locator('#bpTemplateApply').tap();expect(a.locator('#bpTemplateGallery')).not_to_have_attribute('open','')
  changed=photo.evaluate('e=>e.toDataURL()');assert changed!=blank
  a.get_by_role('button',name='Отменить штрих').tap();assert blank==photo.evaluate('e=>e.toDataURL()')
  shelf(a);a.locator('[data-template-id="003"]').tap();a.locator('#bpTemplateApply').tap();close_editor(a);assert saved(a)==old
  a.get_by_role('button',name='Баннер',exact=True).tap();expect(a.locator('#bpSaveBtn')).to_be_enabled()
  shelf(a);a.locator('[data-template-id="003"]').tap()
  if out:=os.environ.get('BANNER_PLATE_SHOT'):a.screenshot(path=out)
  a.locator('#bpTemplateApply').tap();a.locator('#bpSaveBtn').tap();expect(a.locator('#bannerPaintModal')).to_be_hidden()
  img=saved(a);assert img and len(img)<=96000 and img!=old
  a.reload();a.wait_for_function('socket?.connected === true');assert saved(a)==img
  peer.locator('[data-chat-key="dm_qafoil"]').tap()
  peer.locator('#chatHeader .chat-title').tap()
  expect(peer.locator('#upBanner')).to_be_visible()
  expect(peer.locator('#upUsername')).to_have_text('@qafoil')
  assert peer.locator('#upBanner').evaluate('el=>el.style.backgroundImage').find(img)>-1
  assert not errors,errors
  print('PASS 320/390 real clients; 10×10 unique pixel previews and names, one lazy sheet on opening; undo, cancel without write, persist+reload and second-user-visible profile; saved URL',len(img),'bytes')
if __name__=='__main__':run()
