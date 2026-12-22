import mongoose from 'mongoose';
import { ctx } from '../src/tenant.js';
import { Business, Customer, Invoice, Counter, Stock, Payment, Reminder } from '../src/models.js';
const shops = [['03110000001', 'ریاض ٹیلرز', ['سلائی', 'سوٹ', 'کڑھائی']], ['03110000002', 'المدینہ کریانہ', ['tea', 'sugar', 'flour', 'rice']],
  ['03110000003', 'خان ورکشاپ', ['oil change', 'tyre repair', 'welding']]];
const people = [['Ahmed', '03220000001'], ['Ahmed Raza', '03220000002'], ['Sana', '03220000003'], ['Bilal', '03220000004'],
  ['Asad', '03220000005'], ['Hina', '03220000006'], ['Usman', '03220000007'], ['Fatima', '03220000008']];
await mongoose.connect(process.env.MONGO_URI);
for (const [s, [phone, name, items]] of shops.entries()) {
  const shop = await Business.findOneAndUpdate({ phone }, { name, language: 'ur' }, { upsert: true, new: true });
  const tenantId = shop.id;
  await ctx.run({ tenantId }, async () => {
    for (const M of [Customer, Invoice, Counter, Stock, Payment, Reminder]) await M.deleteMany({});   // safe to run again
    const customers = await Customer.insertMany(people.map(([name, phone]) => ({ name, phone, tenantId })));
    const invoices = [], payments = [], reminders = [];
    for (let i = 0; i < 24; i++) {
      const c = customers[(i * 3 + s) % customers.length], total = 500 + ((i * 7 + s * 3) % 20) * 250;
      const paid = [total, total / 2, 0][i % 3], when = new Date(Date.now() - (i % 12) * 864e5);
      const stamp = { tenantId, createdAt: when, updatedAt: when };
      invoices.push({ ...stamp, number: i + 1, customerId: c.id, customerName: c.name, customerPhone: c.phone,
        items: [{ name: items[i % items.length], amount: total }], total, paid, status: ['paid', 'partly paid', 'unpaid'][i % 3] });
      if (paid) payments.push({ ...stamp, customerPhone: c.phone, amount: paid });
      if (!paid && i % 2) reminders.push({ ...stamp, customerPhone: c.phone, amount: total });
    }
    await Invoice.insertMany(invoices, { timestamps: false });
    await Payment.insertMany(payments, { timestamps: false });
    await Reminder.insertMany(reminders, { timestamps: false });
    await Stock.insertMany(items.map((item, i) => ({ tenantId, name: item, quantity: 20 + i * 15, price: 200 + i * 150 })));
    await Counter.create({ seq: invoices.length });
  });
  console.log(`Shop ${phone}: ${people.length} customers, 24 invoices`);
}
console.log('Customers log in with 03220000001 to 03220000008');
await mongoose.disconnect();
