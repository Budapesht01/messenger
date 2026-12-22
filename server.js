require('dotenv').config();
const https = require('https');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const bannerData = require('./public/bureau-banners');
const validBannerImage = require('./lib/banner-image');
const { registerUploads } = require('./lib/uploads');
const { registerRooms } = require('./lib/room');
const { getIceConfig } = require('./lib/rtc');
const { createDotWake } = require('./lib/dot-wake');
const { randomInt } = require('node:crypto');
const portraits = require('./public/portrait-plates');
const communityMarks = require('./lib/community-marks');
const sculptedFrames = require('./lib/sculpted-frames-v2.json');
const path = require('path');

const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const isProduction = process.env.NODE_ENV === 'production';
const siteUrl = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL;
if (!process.env.MONGODB_URI || !process.env.JWT_SECRET ||
    (isProduction && (Buffer.byteLength(process.env.JWT_SECRET) < 32 || !siteUrl))) {
  console.error('Set MONGODB_URI, a strong JWT_SECRET (at least 32 bytes) and an HTTPS public origin for production.');
  process.exit(1);
}
let allowedOrigins;
try {
  allowedOrigins = [...new Set([siteUrl, process.env.RENDER_EXTERNAL_URL].filter(Boolean).map(value => {
    const u = new URL(value);
    if ((isProduction && u.protocol !== 'https:') || u.username || u.password || u.search || u.hash || u.pathname !== '/') throw new Error();
    return u.origin;
  }))];
} catch { console.error('Invalid public origin in SITE_URL or RENDER_EXTERNAL_URL'); process.exit(1); }

// Rate limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 минут
  max: 10, // максимум 10 попыток
  message: { error: 'Слишком много попыток. Подождите 15 минут.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const emailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 час
  max: 5, // максимум 5 писем в час
  message: { error: 'Слишком много запросов на отправку письма.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 минута
  max: 100, // 100 запросов в минуту
  message: { error: 'Слишком много запросов.' },
});
const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: false, // включи и настрой отдельно если нужно
  crossOriginEmbedderPolicy: false
}));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: allowedOrigins, methods: ["GET", "POST"] } });
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
let databaseInitialized = false;
app.get('/healthz', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (!databaseInitialized || mongoose.connection.readyState !== 1) throw new Error();
    await mongoose.connection.db.admin().ping({ maxTimeMS: 1500 });
    res.json({ status: 'ok' });
  } catch { res.status(503).json({ status: 'unavailable' }); }
});
app.get('/.well-known/assetlinks.json', (req, res) => {
  res.json([       
    {
      "relation": ["delegate_permission/common.handle_all_urls"],
      "target": {
        "namespace": "android_app",
        "package_name": "org.budapesht.twa",
        "sha256_cert_fingerprints": ["12:F4:E6:88:F3:AB:59:38:74:1C:55:FA:EA:20:C2:A3:7F:EF:3E:98:A6:3C:E3:1A:67:43:93:91:48:AE:FE:01"]
      }
    }
  ]);
});
// Public, finite artwork independent of any account or community. Browsing a complete
// shelf must not exhaust the authenticated API quota. Reject noncanonical paths.
app.get('/api/marks/:version/:kind/:plate', (req, res) => {
  const mark = communityMarks.parse(req.originalUrl);
  if (!mark) return res.sendStatus(404);
  res.type('image/svg+xml').set({
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Security-Policy': "default-src 'none'; style-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff'
  }).send(communityMarks.image(mark.kind, mark.key));
});
app.use('/api/', apiLimiter);
app.use('/api/login', authLimiter);
app.use('/api/register/verify', authLimiter);
app.use('/api/password/reset', authLimiter);
app.use('/api/change-password', authLimiter);
app.use('/api/register/send-code', emailLimiter);
app.use('/api/password/forgot', emailLimiter);

mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 4000 })
  .then(async () => {
    await User.updateMany({}, { online: false, socketId: null });
    databaseInitialized = true;
    console.log('MongoDB ready');
  })
  .catch(() => { console.error('MongoDB initialization failed; check database settings and network access.'); process.exit(1); });

// ========== Модели ==========
const UserSchema = new mongoose.Schema({
  username: { type: String, unique: true, sparse: true, default: null },
  displayName: { type: String, default: '' },
  bio: { type: String, default: '' },
  birthdate: { type: String, default: '' },
  birthdateVisible: { type: Boolean, default: false },
  email: { type: String, unique: true, required: true },
  password: { type: String, default: null },
  emailVerified: { type: Boolean, default: false },
  verificationCode: { type: String, default: null },
  verificationExpires: { type: Date, default: null },
  resetCode: { type: String, default: null },
  resetExpires: { type: Date, default: null },
  avatar: { type: String, default: '😀' },
  bannerColor: { type: String, default: '' },
  bannerImage: { type: String, default: '' },
  color: { type: String, default: '#6ab0f3' },
  online: { type: Boolean, default: false },
  socketId: { type: String, default: null },
  lastSeen: { type: Date, default: Date.now },
  friends: [{ type: String }],
  friendRequests: [{ type: String }],
  tokenVersion: { type: Number, default: 0 },
  requiresTokenSubject: { type: Boolean, default: false },
  requiresChannelSubject: { type: Boolean, default: false }
});

const MessageSchema = new mongoose.Schema({
  from: { type: String, required: true },
  to: { type: String, default: null },
  groupId: { type: mongoose.Schema.Types.ObjectId, default: null },
  text: { type: String, default: '' },
  imageUrl: { type: String, default: null },
  audioUrl: { type: String, default: null },
  audioDuration: { type: Number, default: 0 },
  replyTo: {
    messageId: { type: mongoose.Schema.Types.ObjectId, default: null },
    from: { type: String, default: null },
    text: { type: String, default: null }
  },
  reactions: [{ emoji: String, users: [String] }],
  readBy: [{ type: String }],
  timestamp: { type: Date, default: Date.now },
  edited: { type: Boolean, default: false },
  deleted: { type: Boolean, default: false },
  pinned: { type: Boolean, default: false },
  forwardedFrom: { type: String, default: null },
  color: { type: String, default: '#6ab0f3' },
  avatar: { type: String, default: '😀' }
});

const GroupSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String, default: '' },
  avatar: { type: String, default: '👥' },
  bannerPlate: { type:String, default: undefined },
  bannerColor: { type: String, default: '' },
  type: { type: String, enum: ['public', 'private'], default: 'private' },
  owner: { type: String, required: true },
  members: [{ type: String }],
  // Private editorial board: never included in search, list, invite, or socket group payloads.
  agendaCards: { type: [new mongoose.Schema({ text: String, done: Boolean }, { _id: false })], default: undefined, select: false },
  agendaRevision: { type: Number, select: false },
  inviteCode: { type: String, unique: true, sparse: true },
  createdAt: { type: Date, default: Date.now }
});

MessageSchema.index({ groupId: 1, from: 1, to: 1, timestamp: -1, _id: -1 });
MessageSchema.index({ groupId: 1, timestamp: -1, _id: -1 });

const User = mongoose.model('User', UserSchema);
const Message = mongoose.model('Message', MessageSchema);
const Group = mongoose.model('Group', GroupSchema);
const PendingVerification = mongoose.model('PendingVerification', new mongoose.Schema({
  email: { type: String, unique: true, required: true },
  code: { type: String, required: true },
  expires: { type: Date, required: true }
}));
// ========== Middleware ==========
function sessionToken(user) {
  return jwt.sign({ sub: String(user._id), username: user.username, tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET, { expiresIn: '7d' });
}

function accountMatchesToken(user, decoded) {
  if ((decoded.tokenVersion ?? 0) !== user.tokenVersion) return false;
  if (decoded.sub != null) return decoded.sub === String(user._id);
  // Preserve 1.4 sessions, but never let a previously used name recover access
  // to a newly registered account, even if it was recreated in the same second.
  return !user.requiresTokenSubject && Number.isSafeInteger(decoded.iat) &&
    decoded.iat * 1000 >= user._id.getTimestamp().getTime();
}

const authenticateJWT = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ error: 'No token provided' });
  const token = authHeader.split(' ')[1];
  jwt.verify(token, process.env.JWT_SECRET, async (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Token invalid or expired' });
    // Проверяем версию токена
    const user = await User.findOne({ username: decoded.username });
    if (!user) return res.status(403).json({ error: 'User not found' });
    if (!accountMatchesToken(user, decoded)) {
      return res.status(403).json({ error: 'Token revoked. Please login again.' });
    }
    req.user = decoded;
    req.account = user;
    next();
  });
};

// Disable the feature without rolling back session safeguards or consent cleanup.
const roomEnabled = /^(true|1)$/i.test((process.env.MESHT_ROOM_ENABLED ?? 'true').trim());
const rooms = registerRooms({ app, io, mongoose, User, authenticateJWT, enabled: roomEnabled });

const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase();

const RESEND_API_KEY = process.env.RESEND_API_KEY;

