import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Customer } from '../src/models.js';
import { api, connect, disconnect, login, newPhone, run, command, wait } from './helpers.js';
let a, b, pending; const shared = newPhone();
before(async () => {
  await connect(); a = await login(); b = await login();
  await run(a, `add customer Sana ${shared}`);
  await run(a, 'send invoice of 700 to Sana for tea');
  pending = await command(a, 'Sana paid 100');
});
after(disconnect);

test('B cannot read A\'s command', () => api().get(`/api/command/${pending._id}`).set(b.auth).expect(404));
test('B cannot confirm A\'s command', () => api().post(`/api/confirm/${pending._id}`).set(b.auth).send({}).expect(410));
test('B cannot cancel A\'s command', async () => {
  await api().delete(`/api/pending/${pending._id}`).set(b.auth);
  assert.equal((await wait(a, pending._id)).status, 'ready');
});
test('B\'s summary has none of A\'s data, even with a forged tenant header', async () => {
  const r = await api().get('/api/summary').set(b.auth).set('X-Tenant-Id', 'anything').expect(200);
  assert.deepEqual(r.body, { todaySales: 0, owes: {} });
});
test('B cannot find A\'s customer', async () => assert.equal((await command(b, 'send invoice of 10 to Sana for tea')).status, 'failed'));
test('same customer phone is allowed in another business', async () => assert.equal((await run(b, `add customer Sana ${shared}`)).added, 'Sana'));
test('query without tenant context is refused', () => assert.rejects(async () => await Customer.find(), /Tenant context missing/));
