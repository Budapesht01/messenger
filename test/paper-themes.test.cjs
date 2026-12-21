// Run: node --test test/paper-themes.test.cjs  (built-in Node modules only)
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const themeSource = readFileSync(path.join(__dirname, '../public/paper-themes.js'), 'utf8');
function browser(initial, blocked=false) {
  const storage=new Map(initial); const listeners={}; const window={addEventListener:(ev,cb)=>listeners[ev]=cb};
  const meta={setAttribute:(key,value)=>meta[key]=value};
  const document={documentElement:{dataset:{}},getElementById:()=>meta,querySelectorAll:()=>cards};
  const localStorage={getItem:(key)=>{if(blocked)throw Error();return storage.get(key)??null;},setItem:(key,v)=>{if(blocked)throw Error();storage.set(key,v);}};
  const cards=['paper','archive','paper','archive'].map(theme=>({dataset:{theme},setAttribute(key,v){this[key]=v;},classList:{toggle(){}}}));
  vm.runInNewContext(themeSource,{document,window,localStorage});
  return {api:window.MeshtThemes,root:document.documentElement.dataset,meta,storage,cards,listeners};
}
test('Paper default for missing/unknown preference; reading never overwrites unrelated data',()=>{
  const fresh=browser([['ownBanner','#337766']]);assert.equal(fresh.root.theme,'paper');assert.equal(fresh.storage.has('theme'),false);assert.equal(fresh.storage.get('ownBanner'),'#337766');
  for(const id of ['unknown','toString','__proto__']) {const state=browser([['theme',id]]);assert.equal(state.root.theme,'paper');assert.equal(state.meta.content,'#f4ebd9');}
});
test('all 11 explicit IDs survive refresh; both settings pickers and system chrome update together',()=>{
  const ids=['paper','manuscript','archive','cyanotype','binding','dark','light','aurora','ember','forest','rose'];
  assert.deepEqual(Array.from(browser().api.themes,x=>x.id),ids);
  for (const id of ids) {const state=browser([['theme',id]]);assert.equal(state.root.theme,id);assert.match(state.meta.content,/^#[a-f0-9]{6}$/);}
  const s=browser([['ownBanner','#112233']]);s.api.select('archive');assert.equal(s.storage.get('theme'),'archive');assert.equal(s.storage.get('ownBanner'),'#112233');assert.deepEqual(s.cards.map(c=>c['aria-pressed']),['false','true','false','true']);
  s.storage.set('theme','manuscript');s.listeners.storage({key:'theme'});assert.equal(s.root.theme,'manuscript');
});
test('switcher tolerates unavailable preference storage without losing the choice for this page',()=>{
  const b=browser([],true);b.api.select('cyanotype');assert.equal(b.root.theme,'cyanotype');assert.equal(b.meta.content,'#102e53');
});
