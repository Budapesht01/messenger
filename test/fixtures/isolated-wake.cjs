'use strict';
// Local test-only preload: no caller-provided endpoints, mail always goes into a temp file.
const fs = require('node:fs'), http = require('node:http'), https = require('node:https');
const { Writable, Readable } = require('node:stream');
if (process.env.NODE_ENV !== 'test' || !/^mongodb:\/\/127\.0\.0\.1:\d+\/mesht_test_[0-9a-f]+$/.test(process.env.MONGODB_URI || '')) throw new Error('Loopback test only');
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function(port, cb) { return listen.call(this, Number(port), '127.0.0.1', cb); };
https.request = (opts, response) => {
  if (opts.hostname !== 'api.resend.com' || opts.path !== '/emails' || opts.method !== 'POST') throw new Error('External requests are blocked in test');
  const chunks = [];
  return new Writable({ write(chunk, _, done) { chunks.push(chunk); done(); }, final(done) {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (JSON.stringify(body.to) !== '["wake@example.invalid"]') throw new Error('Test mailbox only');
    fs.appendFileSync(process.env.QA_WAKE_LOG, JSON.stringify(body)+'\n',{mode:0o600});
    // Return only after a marker from the parent test, so it can prove DM delivery
    // and persistence happened while this response was still unavailable.
    if (process.env.QA_WAKE_FAIL === 'timeout') return; // Real app deadline must close the request.
    let ticks = 0;
    const poll = setInterval(()=>{
      if (!fs.existsSync(process.env.QA_WAKE_RELEASE)) {
        if (++ticks >= 400) { clearInterval(poll); done(new Error('Test provider was not released')); }
        return;
      }
      clearInterval(poll);
      const r=Readable.from(['{}']); r.statusCode=process.env.QA_WAKE_FAIL==='yes'?503:200;
      response(r); done();
    },25);
  }});
};
