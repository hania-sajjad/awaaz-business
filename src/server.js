import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';
import { ctx } from './tenant.js';
import { Business, Otp, Invoice, Command, Reminder, Refresh, Payment, Customer } from './models.js';
import { otpSender } from './otp.js';
import { transcribe } from './ai.js';
import { summary } from './actions.js';
import { publish, startBus } from './bus.js';
import { cached } from './cache.js';
import { consumers } from './workers.js';

const { JWT_SECRET, MONGO_URI } = process.env;
if (!JWT_SECRET || !MONGO_URI) throw new Error('Set JWT_SECRET and MONGO_URI');
const app = express(), server = http.createServer(app), io = new Server(server, { serveClient: false, allowRequest: (req, done) => done(null, sameOrigin(req.headers)) });
// CORS policy: browsers may call the API only from the app's own origin (or ALLOWED_ORIGIN)
function sameOrigin({ origin, host }) {
  return !origin || origin === process.env.ALLOWED_ORIGIN || origin.replace(/^https?:\/\//, '') === host;
}
const security = helmet({ crossOriginEmbedderPolicy: true,
  contentSecurityPolicy: { directives: { 'style-src': ["'self'"], 'font-src': ["'self'"] } } });
app.use((req, res, next) => {
  req.id = crypto.randomUUID(); res.set('X-Request-Id', req.id);
  const start = performance.now(), url = req.path;
  res.on('finish', () => console.log(JSON.stringify({ requestId: req.id, method: req.method, path: url, status: res.statusCode, ms: +(performance.now() - start).toFixed(1) })));
  next();
});
app.use(security, (req, res, next) => {
  res.set({ 'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()', 'Cache-Control': 'no-store' });
  next();
});
// served by Express (not Socket.IO) so that it gets the security headers
app.get('/vendor/socket.io.js', (req, res) => res.sendFile(path.resolve('node_modules/socket.io/client-dist/socket.io.min.js')));
app.use('/api', (req, res, next) => sameOrigin(req.headers) ? next() : res.status(403).json({ error: 'Origin not allowed' }));
app.param('id', (req, res, next, id) => /^[a-f\d]{24}$/i.test(id) ? next() : res.status(400).json({ error: 'Invalid id' }));
app.use(express.json({ limit: '10kb' }), express.static('public'));
const hash = s => crypto.createHmac('sha256', JWT_SECRET).update(s).digest('hex');
const isPhone = p => typeof p === 'string' && /^03\d{9}$/.test(p);
const limit = rateLimit({ windowMs: 10 * 60e3, limit: 30 });
const commandLimit = rateLimit({ windowMs: 60e3, limit: 30 });

app.post('/api/otp', limit, async (req, res) => {
  const { phone } = req.body;
  if (!isPhone(phone)) return res.status(400).json({ error: 'Invalid phone' });
  const code = String(crypto.randomInt(100000, 1000000));
  await Otp.findOneAndUpdate({ phone }, { hash: hash(code), expires: Date.now() + 5 * 60e3, attempts: 0 }, { upsert: true });
  await otpSender.send(phone, code);
  res.json({ sent: true });
});
app.post('/api/login', limit, async (req, res) => {
  const { phone, code, role, language } = req.body;
  if (!isPhone(phone)) return res.status(400).json({ error: 'Invalid phone' });
  const otp = await Otp.findOneAndUpdate({ phone, expires: { $gt: new Date() }, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } });
  if (!otp || otp.hash !== hash(String(code))) return res.status(401).json({ error: 'Wrong or expired code' });
  await Otp.deleteOne({ phone });
  let claims = { role: 'customer', phone };
  if (role !== 'customer') {
    const b = await Business.findOneAndUpdate({ phone }, { language: String(language || 'ur') }, { upsert: true, new: true });
    claims = { role: 'owner', tenantId: b.id, language: b.language };
  }
  res.json(await issue(claims));
});

// short access token; the refresh token is stored hashed and replaced on every use
async function issue(claims) {
  const refresh = crypto.randomBytes(32).toString('hex');
  await Refresh.create({ hash: hash(refresh), claims, expires: Date.now() + 7 * 864e5 });
  return { token: jwt.sign(claims, JWT_SECRET, { expiresIn: '15m' }), refresh, role: claims.role };
}
const refreshLimit = rateLimit({ windowMs: 10 * 60e3, limit: 30 });
app.post('/api/refresh', refreshLimit, async (req, res) => {
  const old = await Refresh.findOneAndDelete({ hash: hash(String(req.body?.refresh)), expires: { $gt: new Date() } });
  if (!old) return res.status(401).json({ error: 'Login again' });
  res.json(await issue(old.claims));
});
app.post('/api/logout', refreshLimit, async (req, res) => {
  await Refresh.deleteOne({ hash: hash(String(req.body?.refresh)) }); res.json({ done: true });
});

