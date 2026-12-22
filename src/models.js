import mongoose from 'mongoose';
import { tenantPlugin } from './tenant.js';
const model = (name, def, { tenant = true, index } = {}) => {
  const s = new mongoose.Schema(def, { timestamps: true });
  if (name === 'Invoice') {
    s.index({ tenantId: 1, customerId: 1, number: 1 });
    s.index({ tenantId: 1, createdAt: -1 });
  }
  if (tenant) s.plugin(tenantPlugin);
  if (index) s.index(...index);
  return mongoose.model(name, s);
};
export const Business = model('Business', { phone: { type: String, unique: true }, language: String, name: String }, { tenant: false });
export const Otp = model('Otp', { phone: { type: String, unique: true }, hash: String, expires: Date, attempts: Number }, { tenant: false });
export const Customer = model('Customer', { name: String, phone: String }, { index: [{ tenantId: 1, phone: 1 }, { unique: true }] });
export const Invoice = model('Invoice', {
  number: Number, customerId: String, customerName: String, customerPhone: { type: String, index: true },
  items: [{ name: String, amount: Number }], total: Number, paid: { type: Number, default: 0 },
  status: { type: String, default: 'unpaid' }, discount: { type: Number, default: 0 }
}, { index: [{ tenantId: 1, number: 1 }, { unique: true }] });
export const Counter = model('Counter', { seq: Number }, { index: [{ tenantId: 1 }, { unique: true }] });
export const Command = model('Command', { status: String, transcript: String, language: String, audio: Buffer, mime: String,
  actions: Array, results: Array, message: String, expiresAt: Date }, { index: [{ tenantId: 1, createdAt: -1 }] });
export const Audit = model('Audit', { eventId: String, topic: String });
export const Stock = model('Stock', { name: String, quantity: Number, price: Number }, { index: [{ tenantId: 1, name: 1 }, { unique: true }] });
export const Reminder = model('Reminder', { customerPhone: { type: String, index: true }, amount: Number });
export const Refresh = model('Refresh', { hash: { type: String, unique: true }, claims: Object, expires: { type: Date, expires: 0 } }, { tenant: false });
export const Payment = model('Payment', { customerPhone: { type: String, index: true }, amount: Number });