function sendMail(to, subject, html) {
  if (!RESEND_API_KEY || !process.env.RESEND_FROM) return Promise.reject(new Error('Почта не настроена.'));
  let deadline;
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      from: process.env.RESEND_FROM,
      to: [to],
      subject,
      html
    });
    const req = https.request({
      hostname: 'api.resend.com',
      path: '/emails',
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      res.on('error', () => reject(new Error('Почтовый сервис недоступен.')));
      res.on('aborted', () => reject(new Error('Ответ почтового сервиса прерван.')));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          console.error('Mail provider returned HTTP', res.statusCode);
          reject(new Error('Не удалось отправить письмо'));
        }
      });
      res.resume();
    });
    // Absolute deadline also covers DNS, connection establishment and a slow response.
    deadline = setTimeout(() => req.destroy(new Error('Mail service timeout')), 10_000);
    deadline.unref();
    req.on('error', () => reject(new Error('Почтовый сервис недоступен.')));
    req.write(body);
    req.end();
  }).finally(() => clearTimeout(deadline));
}
const notifyDotWake = createDotWake({ env: process.env, send: sendMail, warn: message => console.warn(message) });
function genCode() {
  return randomInt(100000, 1000000).toString();
}
const isAdminAccount = account => Boolean(ADMIN_USERNAME && ADMIN_EMAIL && account?.username === ADMIN_USERNAME && account.emailVerified && account.email?.toLowerCase() === ADMIN_EMAIL);
const requireAdmin = (req, res, next) => {
  if (!isAdminAccount(req.account)) return res.status(403).json({ error: 'Access denied' });
  next();
};

