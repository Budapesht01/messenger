'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDotWake } = require('../lib/dot-wake');
const a = 'a'.repeat(24), b = 'b'.repeat(24);
const env = { MESHT_DOT_WAKE_ENABLED: 'true', MESHT_DOT_WAKE_SENDER_ID: a, MESHT_DOT_WAKE_RECIPIENT_ID: b,
  MESHT_DOT_WAKE_MAILBOX: 'wake@example.invalid', RESEND_API_KEY: 'synthetic', RESEND_FROM: 'Mesht <robot@notify.budapesht.org>' };
const sender = {_id:a, username:'Budapesht', emailVerified:true, friends:['Budapeshtic']};
const recipient = {_id:b, username:'Budapeshtic', emailVerified:true, friends:['Budapesht']};
const event = n => ({ authenticated:sender, sender, recipient, messageId:n.toString(16).padStart(24,'0'), persistedFrom:sender.username, persistedTo:recipient.username });
const turn = () => new Promise(resolve => setImmediate(resolve));
function harness(opts = {}) {
  let t = 0, timer;
  const calls = [], warnings = [];
  const cb = createDotWake({env, send: async (...args) => { calls.push(args); }, warn: m => warnings.push(m), now:() => t,
    later:(f,ms) => { assert.equal(timer,undefined); timer = {f,when:t + ms}; return {unref() {}}; }, ...opts });
  return { cb, calls, warnings, async advance(n) {t += n; if (timer && t >= timer.when) { const f=timer.f; timer=undefined; f(); } await turn();} };
}
test('exact authenticated and persisted pair only, and only while they are verified mutual friends', async () => {
  const h=harness();
  const variants = [
    {authenticated:{...sender, _id:b}}, {authenticated:recipient}, {sender:{...sender,_id:b}}, {recipient:{...recipient,_id:a}},
    {sender:{...sender,username:'budapesht'}}, {recipient:{...recipient,username:'budapeshtic'}},
    {sender:{...sender,emailVerified:false}}, {recipient:{...recipient,emailVerified:false}},
    {sender:{...sender,friends:[]}}, {recipient:{...recipient,friends:[]}}, {recipient:null},
    {persistedFrom:'Other'}, {persistedTo:'Group'}, {messageId:'1234'},
  ];
  for (const [i,v] of variants.entries()) h.cb({...event(i+1),...v});
  await turn(); assert.deepEqual(h.calls,[]);
  h.cb({...event(20), userContent:'PRIVATE', from:'fake'}); await turn();
  assert.deepEqual(h.calls,[['wake@example.invalid', '[Mesht] Budapeshtic: сигнал','Открой личный чат Budapeshtic в Mesht.']]);
});
test('disabled, missing credentials, bad or duplicate identity, malformed mailbox and unapproved sender fail closed', async () => {
  for (const change of [{MESHT_DOT_WAKE_ENABLED:''},{MESHT_DOT_WAKE_ENABLED:'1'},{MESHT_DOT_WAKE_RECIPIENT_ID:''},
    {MESHT_DOT_WAKE_SENDER_ID:b},{MESHT_DOT_WAKE_SENDER_ID:a+'\n'},{MESHT_DOT_WAKE_SENDER_ID:'invalid'},{RESEND_API_KEY:''},{RESEND_FROM:'a@elsewhere.invalid'},
    {RESEND_FROM:'a@notify.budapesht.org\r\nX: test'}, {MESHT_DOT_WAKE_MAILBOX:'first@a.test,second@a.test'},{MESHT_DOT_WAKE_MAILBOX:'a@b.test\n'}]) {
    const h=harness({env:{...env,...change}}); h.cb(event(1)); await turn(); assert.equal(h.calls.length,0);
  }
});
test('one leading and at most one trailing signal, repeated IDs have no effect', async () => {
  const h=harness(); h.cb(event(1)); h.cb(event(1)); await turn(); await h.advance(15_000); assert.equal(h.calls.length,1);
  h.cb(event(2)); await turn(); for(let n=3;n<100;n++) h.cb(event(n));
  await h.advance(14_999); assert.equal(h.calls.length,2);
  await h.advance(1); assert.equal(h.calls.length,3); await h.advance(15_000); assert.equal(h.calls.length,3);
});
test('40 attempts per rolling day, bounded carry-over, failure does not leak or retry', async () => {
  const h=harness(); for(let n=1;n<100;n++){h.cb(event(n)); await h.advance(60_000);}
  assert.equal(h.calls.length,40); await h.advance(86_400_000); assert.equal(h.calls.length,41);
  const errors=harness({send:async()=>{throw new Error('test-private-data')}});
  assert.doesNotThrow(()=>errors.cb(event(1))); await turn(); await errors.advance(86_400_000);
  assert.deepEqual(errors.warnings,['Mesht wake: mail attempt failed.']);
});
