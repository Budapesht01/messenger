'use strict';
const FALLBACK = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], relayAvailable: false };

// The browser only receives scoped, expiring ICE credentials. Never serve the provider key or token.
// Provider contract: https://developers.cloudflare.com/realtime/turn/generate-credentials/
async function getIceConfig() {
  const { TURN_KEY_ID: id, TURN_API_TOKEN: token } = process.env;
  if (!id || !token) return FALLBACK;
  try {
    const response = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(id) + '/credentials/generate-ice-servers', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3500),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 7200 })
    });
    if (!response.ok) return FALLBACK;
    const { iceServers } = await response.json();
    if (!Array.isArray(iceServers)) return FALLBACK;
    const clean = [];
    for (const s of iceServers) {
      const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(u => typeof u === 'string' && /^(stun|turn|turns):/i.test(u) && !/:53(?:\?|$)/.test(u));
      if (!urls.length) continue;
      const auth = typeof s.username === 'string' && typeof s.credential === 'string' && s.username && s.credential;
      const safe = auth ? urls : urls.filter(u => /^stun:/i.test(u));
      if (safe.length) clean.push(auth ? { urls: safe, username: s.username, credential: s.credential } : { urls: safe });
    }
    const relayAvailable = clean.some(s => s.urls.some(u => /^turns?:/i.test(u)));
    return relayAvailable ? { iceServers: clean, relayAvailable } : FALLBACK;
  } catch { return FALLBACK; }
}
module.exports = { getIceConfig };
