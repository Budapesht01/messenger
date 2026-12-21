'use strict';
// Point to a disposable mongod on localhost. No provider, DNS, physical media devices or external email involved.
const { MongoClient } = require('mongoose').mongo;
const { randomUUID, randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const port = Number(process.env.LOCAL_MONGO_PORT || 27017);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid loopback test port');
const uri = 'mongodb://127.0.0.1:' + port + '/mesht_smoke_' + randomUUID().replaceAll('-','');
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
const secret = randomBytes(32).toString('hex');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9lzmMAAAAASUVORK5CYII=', 'base64');
let app;
async function stop() {
  const p = app; app = null;
  if (!p || p.exitCode !== null || p.signalCode) return;
  const done = once(p, 'exit'); p.kill(); await done;
}
async function run() {
  await client.connect();
  const http = net.createServer();
  http.listen(0,'127.0.0.1'); await once(http,'listening');
  const appPort = http.address().port; await new Promise(resolve => http.close(resolve));
  const origin = 'http://127.0.0.1:' + appPort;
  async function start() {
    app = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname,'..'), stdio: 'ignore',
      env: { PATH: process.env.PATH, NODE_ENV:'test', DOTENV_CONFIG_PATH:require('node:os').devNull, MONGODB_URI:uri, JWT_SECRET:secret, PORT:String(appPort), SITE_URL:origin } });
    for (let i=0;i<100;i++) {
      if (app.exitCode !== null) throw new Error('App exited before ready');
      try { if ((await fetch(origin + '/healthz', { signal: AbortSignal.timeout(700) })).ok) return; } catch {}
      await new Promise(r=>setTimeout(r,100));
    }
    throw new Error('Readiness timeout');
  }
  await start();
  await client.db().collection('users').insertOne({ username:'tester', email:'tester@example.invalid', emailVerified:true, tokenVersion:0 });
  const token = jwt.sign({username:'tester',tokenVersion:0},secret,{expiresIn:'2m'});
  const data = new FormData(); data.append('image', new Blob([png],{type:'image/png'}),'one.png');
  const upload = await fetch(origin+'/api/upload',{method:'POST',headers:{Authorization:'Bearer '+token},body:data});
  assert.equal(upload.status,200);
  const {imageUrl} = await upload.json(); assert.match(imageUrl,/^\/uploads\/[\w-]+\.png$/);
  assert.equal(await client.db().collection('meshtUploads.files').countDocuments({filename:imageUrl.split('/').pop()}),1);
  assert.ok(await client.db().collection('meshtUploads.chunks').countDocuments() > 0);
  await stop(); await start();
  const file = await fetch(origin+imageUrl);
  assert.equal(file.status,200); assert.equal(file.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),png);
  const range = await fetch(origin+imageUrl,{headers:{Range:'bytes=0-7'}});
  assert.equal(range.status,206); assert.deepEqual(Buffer.from(await range.arrayBuffer()),png.subarray(0,8));
  const head = await fetch(origin+imageUrl,{method:'HEAD'}); assert.equal(Number(head.headers.get('content-length')),png.length);
  console.log('PASS: /healthz, authenticated image POST, Mongo GridFS bytes, app restart, byte-for-byte GET, HEAD and range.');
}
run().catch(e=>{ console.error(e.message);process.exitCode=1; }).finally(async()=>{
  await stop();
  try { await client.db().dropDatabase(); } finally { await client.close(); }
});