function generateInviteCode() {
  return Array.from({length:8}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
}

// ========== AUTH ==========

// Consistently address both newly normalized and legacy mixed-case mailboxes.
function normalizedEmail(value) {
  if (typeof value !== 'string') return '';
  const mail = value.trim().toLowerCase();
  return mail.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ? mail : '';
}
const emailCollation = { locale: 'en', strength: 2 };
function closeAccountSessions(account) {
  const room = io.in('user:' + account._id);
  room.emit('session_revoked');
  room.disconnectSockets(true);
}

// Шаг 1: отправить код на email
app.post('/api/register/send-code', async (req, res) => {
  const email = normalizedEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Email required' });
  const existing = await User.findOne({ email, emailVerified: true }).collation(emailCollation);
  if (existing) return res.status(400).json({ error: 'Email already registered' });
  const code = genCode();
  const expires = new Date(Date.now() + 10 * 60 * 1000);
  await PendingVerification.findOneAndUpdate(
    { email },
    { email, code, expires },
    { upsert: true, new: true }
  );
  try {
    await sendMail(email, 'Код регистрации — Mesht', `<div style="font-family:sans-serif;padding:24px;background:#1a1d2e;border-radius:12px;color:#fff;max-width:400px;margin:auto"><h2 style="color:#6ab0f3;margin:0 0 8px">Mesht</h2><p style="color:rgba(255,255,255,0.6);margin:0 0 20px">Код подтверждения регистрации</p><div style="font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;padding:16px;background:rgba(255,255,255,0.05);border-radius:8px">${code}</div><p style="color:rgba(255,255,255,0.4);font-size:12px;margin-top:12px;text-align:center">Действует 10 минут</p></div>`);
  } catch (e) {
    return res.status(503).json({ error: 'Почтовый сервис недоступен. Попробуйте позже.' });
  }
  res.json({ message: 'Code sent' });
});

app.post('/api/register/verify', async (req, res) => {
  const { code, username, password } = req.body;
  const email = normalizedEmail(req.body.email);
  if (!email || !code || !username || !password) return res.status(400).json({ error: 'All fields required' });
  if (username.length < 3) return res.status(400).json({ error: 'Ник минимум 3 символа' });
  if (password.length < 8) return res.status(400).json({ error: 'Пароль минимум 8 символов' });
  const pending = await PendingVerification.findOne({ email });
  if (!pending || pending.code !== code) return res.status(400).json({ error: 'Неверный код' });
  if (pending.expires < new Date()) return res.status(400).json({ error: 'Код истёк, запросите новый' });
  const takenUsername = await User.findOne({ username });
  if (takenUsername) return res.status(400).json({ error: 'Ник уже занят' });
  const takenEmail = await User.findOne({ email, emailVerified: true }).collation(emailCollation);
  if (takenEmail) return res.status(400).json({ error: 'Email уже зарегистрирован' });
  const hashed = await bcrypt.hash(password, 10);
  const newUser = new User({ username, email, password: hashed, emailVerified: true, requiresTokenSubject: true, requiresChannelSubject: true, avatar: communityMarks.path('user', [randomInt(10), randomInt(10), randomInt(10)]) });
  await newUser.save();
  // Only after successfully reserving this username. Recreated accounts must not
  // inherit records left behind by an older version of the account-deletion flow.
  await detachChannelIdentity(newUser, true);
  await PendingVerification.deleteOne({ email });
  const token = sessionToken(newUser);
  res.json({ token, user: { username: newUser.username, avatar: newUser.avatar, color: newUser.color, isAdmin: isAdminAccount(newUser) } });
});

// Вход по email + пароль
app.post('/api/login', async (req, res) => {
  const email = normalizedEmail(req.body.email);
  const { password } = req.body;
  if (!email || typeof password !== 'string') return res.status(400).json({ error: 'Invalid credentials' });
  const user = await User.findOne({ email, emailVerified: true }).collation(emailCollation);
  if (!user || !user.password) return res.status(400).json({ error: 'Invalid credentials' });
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(400).json({ error: 'Invalid credentials' });
  const token = sessionToken(user);
  res.json({ token, user: { username: user.username, avatar: user.avatar, color: user.color, isAdmin: isAdminAccount(user) } });
});

app.get('/api/me', authenticateJWT, async (req, res) => {
  const user = await User.findOne({ username: req.user.username });
  res.json({ username: user.username, isAdmin: isAdminAccount(user), displayName: user.displayName || '', bio: user.bio || '', birthdate: user.birthdate || '', birthdateVisible: !!user.birthdateVisible, avatar: user.avatar, bannerColor: user.bannerColor || '', bannerImage: user.bannerImage || '', color: user.color, email: user.email });
});

// The presence number is live sockets, not a device list: no IP/device tracking.
app.get('/api/me/sessions', authenticateJWT, (req,res) => {
  const members=io.sockets.adapter.rooms.get('user:'+req.account._id);
  res.set('Cache-Control','no-store').json({email:req.account.email, connectedWindows:members?.size||0});
});
app.post('/api/me/sessions/end-others', authLimiter, authenticateJWT, async(req,res) => {
  const {password,socketId}=req.body||{}, account=req.account;
  if(typeof password!=='string'||!password||password.length>256||typeof socketId!=='string'||!socketId||socketId.length>128)
    return res.status(400).json({error:'Укажите текущий пароль и подключитесь к Mesht'});
  if(!account.password||!await bcrypt.compare(password,account.password))
    return res.status(400).json({error:'Неверный текущий пароль'});
  const keep=io.sockets.sockets.get(socketId),room='user:'+account._id;
  if(!keep?.rooms.has(room)||String(keep.user?._id)!==String(account._id))
    return res.status(409).json({error:'Подключение изменилось. Откройте настройки заново.'});
  const oldVersion=account.tokenVersion||0;
  const match=oldVersion===0?{$in:[null,0]}:oldVersion;
  const updated=await User.findOneAndUpdate({_id:account._id,password:account.password,tokenVersion:match},
    {$inc:{tokenVersion:1},$set:{online:true,socketId:keep.id}},{new:true});
  if(!updated)return res.status(409).json({error:'Сеанс изменился. Войдите снова.'});
  keep.user.tokenVersion=updated.tokenVersion;
  const others=io.in(room).except(keep.id);others.emit('session_revoked',{reason:'other_sessions'});others.disconnectSockets(true);
  const token = sessionToken(updated);
  keep.sessionExpires = jwt.decode(token).exp * 1000;
  res.set('Cache-Control','no-store').json({token});
});

app.post('/api/me/update', authenticateJWT, async (req, res) => {
  const { avatar, color, displayName, bio, birthdate, birthdateVisible, bannerColor, bannerImage } = req.body;
  const update = {};
  if (avatar !== undefined) {
    if (!communityMarks.accept(avatar, 'user')) return res.status(400).json({error:'Некорректный аватар'});
    update.avatar = avatar;
  }
  if (color !== undefined) {
    if (typeof color !== 'string' || color.length !== 7 || !/^#[a-f0-9]{6}$/i.test(color)) return res.status(400).json({error:'Цвет ника: #RRGGBB.'});
    update.color = color;
  }
  if (displayName !== undefined) update.displayName = displayName;
  if (bio !== undefined) update.bio = bio;
  if (birthdate !== undefined) update.birthdate = birthdate;
  if (birthdateVisible !== undefined) update.birthdateVisible = birthdateVisible;
  if ((bannerColor !== undefined && !bannerData.isColor(bannerColor)) ||
      (bannerImage !== undefined && !await validBannerImage(bannerImage))) {
    return res.status(400).json({error:'Недопустимый формат баннера.'});
  }
  if (bannerColor !== undefined) update.bannerColor = bannerColor;
  if (bannerImage !== undefined) update.bannerImage = bannerImage;
  await User.updateOne({ username: req.user.username }, update);
  if (color || avatar) {
    const msgUpdate = {};
    if (color) msgUpdate.color = color;
    if (avatar) msgUpdate.avatar = avatar;
    await Message.updateMany({ from: req.user.username }, msgUpdate);
  }
  res.json({ message: 'Profile updated' });
});

app.get('/api/users/:username/profile', authenticateJWT, async (req, res) => {
  const user = await User.findOne({ username: req.params.username });
  if (!user) return res.status(404).json({ error: 'Not found' });
  const me = await User.findOne({ username: req.user.username });
  const isFriend = me && me.friends.includes(req.params.username);
  res.json({ username: user.username, displayName: user.displayName || '', bio: user.bio || '', birthdate: user.birthdateVisible ? (user.birthdate || '') : '', avatar: user.avatar, bannerColor: user.bannerColor || '', bannerImage: user.bannerImage || '', color: user.color, online: user.online, lastSeen: user.lastSeen, isFriend });
});

// Сброс пароля — шаг 1: отправить код
app.post('/api/password/forgot', async (req, res) => {
  const email = normalizedEmail(req.body.email);
  if (!email) return res.status(400).json({ error: 'Email required' });
  const user = await User.findOne({ email, emailVerified: true }).collation(emailCollation);
  if (!user) return res.status(400).json({ error: 'Email not found' });
  const code = genCode();
  user.resetCode = code;
  user.resetExpires = new Date(Date.now() + 10 * 60 * 1000);
  await user.save();
  try {
  await sendMail(email, 'Сброс пароля — Mesht', `<h2>Mesht</h2><p>Код для сброса пароля: <b>${code}</b></p><p>Действует 10 минут. Если вы не запрашивали сброс, ничего делать не нужно.</p>`);
} catch (e) {
  return res.status(503).json({ error: 'Почтовый сервис недоступен. Попробуйте позже.' });
}
  res.json({ message: 'Code sent' });
});

// Сброс пароля — шаг 2: ввести код + новый пароль (без авторизации)
app.post('/api/password/reset', async (req, res) => {
  const email = normalizedEmail(req.body.email);
  const { code, newPassword } = req.body;
  if (!email || typeof code !== 'string' || typeof newPassword !== 'string') return res.status(400).json({ error: 'Все поля обязательны' });
  if (newPassword.length < 8) return res.status(400).json({ error: 'Пароль минимум 8 символов' });
  const criteria = { email, emailVerified: true, resetCode: code, resetExpires: { $gt: new Date() } };
  const invalid = () => res.status(400).json({ error: 'Код неверный или истёк, запросите новый' });
  if (!/^\d{6}$/.test(code) || !(await User.exists(criteria).collation(emailCollation))) return invalid();
  const hash = await bcrypt.hash(newPassword, 10);
  // Consume the same still-valid code just once and revoke all preceding sessions.
  const user = await User.findOneAndUpdate({ ...criteria, resetExpires: { $gt: new Date() } }, {
    $set: { password: hash, resetCode: null, resetExpires: null }, $inc: { tokenVersion: 1 }
  }).collation(emailCollation);
  if (!user) return invalid();
  closeAccountSessions(user);
  res.json({ ok: true, message: 'Пароль изменён' });
});

// Смена пароля для авторизованного пользователя
app.delete('/api/me', authenticateJWT, async (req, res) => {
  const username = req.user.username;
  await Message.deleteMany({ $or: [{ from: username }, { to: username }] });
  const groups = await Group.find({ members: username });
  for (const g of groups) {
    if (g.owner === username) { await Group.findByIdAndDelete(g._id); }
    else { g.members = g.members.filter(m => m !== username); await g.save(); }
  }
  await detachChannelIdentity(req.account);
  await User.updateMany({$or:[{friends:username},{friendRequests:username}]},{$pull:{friends:username,friendRequests:username}});
  await User.findByIdAndDelete(req.account._id);
  closeAccountSessions(req.account);
  await rooms.dropAccount(req.account);
  res.json({ ok: true });
});

app.post('/api/change-password', authenticateJWT, async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (typeof oldPassword !== 'string' || !oldPassword || typeof newPassword !== 'string') return res.status(400).json({ error: 'Укажите текущий и новый пароли' });
  if (newPassword.length < 8) return res.status(400).json({ error: 'Password too short' });
  const user = await User.findOne({ username: req.user.username });
  const valid = await bcrypt.compare(oldPassword, user.password);
  if (!valid) return res.status(400).json({ error: 'Неверный текущий пароль' });
  const hash = await bcrypt.hash(newPassword, 10);
  const result = await User.updateOne({ _id: user._id, password: user.password }, {
    $set: { password: hash, resetCode: null, resetExpires: null }, $inc: { tokenVersion: 1 }
  });
  if (!result.modifiedCount) return res.status(409).json({ error: 'Пароль уже изменён, войдите заново' });
  closeAccountSessions(user);
  res.json({ message: 'Пароль изменён. Войдите заново.' });
});

// ========== UPLOAD IMAGE ==========
const mediaLimiter = rateLimit({ windowMs: 15 * 60000, max: 30, standardHeaders: true, legacyHeaders: false });
registerUploads(app, mongoose, authenticateJWT, mediaLimiter, path.join(__dirname, 'public', 'uploads'));
const rtcLimiter = rateLimit({ windowMs: 5 * 60000, max: 15, standardHeaders: true, legacyHeaders: false });
app.get('/api/rtc-config', authenticateJWT, rtcLimiter, async (_req, res) => {
  res.set('Cache-Control', 'private, no-store').json(await getIceConfig());
});
// Versioned public art only. V1 images are byte-for-byte unchanged; no uploads
// or profile data are read by this endpoint.
app.get('/portraits/:edition/:plate', (req, res) => {
  const keys = portraits.fromPath('/portraits/'+req.params.edition+'/'+req.params.plate);
  if (!keys) return res.sendStatus(404);
  const csp = keys[2]>=10 ? "default-src 'none'; img-src data:; style-src 'none'; sandbox" :
    "default-src 'none'; style-src 'none'; sandbox";
  res.type('image/svg+xml').set({'Cache-Control':'public, max-age=31536000, immutable',
    'Content-Security-Policy':csp,
    'X-Content-Type-Options':'nosniff'}).send(portraits.image(keys,sculptedFrames[keys[2]-10]));
});
app.use(express.static(path.join(__dirname, 'public')));

// ========== USERS ==========
app.get('/api/users/search', authenticateJWT, async (req, res) => {
  const q = req.query.q || '';
  const users = await User.find({ username: new RegExp(q, 'i') }, 'username avatar color online lastSeen');
  res.json(users.filter(u => u.username !== req.user.username));
});

app.get('/api/users/all', authenticateJWT, async (req, res) => {
  const users = await User.find({}, 'username avatar color online lastSeen');
  res.json(users);
});

app.get('/api/friends', authenticateJWT, async (req, res) => {
  const user = await User.findOne({ username: req.user.username });
  const friends = await User.find({ username: { $in: user.friends } }, 'username displayName avatar color online lastSeen');

  // Для каждого друга находим последнее сообщение
  const friendsWithLastMsg = await Promise.all(friends.map(async (friend) => {
    const lastMsg = await Message.findOne({
      groupId: null,
      deleted: false,
      $or: [
        { from: req.user.username, to: friend.username },
        { from: friend.username, to: req.user.username }
      ]
    }).sort({ timestamp: -1 }).select('text imageUrl audioUrl readBy timestamp from');

    return {
      username: friend.username,
      displayName: friend.displayName || '',
      avatar: friend.avatar,
      color: friend.color,
      online: friend.online,
      lastSeen: friend.lastSeen,
      lastMessage: lastMsg ? {
        text: lastMsg.text || '',
        imageUrl: lastMsg.imageUrl || null,
        audioUrl: lastMsg.audioUrl || null,
        readBy: lastMsg.readBy || [],
        timestamp: lastMsg.timestamp,
        fromMe: lastMsg.from === req.user.username
      } : null
    };
  }));

  // Сортируем по времени последнего сообщения
  friendsWithLastMsg.sort((a, b) => {
    const ta = a.lastMessage?.timestamp || 0;
    const tb = b.lastMessage?.timestamp || 0;
    return new Date(tb) - new Date(ta);
  });

  res.json(friendsWithLastMsg);
});

app.get('/api/friend-requests', authenticateJWT, async (req, res) => {
  const user = await User.findOne({ username: req.user.username });
  res.json(user.friendRequests);
});

app.post('/api/friend/remove', authenticateJWT, async (req, res) => {
  const { username } = req.body;
  if (typeof username !== 'string' || !username || username === req.account.username) return res.status(400).json({ error: 'Username required' });
  await User.updateOne({ username: req.user.username }, { $pull: { friends: username } });
  await User.updateOne({ username }, { $pull: { friends: req.user.username } });
  await rooms.dropFriend(req.account, username);
  // Delete message history between the two users
  await Message.deleteMany({
    groupId: null,
    $or: [
      { from: req.user.username, to: username },
      { from: username, to: req.user.username }
    ]
  });
  res.json({ ok: true });
});

app.delete('/api/messages/clear', authenticateJWT, async (req, res) => {
  const { with: withUser } = req.query;
  if (!withUser) return res.status(400).json({ error: 'Missing user' });
  await Message.deleteMany({
    $or: [
      { from: req.user.username, to: withUser },
      { from: withUser, to: req.user.username }
    ]
  });
  res.json({ ok: true });
});

app.post('/api/friend-request', authenticateJWT, async (req, res) => {
  const { to } = req.body;
  if (!to || to === req.user.username) return res.status(400).json({ error: 'Invalid' });
  const target = await User.findOne({ username: to });
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.friends.includes(req.user.username)) return res.status(400).json({ error: 'Already friends' });
  if (target.friendRequests.includes(req.user.username)) return res.status(400).json({ error: 'Request already sent' });
  await User.updateOne({ username: to }, { $push: { friendRequests: req.user.username } });
  if (target.socketId) io.to(target.socketId).emit('friend_request', { from: req.user.username });
  res.json({ message: 'Friend request sent' });
});

app.post('/api/friend-request/accept', authenticateJWT, async (req, res) => {
  const { from } = req.body;
  const currentUser = await User.findOne({ username: req.user.username });
  if (!currentUser.friendRequests.includes(from)) return res.status(400).json({ error: 'No request' });
  await User.updateOne({ username: req.user.username }, { $pull: { friendRequests: from }, $push: { friends: from } });
  await User.updateOne({ username: from }, { $push: { friends: req.user.username } });
  const fromUser = await User.findOne({ username: from });
  if (fromUser.socketId) io.to(fromUser.socketId).emit('friend_accepted', { by: req.user.username });
  res.json({ message: 'Friend added' });
});

