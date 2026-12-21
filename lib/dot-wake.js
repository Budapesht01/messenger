'use strict';

const SUBJECT = '[Mesht] Budapeshtic: сигнал';
const BODY = 'Открой личный чат Budapeshtic в Mesht.';
const SENDER = 'Budapesht', RECIPIENT = 'Budapeshtic';
const GAP = 15_000, DAY = 86_400_000, MAX_PER_DAY = 40;
const objectId = value => {
  const raw = String(value ?? '');
  return raw.length === 24 && /^[a-f0-9]{24}$/.test(raw);
};
const addr = /^[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
function validMailbox(value) {
  return typeof value === 'string' && value.length <= 254 && value.split('@')[0].length <= 64 && addr.test(value) && !/\s/.test(value);
}
function validFrom(value) {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return false;
  const raw = value.match(/^[^<>]+ <([^<>]+)>$/)?.[1] || value;
  return validMailbox(raw) && raw.toLowerCase().endsWith('@notify.budapesht.org');
}

// Only called following a persisted DM, with server-side hydrated users and routing fields.
// No text, media, profile information, user-supplied headers or links enter the email.
function createDotWake({ env, send, warn = () => {}, now = () => performance.now(), later = setTimeout }) {
  const noop = () => {};
  if (env.MESHT_DOT_WAKE_ENABLED !== 'true') return noop;
  const from = env.MESHT_DOT_WAKE_SENDER_ID, to = env.MESHT_DOT_WAKE_RECIPIENT_ID;
  const mailbox = env.MESHT_DOT_WAKE_MAILBOX;
  if (!objectId(from) || !objectId(to) || from === to || !validMailbox(mailbox) ||
      !env.RESEND_API_KEY || !validFrom(env.RESEND_FROM)) {
    warn('Mesht wake: disabled (incomplete configuration).');
    return noop;
  }
  let pending = false, running = false, timer = null, last = -Infinity;
  let attempts = [];
  // One recent-ID ring, one flag and one timer, never a queue of messages.
  const seen = new Set();
  function pump() {
    if (!pending || running || timer) return;
    const t = now();
    attempts = attempts.filter(n => n > t - DAY);
    const next = Math.max(last + GAP, attempts.length >= MAX_PER_DAY ? attempts[0] + DAY : -Infinity);
    if (next > t) {
      timer = later(() => { timer = null; pump(); }, Math.ceil(next - t));
      timer.unref?.();
      return;
    }
    pending = false;
    running = true;
    last = t;
    attempts.push(t);
    // The calling socket never waits on the provider. A rejection is not retried:
    // later, distinct messages may trigger a new attempt; normal polling is the fallback.
    Promise.resolve().then(() => send(mailbox, SUBJECT, BODY))
      .catch(() => warn('Mesht wake: mail attempt failed.'))
      .finally(() => { running = false; pump(); });
  }
  return function afterDirect({ authenticated, sender, recipient, messageId, persistedFrom, persistedTo }) {
    if (persistedFrom !== SENDER || persistedTo !== RECIPIENT ||
        String(authenticated?._id) !== from || authenticated.username !== SENDER ||
        String(sender?._id) !== from || sender.username !== SENDER || !sender.emailVerified ||
        String(recipient?._id) !== to || recipient.username !== RECIPIENT || !recipient.emailVerified ||
        !sender.friends?.includes(RECIPIENT) || !recipient.friends?.includes(SENDER) || !objectId(messageId)) return;
    const key = String(messageId);
    if (seen.has(key)) return;
    if (seen.size === 128) seen.delete(seen.values().next().value);
    seen.add(key);
    pending = true;
    pump();
  };
}

module.exports = { createDotWake };
