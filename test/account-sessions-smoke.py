"""Loopback exclusive. MONGOD_BIN=... BROWSER_BIN=... python test/account-sessions-smoke.py"""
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
   c=b.new_context(viewport={'width':width,'height':750},service_workers='block',reduced_motion='reduce')
   c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort());c.add_init_script("localStorage.setItem('onboardingDone','1')")
   p=c.new_page();p.goto(base);p.locator('#loginEmail').fill(name+'@example.invalid');p.locator('#loginPassword').fill(env['QA_PASSWORD']);p.locator('#loginForm').get_by_text('Войти',exact=True).click();p.wait_for_function('socket?.connected === true');return p
  a=user('qafoil',390);other=user('qafoil',320);peer=user('qaink',390)
  old=other.evaluate("localStorage.token")
  sibling=a.context.new_page();sibling.goto(base);sibling.wait_for_function('socket?.connected === true')
  a.locator('#burgerBtn').click();a.locator('#burgerDropdown button[onclick*="openSettingsPanel"]').click();a.locator('#accountPassBtn').click()
  expect(a.locator('#apEmail')).to_have_text('qafoil@example.invalid');expect(a.locator('#apCount')).to_have_text('3')
  a.locator('#apPassword').fill('notmypassword');a.locator('#apSubmit').click();expect(a.locator('#apFeedback')).to_have_text('Неверный текущий пароль')
  expect(other.locator('#chat')).to_be_visible();a.locator('#apPassword').fill(env['QA_PASSWORD']);a.locator('#apSubmit').click()
  expect(a.locator('#apFeedback')).to_contain_text('Остальные сеансы завершены');expect(a.locator('#apCount')).to_have_text('1')
  expect(sibling.locator('#loginForm')).to_be_visible();expect(other.locator('#loginForm')).to_be_visible();expect(peer.locator('#chat')).to_be_visible()
  assert other.request.get(base+'/api/me',headers={'Authorization':'Bearer '+old}).status==403
  assert a.evaluate("async()=>(await fetch('/api/me',{headers:{authorization:'Bearer '+localStorage.token}})).status")==200
  a.locator('#apClose').click();a.reload();a.wait_for_function('socket?.connected === true');expect(a.locator('#chat')).to_be_visible()
  peer.locator('[data-chat-key="dm_qafoil"]').click();peer.locator('#messageInput').fill('после закрытия сеансов');peer.locator('#sendBtn').click();expect(a.locator('#dmNotice')).to_be_visible()
  print('PASS 320/390px: live count, owner-only email, wrong password, other client logged out, old bearer invalidated, current remains and receives DM, unrelated friend stays signed in')
if __name__=='__main__':run()
