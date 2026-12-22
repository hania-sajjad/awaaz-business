import { Command, Audit } from './models.js';
import { validate, execute, findCustomers } from './actions.js';
import { transcribe, interpret } from './ai.js';
import { publish, TOPICS } from './bus.js';
import { invalidate } from './cache.js';

export function consumers(io) {
  const push = c => io.to(`t:${c.tenantId}`).emit('command', { id: c.id, status: c.status, transcript: c.transcript, actions: c.actions, message: c.message, results: c.results });
  const finish = async (id, fields) => {
    const c = await Command.findOneAndUpdate({ _id: id }, { ...fields, $unset: { audio: 1 } }, { new: true }); // delete raw audio
    if (c) push(c);
  };
  const fail = e => finish(e.data.id, { status: 'failed', message: 'Something went wrong. Please repeat.' });

  async function pipeline({ tenantId, data, eventId }) {
    const c = await Command.findOne({ _id: data.id, status: 'received' });
    if (!c) return;
    io.to(`t:${tenantId}`).emit('status', 'understanding');
    const transcript = c.audio ? await transcribe({ buffer: c.audio, mimetype: c.mime }, c.language) : c.transcript;
    const { actions } = transcript ? await interpret(transcript) : { actions: [] };
    let message = !transcript ? 'Unclear audio. Please repeat.' : actions.length ? '' : 'I cannot do this yet. Please say it another way.';
    for (const a of actions) {
      if (!validate(a)) { message = 'Missing or unclear detail. Please say the full command again.'; break; }
      if (!a.customer) continue;
      const found = await findCustomers(a.customer);
      if (!found.length) { message = `Customer ${a.customer} not found. Add them first.`; break; }
      a.choices = found.map(x => ({ id: String(x._id), label: `${x.name} ${x.phone}` }));
    }
    await finish(data.id, message ? { status: 'failed', transcript, message }
      : { status: 'ready', transcript, actions, expiresAt: Date.now() + 2 * 60e3 });
    await publish('command.interpreted', tenantId, { id: data.id }, `${eventId}:interpreted`);
  }

  async function executor({ tenantId, data, eventId }) {
    const c = await Command.findOne({ _id: data.id, status: 'confirmed' });
    if (!c) return;
    const results = [];
    for (const [i, { choices, ...a }] of c.actions.entries()) {
      if (choices) a.customerId = choices.length === 1 ? choices[0].id : data.picks?.[i];
      const events = [];
      try { results.push(await execute(a, (type, d) => events.push([type, d]))); }
      catch (e) { results.push({ error: e.code === 11000 ? 'Already exists' : e.message }); }
      for (const [j, [type, d]] of events.entries())
        await publish(type, tenantId, d, `${eventId}:${i}:${j}`).catch(e => console.error(e.message));
    }
    await finish(data.id, { status: 'done', results });
  }

  return [
    ['pipeline', ['voice.command.received'], pipeline, fail],
    ['executor', ['command.confirmed'], executor, fail],
    ['notifier', ['invoice.created', 'payment.recorded', 'invoice.updated', 'reminder.created'], async ({ data }) => { io.to(`c:${data.phone}`).emit('notify', data.text); }],
    ['cache', ['invoice.created', 'payment.recorded', 'invoice.updated'], ({ tenantId }) => invalidate(tenantId)],
    ['audit', TOPICS, ({ eventId }, topic) => Audit.create({ eventId, topic })]
  ];
}