app.post('/api/friend-request/reject', authenticateJWT, async (req, res) => {
  const { from } = req.body;
  await User.updateOne({ username: req.user.username }, { $pull: { friendRequests: from } });
  res.json({ message: 'Request rejected' });
});

// ========== MESSAGES ==========
// Cursor includes the timestamp and id, so equal timestamps neither repeat nor skip entries.
async function sendTimeline(req, res, model, filter, field, limit) {
  try {
    let scoped = filter;
    if (req.query.before !== undefined) {
      const match = typeof req.query.before === 'string' && /^(\d{1,15})\.([a-f0-9]{24})$/i.exec(req.query.before);
      if (!match) return res.status(400).json({ error: 'Неверная граница истории.' });
      const time = new Date(Number(match[1])), id = new mongoose.Types.ObjectId(match[2]);
      if (Number.isNaN(time.getTime())) return res.status(400).json({ error: 'Неверная граница истории.' });
      scoped = { $and: [filter, { $or: [{ [field]: { $lt: time } }, { [field]: time, _id: { $lt: id } }] }] };
    }
    const items = await model.find(scoped).sort({ [field]: -1, _id: -1 }).limit(limit + 1).lean();
    const hasOlder = items.length > limit;
    if (hasOlder) items.pop();
    const boundary = items.at(-1), time = boundary?.[field];
    const nextBefore = hasOlder && time instanceof Date ? time.getTime() + '.' + boundary._id : null;
    items.reverse();
    if (model === Post && req.query.page === '1' && items.length) {
      // Send all comment counts with the page; no one-request-per-post fan-out.
      const counts = await Comment.aggregate([
        { $match: { postId: { $in: items.map(p => p._id) } } },
        { $group: { _id: '$postId', count: { $sum: 1 } } }
      ]);
      const lookup = new Map(counts.map(row => [String(row._id), row.count]));
      for (const post of items) post.commentCount = lookup.get(String(post._id)) || 0;
    }
    res.json(req.query.page === '1' ? { items, nextBefore } : items);
  } catch {
    res.status(503).json({ error: 'Не удалось загрузить историю. Попробуйте ещё раз.' });
  }
}
app.get('/api/messages', authenticateJWT, async (req, res) => {
  const { with: otherUser } = req.query;
  if (typeof otherUser !== 'string' || !otherUser) return res.json(req.query.page === '1' ? { items: [], nextBefore: null } : []);
  await sendTimeline(req, res, Message, {
    groupId: null, deleted: false,
    $or: [
      { from: req.user.username, to: otherUser },
      { from: otherUser, to: req.user.username }
    ]
  }, 'timestamp', 100);
});

// Отметить как прочитанное
app.post('/api/messages/read', authenticateJWT, async (req, res) => {
  const { with: otherUser } = req.body;
  if (!otherUser) return res.json({ ok: true });
  await Message.updateMany(
    { from: otherUser, to: req.user.username, deleted: false, readBy: { $ne: req.user.username } },
    { $addToSet: { readBy: req.user.username } }
  );
  // Уведомить отправителя что прочитали
  const otherUserDoc = await User.findOne({ username: otherUser });
  if (otherUserDoc && otherUserDoc.socketId) {
    io.to(otherUserDoc.socketId).emit('messages_read', { by: req.user.username, chatWith: otherUser });
  }
  res.json({ ok: true });
});

// Непрочитанные счётчики
app.get('/api/unread', authenticateJWT, async (req, res) => {
  const messages = await Message.find({
    to: req.user.username,
    deleted: false,
    readBy: { $ne: req.user.username }
  });
  const counts = {};
  messages.forEach(m => {
    counts[m.from] = (counts[m.from] || 0) + 1;
  });
  res.json(counts);
});

app.get('/api/unread/groups', authenticateJWT, async (req, res) => {
  const user = await User.findOne({ username: req.user.username });
  if (!user) return res.json({});
  const groups = await Group.find({ members: req.user.username });
  const counts = {};
  for (const group of groups) {
    const count = await Message.countDocuments({
      groupId: group._id,
      from: { $ne: req.user.username },
      readBy: { $ne: req.user.username },
      deleted: false
    });
    if (count > 0) counts[String(group._id)] = count;
  }
  res.json(counts);
});

function memberOf(id, username) {
  return mongoose.isObjectIdOrHexString(id) ? Group.exists({ _id: id, members: username }) : Promise.resolve(false);
}
async function canUseMessage(message, username) {
  if (!message || message.deleted) return false;
  return message.groupId ? !!(await memberOf(message.groupId, username)) : [message.from, message.to].includes(username);
}

// Реакция на сообщение
app.post('/api/messages/:id/react', authenticateJWT, async (req, res) => {
  const { emoji } = req.body;
  const message = await Message.findById(req.params.id);
  if (!await canUseMessage(message, req.user.username)) return res.status(404).json({ error: 'Not found' });

  const existing = message.reactions.find(r => r.emoji === emoji);
  if (existing) {
    if (existing.users.includes(req.user.username)) {
      existing.users = existing.users.filter(u => u !== req.user.username);
      if (existing.users.length === 0) {
        message.reactions = message.reactions.filter(r => r.emoji !== emoji);
      }
    } else {
      existing.users.push(req.user.username);
    }
  } else {
    message.reactions.push({ emoji, users: [req.user.username] });
  }
  await message.save();

  const reactionData = { messageId: message._id, reactions: message.reactions };

  if (message.groupId) {
    io.to(`group:${message.groupId}`).emit('reaction_updated', reactionData);
  } else {
    const recipient = await User.findOne({ username: message.to });
    if (recipient && recipient.socketId) io.to(recipient.socketId).emit('reaction_updated', reactionData);
    const sender = await User.findOne({ username: message.from });
    if (sender && sender.socketId) io.to(sender.socketId).emit('reaction_updated', reactionData);
  }
  res.json(reactionData);
});

// ========== GROUPS ==========
app.use('/api/groups', (_req,res,next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
// Public listings never include the roster, invitation code or private notes.
const groupListing = (groups, username) => groups.map(({_id,name,type,description,avatar,members}) =>
  ({_id,name,type,description,avatar,memberCount:members.length,joined:members.includes(username)}));
const literalSearch = q => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const groupText = (value, max, required = false) => typeof value === 'string' &&
  value.length <= max && (!required || !!value.trim());
const groupIdOK = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
const groupMissing = res => res.status(404).json({error: 'Группа недоступна.'});
const hasGroupMark = value => communityMarks.accept(value, 'group');
app.post('/api/groups', authenticateJWT, async (req, res) => {
  const { name, description = '', type = 'private', avatar, bannerPlate, members = [] } = req.body || {};
  if (!groupText(name, 80, true) || !groupText(description, 360) || !['public','private'].includes(type) ||
      !Array.isArray(members) || members.length > 100 || members.some(n => !groupText(n, 100, true)) ||
      (bannerPlate !== undefined && !bannerData.isPlate(bannerPlate)) ||
      (avatar !== undefined && !hasGroupMark(avatar))) {
    return res.status(400).json({error: 'Проверьте название, описание, доступ и участников.'});
  }
  const friends = new Set(req.account.friends || []);
  const allMembers = [...new Set([req.user.username, ...members])];
  if (allMembers.some(n => n !== req.user.username && !friends.has(n))) return res.status(400).json({error:'Выберите людей из списка друзей.'});
  if (allMembers.length !== await User.countDocuments({username:{$in:allMembers}})) return res.status(400).json({error:'Список друзей изменился. Откройте его снова.'});
  const group = new Group({
    name: name.trim(), description: description.trim(), avatar: avatar || communityMarks.defaultValue('group'), type, bannerPlate,
    owner: req.user.username, members: allMembers,
    inviteCode: generateInviteCode()
  });
  await group.save();
  const joining = await User.find({ username: { $in: allMembers } }).select('_id').lean();
  io.in(joining.map(u => 'user:' + u._id)).socketsJoin('group:' + group._id);
  for (const member of allMembers) {
    if (member !== req.user.username) {
      const u = await User.findOne({ username: member });
      if (u && u.socketId) io.to(u.socketId).emit('group_added', { group });
    }
  }
  res.json({ group });
});

app.get('/api/groups', authenticateJWT, async (req, res) => {
  const groups = await Group.find({ members: req.user.username });
  res.json(groups);
});

app.get('/api/groups/public', authenticateJWT, async (req, res) => {
  const q = req.query.q ?? '';
  if (!groupText(q, 100)) return res.status(400).json({error:'Слишком длинный поиск.'});
  const groups = await Group.find({ type:'public', name:literalSearch(q) })
    .select('name description avatar type members').limit(100).lean();
  res.json(groupListing(groups, req.user.username));
});

app.post('/api/groups/join', authenticateJWT, async (req, res) => {
  const { inviteCode } = req.body || {};
  if (typeof inviteCode !== 'string' || !/^[0-9a-z]{1,16}$/i.test(inviteCode)) return groupMissing(res);
  const group = await Group.findOne({ inviteCode: inviteCode?.toUpperCase() });
  if (!group) return res.status(404).json({ error: 'Group not found' });
  if (group.members.includes(req.user.username)) return res.status(400).json({ error: 'Already a member' });
  await Group.updateOne({ _id: group._id }, { $addToSet: { members: req.user.username } });
  io.in('user:' + req.account._id).socketsJoin('group:' + group._id);
  const updated = await Group.findById(group._id);
  for (const member of updated.members) {
    const u = await User.findOne({ username: member });
    if (u && u.socketId) io.to(u.socketId).emit('group_member_joined', { groupId: group._id, username: req.user.username });
  }
  res.json({ group: updated });
});

app.get('/api/groups/:id/invite', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group || !group.members.includes(req.user.username)) return res.status(403).json({ error: 'Forbidden' });
  res.json({ inviteCode: group.inviteCode, type: group.type });
});

