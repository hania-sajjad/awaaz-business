import { AsyncLocalStorage } from 'node:async_hooks';
export const ctx = new AsyncLocalStorage();
const current = () => {
  const id = ctx.getStore()?.tenantId;
  if (!id) throw new Error('Tenant context missing');   // fail closed
  return id;
};
export function tenantPlugin(schema) {
  schema.add({ tenantId: { type: String, required: true } });
  schema.pre(['find','findOne','countDocuments','findOneAndUpdate','findOneAndDelete','updateOne','updateMany','deleteOne','deleteMany'], function () {
    if (this.getOptions().crossTenant) return;          // only the customer's own-records view
    this.where({ tenantId: current() });
  });
  schema.pre('aggregate', function () { this.pipeline().unshift({ $match: { tenantId: current() } }); });
  schema.pre('validate', function () { this.tenantId = current(); });
}
