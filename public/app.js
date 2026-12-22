const $ = id => document.getElementById(id);
let token, refresh, rec, renewing, socket;
const show = x => $('out').textContent = tr(x);
const renew = () => renewing ||= fetch('/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh }) })
  .then(async r => { if (!r.ok) return location.reload(); ({ token, refresh } = await r.json()); })
  .finally(() => { renewing = null; });
async function api(url, body, method = body ? 'POST' : 'GET', retried) {
  const form = body instanceof FormData;
  const r = await fetch('/api/' + url, { method, body: form ? body : body && JSON.stringify(body),
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(body && !form && { 'Content-Type': 'application/json' }) } });
  if (r.status === 401 && refresh && !retried) { await renew(); return api(url, body, method, true); }
  const d = await r.json().catch(() => ({ error: 'Try again later' }));
  if (!r.ok) { show(d.error); throw new Error(d.error); }
  return d;
}
async function record(button, send) {
  if (rec?.state === 'recording') return rec.stop();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), parts = [], label = button.textContent;
  rec = new MediaRecorder(stream);
  rec.ondataavailable = e => parts.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach(t => t.stop()); button.textContent = label;
    const f = new FormData(); f.append('audio', new Blob(parts, { type: rec.mimeType }), 'a.webm');
    show('understanding'); await send(f);
  };
  rec.start(); button.textContent = '⏹️'; socket.emit('listening');
  const r = rec; setTimeout(() => r.state === 'recording' && r.stop(), 30000);
}
const loadToday = async () => summaryView(await api('summary'));
const loadHistory = async () => { history_(await api('history')); setTimeout(loadToday, 1000); };
const loadCustomer = async () => invoices(await api('my-invoices'), await api('my-reminders'), await api('my-payments'));
function card(d) {
  $('card').replaceChildren();
  if (d.status === 'done') { show('done'); loadHistory(); return results(d.results); }
  if (d.status !== 'ready') { loadHistory(); return show(d.message || d.status); }
  show('ready');
  const add = (tag, text) => { const e = document.createElement(tag); e.textContent = text; $('card').append(e); return e; };
  add('p', d.transcript);
  const picks = {};
  const icons = { check_stock: '📦❓', create_invoice: '🧾', record_payment: '💵', add_customer: '👤', report: '📊', add_stock: '📦', send_reminder: '🔔', give_discount: '🏷️', best_customer: '🏆' };
  d.actions.forEach((a, i) => {
    add('h3', [icons[a.type], a.customer || a.name, a.amount && 'Rs. ' + a.amount, a.quantity && '× ' + a.quantity, a.price && '@ Rs. ' + a.price, a.item, a.phone].filter(Boolean).join(' '));
    if (a.choices?.length > 1) {
      const sel = add('select', ''); sel.add(new Option('👤 ؟', ''));
      a.choices.forEach(c => sel.add(new Option(c.label, c.id)));
      sel.onchange = () => picks[i] = sel.value;
    }
  });
  add('button', '✅').onclick = async () => { await api('confirm/' + d._id, { picks }).catch(e => { throw e; }); $('card').replaceChildren(); };
  add('button', '❌').onclick = async () => { await api('pending/' + d._id, null, 'DELETE'); $('card').replaceChildren(); show('cancelled'); loadHistory(); };
}
$('send').onclick = () => api('otp', { phone: $('phone').value }).then(() => show('📩 ✔'));
$('go').onclick = async () => {
  const d = await api('login', { phone: $('phone').value, code: $('code').value, role: $('role').value, language: $('lang').value });
  ({ token, refresh } = d); $('login').hidden = true; show('');
  LANG = $('lang').value; localise(document.body);
  socket = io({ auth: cb => cb({ token }) });
  socket.on('connect_error', () => setTimeout(async () => { await renew(); socket.connect(); }, 2000));
  socket.on('status', show);
  socket.on('command', c => card({ ...c, _id: c.id }));
  socket.on('notify', async t => { show('🔔 ' + tr(t)); if (d.role === 'customer') loadCustomer(); });
  if (d.role === 'customer') {
    const { name } = await api('my-name');
    $('who').textContent = name ? '👤 ' + name : '';
    return loadCustomer();
  }
  $('owner').hidden = false; $('bottom').hidden = false;
  $('testbox').hidden = !location.search.includes('test');
  const me = await api('me');
  $('shop').textContent = me.name ? '🏪 ' + me.name : '';
  $('namebtn').hidden = Boolean(me.name);
  loadHistory();
};
$('namebtn').onclick = () => record($('namebtn'), async f => {
  const { name } = await api('business-name', f);
  $('shop').textContent = '🏪 ' + name; $('namebtn').hidden = true; show('done');
});
$('mic').onclick = () => { $('card').replaceChildren(); view(); record($('mic'), f => api('command', f)); };
$('run').onclick = async () => { $('card').replaceChildren(); show('understanding'); await api('command', { text: $('text').value }); };
$('sum').onclick = loadToday;
