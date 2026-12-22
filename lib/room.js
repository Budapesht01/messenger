'use strict';

const { randomUUID } = require('node:crypto');
const rateLimit = require('express-rate-limit');

const kinds = new Set(['note', 'photo', 'record', 'gift', 'plant', 'lamp', 'chair', 'moment']);
const required = new Set(['note', 'record', 'moment']);
const validId = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
const validCell = n => Number.isInteger(n) && n >= 0 && n < 5;
const empty = () => ({ status: 'none', roomId: null, version: 0, items: [], peerHere: false });
const denied = res => res.status(403).json({ error: 'Комната доступна только двум друзьям.' });
const invalid = res => res.status(400).json({ error: 'Проверьте предмет, текст и свободное место.' });
const stale = res => res.status(409).json({ error: 'Комната изменилась. Обновите её и повторите действие.' });
const unavailable = res => res.status(503).json({ error: 'Комната временно недоступна.' });

const photoPrefix = 'data:image/jpeg;base64,';
const photoLimit = 60 * 1024;
async function thumbnail(value) {
  if (typeof value !== 'string' || value.length > photoPrefix.length + photoLimit * 4 / 3 ||
      !value.startsWith(photoPrefix)) return null;
  const encoded = value.slice(photoPrefix.length);
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 4 || bytes.toString('base64') !== encoded ||
      bytes.readUInt16BE(0) !== 0xffd8 || bytes[2] !== 0xff || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;
  try {
    const sharp = require('sharp');
    const image = sharp(bytes, { limitInputPixels: 640 * 640, failOn: 'warning' });
    const { format, width, height, pages } = await image.metadata();
    if (format !== 'jpeg' || width > 640 || height > 640 || pages > 1) return null;
    // Never serve input bytes, EXIF, profiles, filenames, or links to public uploads.
    const preview = await image.rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78 }).toBuffer();
    if (preview.length > photoLimit) return null;
    return photoPrefix + preview.toString('base64');
  } catch { return null; }
}

