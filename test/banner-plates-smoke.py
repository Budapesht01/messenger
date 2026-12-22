"""Loopback exclusive. MONGOD_BIN=... BROWSER_BIN=... python test/banner-plates-smoke.py"""
from pathlib import Path
from contextlib import ExitStack
from urllib.request import build_opener,ProxyHandler
import importlib.util,os,secrets,shutil,tempfile,subprocess,io
from PIL import Image,ImageChops,ImageStat,ImageFilter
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
  def snap(p,name):
   if out:=os.environ.get('BANNER_PLATE_SHOT'):p.screenshot(path=Path(out).with_name(name+'.png'))
  banner(a);old=saved(a);shelf(a)
  expect(a.locator('#bpTemplateCount')).to_contain_text('B01')
  snap(a,'studio-320')
  for field,value in [('bannerColor','url(https://example.invalid)'),('bannerImage','https://example.invalid/'),('bannerImage','data:image/png;base64,AAAA'),('bannerImage',{'src':'x'}),('bannerColor','#12345')]:
   status=a.evaluate("""async payload=>(await fetch('/api/me/update',{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+localStorage.token},body:JSON.stringify(payload)})).status""",{field:value})
   assert status==400,(field,value,status)
  assert saved(a)==old
  assert len(a.locator('#bpTemplateCollection option').all())==14
  assert a.evaluate("performance.getEntriesByType('resource').filter(r=>r.name.includes('/banner-plates/')).length") == 1
  ids=set();names=set();previews=set();photo=a.locator('#bpCanvas')
  blank=photo.evaluate('e=>e.toDataURL()')
  a.route('**/banner-plates/bureau-03.webp',lambda route:route.abort(),times=1)
  for group in range(14):
   count=5 if group>=10 else 10
   def template_id(n): return 'B'+str((group-10)*5+n+1).zfill(2) if group>=10 else str(group*10+n+1).zfill(3)
   a.locator('#bpTemplateCollection').select_option(str(group))
   if group==12:
    expect(a.locator('#bpTemplateRetry')).to_be_visible()
    a.locator('#bpTemplateRetry').tap();expect(a.locator('#bpTemplateApply')).to_be_enabled()
   expect(a.locator('#bpTemplateCount')).to_contain_text(template_id(0))
   items=a.locator('#bpTemplateGrid [data-template-id]');assert items.count()==count
   for ind,btn in enumerate(items.all()):
    item=btn.get_attribute('data-template-id');assert item==template_id(ind)
    ids.add(item);names.add(btn.inner_text());previews.add(btn.locator('canvas').evaluate('e=>e.toDataURL()'))
   assert a.evaluate("document.getElementById('bpTemplateGrid').scrollWidth<=document.getElementById('bpTemplateGrid').clientWidth+1")
  assert len(ids)==len(previews)==120 and len(names)>=100,(len(ids),len(names),len(previews))
  assert photo.evaluate('e=>e.toDataURL()')==blank and saved(a)==old
  a.locator('#bpTemplateCollection').select_option('0');art=a.locator('[data-template-id="003"]');art.tap()
  a.locator('#bpTemplateApply').tap();expect(a.locator('#bpTemplateGallery')).not_to_have_attribute('open','')
  changed=photo.evaluate('e=>e.toDataURL()');assert changed!=blank
  a.get_by_role('button',name='Отменить штрих').tap();assert blank==photo.evaluate('e=>e.toDataURL()')
  shelf(a);a.locator('[data-template-id="003"]').tap();a.locator('#bpTemplateApply').tap();close_editor(a);assert saved(a)==old
  a.get_by_role('button',name='Баннер',exact=True).tap();expect(a.locator('#bpSaveBtn')).to_be_enabled()
  shelf(a)
  a.locator('#bpTemplateCollection').select_option('12')
  art=a.locator('[data-template-id="B12"]')
  art.focus();a.keyboard.press('Enter');expect(art).to_have_attribute('aria-pressed','true')
  expect(a.locator('#bpTemplateName')).to_have_text('Меднокрылая')
  preview=a.locator('#bpTemplatePreview')
  impression=preview.evaluate('e=>e.toDataURL()')
  a.locator('#bpTemplateCompare').focus();a.keyboard.press('Space')
  expect(a.locator('#bpTemplateCompare')).to_have_attribute('aria-pressed','true')
  expect(a.locator('#bpTemplateApply')).to_be_disabled()
  expect(a.locator('#bpTemplateName')).to_have_text('Ваш холст')
  assert preview.evaluate('e=>e.toDataURL()')!=impression
  assert photo.evaluate('e=>e.toDataURL()')==blank and saved(a)==old
  a.keyboard.press('Enter')
  assert preview.evaluate('e=>e.toDataURL()')==impression
  expect(a.locator('#bpTemplateApply')).to_be_enabled()
  for w,theme in [(320,'paper'),(390,'archive'),(430,'binding'),(1280,'cyanotype')]:
   a.set_viewport_size({'width':w,'height':860})
   results=a.evaluate("""()=>MeshtThemes.themes.map(t=>{
     MeshtThemes.select(t.id);
     return ['#bpWrap','.bp-body','#bpTemplateGallery','#bpTemplateGrid'].every(s=>{
      const el=document.querySelector(s);return el.scrollWidth <= el.clientWidth+1;
     });
   })""")
   assert len(results)==11 and all(results),(w,results)
   a.evaluate('(t)=>MeshtThemes.select(t)',theme)
   a.locator('#bpTemplateGallery').scroll_into_view_if_needed()
   snap(a,'proof-'+str(w))
  a.set_viewport_size({'width':320,'height':750})
  a.evaluate("MeshtThemes.select('paper')")
  a.locator('#bpTemplateApply').tap();a.locator('#bpSaveBtn').tap();expect(a.locator('#bannerPaintModal')).to_be_hidden()
  snap(a,'owner-320')
  img=saved(a);assert img and len(img)<=96000 and img!=old
  a.reload();a.wait_for_function('socket?.connected === true');assert saved(a)==img
  peer.locator('[data-chat-key="dm_qafoil"]').tap()
  peer.locator('#chatHeader .chat-title').tap()
  expect(peer.locator('#upBanner')).to_be_visible()
  expect(peer.locator('#upUsername')).to_have_text('@qafoil')
  assert peer.locator('#upBanner').evaluate('el=>el.style.backgroundImage').find(img)>-1
  snap(peer,'reader-390')
  # Both community surfaces consume precisely the same 20 IDs and artwork.
  # Use an independently opened session so previous focus/overlays cannot help.
  def check_art(p,sel,id):
   art=p.locator(sel);expect(art).to_be_visible()
   v=int(id[1:])-1; sheet='/banner-plates/bureau-0'+str(v//5+1)+'.webp'
   expect(art).to_have_css('background-position-y',str((v%5)*25)+'%')
   assert sheet in art.evaluate('e=>getComputedStyle(e).backgroundImage')
   size=art.bounding_box();assert abs(size['width']/size['height']-4)<.18,(sel,size)
   ref=Image.open(ROOT/'public'/sheet.removeprefix('/')).convert('RGB').crop((0,170*(v%5),680,170*(v%5+1)))
   shot=Image.open(io.BytesIO(art.screenshot())).convert('RGB')
   ref=ref.resize(shot.size,Image.Resampling.LANCZOS)
   w,h=shot.size; crop=(int(.31*w),int(.20*h),int(.74*w),int(.78*h))
   flt=ImageFilter.GaussianBlur(2.5) # browser/Pillow subpixel sampling differs on fine engraved lines
   err=ImageStat.Stat(ImageChops.difference(shot.filter(flt).crop(crop),ref.filter(flt).crop(crop))).mean
   if max(err)>12:
    shot.save(tmp/'mismatch.png')
    if out:=os.environ.get('BANNER_PLATE_SHOT'):shot.save(Path(out).with_name('mismatch-'+sel.split()[-1].strip('#.')+'.png'))
   assert max(err)<=12,(sel,id,err)
   return art
  g=user('qafoil',390)
  g.locator('.tab-btn[data-tab="groups"]').tap();g.locator('#groups-tab [onclick="openCreateGroupModal()"]').tap()
  g.locator('#createGroupModal .mg-jacket summary').tap()
  gs=g.locator('#mgCreatePlate');assert gs.locator('option').count()==21
  gs.select_option('B19');check_art(g,'#mgCreatePreview','B19')
  gs.select_option('');expect(g.locator('#mgCreatePreview')).to_be_hidden()
  gs.select_option('B19');g.locator('#newGroupName').fill('Оттиск обсерватории')
  snap(g,'group-preview-390')
  g.locator('#mgSubmit').tap();g.locator('#inviteCodeModal .modal-close').tap()
  g.locator('#chatHeader .chat-title-wrap').tap()
  check_art(g,'#groupInfoModal .mg-banner-plate','B19');snap(g,'group-saved-390')
  c=user('qafoil',1280)
  c.locator('.tab-btn[data-tab="channels"]').tap();c.locator('#channels-tab .channel-create-btn').tap()
  c.locator('#createChannelModal .press-finishing summary').tap()
  cs=c.locator('#channelPlateInput');assert cs.locator('option').count()==21
  cs.select_option('B06');check_art(c,'#channelPlatePreview','B06')
  c.locator('#channelNameInput').fill('Архитектурный вестник');snap(c,'channel-preview-1280')
  c.locator('#createChannelModal button[type=submit]').tap()
  c.get_by_role('button',name='Открыть сведения о канале',exact=True).tap()
  check_art(c,'#channelProfileInner .cp-banner','B06');snap(c,'channel-saved-1280')
  # Delayed paint from a prior selection cannot replace a blank/unknown id.
  assert c.evaluate("""()=>{const el=document.createElement('span');el.style.backgroundColor='red';
   const api=MeshtBureauBanners;
   return api.apply(el,'B20')===true && api.apply(el,'')===false && !el.classList.contains('bureau-plate') && !el.style.getPropertyValue('--bureau-sheet') && el.style.backgroundColor==='red';
  }""")
  assert not errors,errors
  print('PASS 320/390 real clients; 320/390/430/1280 layout × 11 themes, 120 unique pixel previews, malformed data rejected, keyboard compare without write, group+channel shared cover selection/visible after save, retry, one lazy sheet on opening; undo, cancel without write, persist+reload and second-user-visible profile; saved URL',len(img),'bytes')
if __name__=='__main__':run()
