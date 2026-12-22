import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, connect, disconnect, login, newPhone, setOtp, run, command, wait } from './helpers.js';
let owner; const phone = newPhone();
before(async () => { await connect(); owner = await login(); });
after(disconnect);

test('wrong OTP is rejected', async () => {
  const p = newPhone(); await setOtp(p);
  await api().post('/api/login').send({ phone: p, code: '000000' }).expect(401);
});
test('protected route needs a token', () => api().get('/api/summary').expect(401));
test('add_customer', async () => assert.equal((await run(owner, `add customer Sana ${phone}`)).added, 'Sana'));
test('create_invoice', async () => assert.equal((await run(owner, 'send invoice of 5000 to Sana for tea')).total, 5000));
test('record_payment', async () => assert.equal((await run(owner, 'Sana paid 2000')).remaining, 3000));
test('give_discount', async () => assert.equal((await run(owner, 'give Sana 500 off')).remaining, 2500));
test('send_reminder', async () => assert.equal((await run(owner, 'remind Sana')).due, 2500));
test('add_stock', async () => assert.equal((await run(owner, 'add 50 packets of tea at Rs. 400 each')).quantity, 50));
test('report', async () => assert.equal((await run(owner, 'who owes me money')).owes.Sana, 2500));
test('best_customer', async () => assert.equal((await run(owner, 'who is my best customer')).best, 'Sana'));
test('unsupported request is refused', async () => assert.equal((await command(owner, 'play a song')).status, 'failed'));
test('a command cannot be confirmed twice', async () => {
  const c = await command(owner, 'who owes me money');
  await api().post(`/api/confirm/${c._id}`).set(owner.auth).send({}).expect(202);
  await wait(owner, c._id, 'confirmed');
  await api().post(`/api/confirm/${c._id}`).set(owner.auth).send({}).expect(410);
});
test('refresh token works once only', async () => {
  const p = newPhone(); await setOtp(p);
  const { body } = await api().post('/api/login').send({ phone: p, code: '123456' }).expect(200);
  await api().post('/api/refresh').send({ refresh: body.refresh }).expect(200);
  await api().post('/api/refresh').send({ refresh: body.refresh }).expect(401);
});
test('other websites are refused', () => api().post('/api/otp').set('Origin', 'http://evil.example').send({}).expect(403));
test('badly formed id is rejected', () => api().get('/api/command/abc').set(owner.auth).expect(400));
test('check_stock', async () => assert.equal((await run(owner, 'how much tea is left')).left, 50));
