'use strict';
// Test-only Node preload. Lives outside public/ and is never imported by the application.
const fs = require('node:fs'), path = require('node:path');
const https = require('node:https'), http = require('node:http');
const { Writable, Readable } = require('node:stream');
const recipient = 'qamesht@example.invalid';
if (process.env.NODE_ENV !== 'test' || !/^mongodb:\/\/127\.0\.0\.1:\d+\/mesht_test_[0-9a-f]+$/.test(process.env.MONGODB_URI || '')) throw new Error('Loopback test only');
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function(port, callback) { return listen.call(this, Number(port), '127.0.0.1', callback); };
https.request = (opts, callback) => {
  if (opts.hostname !== 'api.resend.com' || opts.path !== '/emails' || opts.method !== 'POST') throw new Error('No external HTTPS in account tests');
  const chunks = [];
  const req = new Writable({ write(chunk, _, done) { chunks.push(chunk); done(); }, final(done) {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (body.to?.length !== 1 || body.to[0] !== recipient) throw new Error('Synthetic test recipient only');
      const code = body.html.match(/\b(\d{6})\b/);
      if (!code) throw new Error('No code in test message');
      fs.writeFileSync(path.join(process.env.QA_INBOX, 'code'), code[1], {mode:0o600});
      const response = Readable.from(['{"id":"local"}']); response.statusCode = 200; callback(response); done();
    } catch (e) { done(e); }
  }});
  req.setTimeout = () => req; return req;
};
