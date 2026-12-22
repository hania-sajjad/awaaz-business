const rs = n => 'Rs. ' + Number(n).toLocaleString('en-PK');
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? '', className: cls || '' });
const box = (cls, ...rows) => { const d = el('div', '', 'box ' + (cls || '')); d.append(...rows); return d; };
const row = (label, value) => { const d = el('div', '', 'row'); d.append(el('span', label), el('b', value)); return d; };
const STATUS = { unpaid: '🔴 باقی', 'partly paid': '🟡 کچھ ادا', paid: '🟢 ادا شدہ' };
const view = (...nodes) => document.getElementById('view').replaceChildren(...nodes);

function history_(list) {
  document.getElementById('history').replaceChildren(...list.map(c => box('', el('div', c.transcript || '🎤'),
    row(tr(c.status), new Date(c.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })))));
}
function invoices(list, reminders = [], payments = []) {
  const notes = reminders.map(r => box('unpaid', row('🔔 ' + new Date(r.createdAt).toLocaleDateString('en-GB'), rs(r.amount))));
  if (!list.length) return view(...notes, box('', el('p', '📭')));
  view(...notes, ...payments.map(p => box('paid', row('💵 ' + new Date(p.createdAt).toLocaleDateString('en-GB'), rs(p.amount)))), box('total', row('💰 باقی رقم', rs(list.reduce((s, i) => s + i.total - i.paid, 0)))),
    ...[...list].reverse().map(i => box(i.status.split(' ')[0],
      el('b', '🏪 ' + (i.businessName || '')), row('🧾 #' + i.number, new Date(i.createdAt).toLocaleDateString('en-GB')),
      ...i.items.map(x => row('📦 ' + x.name, rs(x.amount))),
      ...(i.discount ? [row('🏷️ رعایت', rs(i.discount))] : []), row('کل', rs(i.total)), row('💵 ادا', rs(i.paid)), row('باقی', rs(i.total - i.paid)),
      el('div', STATUS[i.status]))));
}
function summaryView(s) {
  document.getElementById('today').replaceChildren(box('total', row('📊 آج کی فروخت', rs(s.todaySales))),
    ...Object.entries(s.owes).map(([name, due]) => box('unpaid', row('👤 ' + name, rs(due)))));
}
function results(list) {
  view(...list.map(r => r.error ? box('unpaid', el('div', '⚠️ ' + tr(r.error)))
    : r.left !== undefined ? box('total', row('📦 ' + r.item, r.left), row('قیمت', rs(r.price)))
    : r.stock ? box('paid', row('✅ 📦 ' + r.stock, r.quantity), row('قیمت', rs(r.price)))
    : r.reminded ? box('paid', row('✅ 🔔 ' + r.reminded, rs(r.due)))
    : r.discount ? box('paid', row('✅ 🏷️ #' + r.invoiceNo, rs(r.discount)), row('باقی', rs(r.remaining)))
    : r.best ? box('total', row('🏆 ' + r.best, rs(r.total)))
    : r.invoice ? box('paid', row('✅ 🧾 #' + r.invoice, rs(r.total)))
    : r.paid ? box('paid', row('✅ 💵', rs(r.paid)), row('باقی', rs(r.remaining)))
    : r.added ? box('paid', el('div', '✅ 👤 ' + r.added))
    : box('total', row('📊 آج کی فروخت', rs(r.todaySales)), ...Object.entries(r.owes).map(([n, d]) => row('👤 ' + n, rs(d))))));
}