app.post('/api/groups/:id/join', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ error: 'Not found' });
  if (group.type !== 'public') return res.status(403).json({ error: 'Private group' });
  if (group.members.includes(req.user.username)) return res.status(400).json({ error: 'Already a member' });
  await Group.updateOne({ _id: group._id }, { $addToSet: { members: req.user.username } });
  io.in('user:' + req.account._id).socketsJoin('group:' + group._id);
  res.json({ group: await Group.findById(group._id) });
});

app.post('/api/groups/:id/leave', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ error: 'Not found' });
  if (!group.members.includes(req.user.username)) return groupMissing(res);
  if (group.owner === req.user.username) return res.status(400).json({ error: 'Owner cannot leave' });
  await Group.updateOne({ _id: group._id }, { $pull: { members: req.user.username } });
  io.in('user:' + req.account._id).socketsLeave('group:' + group._id);
  // Close the private folio on every device of the account that just left.
  io.to('user:' + req.account._id).emit('group_self_left',{groupId:String(group._id)});
  for (const member of group.members) {
    const u = await User.findOne({ username: member });
    if (u && u.socketId) io.to(u.socketId).emit('group_member_left', { groupId: group._id, username: req.user.username });
  }
  res.json({ message: 'Left group' });
});

app.patch('/api/groups/:id', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ error: 'Not found' });
  if (group.owner !== req.user.username) return res.status(403).json({ error: 'Only owner can update' });
  const { name, description, avatar, bannerColor, bannerPlate } = req.body || {};
  if ((name !== undefined && name !== group.name && !groupText(name, 80, true)) ||
      (description !== undefined && description !== group.description && !groupText(description, 360)) ||
      (avatar !== undefined && avatar !== group.avatar && !hasGroupMark(avatar)) ||
      (bannerPlate !== undefined && !bannerData.isPlate(bannerPlate)) ||
      (bannerColor !== undefined && !bannerData.isColor(bannerColor))) {
    return res.status(400).json({error:'Проверьте поля и оформление группы.'});
  }
  if (name !== undefined) group.name = name.trim();
  if (description !== undefined) group.description = description.trim();
  if (avatar !== undefined) group.avatar = avatar;
  if (bannerPlate !== undefined) group.bannerPlate = bannerPlate;
  if (bannerColor !== undefined) group.bannerColor = bannerColor;
  await group.save();
  for (const member of group.members) {
    const u = await User.findOne({ username: member });
    if (u && u.socketId) io.to(u.socketId).emit('group_updated', { group });
  }
  res.json(group);
});

app.delete('/api/groups/:id', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ error: 'Not found' });
  if (group.owner !== req.user.username) return res.status(403).json({ error: 'Only owner can delete' });
  for (const member of group.members) {
    const u = await User.findOne({ username: member });
    if (u && u.socketId) io.to(u.socketId).emit('group_deleted', { groupId: group._id });
  }
  await Message.deleteMany({ groupId: group._id });
  await Group.deleteOne({ _id: group._id });
  res.json({ message: 'Group deleted' });
});

// A group's profile fetches only the roster visible to that member, not the global directory.
app.get('/api/groups/:id/profile', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findOne({_id:req.params.id, members:req.user.username}).lean();
  if (!group) return groupMissing(res);
  const roster = await User.find({username:{$in:group.members}},'username displayName color avatar online -_id').lean();
  res.json({group, roster});
});

app.get('/api/groups/:id/agenda', authenticateJWT, async (req,res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const g = await Group.findOne({_id:req.params.id, members:req.user.username},
    'name owner +agendaCards +agendaRevision').lean();
  if (!g) return groupMissing(res);
  res.json({name:g.name, canEdit:g.owner===req.user.username, revision:g.agendaRevision || 0, cards:g.agendaCards || []});
});

app.put('/api/groups/:id/agenda', authenticateJWT, async (req,res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const identity = {_id:req.params.id, members:req.user.username};
  const existing = await Group.findOne(identity, 'owner').lean();
  if (!existing) return groupMissing(res);
  if (existing.owner!==req.user.username) return res.status(403).json({error:'Менять повестку может только владелец.'});
  const {revision, cards} = req.body || {};
  if (!Number.isSafeInteger(revision) || revision<0 || !Array.isArray(cards) || cards.length>5 ||
      cards.some(c=>!c || !groupText(c.text,140,true) || typeof c.done!=='boolean')) {
    return res.status(400).json({error:'Добавьте до пяти тем. В каждой от 1 до 140 символов.'});
  }
  // Old groups have no revision until the first edit. Two stale drafts cannot silently overwrite one another.
  const gate = revision===0 ? {$or:[{agendaRevision:0},{agendaRevision:{$exists:false}}]} : {agendaRevision:revision};
  const updated = await Group.findOneAndUpdate({...identity, owner:req.user.username,...gate},
    {$set:{agendaCards:cards.map(c=>({text:c.text.trim(),done:c.done}))},$inc:{agendaRevision:1}},
    {new:true,projection:'name +agendaRevision +agendaCards'}).lean();
  if (!updated) return res.status(409).json({error:'Повестка уже изменилась. Обновите её перед сохранением.'});
  io.to('group:'+updated._id).emit('group_agenda_changed',{groupId:String(updated._id),revision:updated.agendaRevision});
  res.json({name:updated.name,canEdit:true,revision:updated.agendaRevision,cards:updated.agendaCards});
});

app.post('/api/groups/:id/invite', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const { username } = req.body || {};
  const group = await Group.findById(req.params.id);
  if (!group || !group.members.includes(req.user.username) || group.owner !== req.user.username)
    return res.status(403).json({ error: 'Forbidden' });
  if (!groupText(username,100,true) || !req.account.friends.includes(username))
    return res.status(400).json({ error: 'Выберите друга.' });
  if (group.members.includes(username)) return res.status(400).json({ error: 'Already a member' });
  const target = await User.findOne({ username });
  if (!target) return res.status(404).json({ error: 'User not found' });
  await Group.updateOne({ _id: group._id }, { $addToSet: { members: username } });
  io.in('user:' + target._id).socketsJoin('group:' + group._id);
  const updated = await Group.findById(group._id);
  if (target.socketId) io.to(target.socketId).emit('group_added', { group: updated });
  for (const member of group.members) {
    const u = await User.findOne({ username: member });
    if (u && u.socketId) io.to(u.socketId).emit('group_member_joined', { groupId: group._id, username });
  }
  res.json({ message: 'Invited', group: updated });
});

app.get('/api/groups/:id/messages', authenticateJWT, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ error: 'Not found' });
  if (!group.members.includes(req.user.username)) return res.status(403).json({ error: 'Forbidden' });
  await sendTimeline(req, res, Message, { groupId: group._id, deleted: false }, 'timestamp', 100);
});

// ========== ADMIN ==========
app.get('/api/admin/stats', authenticateJWT, requireAdmin, async (req, res) => {
  res.json({
    usersCount: await User.countDocuments(),
    messagesCount: await Message.countDocuments({ deleted: false }),
    groupsCount: await Group.countDocuments(),
    onlineCount: await User.countDocuments({ online: true })
  });
});
app.get('/api/admin/users', authenticateJWT, requireAdmin, async (req, res) => {
  res.json(await User.find({}, 'username avatar color online lastSeen friends friendRequests').sort({ _id: -1 }));
});
app.delete('/api/admin/users/:username', authenticateJWT, requireAdmin, async (req, res) => {
  const { username } = req.params;
  if (username === ADMIN_USERNAME) return res.status(400).json({ error: 'Cannot delete admin' });
  const removed = await User.findOne({ username });
  if (!removed) return res.status(404).json({error:'Пользователь не найден.'});
  await detachChannelIdentity(removed);
  await Message.deleteMany({ $or: [{ from: username }, { to: username }] });
  await Group.updateMany({ members: username }, { $pull: { members: username } });
  await Group.deleteMany({ owner: username });
  await User.updateMany({}, { $pull: { friends: username, friendRequests: username } });
  await User.deleteOne({_id:removed._id});
  closeAccountSessions(removed);
  await rooms.dropAccount(removed);
  res.json({ message: 'User deleted' });
});
app.get('/api/admin/groups', authenticateJWT, requireAdmin, async (req, res) => {
  res.json(await Group.find({}).sort({ _id: -1 }));
});
app.delete('/api/admin/groups/:id', authenticateJWT, requireAdmin, async (req, res) => {
  if (!groupIdOK(req.params.id)) return groupMissing(res);
  const group = await Group.findById(req.params.id);
  if (!group) return res.status(404).json({ error: 'Not found' });
  await Message.deleteMany({ groupId: group._id });
  await Group.deleteOne({ _id: group._id });
  res.json({ message: 'Group deleted' });
});
app.get('/api/admin/messages', authenticateJWT, requireAdmin, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = 50;
  const messages = await Message.find({}).sort({ timestamp: -1 }).skip((page-1)*limit).limit(limit);
  const total = await Message.countDocuments();
  res.json({ messages, total, pages: Math.ceil(total/limit) });
});
app.delete('/api/admin/messages/:id', authenticateJWT, requireAdmin, async (req, res) => {
  await Message.deleteOne({ _id: req.params.id });
  res.json({ message: 'Deleted' });
});
app.delete('/api/admin/messages/cleanup/deleted', authenticateJWT, requireAdmin, async (req, res) => {
  const result = await Message.deleteMany({ deleted: true });
  res.json({ message: `Удалено ${result.deletedCount} сообщений` });
});
app.delete('/api/admin/users/:username/messages', authenticateJWT, requireAdmin, async (req, res) => {
  const result = await Message.deleteMany({ from: req.params.username });
  res.json({ message: `Удалено ${result.deletedCount} сообщений` });
});

