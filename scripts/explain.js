import mongoose from 'mongoose';
import { Invoice } from '../src/models.js';
import { ctx } from '../src/tenant.js';
await mongoose.connect(process.env.MONGO_URI);
await Invoice.init();
await ctx.run({ tenantId: 'explain-demo' }, async () => {
  await Invoice.deleteMany({});
  await Invoice.insertMany(Array.from({ length: 2000 }, (_, i) => ({ number: i + 1, customerId: `c${i % 100}`,
    customerPhone: `demo${i % 100}`, total: 100, status: i % 4 ? 'paid' : 'unpaid' })));
  const queries = {
    'open invoices of one customer': () => Invoice.find({ customerId: 'c4', status: { $ne: 'paid' } }).sort('number'),
    'invoices since a date': () => Invoice.find({ createdAt: { $gte: new Date(Date.now() - 864e5) } }),
    "customer's own invoices": () => Invoice.find({ customerPhone: 'demo4' }).setOptions({ crossTenant: true })
  };
  const rows = [];
  for (const [query, q] of Object.entries(queries))
    for (const scan of [true, false]) {
      const x = await (scan ? q().hint({ $natural: 1 }) : q()).explain('executionStats');
      let plan = x.queryPlanner.winningPlan.queryPlan || x.queryPlanner.winningPlan;
      const stages = []; let index = '-';
      for (; plan; plan = plan.inputStage) { stages.push(plan.stage); index = plan.indexName || index; }
      const s = x.executionStats;
      rows.push({ query, mode: scan ? 'no index' : 'index', stages: stages.join('>'), index, examined: s.totalDocsExamined, returned: s.nReturned });
    }
  console.table(rows);
  await Invoice.deleteMany({});
});
await mongoose.disconnect();
