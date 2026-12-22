import { api, connect, disconnect, login, newPhone, run } from '../test/helpers.js';
await connect();
const owner = await login();
await run(owner, `add customer Sana ${newPhone()}`);
for (let i = 0; i < 5; i++) await run(owner, 'send invoice of 500 to Sana for tea');
const TOTAL = 1000, CONCURRENCY = 20, times = [];
let sent = 0, errors = 0;
const began = performance.now();
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (sent++ < TOTAL) {
    const t = performance.now();
    const r = await api().get('/api/summary').set(owner.auth);
    if (r.status !== 200) errors++;
    times.push(performance.now() - t);
  }
}));
times.sort((a, b) => a - b);
const at = p => +times[Math.floor(p * (times.length - 1))].toFixed(1);
console.table({ requests: times.length, concurrency: CONCURRENCY, errors,
  'requests/sec': Math.round(times.length / ((performance.now() - began) / 1000)), 'median ms': at(0.5), 'p95 ms': at(0.95), 'max ms': at(1) });
await disconnect();
