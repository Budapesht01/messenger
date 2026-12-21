'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { identify } = require('../lib/uploads');
const { getIceConfig } = require('../lib/rtc');

test('image, audio and voice signatures are used rather than the upload name', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9lzmMAAAAASUVORK5CYII=', 'base64');
  assert.deepEqual(identify(png), ['png','image/png']);
  assert.deepEqual(identify(Buffer.from('RIFF0000WAVEfmt ')), ['wav','audio/wav']);
  assert.equal(identify(Buffer.from('a plain text document')), null);
});
test('TURN is optional; only temporary credentials reach a requesting client', async (t) => {
  const prev = ['TURN_KEY_ID','TURN_API_TOKEN'].map(k => process.env[k]);
  t.after(() => ['TURN_KEY_ID','TURN_API_TOKEN'].forEach((k,i) => { if (prev[i] === undefined) delete process.env[k]; else process.env[k] = prev[i]; }));
  delete process.env.TURN_KEY_ID; delete process.env.TURN_API_TOKEN;
  const base = await getIceConfig();
  assert.equal(base.relayAvailable, false);
  process.env.TURN_KEY_ID = 'fixture-id'; process.env.TURN_API_TOKEN = 'fixture-api-token';
  t.mock.method(global, 'fetch', async (_url, cfg) => {
    assert.equal(cfg.redirect, 'error');
    assert.equal(JSON.parse(cfg.body).ttl, 7200);
    return { ok: true, json: async () => ({ iceServers: [{ urls: ['turn:relay.example.test:3478','turn:relay.example.test:53'], username: 'temporary-user', credential: 'temporary-credential' }] }) };
  });
  const result = await getIceConfig();
  assert.equal(result.relayAvailable, true);
  assert.deepEqual(result.iceServers[0].urls, ['turn:relay.example.test:3478']);
  assert.ok(!JSON.stringify(result).includes(process.env.TURN_API_TOKEN));
  global.fetch.mock.mockImplementation(async () => ({ ok: false }));
  assert.deepEqual(await getIceConfig(), base);
});
