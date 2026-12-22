import crypto from 'node:crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import { Otp } from '../src/models.js';
export const api = () => request('http://localhost:3000');
export const newPhone = () => '03' + String(crypto.randomInt(1e8, 1e9));
export const connect = () => mongoose.connect(process.env.MONGO_URI);
export const disconnect = () => mongoose.disconnect();
export const setOtp = (phone, code = '123456') => Otp.findOneAndUpdate({ phone },
  { hash: crypto.createHmac('sha256', process.env.JWT_SECRET).update(code).digest('hex'), expires: Date.now() + 60e3, attempts: 0 }, { upsert: true });
export async function login(phone = newPhone(), role = 'owner') {
  await setOtp(phone);
  const r = await api().post('/api/login').send({ phone, role, code: '123456' }).expect(200);
  return { phone, auth: { Authorization: `Bearer ${r.body.token}` } };
}
export async function wait(user, id, ...busy) {
  for (let i = 0; i < 100; i++) {
    const r = await api().get(`/api/command/${id}`).set(user.auth).expect(200);
    if (!busy.includes(r.body.status)) return r.body;
    await new Promise(s => setTimeout(s, 200));
  }
  throw new Error('Timed out: is Kafka connected?');
}
export async function command(user, text) {
  const r = await api().post('/api/command').set(user.auth).send({ text }).expect(202);
  return wait(user, r.body.id, 'received');
}
export async function run(user, text) {
  const c = await command(user, text);
  if (c.status !== 'ready') throw new Error(c.message);
  await api().post(`/api/confirm/${c._id}`).set(user.auth).send({}).expect(202);
  return (await wait(user, c._id, 'confirmed')).results[0];
}