// Закрепить/открепить сообщение
app.post('/api/messages/:id/pin', authenticateJWT, async (req, res) => {
    const msg = await Message.findById(req.params.id);
    if (!await canUseMessage(msg, req.user.username)) return res.status(404).json({ error: 'Not found' });
    msg.pinned = !msg.pinned;
    await msg.save();
    res.json({ pinned: msg.pinned });
});

const MAX_SELECTED_MESSAGES = 30;
function cleanMessageIds(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_SELECTED_MESSAGES ||
      raw.some(id => typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id))) return null;
  return [...new Set(raw.map(id => id.toLowerCase()))];
}
async function groupScopes(messages, username) {
  const ids = [...new Set(messages.map(m => m.groupId?.toString()).filter(Boolean))];
  if (!ids.length) return new Set();
  return new Set((await Group.find({ _id: { $in: ids }, members: username }).select('_id').lean()).map(g => String(g._id)));
}

async function emitMessageAction(message, event, payload, sender) {
  if (message.groupId) return io.to(`group:${message.groupId}`).emit(event, payload);
  const recipient = message.to === sender.username ? sender : await User.findOne({ username: message.to }).select('_id');
  const rooms = [...new Set([sender, recipient].filter(Boolean).map(u => 'user:' + u._id))];
  io.to(rooms).emit(event, payload);
}

// Acknowledge only IDs actually removed. Both desktop and mobile clients receive the same event.
async function deleteOwnedMessages(username, sender, rawIds) {
  const ids = cleanMessageIds(rawIds);
  if (!ids) return null;
  const messages = await Message.find({ _id: { $in: ids }, from: username }).lean();
  const allowedGroups = await groupScopes(messages, username);
  const allowed = messages.filter(m => !m.groupId || allowedGroups.has(String(m.groupId)));
  const deletedIds = [];
  for (const msg of allowed) {
    const deleted = await Message.deleteOne({ _id: msg._id, from: username });
    if (!deleted.deletedCount) continue;
    const messageId = String(msg._id);
    deletedIds.push(messageId);
    await emitMessageAction(msg, 'message_deleted', { messageId, hardDelete: true }, sender);
  }
  return deletedIds;
}
app.post('/api/messages/delete', authenticateJWT, async (req, res) => {
  try {
    const deletedIds = await deleteOwnedMessages(req.user.username, req.account, req.body?.messageIds);
    if (!deletedIds) return res.status(400).json({ error: 'Выберите от 1 до 30 сообщений.' });
    res.json({ deletedIds });
  } catch {
    res.status(503).json({ error: 'Не удалось завершить удаление. Обновите чат и повторите.' });
  }
});

// Legacy callers still receive a single message; modern clients get the accepted batch.
app.post('/api/messages/forward', authenticateJWT, async (req, res) => {
  try {
    const { messageId, messageIds, to, groupId } = req.body || {};
    const batch = messageIds !== undefined;
    const ids = cleanMessageIds(batch ? messageIds : [messageId]);
    if (!ids || ((typeof to === 'string' && !!to) === (typeof groupId === 'string' && !!groupId))) {
      return res.status(400).json({ error: 'Выберите сообщения и один чат.' });
    }
    const username = req.user.username;
    const sender = await User.findOne({ username });
    const recipient = to === username ? sender : (typeof to === 'string' && to ? await User.findOne({ username: to }) : null);
    if (to && (!recipient || (to !== username && !(sender.friends.includes(to) && recipient.friends.includes(username))))) {
      return res.status(403).json({ error: 'Личные пересылки доступны друзьям.' });
    }
    if (groupId && !await memberOf(groupId, username)) return res.status(403).json({ error: 'Вы уже не участник этой группы.' });
    const originals = await Message.find({ _id: { $in: ids }, deleted: false }).lean();
    const scopes = await groupScopes(originals, username);
    const invalidOrigin = m => m.groupId ? !scopes.has(String(m.groupId)) : m.from !== username && m.to !== username;
    if (originals.length !== ids.length || originals.some(invalidOrigin)) return res.status(404).json({ error: 'Одно из выбранных сообщений недоступно.' });
    const byId = new Map(originals.map(m => [String(m._id), m])), time = Date.now();
    const created = await Message.insertMany(ids.map((id, i) => {
      const src = byId.get(id);
      return {
        from: username, to: to || null, groupId: groupId || null,
        text: src.text, imageUrl: src.imageUrl || null, audioUrl: src.audioUrl || null,
        audioDuration: src.audioDuration || 0, forwardedFrom: src.forwardedFrom || src.from,
        readBy: [username], timestamp: new Date(time + i), color: sender.color, avatar: sender.avatar
      };
    }));
    const out = created.map(row => row.toObject());
    for (const row of out) {
      if (recipient) {
        io.to([...new Set([sender, recipient].map(u => 'user:' + u._id))]).emit('private_message', row);
        notifyDotWake({ authenticated: req.account, sender, recipient, messageId: row._id,
          persistedFrom: row.from, persistedTo: row.to });
      } else {
        io.to(`group:${groupId}`).emit('group_message', row);
      }
    }
    res.json(batch ? { messages: out } : out[0]);
  } catch {
    res.status(503).json({ error: 'Не удалось подтвердить пересылку. Проверьте чат перед повтором.' });
  }
});

