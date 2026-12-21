const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const p=require('../public/portrait-plates');
test('1,000 different, round-tripping, inert SVG editions with independent ten-way layers',()=>{
 const ids=new Set();
 assert.deepEqual(p.names.map(n=>n.length),[10,10,10]);
 for(let a=0;a<10;a++)for(let b=0;b<10;b++)for(let c=0;c<10;c++){
  const k=[a,b,c],svg=p.image(k);
  assert.deepEqual(p.fromPath(p.path(k)),k);
  assert.doesNotMatch(svg,/<script|<foreignObject|<image\s|\son\w+=|\bhref=/i);
  ids.add(createHash('sha256').update(svg).digest('hex'));
 }
 assert.equal(ids.size,1000);
});
test('unknown or ill-typed editions cannot enter the renderer',()=>{
 for(const bad of [null,[-1,0,0],[1,10,4],['1',2,3],[1,2],{},[1,1.3,1]])assert.throws(()=>p.image(bad),RangeError);
 for(const bad of ['/portraits/v2/1-2-3.svg','/portraits/v1/10-0-9.svg','a.svg','https://invalid/1-2-3.svg','/portraits/v1/1-1-2.svg?x=3'])assert.equal(p.fromPath(bad),null);
});
