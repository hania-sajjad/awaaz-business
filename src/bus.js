import { Kafka, Partitioners, logLevel } from 'kafkajs';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { ctx } from './tenant.js';

export const TOPICS = ['voice.command.received', 'command.interpreted', 'command.confirmed', 'invoice.created', 'payment.recorded', 'invoice.updated', 'reminder.created'];
const DLQ = 'dead.letter';
const kafka = new Kafka({ clientId: 'awaaz', brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
  logLevel: logLevel.NOTHING, retry: { retries: 3 } });
const producer = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner });
const seen = new mongoose.Schema({ key: { type: String, unique: true } });
const Processed = mongoose.model('Processed', seen);
let ready = false;

export async function publish(topic, tenantId, data, eventId = crypto.randomUUID()) {
  try {
    if (!ready) throw new Error();
    await producer.send({ topic, messages: [{ key: tenantId, value: JSON.stringify({ eventId, tenantId, data, requestId: ctx.getStore()?.requestId }) }] });
  } catch {
    throw Object.assign(new Error('Voice service is unavailable. Try again shortly.'), { status: 503 });
  }
}

async function consume(groupId, topics, handler, onDead) {
  const consumer = kafka.consumer({ groupId });
  await consumer.connect();
  await consumer.subscribe({ topics });
  await consumer.run({ eachMessage: async ({ topic, message }) => {
    let event;
    try { event = JSON.parse(message.value); if (!event.tenantId || !event.eventId) throw new Error(); }
    catch { return producer.send({ topic: DLQ, messages: [{ value: message.value }] }); }
    const key = `${groupId}:${event.eventId}`;
    try { await Processed.create({ key }); }                 // claim: a duplicate is skipped
    catch (e) { if (e.code === 11000) return; throw e; }
    await ctx.run({ tenantId: event.tenantId, requestId: event.requestId }, async () => {
      console.log(JSON.stringify({ requestId: event.requestId, groupId, topic, eventId: event.eventId }));
      for (let attempt = 1; ; attempt++) {
        try { return await handler(event, topic); }
        catch (e) {
          console.error(JSON.stringify({ requestId: event.requestId, groupId, topic, eventId: event.eventId, attempt, error: e.message }));
          if (attempt === 3) break;
          await new Promise(r => setTimeout(r, attempt * 1000));
        }
      }
      await producer.send({ topic: DLQ, messages: [{ key: message.key, value: message.value }] });
      await onDead?.(event);
    });
  } });
}

// runs in the background so the API starts even when Kafka is down
export async function startBus(consumers) {
  for (;;) {
    try {
      const admin = kafka.admin();
      await admin.connect();
      await admin.createTopics({ topics: [...TOPICS, DLQ].map(topic => ({ topic })) });
      await admin.disconnect();
      await producer.connect();
      for (const c of consumers) await consume(...c);
      ready = true;
      return console.log('Kafka connected');
    } catch {
      console.log('Kafka unavailable, retrying in 5s');
      await new Promise(r => setTimeout(r, 5000));
    }
  }
}