// ========== Socket.IO ==========
io.use(async (socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication error'));
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findOne({ username: decoded.username });
    if (!user) return next(new Error('User not found'));
    if (!accountMatchesToken(user, decoded)) return next(new Error('Token revoked'));
    socket.sessionExpires = Number.isSafeInteger(decoded.exp) ? decoded.exp * 1000 : 0;
    socket.user = user;
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

io.on('connection', async (socket) => {
  const user = socket.user;
  socket.join('user:' + user._id);
  await User.updateOne({ username: user.username }, { online: true, socketId: socket.id, lastSeen: new Date() });
  const userDoc = await User.findOne({ username: user.username });

  for (const friend of userDoc.friends) {
    const f = await User.findOne({ username: friend });
    if (f && f.socketId) io.to(f.socketId).emit('friend_status', { username: user.username, online: true });
  }

  const userGroups = await Group.find({ members: user.username });
  for (const g of userGroups) socket.join(`group:${g._id}`);

  const recentMessages = await Message.find({
    groupId: null,
    $or: [{ to: user.username, deleted: false }, { from: user.username, deleted: false }]
  }).sort({ timestamp: -1 }).limit(50);
  socket.emit('history', recentMessages.reverse());

  // ===== Личные сообщения =====
  socket.on('send_message', async (data) => {
    const { to, text, imageUrl, audioUrl, audioDuration, replyTo } = data;
    if (!text?.trim() && !imageUrl && !audioUrl) return;
    const freshUser = await User.findOne({ username: user.username });
    const message = new Message({
      from: user.username, to: to || null, groupId: null,
      text: text?.trim() || '',
      imageUrl: imageUrl || null,
      audioUrl: audioUrl || null,
      audioDuration: audioUrl ? (audioDuration || 0) : 0,
      replyTo: replyTo || {},
      timestamp: new Date(),
      color: freshUser.color, avatar: freshUser.avatar,
      readBy: [user.username]
    });
    await message.save();
    const msgData = {
      _id: message._id, from: user.username, to: message.to, groupId: null,
      text: message.text, imageUrl: message.imageUrl, audioUrl: message.audioUrl, audioDuration: message.audioDuration || 0, replyTo: message.replyTo,
      reactions: [], readBy: message.readBy,
      timestamp: message.timestamp, color: freshUser.color, avatar: freshUser.avatar,
      edited: false, deleted: false
    };
    const recipient = await User.findOne({ username: to });
    if (recipient && recipient.socketId) io.to(recipient.socketId).emit('private_message', msgData);
    socket.emit('private_message', msgData);
    // Post-persistence hook; neither the message nor any quoted text leaves Mesht.
    notifyDotWake({ authenticated: user, sender: freshUser, recipient,
      messageId: message._id, persistedFrom: message.from, persistedTo: message.to });
  });

  // ===== Групповые сообщения =====
  socket.on('send_group_message', async (data) => {
    const { groupId, text, imageUrl, audioUrl, audioDuration, replyTo } = data;
    if (!await memberOf(groupId, user.username)) return;
    if (!text?.trim() && !imageUrl && !audioUrl) return;
    const freshUser = await User.findOne({ username: user.username });
    const message = new Message({
      from: user.username, to: null, groupId: groupId,
      text: text?.trim() || '', imageUrl: imageUrl || null,
      audioUrl: audioUrl || null,
      audioDuration: audioUrl ? (audioDuration || 0) : 0,
      replyTo: replyTo || {},
      timestamp: new Date(), color: freshUser.color, avatar: freshUser.avatar,
      readBy: [user.username]
    });
    await message.save();
    const msgData = {
      _id: message._id, from: user.username, to: message.to, groupId: groupId,
      text: message.text, imageUrl: message.imageUrl, audioUrl: message.audioUrl, audioDuration: message.audioDuration || 0, replyTo: message.replyTo,
      reactions: [], readBy: message.readBy,
      timestamp: message.timestamp, color: freshUser.color, avatar: freshUser.avatar,
      edited: false, deleted: false
    };
    io.to(`group:${groupId}`).emit('group_message', msgData);
  });

  // ===== Редактирование =====
  socket.on('edit_message', async (data, acknowledge) => {
    const ack = value => { if (typeof acknowledge === 'function') acknowledge({ ok: value }); };
    try {
      const { messageId, newText } = data || {};
      if (!mongoose.isObjectIdOrHexString(messageId) || typeof newText !== 'string' || !newText.trim()) return ack(false);
      const message = await Message.findOne({ _id: messageId, from: user.username, deleted: false });
      if (!message || (message.groupId && !await memberOf(message.groupId, user.username))) return ack(false);
      message.text = newText.trim();
      message.edited = true;
      await message.save();
      await emitMessageAction(message, 'message_edited', { messageId, newText: message.text }, user);
      ack(true);
    } catch { ack(false); }
  });

  // ===== Удаление =====
  socket.on('delete_message', async (data, acknowledge) => {
    try {
      const deletedIds = await deleteOwnedMessages(user.username, user, [data?.messageId]);
      if (typeof acknowledge === 'function') acknowledge({ ok: !!deletedIds?.length });
    } catch {
      if (typeof acknowledge === 'function') acknowledge({ ok: false });
    }
  });

  // ===== Typing =====
  socket.on('typing', async (data) => {
    const { to, groupId } = data;
    if (groupId) {
      if (!await memberOf(groupId, user.username)) return;
      socket.to(`group:${groupId}`).emit('typing', { from: user.username, groupId });
    } else if (to) {
      const u = await User.findOne({ username: to });
      if (u && u.socketId) io.to(u.socketId).emit('typing', { from: user.username });
    }
  });

  socket.on('join_group_room', async (groupId) => await memberOf(groupId, user.username) && socket.join(`group:${groupId}`));

  socket.on('mark_group_read', async ({ groupId }) => {
    if (!user || !await memberOf(groupId, user.username)) return;
    await Message.updateMany(
      { groupId, from: { $ne: user.username }, readBy: { $ne: user.username } },
      { $addToSet: { readBy: user.username } }
    );
    socket.to(`group:${groupId}`).emit('group_messages_read', { groupId, by: user.username });
  });

  // ===== WebRTC Звонки =====
  socket.on('call_user', async (data) => {
    const callee = await User.findOne({ username: data.to });
    if (callee && callee.socketId) {
      io.to(callee.socketId).emit('incoming_call', {
        from: user.username,
        avatar: socket.user.avatar,
        offer: data.offer
      });
    }
  });

  socket.on('call_answer', async (data) => {
    const caller = await User.findOne({ username: data.to });
    if (caller && caller.socketId) {
      io.to(caller.socketId).emit('call_answered', { answer: data.answer });
    }
  });

  socket.on('call_ice', async (data) => {
    const peer = await User.findOne({ username: data.to });
    if (peer && peer.socketId) {
      io.to(peer.socketId).emit('call_ice', { candidate: data.candidate });
    }
  });

  socket.on('call_reject', async (data) => {
    const caller = await User.findOne({ username: data.to });
    if (caller && caller.socketId) {
      io.to(caller.socketId).emit('call_rejected', { by: user.username });
    }
  });

  socket.on('call_end', async (data) => {
    const peer = await User.findOne({ username: data.to });
    if (peer && peer.socketId) {
      io.to(peer.socketId).emit('call_ended', { by: user.username });
    }
  });
  
  socket.on('mark_read', async ({ chatWith }) => {
    await Message.updateMany(
      { from: chatWith, to: user.username, deleted: false, readBy: { $ne: user.username } },
      { $addToSet: { readBy: user.username } }
    );
    const chatUser = await User.findOne({ username: chatWith });
    if (chatUser?.socketId) {
      io.to(chatUser.socketId).emit('messages_read', { by: user.username, chatWith: chatWith });
    }
  });
  
  socket.on('disconnect', async () => {
    const roomMembers=io.sockets.adapter.rooms.get('user:'+user._id);
    const remaining=roomMembers?.values().next().value;
    if(remaining){
      await User.updateOne({username:user.username,socketId:socket.id},{online:true,socketId:remaining});
      return;
    }
    const changed=await User.updateOne({ username:user.username,socketId:socket.id },{online:false,socketId:null,lastSeen:new Date()});
    if(!changed.modifiedCount)return;
    for (const friend of userDoc.friends) {
      const f = await User.findOne({ username: friend });
      if (f && f.socketId) io.to(f.socketId).emit('friend_status', { username: user.username, online: false, lastSeen: new Date() });
    }
  });
});

// Reject malformed IDs before any Mongoose query.
app.use(['/api/channels/:id', '/api/posts/:id'], (req,res,next) => {
  res.set('Cache-Control', 'no-store');
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(404).json({error:'Не найдено.'});
  next();
});
// Реакции на пост
app.post('/api/posts/:id/react', authenticateJWT, async (req, res) => {
  const { emoji } = req.body || {};
  if (!['❤️','🔥','👍','😂','😮','😢','👏','🎉'].includes(emoji)) return res.status(400).json({error:'Неизвестная реакция.'});
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Not found' });
  if (!post.reactions) post.reactions = [];
  const existing = post.reactions.find(r => r.emoji === emoji);
  if (existing) {
    const idx = existing.users.indexOf(req.user.username);
    if (idx === -1) existing.users.push(req.user.username);
    else {
      existing.users.splice(idx, 1);
      if (existing.users.length === 0) post.reactions = post.reactions.filter(r => r.emoji !== emoji);
    }
  } else {
    post.reactions.push({ emoji, users: [req.user.username] });
  }
  post.markModified('reactions');
  await post.save();
  // Шлём всем подписчикам обновление реакций
  const ch = await Channel.findById(post.channelId);
  if (ch) {
    const users = await User.find({username:{$in:ch.subscribers}}).select('_id').lean();
    if (users.length) io.to(users.map(u=>'user:'+u._id)).emit('post_reaction_updated', {
      postId: String(post._id), reactions: post.reactions
    });
  }
  res.json({ reactions: post.reactions });
});

// Просмотр поста
app.post('/api/posts/:id/view', authenticateJWT, async (req, res) => {
  await Post.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } });
  res.json({ ok: true });
});

// Удалить пост (owner канала)
app.delete('/api/posts/:id', authenticateJWT, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Not found' });
  const ch = await Channel.findById(post.channelId);
  if (!channelOwnedBy(ch,req.account)) return res.status(403).json({ error: 'Only owner' });
  await Comment.deleteMany({ postId: post._id });
  await Post.findByIdAndDelete(post._id);
  res.json({ ok: true });
});

// Статистика канала
app.get('/api/channels/:id/stats', authenticateJWT, async (req, res) => {
  const ch = await Channel.findById(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Not found' });
  if (!channelOwnedBy(ch,req.account)) return res.status(403).json({ error: 'Only owner' });
  const posts = await Post.find({ channelId: ch._id });
  const totalViews = posts.reduce((a, p) => a + (p.views || 0), 0);
  const totalLikes = posts.reduce((a, p) => a + p.likes.length, 0);
  const totalComments = await Comment.countDocuments({ postId: { $in: posts.map(p => p._id) } });
  res.json({ subscribers: ch.subscribers.length, posts: posts.length, totalViews, totalLikes, totalComments });
});

// Поиск каналов и групп
app.get('/api/search', authenticateJWT, async (req, res) => {
  const q = req.query.q ?? '';
  if (!groupText(q, 100)) return res.status(400).json({error:'Слишком длинный поиск.'});
  if (!q) return res.json({ users: [], groups: [], channels: [] });
  const re = literalSearch(q);
  const users = await User.find({ username: { $ne: req.user.username }, $or: [{ username: re }, { displayName: re }], emailVerified: true }).select('username displayName avatar color online').limit(10);
  const listed = await Group.find({ name: re, type: 'public' }).select('name description avatar type members').limit(10).lean();
  const groups = groupListing(listed, req.user.username);
  const channels = await Channel.find({ name: re }).limit(10);
  res.json({ users, groups, channels: channels.map(ch => channelSummary(ch,req.account)) });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));

// ========== CHANNELS ==========
const channelMarks = require('./lib/community-marks');
const channelBanners = require('./public/bureau-banners');
function channelOwnedBy(ch, account) {
  if (!ch || !account || !ch.owner || ch.owner !== account.username) return false;
  return ch.ownerId ? String(ch.ownerId) === String(account._id) : !account.requiresChannelSubject;
}
async function detachChannelIdentity(account, registering = false) {
  const username = account.username;
  const oldOwnership = registering ? {owner:username,ownerId:{$ne:account._id}} :
    {owner:username,$or:[{ownerId:account._id},{ownerId:null}]};
  // Keep the publication and its history readable. No reassignment to a new account.
  await Channel.updateMany(oldOwnership,{$set:{owner:null,ownerId:null}});
  await Channel.updateMany({subscribers:username,...(registering?{ownerId:{$ne:account._id}}:{})},
    {$pull:{subscribers:username}});
}
function channelSummary(ch,account) {
  const { subscribers, ownerId, ...details } = ch.toObject();
  if (details.owner===account.username && !channelOwnedBy(ch,account)) details.owner=null;
  return { ...details, subscriberCount:subscribers.length, subscribed:subscribers.includes(account.username) };
}
function cleanPressFields(body, creating = false, original = {}) {
  const out = {};
  const bad = text => {throw new Error(text);};
  if (!body || typeof body !== 'object' || Array.isArray(body)) bad('Проверьте поля издания.');
  if (creating || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || (body.name.trim().length > 70 && body.name !== original.name)) bad('Введите название: до 70 знаков.');
    out.name = body.name.trim();
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || (body.description.trim().length > 280 && body.description !== original.description)) bad('Описание: до 280 знаков.');
    out.description = body.description.trim();
  }
  if (body.sections !== undefined) {
    const labels = body.sections;
    if (!Array.isArray(labels) || labels.length > 6) bad('Можно добавить до шести рубрик.');
    out.sections = labels.map(label => {
      if (typeof label !== 'string' || !label.trim() || label.trim().length > 24 || /[,;\n\r]/.test(label)) bad('Длина рубрики: от 1 до 24 знаков, без разделителей.');
      return label.trim();
    });
    if (new Set(out.sections.map(label=>label.toLocaleLowerCase('ru'))).size !== out.sections.length) bad('Названия рубрик не должны повторяться.');
  }
  if (body.bannerPlate !== undefined) {
    if (!channelBanners.isPlate(body.bannerPlate)) bad('Укажите эстамп из каталога.');
    out.bannerPlate = body.bannerPlate;
  }
  if (body.avatar !== undefined && body.avatar !== original.avatar) {
    if (!channelMarks.accept(body.avatar,'channel')) bad('Неизвестный знак канала.');
    out.avatar = body.avatar;
  } else if (creating) out.avatar = channelMarks.defaultValue('channel');
  if (body.bannerColor !== undefined && body.bannerColor !== original.bannerColor) {
    if (!channelBanners.isColor(body.bannerColor)) bad('Неизвестный цвет обложки.');
    out.bannerColor = body.bannerColor;
  }
  return out;
}
const ChannelSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String, default: '' },
  avatar: { type: String, default: '📢' },
  bannerColor: { type: String, default: '' },
  bannerPlate: { type: String, default: '' },
  sections: { type: [String], default: [] },
  owner: { type: String, default: null },
  ownerId: { type: mongoose.Schema.Types.ObjectId, default: null },
  subscribers: [{ type: String }],
  createdAt: { type: Date, default: Date.now }
});
const PostSchema = new mongoose.Schema({
  channelId: { type: mongoose.Schema.Types.ObjectId, required: true },
  text: { type: String, default: '' },
  section: { type: String, default: '' },
  imageUrl: { type: String, default: null },
  likes: [{ type: String }],
  reactions: [{ emoji: String, users: [String] }],
  views: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});