const auth = role => (req, res, next) => {
  try { req.user = jwt.verify(req.headers.authorization?.slice(7), JWT_SECRET); }
  catch { return res.status(401).json({ error: 'Login required' }); }
  if (req.user.role !== role) return res.status(403).json({ error: 'Forbidden' });
  next();
};
const tenant = (req, res, next) => ctx.run({ tenantId: req.user.tenantId, requestId: req.id }, next);
const upload = multer({ limits: { fileSize: 2e6 }, fileFilter: (r, f, cb) => cb(null, f.mimetype.startsWith('audio/')) });

app.post('/api/command', auth('owner'), commandLimit, upload.single('audio'), tenant, async (req, res) => {
  const transcript = String(req.body?.text || '').slice(0, 500);
  if (!req.file && !transcript) return res.status(400).json({ error: 'Please repeat' });
  const c = await Command.create({ status: 'received', transcript, language: req.user.language, audio: req.file?.buffer, mime: req.file?.mimetype });
  try { await publish('voice.command.received', req.user.tenantId, { id: c.id }); }
  catch (e) { await Command.deleteOne({ _id: c.id }); throw e; }
  res.status(202).json({ id: c.id });
});
app.get('/api/command/:id', auth('owner'), tenant, async (req, res) => {
  const c = await Command.findOne({ _id: req.params.id }).select('-audio -tenantId').lean();
  c ? res.json(c) : res.status(404).json({ error: 'Not found' });
});
app.post('/api/confirm/:id', auth('owner'), tenant, async (req, res) => {
  const ready = await Command.findOne({ _id: req.params.id, status: 'ready', expiresAt: { $gt: new Date() } });
  if (!ready) return res.status(410).json({ error: 'Expired' });
  const picks = req.body?.picks || {};
  if (ready.actions.some((a, i) => a.choices?.length > 1 && !a.choices.some(x => x.id === picks[i])))
    return res.status(400).json({ error: 'Choose a customer' });
  // atomic status change: a command can only be confirmed once
  const c = await Command.findOneAndUpdate({ _id: ready.id, status: 'ready' }, { status: 'confirmed' });
  if (!c) return res.status(409).json({ error: 'Already confirmed' });
  try { await publish('command.confirmed', req.user.tenantId, { id: c.id, picks }); }
  catch (e) { await Command.updateOne({ _id: c.id }, { status: 'ready' }); throw e; }
  res.status(202).json({ id: c.id });
});
app.delete('/api/pending/:id', auth('owner'), tenant, async (req, res) => {
  await Command.updateOne({ _id: req.params.id, status: 'ready' }, { status: 'cancelled' }); res.json({ cancelled: true });
});
app.get('/api/summary', auth('owner'), tenant, async (req, res) => res.json(await cached(req.user.tenantId, summary)));
app.get('/api/me', auth('owner'), async (req, res) => res.json({ name: (await Business.findById(req.user.tenantId))?.name }));
app.post('/api/business-name', auth('owner'), commandLimit, upload.single('audio'), async (req, res) => {
  const name = req.file && (await transcribe(req.file, req.user.language)).trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Please repeat' });
  await Business.updateOne({ _id: req.user.tenantId }, { name });
  res.json({ name });
});
app.get('/api/history', auth('owner'), tenant, async (req, res) =>
  res.json(await Command.find().sort('-createdAt').limit(8).select('transcript status createdAt').lean()));
app.get('/api/my-invoices', auth('customer'), async (req, res) => {
  const list = await Invoice.find({ customerPhone: req.user.phone }).setOptions({ crossTenant: true }).lean();
  const shops = await Business.find({ _id: { $in: list.map(i => i.tenantId) } }).lean();   // one query, no N+1
  const names = new Map(shops.map(b => [String(b._id), b.name]));
  res.json(list.map(({ tenantId, ...i }) => ({ ...i, businessName: names.get(tenantId) })));
});
app.get('/api/my-name', auth('customer'), async (req, res) =>
  res.json({ name: (await Customer.findOne({ phone: req.user.phone }).setOptions({ crossTenant: true }).sort('-createdAt'))?.name }));
app.get('/api/my-payments', auth('customer'), async (req, res) =>
  res.json(await Payment.find({ customerPhone: req.user.phone }).setOptions({ crossTenant: true }).sort('-createdAt').limit(10).select('amount createdAt').lean()));
app.get('/api/my-reminders', auth('customer'), async (req, res) =>
  res.json(await Reminder.find({ customerPhone: req.user.phone }).setOptions({ crossTenant: true }).sort('-createdAt').limit(5).select('amount createdAt').lean()));
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { console.error(err.message); res.status(err.status || 500).json({ error: err.status === 503 ? err.message : 'Something went wrong. Try again.' }); });

io.use((s, next) => { try { s.user = jwt.verify(s.handshake.auth.token, JWT_SECRET); next(); } catch { next(new Error('unauthorized')); } });
io.on('connection', s => {
  const room = s.user.role === 'owner' ? `t:${s.user.tenantId}` : `c:${s.user.phone}`;
  s.join(room);
  if (s.user.role === 'owner') s.on('listening', () => io.to(room).emit('status', 'listening'));
});
await mongoose.connect(MONGO_URI);
server.listen(3000, () => console.log('http://localhost:3000'));
startBus(consumers(io));
