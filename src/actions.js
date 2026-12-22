import Ajv from 'ajv';
import { Customer, Invoice, Counter, Stock, Reminder, Payment } from './models.js';
const str = { type: 'string', minLength: 1, maxLength: 80 };
const money = { type: 'number', exclusiveMinimum: 0, maximum: 1e8 };
const phone = { type: 'string', pattern: '^03\\d{9}$' };
const obj = (type, props) => ({ type: 'object', additionalProperties: false,
  required: ['type', ...Object.keys(props)], properties: { type: { const: type }, ...props } });
export const catalogue = {
  add_customer: obj('add_customer', { name: str, phone }),
  create_invoice: obj('create_invoice', { customer: str, amount: money, item: str }),
  record_payment: obj('record_payment', { customer: str, amount: money }),
  report: obj('report', {}),
  add_stock: obj('add_stock', { item: str, quantity: { type: 'integer', minimum: 1, maximum: 1e6 }, price: money }),
  send_reminder: obj('send_reminder', { customer: str }),
  give_discount: obj('give_discount', { customer: str, amount: money }),
  best_customer: obj('best_customer', {}),
  check_stock: obj('check_stock', { item: str })
};
const ajv = new Ajv();
const validators = Object.fromEntries(Object.entries(catalogue).map(([k, s]) => [k, ajv.compile(s)]));
export const validate = a => Object.hasOwn(validators, a?.type) && validators[a.type](a);
export const statusOf = (paid, total) => paid <= 0 ? 'unpaid' : paid < total ? 'partly paid' : 'paid';
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const findCustomers = name => Customer.find({ name: new RegExp(`^${escape(name)}\\b`, 'i') }).lean();

export async function summary() {
  const start = new Date(Date.now() + 5 * 36e5); start.setUTCHours(0, 0, 0, 0);
  const all = await Invoice.find().lean();
  const today = all.filter(i => i.createdAt >= new Date(start - 5 * 36e5));
  const owes = {};
  for (const i of all) if (i.total > i.paid) owes[i.customerName] = (owes[i.customerName] || 0) + i.total - i.paid;
  return { todaySales: today.reduce((s, i) => s + i.total, 0), owes };
}

export async function execute(a, emit) {
  if (a.type === 'report') return summary();
  if (a.type === 'add_customer') {
    await Customer.create({ name: a.name, phone: a.phone });
    return { added: a.name };
  }
  if (a.type === 'check_stock') {
    const s = await Stock.findOne({ name: a.item.toLowerCase() });
    if (!s) throw new Error('Item not found in stock');
    return { item: s.name, left: s.quantity, price: s.price };
  }
  if (a.type === 'add_stock') {
    const s = await Stock.findOneAndUpdate({ name: a.item.toLowerCase() }, { $inc: { quantity: a.quantity }, price: a.price }, { upsert: true, new: true });
    return { stock: s.name, quantity: s.quantity, price: s.price };
  }
  if (a.type === 'best_customer') {
    const start = new Date(Date.now() + 5 * 36e5); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
    const totals = {};
    for (const i of await Invoice.find({ createdAt: { $gte: new Date(start - 5 * 36e5) } }).lean())
      totals[i.customerId] = { name: i.customerName, total: (totals[i.customerId]?.total || 0) + i.total };
    const best = Object.values(totals).sort((x, y) => y.total - x.total)[0];
    if (!best) throw new Error('No sales this month');
    return { best: best.name, total: best.total };
  }
  const c = await Customer.findOne({ _id: a.customerId });
  if (!c) throw new Error('Customer not found');
  if (a.type === 'create_invoice') {
    const { seq } = await Counter.findOneAndUpdate({}, { $inc: { seq: 1 } }, { upsert: true, new: true });
    const inv = await Invoice.create({ number: seq, customerId: c.id, customerName: c.name,
      customerPhone: c.phone, items: [{ name: a.item, amount: a.amount }], total: a.amount });
    emit('invoice.created', { phone: c.phone, text: `Invoice #${seq}: Rs. ${a.amount}` });
    return { invoice: seq, total: a.amount };
  }
  if (a.type === 'give_discount') {
    const last = await Invoice.findOne({ customerId: c.id }).sort('-number');
    if (!last || a.amount > last.total - last.paid) throw new Error('Discount is more than the last bill balance');
    last.total -= a.amount; last.discount += a.amount;
    last.status = last.paid >= last.total ? 'paid' : statusOf(last.paid, last.total);
    await last.save();
    emit('invoice.updated', { phone: c.phone, text: `Discount Rs. ${a.amount} on invoice #${last.number}` });
    return { discount: a.amount, invoiceNo: last.number, remaining: last.total - last.paid };
  }
  const open = await Invoice.find({ customerId: c.id, status: { $ne: 'paid' } }).sort('number');
  const due = open.reduce((s, i) => s + i.total - i.paid, 0);
  if (a.type === 'send_reminder') {
    if (!due) throw new Error('Nothing is pending');
    await Reminder.create({ customerPhone: c.phone, amount: due });
    emit('reminder.created', { phone: c.phone, text: `Reminder: Rs. ${due} is pending` });
    return { reminded: c.name, due };
  }
  if (a.amount > due) throw new Error(`Only Rs. ${due} is pending`);
  let left = a.amount;
  for (const i of open) {
    const part = Math.min(left, i.total - i.paid);
    if (!part) break;
    i.paid += part; i.status = statusOf(i.paid, i.total); left -= part;
    await i.save();
  }
  await Payment.create({ customerPhone: c.phone, amount: a.amount });
  emit('payment.recorded', { phone: c.phone, text: `Payment received: Rs. ${a.amount}` });
  return { paid: a.amount, remaining: due - a.amount };
}
