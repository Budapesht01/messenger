const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const p=require('../public/portrait-plates');
const art=require('../lib/sculpted-frames-v2.json');
test('1,000 different, round-tripping, inert SVG editions with independent ten-way layers',()=>{
 const ids=new Set();
 const fullLegacyHash=createHash('sha256');
 assert.deepEqual(p.names.map(n=>n.length),[10,10,10]);
 for(let a=0;a<10;a++)for(let b=0;b<10;b++)for(let c=0;c<10;c++){
  const k=[a,b,c],svg=p.image(k);
  assert.deepEqual(p.fromPath(p.path(k)),k);
  assert.doesNotMatch(svg,/<script|<foreignObject|<image\s|\son\w+=|\bhref=/i);
  ids.add(createHash('sha256').update(svg).digest('hex'));
  fullLegacyHash.update(svg);
 }
 assert.equal(ids.size,1000);
 assert.equal(fullLegacyHash.digest('hex'),'35b7979fef4820e94214092497ef573e646dc6cdb83c5bff3a567b76d0762f9b');
});
test('unknown or ill-typed editions cannot enter the renderer',()=>{
 for(const bad of [null,[-1,0,0],[1,10,4],[1,1,18],[1,,2],['1',2,3],[1,2],{},[1,1.3,1]])assert.throws(()=>p.image(bad),RangeError);
 for(const bad of ['/portraits/v2/1-2-8.svg','/portraits/v3/1-2-3.svg','/portraits/v2/1-2-3.svg\n','/portraits/v1/10-0-9.svg','a.svg','https://invalid/1-2-3.svg','/portraits/v1/1-1-2.svg?x=3'])assert.equal(p.fromPath(bad),null);
});

test('v2 is a finite series of 800 immutable portraits with only known WebP art',()=>{
 const ids=new Set();
 assert.equal(art.length,p.sculptedCount);assert.equal(p.sculptedCount,8);
 for(let a=0;a<10;a++)for(let b=0;b<10;b++)for(let c=0;c<8;c++){
  const k=[a,b,c+10],svg=p.image(k,art[c]);
  assert.equal(p.path(k),'/portraits/v2/'+[a,b,c].join('-')+'.svg');
  assert.deepEqual(p.fromPath(p.path(k)),k);
  assert.match(svg,/href="data:image\/webp;base64,UklGR/);
  assert.doesNotMatch(svg,/<script|<foreignObject|\son\w+=/i);
  assert.ok(svg.length<35_000);
  ids.add(createHash('sha256').update(svg).digest('hex'));
 }
 assert.equal(ids.size,800);
 assert.throws(()=>p.image([0,0,10],undefined),RangeError);
 assert.throws(()=>p.image([0,0,10],'not-a-WebP'),RangeError);
});