const CommentSchema = new mongoose.Schema({
  postId: { type: mongoose.Schema.Types.ObjectId, required: true },
  from: { type: String, required: true },
  displayName: { type: String, default: '' },
  avatar: { type: String, default: '😀' },
  color: { type: String, default: '#6ab0f3' },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});
PostSchema.index({ channelId: 1, createdAt: -1, _id: -1 });
PostSchema.index({ channelId: 1, section: 1, createdAt: -1, _id: -1 });
CommentSchema.index({ postId: 1, createdAt: 1 });
const Channel = mongoose.model('Channel', ChannelSchema);
const Post = mongoose.model('Post', PostSchema);
const Comment = mongoose.model('Comment', CommentSchema);

app.get('/api/channels', authenticateJWT, async (req, res) => {
  const channels = await Channel.find({ subscribers: req.user.username }).sort({ createdAt: -1 });
  res.set('Cache-Control', 'no-store').json(channels.map(ch => channelSummary(ch,req.account)));
});
app.post('/api/channels', authenticateJWT, async (req, res) => {
  let fields;
  try { fields = cleanPressFields(req.body, true); } catch (e) { return res.status(400).json({error:e.message}); }
  const ch = new Channel({ ...fields, owner: req.user.username, ownerId:req.account._id, subscribers: [req.user.username] });
  await ch.save();
  res.json(channelSummary(ch,req.account));
});
app.post('/api/channels/:id/subscribe', authenticateJWT, async (req, res) => {
  const ch = await Channel.findById(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Not found' });
  if (channelOwnedBy(ch,req.account)) return res.status(403).json({error:'Владелец остаётся подписчиком канала.'});
  const name = req.user.username;
  const subscribe = typeof req.body?.subscribed === 'boolean' ? req.body.subscribed : !ch.subscribers.includes(name);
  const updated = await Channel.findByIdAndUpdate(ch._id, subscribe ? {$addToSet:{subscribers:name}} : {$pull:{subscribers:name}}, {new:true});
  if (!updated) return res.status(404).json({error:'Канал не найден.'});
  res.json({ subscribed: updated.subscribers.includes(name), count: updated.subscribers.length });
});
app.get('/api/channels/:id/posts', authenticateJWT, async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(404).json({ error: 'Канал не найден.' });
  const filter = { channelId: req.params.id };
  if (req.query.section !== undefined) {
    if (typeof req.query.section !== 'string' || !req.query.section.trim() || req.query.section.length > 24)
      return res.status(400).json({error:'Неизвестная рубрика.'});
    filter.section = req.query.section.trim();
  }
  await sendTimeline(req, res, Post, filter, 'createdAt', 50);
});
app.post('/api/channels/:id/posts', authenticateJWT, async (req, res) => {
  const ch = await Channel.findById(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Not found' });
  if (!channelOwnedBy(ch,req.account)) return res.status(403).json({ error: 'Only owner can post' });
  const { text = '', imageUrl = null, section = '' } = req.body || {};
  if (typeof text !== 'string' || text.length > 20000) return res.status(400).json({error:'В выпуске может быть до 20 000 знаков.'});
  if (imageUrl !== null) {
    if (typeof imageUrl !== 'string' || !/^\/uploads\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|gif|webp)$/.test(imageUrl))
      return res.status(400).json({error:'Прикрепите фотографию из файла.'});
    const image = await mongoose.connection.db.collection('meshtUploads.files').findOne({
      filename:imageUrl.slice(9), 'metadata.ownerId':req.account._id
    }, {projection:{_id:1}});
    if (!image) return res.status(400).json({error:'Фотография не найдена. Загрузите файл снова.'});
  }
  if (typeof section !== 'string' || (section && !ch.sections.includes(section))) return res.status(400).json({error:'Рубрика не входит в оглавление этого канала.'});
  if (!text.trim() && !imageUrl) return res.status(400).json({error:'Добавьте текст или фотографию.'});
  const post = new Post({ channelId: ch._id, text: text.trim(), imageUrl: imageUrl||null, section });
  await post.save();
  const published = { ...post.toObject(), commentCount: 0 };
  const subscribers = await User.find({ username: { $in: ch.subscribers } }).select('_id').lean();
  if (subscribers.length) io.to(subscribers.map(u => 'user:' + u._id)).emit('new_channel_post', {
    channelId: String(ch._id), channelName: ch.name, post: published
  });
  res.json(published);
});
app.post('/api/posts/:id/like', authenticateJWT, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Not found' });
  const idx = post.likes.indexOf(req.user.username);
  if (idx === -1) post.likes.push(req.user.username);
  else post.likes.splice(idx, 1);
  await post.save();
  res.json({ liked: idx === -1, count: post.likes.length });
});
app.get('/api/posts/:id/comments', authenticateJWT, async (req, res) => {
  const comments = await Comment.find({ postId: req.params.id }).sort({ createdAt: 1 });
  res.json(comments);
});
app.post('/api/posts/:id/comments', authenticateJWT, async (req, res) => {
  const { text } = req.body || {};
  if (typeof text !== 'string' || !text.trim() || text.length > 20000) return res.status(400).json({ error:'Проверьте текст комментария.' });
  if (!await Post.exists({_id:req.params.id})) return res.status(404).json({error:'Выпуск не найден.'});
  const user = await User.findOne({ username: req.user.username });
  const comment = new Comment({ postId: req.params.id, from: req.user.username, displayName: user.displayName||'', avatar: user.avatar||'😀', color: user.color||'#6ab0f3', text });
  await comment.save();
  res.json(comment);
});
// Очистить историю постов канала
app.delete('/api/channels/:id/posts/clear', authenticateJWT, async (req, res) => {
  const ch = await Channel.findById(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Not found' });
  if (!channelOwnedBy(ch,req.account)) return res.status(403).json({ error: 'Only owner' });
  const posts = await Post.find({ channelId: ch._id });
  await Comment.deleteMany({ postId: { $in: posts.map(p => p._id) } });
  await Post.deleteMany({ channelId: ch._id });
  res.json({ ok: true });
});

app.patch('/api/channels/:id', authenticateJWT, async (req, res) => {
  const ch = await Channel.findById(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Not found' });
  if (!channelOwnedBy(ch,req.account)) return res.status(403).json({ error: 'Forbidden' });
  try { Object.assign(ch,cleanPressFields(req.body, false, ch)); }
  catch(e){ return res.status(400).json({error:e.message}); }
  await ch.save();
  res.json(channelSummary(ch,req.account));
});

app.delete('/api/channels/:id', authenticateJWT, async (req, res) => {
  const ch = await Channel.findById(req.params.id);
  if (!ch) return res.status(404).json({ error: 'Not found' });
  if (!channelOwnedBy(ch,req.account)) return res.status(403).json({ error: 'Only owner' });
  const postIds = await Post.distinct('_id',{channelId:ch._id});
  await Comment.deleteMany({postId:{$in:postIds}});
  await Post.deleteMany({channelId:ch._id});
  await Channel.findByIdAndDelete(ch._id);
  res.json({ ok: true });
});