function registerRooms({ app, io, mongoose, User, authenticateJWT, enabled = true }) {
  // One atomic Mongo document per unordered pair. A fresh, random roomId on
  // every invitation prevents delayed writes or consent crossing generations.
  const item = new mongoose.Schema({
    id: String, kind: String, text: String, x: Number, y: Number,
    photo: String, author: String, createdAt: Date
  }, { _id: false });
  const Room = mongoose.model('Room', new mongoose.Schema({
    _id: String,
    roomId: { type: String, unique: true },
    members: { type: [String], index: true }, // inviter first
    names: [String],
    active: { type: Boolean, default: false },
    version: { type: Number, default: 1 },
    items: [item]
  }, { versionKey: false }));
  const key = (a, b) => [String(a), String(b)].sort().join(':');
  const status = (room, uid) => room.active ? 'active' : room.members[0] === uid ? 'outgoing' : 'incoming';
  let processingPhotos = 0;

  const cleanup = {
    async dropFriend(account, peer) {
      const room = await Room.findOneAndDelete({ members: String(account._id), names: peer }).select('-items').lean();
      if (enabled && room) publish(room, true);
    },
    async dropAccount(account) {
      const query = { members: String(account._id) };
      const rooms = await Room.find(query).select('-items').lean();
      await Room.deleteMany(query);
      if (enabled) for (const room of rooms) publish(room, true);
    }
  };

  // Release switch, not a downgrade: account identity and revocation hooks stay active.
  if (!enabled) {
    app.use('/api/room', (_req, res) =>
      res.set('Cache-Control', 'private, no-store').status(404).json({ error: 'ROOM недоступна.' }));
    io.on('connection', socket => {
      socket.on('room_presence', (_data, cb) => { if (typeof cb === 'function') cb({ ok: false }); });
    });
    return cleanup;
  }

  // Presence lives only in the authenticated sockets of this Mesht instance.
  // Multiple tabs count once. Joining a DM or opening ROOM never opts anyone in.
  function sessions(uid) {
    const ids = io.sockets.adapter.rooms.get('user:' + uid) || [];
    return Array.from(ids, id => io.sockets.sockets.get(id))
      .filter(s => s?.connected && String(s.user._id) === uid && s.sessionExpires > Date.now());
  }
  const present = (uid, roomId) => sessions(uid).some(s => s.roomState?.here?.roomId === roomId);
  function tellPeer(peerId, roomId, here) {
    for (const socket of sessions(peerId)) socket.emit('room_presence', { roomId, here });
  }
  function leave(socket, roomId, silent = false) {
    const state = socket.roomState;
    if (!roomId || state.pending?.roomId === roomId) state.pending = null;
    const previous = state.here;
    if (!previous || (roomId && previous.roomId !== roomId)) return;
    state.here = null;
    clearTimeout(state.timer);
    if (!silent && !present(String(socket.user._id), previous.roomId))
      tellPeer(previous.peerId, previous.roomId, false);
  }
  function publish(room, removed = false) {
    room.members.forEach((uid, index) => {
      const change = {
        peer: room.names[1 - index], status: removed ? 'none' : status(room, uid),
        roomId: room.roomId, version: room.version + (removed ? 1 : 0)
      };
      for (const socket of sessions(uid)) {
        if (removed) leave(socket, room.roomId, true);
        socket.emit('room_changed', change);
      }
    });
  }

  // Check both directions by immutable ID, including on socket opt-in.
  async function stillFriends(room, actor) {
    const members = room.members.map((id, i) => {
      const match = { _id: id, username: room.names[i], friends: room.names[1 - i] };
      if (id === String(actor._id)) match.tokenVersion = actor.tokenVersion || { $in: [null, 0] };
      return match;
    });
    return await User.countDocuments({ $or: members }) === 2;
  }
  io.on('connection', socket => {
    const uid = String(socket.user._id);
    const state = socket.roomState = { here: null, pending: null, nextJoin: 0 };
    socket.on('disconnect', () => leave(socket));
    socket.on('room_presence', async (data, cb) => {
      const ack = ok => { if (typeof cb === 'function') cb({ ok }); };
      if (!validId(data?.roomId) || typeof data.here !== 'boolean') return ack(false);
      const { roomId } = data;
      // Do not throttle leaving. Invalidate an in-flight opt-in synchronously.
      if (!data.here) {
        leave(socket, roomId);
        return ack(true);
      }
      if (Date.now() < state.nextJoin || socket.sessionExpires <= Date.now()) return ack(false);
      state.nextJoin = Date.now() + 350;
      const attempt = state.pending = { roomId };
      try {
        const room = await Room.findOne({ roomId, members: uid, active: true }).select('-items').lean();
        if (!room || !await stillFriends(room, socket.user) || !socket.connected ||
            state.pending !== attempt || socket.sessionExpires <= Date.now()) return ack(false);
        const peerId = room.members.find(id => id !== uid);
        if (state.here?.roomId !== roomId) {
          leave(socket);
          const alreadyHere = present(uid, roomId);
          state.here = { roomId, peerId };
          state.timer = setTimeout(() => leave(socket), socket.sessionExpires - Date.now());
          if (!alreadyHere) tellPeer(peerId, roomId, true);
        }
        ack(true);
      } catch { ack(false); }
      finally { if (state.pending === attempt) state.pending = null; }
    });
  });

  function snapshot(room, uid) {
    if (!room) return empty();
    return {
      status: status(room, uid), roomId: room.roomId, version: room.version,
      items: room.active ? room.items : [],
      peerHere: room.active && present(room.members.find(id => id !== uid), room.roomId)
    };
  }
  app.use('/api/room', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  }, authenticateJWT);
  app.get('/api/room', async (req, res) => {
    try {
      const me = req.account;
      const rows = await Room.find({ members: String(me._id), active: false, 'members.1': String(me._id) })
        .select('members').lean();
      const friends = await User.find({ _id: { $in: rows.map(r => r.members[0]) },
        username: { $in: me.friends }, friends: me.username }).select('username').lean();
      res.json({ invites: friends.map(user => user.username) });
    } catch { unavailable(res); }
  });

  async function pair(req, res, next) {
    const peer = req.params.peer;
    const me = req.account;
    if (!peer || peer === me.username || !me.friends.includes(peer)) return denied(res);
    try {
      const other = await User.findOne({ username: peer, friends: me.username }).select('_id').lean();
      if (!other) return denied(res);
      req.pair = { uid: String(me._id), otherId: String(other._id), _id: key(me._id, other._id) };
      next();
    } catch { unavailable(res); }
  }

  app.get('/api/room/:peer', pair, async (req, res) => {
    try {
      const { _id, uid } = req.pair;
      const room = await Room.findById(_id).lean();
      res.json(snapshot(room, uid));
    } catch { unavailable(res); }
  });

  const limit = (max, skip) => rateLimit({
    windowMs: 60_000, max, skip, keyGenerator: req => String(req.account._id),
    standardHeaders: true, legacyHeaders: false,
    message: { error: 'Слишком много действий в ROOM. Попробуйте через минуту.' }
  });
  const invitations = limit(8, req => req.body?.action !== 'invite');
  const edits = limit(40, req => req.body?.action === 'revoke');
  app.post('/api/room/:peer', edits, invitations, pair, async (req, res) => {
    const { _id, uid, otherId } = req.pair;
    const { action, roomId, version, id, kind, x, y, photo, text = '' } = req.body || {};
    const respond = room => {
      if (!room) return stale(res);
      publish(room);
      res.json(snapshot(room, uid));
    };
    try {
      if (action === 'invite') {
        const room = await Room.create({
          _id, roomId: randomUUID(), members: [uid, otherId], names: [req.account.username, req.params.peer]
        });
        // A concurrent account/friend removal can complete between pair() and create().
        if (!await stillFriends(room, req.account)) {
          await Room.deleteOne({ _id, roomId: room.roomId });
          return denied(res);
        }
        return respond(room);
      }
      if (!validId(roomId)) return invalid(res);
      if (action === 'revoke') {
        // A concurrent edit or acceptance must never prevent either person from leaving.
        const removed = await Room.findOneAndDelete({ _id, roomId }).select('-items').lean();
        if (!removed) return stale(res);
        publish(removed, true);
        return res.json(empty());
      }
      if (!Number.isSafeInteger(version) || version < 1) return invalid(res);
      const match = { _id, roomId, version };
      if (action === 'accept') {
        return respond(await Room.findOneAndUpdate({ ...match, active: false, 'members.1': uid },
          { $set: { active: true }, $inc: { version: 1 } }, { new: true }).lean());
      }
      if (!['add', 'move', 'remove'].includes(action)) return invalid(res);
      const filter = { ...match, active: true };
      const room = await Room.findOne(filter).select('-items.photo').lean();
      if (!room) return stale(res);
      const target = room.items.find(entry => entry.id === id);
      if (action !== 'add' && !target) return invalid(res);
      if (action !== 'remove' && (!validCell(x) || !validCell(y) ||
          room.items.some(entry => entry.x === x && entry.y === y && (action === 'add' || entry !== target))))
        return invalid(res);

      const update = { $inc: { version: 1 } };
      if (action === 'remove') {
        update.$pull = { items: { id } };
      } else if (action === 'move') {
        filter['items.id'] = id;
        update.$set = { 'items.$.x': x, 'items.$.y': y };
      } else {
        if (!kinds.has(kind) || typeof text !== 'string' || text.length > 280 ||
            /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text) ||
            (required.has(kind) && !text.trim()) || (kind !== 'photo' && photo != null)) return invalid(res);
        const entry = { id: randomUUID(), kind, x, y, text: text.trim(), author: req.account.username, createdAt: new Date() };
        if (kind === 'photo') {
          if (room.items.filter(it => it.kind === 'photo').length >= 4) return invalid(res);
          if (processingPhotos >= 2) return unavailable(res);
          processingPhotos++;
          try { entry.photo = await thumbnail(photo); } finally { processingPhotos--; }
          if (!entry.photo) return res.status(400).json({ error: 'Нужен JPEG до 640 × 640 и 60 КБ.' });
        }
        update.$push = { items: entry };
      }
      // Version and roomId are checked again atomically after validation/decoding.
      return respond(await Room.findOneAndUpdate(filter, update, { new: true }).lean());
    } catch (error) {
      if (error.code === 11000) return stale(res);
      unavailable(res);
    }
  });

  return cleanup;
}

module.exports = { registerRooms };
