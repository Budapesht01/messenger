'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const express = require('express');
const multer = require('multer');

const MAX = 10 * 1024 * 1024;
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', webm: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav' };
const allowed = new Set([...Object.values(TYPES), 'video/webm', 'audio/x-wav', 'application/ogg', 'audio/mp3', 'application/octet-stream']);
const parse = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1, parts: 2, fields: 0 },
  fileFilter: (_req, file, cb) => cb(null, allowed.has(file.mimetype)) }).single('image');

function identify(b, declared) {
  const has = (s, off = 0) => b.subarray(off, off + s.length).equals(Buffer.from(s, 'latin1'));
  if (b.length < 12) return null;
  if (has('\x89PNG\r\n\x1a\n') && has('IHDR', 12)) return ['png', TYPES.png];
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return ['jpg', TYPES.jpg];
  if (has('GIF87a') || has('GIF89a')) return ['gif', TYPES.gif];
  if (has('RIFF') && has('WEBP', 8)) return ['webp', TYPES.webp];
  if (has('RIFF') && has('WAVE', 8)) return ['wav', TYPES.wav];
  if (has('OggS')) return ['ogg', TYPES.ogg];
  if (has('ID3') || (b[0] === 255 && (b[1] & 0xe6) === 0xe2)) return ['mp3', TYPES.mp3];
  if (has('\x1a\x45\xdf\xa3') && b.subarray(0, 256).includes(Buffer.from('webm')))
    return ['webm', declared === 'video/webm' ? 'video/webm' : TYPES.webm];
  return null;
}

function registerUploads(app, mongoose, authenticateJWT, limiter, dir) {
  const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'meshtUploads' });
  let active = 0;
  app.get('/api/storage/summary', authenticateJWT, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Хранилище недоступно.' });
    try {
      const row = await mongoose.connection.db.collection('meshtUploads.files').aggregate([
        { $match: { 'metadata.ownerId': req.account._id } },
        { $group: { _id: null, uploads: { $sum: 1 }, bytes: { $sum: '$length' } } }
      ]).next();
      res.json({ uploads: row?.uploads || 0, bytes: row?.bytes || 0, perFileLimit: MAX, includesLegacy: false });
    } catch { res.status(503).json({ error: 'Не удалось посчитать размер хранилища.' }); }
  });
  app.post('/api/upload', authenticateJWT, limiter, (req, res) => {
    if (mongoose.connection.readyState !== 1 || active >= 4) return res.status(503).json({ error: 'Хранилище занято. Попробуйте позже.' });
    active++;
    parse(req, res, async err => {
      try {
        if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: 'Некорректный файл или размер больше 10 МБ.' });
        if (!req.file) return res.status(400).json({ error: 'Файл отсутствует или тип не поддерживается.' });
        const format = identify(req.file.buffer, req.file.mimetype);
        if (!format) return res.status(415).json({ error: 'Формат файла не поддерживается.' });
        const [ext, mime] = format;
        const name = randomUUID() + '.' + ext;
        const db = bucket();
        const stream = db.openUploadStream(name, { metadata: { mime, ownerId: req.account._id } });
        try { await pipeline(Readable.from([req.file.buffer]), stream); }
        catch (e) { await db.delete(stream.id).catch(() => {}); throw e; }
        res.json({ imageUrl: '/uploads/' + name });
      } catch {
        if (!res.headersSent) res.status(503).json({ error: 'Не удалось сохранить файл.' });
      } finally { active--; }
    });
  });
  const legacy = express.static(dir, { index: false, redirect: false, dotfiles: 'deny', fallthrough: true });
  app.use('/uploads', async (req, res) => {
    // Serve only media. Carry forward read-only legacy disk URLs without exposing unrelated static files.
    if (!['GET','HEAD'].includes(req.method)) return res.sendStatus(405);
    const m = /^\/([a-zA-Z0-9_-]+\.(jpe?g|png|gif|webp|webm|ogg|mp3|wav))$/i.exec(req.path);
    if (!m) return res.sendStatus(404);
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=86400', 'Referrer-Policy': 'no-referrer' });
    // Old diskStorage used <milliseconds>_<six-base36> names, never UUIDs.
    if (/^\d+_[a-z0-9]{1,6}\./i.test(m[1])) return legacy(req, res, () => res.sendStatus(404));
    if (mongoose.connection.readyState !== 1) return res.sendStatus(503);
    try {
      const db = bucket();
      const f = await db.find({ filename: m[1] }).limit(1).next();
      if (!f) return res.sendStatus(404);
      const mime = f.metadata?.mime === 'video/webm' && m[2] === 'webm' ? 'video/webm' : TYPES[path.extname(f.filename).slice(1)];
      if (!mime) return res.sendStatus(404);
      res.set({ 'Content-Type': mime, 'Accept-Ranges': 'bytes' });
      let start = 0, end = f.length;
      const range = req.range(f.length);
      if (range === -1) return res.set('Content-Range', 'bytes */' + f.length).sendStatus(416);
      if (Array.isArray(range) && range.type === 'bytes' && range.length === 1) {
        start = range[0].start; end = range[0].end + 1;
        res.status(206).set('Content-Range', 'bytes ' + start + '-' + (end-1) + '/' + f.length);
      }
      res.set('Content-Length', String(end-start));
      if (req.method === 'HEAD') return res.end();
      await pipeline(db.openDownloadStream(f._id, { start, end }), res);
    } catch { if (!res.headersSent && !res.destroyed) res.sendStatus(503); }
  });
}

module.exports = { registerUploads, identify };
