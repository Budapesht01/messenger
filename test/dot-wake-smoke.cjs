'use strict';
// Disposable local Mongo and actual server.js (including HTTP + Socket.IO).
// MONGOD_BIN=/path/to/local/mongod node test/dot-wake-smoke.cjs
const assert=require('node:assert/strict'), fs=require('node:fs/promises'), net=require('node:net');
const {spawn}=require('node:child_process'), {once}=require('node:events');
const {setTimeout:sleep}=require('node:timers/promises');
const {randomUUID,randomBytes}=require('node:crypto'), path=require('node:path'), os=require('node:os');
const {MongoClient,ObjectId}=require('mongoose').mongo;
const bcrypt=require('bcrypt');
const root=path.resolve(__dirname,'..'), bin=process.env.MONGOD_BIN;
if (!bin) throw new Error('Set MONGOD_BIN to a local MongoDB server executable.');
const sockets = new Set();
const scratch=async()=>fs.mkdtemp(path.join(os.tmpdir(),'mesht-wake-test-'));
async function localPort(){ const s=net.createServer(); s.listen(0,'127.0.0.1'); await once(s,'listening'); const p=s.address().port; await new Promise(r=>s.close(r)); return p;}
async function until(f,label,max=200){for(let i=0;i<max;i++){ const v=await f();if(v)return v;await sleep(25);}throw new Error('Timeout: '+label);}
async function stop(p){if(!p||p.exitCode!==null||p.signalCode)return;const done=once(p,'exit');p.kill();await done;}
async function wsClient(base,token){
  const ws=new WebSocket(base.replace('http:','ws:')+'/socket.io/?EIO=4&transport=websocket');sockets.add(ws);
  const items=[];
  ws.addEventListener('message',e=>{
    if(e.data==='2'){ws.send('3');return;}
    if(e.data.startsWith('0')){ws.send('40'+JSON.stringify({token}));return;}
    if(e.data.startsWith('42')) items.push(JSON.parse(e.data.slice(2)));
  });
  const next=async(name)=>until(()=>{const i=items.findIndex(v=>v[0]===name);return i<0?null:items.splice(i,1)[0][1];},name);
  await next('history');
  return {next,send:(name,data)=>ws.send('42'+JSON.stringify([name,data]))};
}
async function run(){
 const tmp=await scratch(), database='mesht_test_'+randomUUID().replaceAll('-',''), pass='synthetic-'+randomUUID();
 const mongoport=await localPort(), mUri='mongodb://127.0.0.1:'+mongoport+'/'+database;
 const appPath=path.join(root,'server.js'), fixture=path.join(__dirname,'fixtures','isolated-wake.cjs'), mailLog=path.join(tmp,'outbox'), release=path.join(tmp,'release');
 const localEnv={PATH:process.env.PATH, ...(process.env.NODE_PATH?{NODE_PATH:process.env.NODE_PATH}:{})};
 let mongod,app,client; const secret=randomBytes(32).toString('hex');
 const ids=Object.fromEntries(['Budapesht','Budapeshtic','Other'].map(n=>[n,new ObjectId()]));
 async function clearApp(){for(const ws of sockets){try{ws.close()}catch{}} sockets.clear();await stop(app);app=null;}
 try{
  await fs.mkdir(path.join(tmp,'db'));
  mongod=spawn(bin,['--dbpath',path.join(tmp,'db'),'--port',String(mongoport),'--bind_ip','127.0.0.1','--nounixsocket'],{stdio:'ignore',env:localEnv});
  client=new MongoClient(mUri,{serverSelectionTimeoutMS:8000});await client.connect();
  const db=client.db(), users=db.collection('users'),groups=db.collection('groups'), messages=db.collection('messages');
  const hash=await bcrypt.hash(pass,4);
  await users.insertMany(Object.entries(ids).map(([username,_id])=>({_id,username,email:username.toLowerCase()+'@example.invalid',emailVerified:true,password:hash,tokenVersion:0,friends:Object.keys(ids).filter(n=>n!==username)})));
  const gid=(await groups.insertOne({name:'local',owner:'Budapesht',members:Object.keys(ids),type:'private'})).insertedId;
  const before=(await messages.insertOne({from:'Budapesht',to:'Budapeshtic',groupId:null,text:'fixture',deleted:false,readBy:[],timestamp:new Date()})).insertedId;
  const cases=['reader','quote','attachment','forward','missing-key','off','provider-failure','provider-timeout'];
  for(const kind of cases){
   await fs.writeFile(mailLog,'');await fs.rm(release,{force:true});
   const port=await localPort(),base='http://127.0.0.1:'+port;
   const env={...localEnv,PORT:String(port),NODE_ENV:'test',SITE_URL:base,MONGODB_URI:mUri,JWT_SECRET:secret,DOTENV_CONFIG_PATH:os.devNull,
     RESEND_API_KEY:kind==='missing-key'?'':'synthetic', RESEND_FROM:'Mesht <test@notify.budapesht.org>',MESHT_DOT_WAKE_ENABLED:kind==='off'?'false':'true',
     MESHT_DOT_WAKE_MAILBOX:'wake@example.invalid',MESHT_DOT_WAKE_SENDER_ID:String(ids.Budapesht),MESHT_DOT_WAKE_RECIPIENT_ID:String(ids.Budapeshtic),
     QA_WAKE_LOG:mailLog,QA_WAKE_RELEASE:release,QA_WAKE_FAIL:kind==='provider-failure'?'yes':kind==='provider-timeout'?'timeout':'no'};
   let log='';app=spawn(process.execPath,['--require',fixture,appPath],{cwd:tmp,env,stdio:['ignore','pipe','pipe']});
   for(const p of [app.stdout,app.stderr]) p.on('data',v=>{log+=v});
   await until(async()=>{try{return (await fetch(base+'/healthz')).ok}catch{return false}},'local /healthz');
   const http=async(p,data,token)=>{
      const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
      assert.equal(r.status,200,p);return r.json();
   };
   const tokens={};for(const username of Object.keys(ids))tokens[username]=(await http('/api/login',{email:username+'@example.invalid',password:pass})).token;
   const a=await wsClient(base,tokens.Budapesht), b=await wsClient(base,tokens.Budapeshtic);
   const sendDM=async(sock,payload)=>{sock.send('send_message',payload);return sock.next('private_message');};
   if(kind==='reader'){
     const c=await wsClient(base,tokens.Other);
     const dm=await sendDM(c,{to:'Budapeshtic',from:'Budapesht',senderId:String(ids.Budapesht),text:'synthetic-other'});
     assert.equal(dm.from,'Other');await b.next('private_message');
     await sendDM(b,{to:'Budapesht',text:'synthetic-outbound'}); await a.next('private_message');
     await sendDM(a,{to:'Other',text:'synthetic-other-room'}); await c.next('private_message');
     a.send('send_group_message',{groupId:String(gid),text:'group'}); await a.next('group_message');
     a.send('edit_message',{messageId:before.toString(),newText:'edited'}); await a.next('message_edited');
     const ch=await http('/api/channels',{name:'test-channel'},tokens.Budapesht);
     await http('/api/channels/'+ch._id+'/posts',{text:'post'},tokens.Budapesht);
     await http('/api/messages/forward',{messageId:String(before),groupId:String(gid)},tokens.Budapesht);
     await sleep(120);assert.equal(await fs.readFile(mailLog,'utf8'),'');
   }
   const text='private-'+kind;
   let id;
   if(kind==='forward'){
     id=(await http('/api/messages/forward',{messageId:String(before),to:'Budapeshtic'},tokens.Budapesht))._id;
   }else{
     const payload={to:'Budapeshtic',...(kind==='attachment'?{imageUrl:'/uploads/fixture.png'}:{text})};
     if(kind==='quote')payload.replyTo={from:'Budapeshtic',text:'quoted-private',messageId:String(before)};
     id=(await sendDM(a,payload))._id;
   }
   const delivered=await b.next('private_message');assert.equal(delivered._id,id);
   assert.ok(await messages.findOne({_id:new ObjectId(id),from:'Budapesht',to:'Budapeshtic',groupId:null}));
   if(kind==='off'|| kind==='missing-key'){await sleep(120);assert.equal(await fs.readFile(mailLog,'utf8'),'');}
   else {
     const out=await until(()=>fs.readFile(mailLog,'utf8'),'synthetic mail');
     const one=JSON.parse(out.trim());assert.deepEqual(one,{from:env.RESEND_FROM,to:[env.MESHT_DOT_WAKE_MAILBOX],subject:'[Mesht] Budapeshtic: сигнал',html:'Открой личный чат Budapeshtic в Mesht.'});
     // Previous awaits completed without the provider ever answering.
     await fs.writeFile(release,'ok');
     if(kind==='provider-failure' || kind==='provider-timeout'){
       await until(()=>log.includes('Mesht wake: mail attempt failed.'),'protected failure',500);
       await sendDM(a,{to:'Budapeshtic',text:'still works'});await b.next('private_message');
       assert.ok((await fetch(base+'/healthz')).ok);
     }
     await sleep(80);assert.equal((await fs.readFile(mailLog,'utf8')).trim().split('\n').length,1);
   }
   console.log('PASS actual Mesht:',kind);
   await clearApp();
  }
 }finally{await clearApp();if(client)await client.close();await stop(mongod);await fs.rm(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
