'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const marks = require('../lib/community-marks');
const portraits = require('../public/portrait-plates');

test('3,000 unique, inert three-layer marks, scoped by kind', async () => {
  const set = new Set();
  for (const kind of ['user','group','channel']) {
    assert.ok(marks.accept(marks.defaultValue(kind),kind));
    for (let i=0; i<1000; i++) {
      const key = String(i).padStart(3,'0').split('').map(Number);
      const path = marks.path(kind,key);
      assert.deepEqual(marks.parse(path),{kind,key});
      assert.ok(marks.accept(path,kind));
      assert.ok(!marks.accept(path,kind==='user'?'group':'user'));
      const svg = marks.image(kind,key);
      assert.doesNotMatch(svg, /<script|<foreignObject|<image\s|\son\w+=|\bhref=|NaN|undefined/i);
      set.add(svg);
      if (i%111===0) {
        const image=await sharp(Buffer.from(svg)).png().toBuffer({resolveWithObject:true});
        assert.equal(image.info.width,160);
      }
    }
  }
  assert.equal(set.size,3000);
});

test('legacy images, flags and sequences are retained, external and malformed sources rejected', async () => {
  for (let n=0; n<1800; n++) {
    const path=portraits.path([Math.floor(n/180), Math.floor(n/18)%10, n%18]);
    assert.ok(marks.accept(path,'user'));
    assert.ok(!marks.accept(path,'channel'));
  }
  for(const s of ['✉','😀','☃️','👨‍👨‍👦','👩🏽‍🚀','🇫🇷','1️⃣']) assert.ok(marks.accept(s,'user'),s);
  for(const type of ['png','jpeg','webp']) {
    const img=await sharp({create:{width:12,height:12,channels:3,background:'red'}})[type]().toBuffer();
    assert.ok(marks.accept('data:image/'+type+';base64,'+img.toString('base64'),'user'));
  }
  const v=marks.defaultValue('user');
  for(const bad of [null,1,[v],{},v+'\n',v+'?bad',v+'#',v.replace('0-','10-'),v.replace('v1','v2'),v+' onerror=x','https://invalid','//invalid','/uploads/test','<img>', 'abc', '😀😀', 'data:image/svg+xml;base64,YQ==','data:image/png;base64,'+'a'.repeat(48)]) {
    assert.equal(marks.accept(bad,'user'),false,String(bad));
  }
  for(const bad of [['0',0,0],[10,1,1],[0,0,-1],[0,0,1.3],[1,,1],null]) assert.throws(()=>marks.image('group',bad),RangeError);
  assert.throws(()=>marks.image('__proto__',[1,2,3]),RangeError);
});

test('legacy Mesht media is display-only, restricted to actual raster filenames',()=>{
 for(const old of ['/uploads/1701234567890_a1b2c3.png','/uploads/47087a1e-e06a-4322-b035-a4b218edcc89.jpg']){
  assert.ok(marks.legacyUpload(old));
  for (const kind of ['user','channel','group']) assert.equal(marks.accept(old,kind),false);
 }
 for(const v of ['/uploads/file.png','//uploads/1701234567890_a1b2c3.png','/uploads/1701234567890_a1b2c3.svg',
  '/uploads/1701234567890_a1b2c3.png?x=1', '/uploads/1701234567890_a1b2c3.png\n','https://invalid/1701234567890_a1b2c3.png'])
  assert.equal(marks.legacyUpload(v),false);
});
