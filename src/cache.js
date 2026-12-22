import Redis from 'ioredis';
const redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
redis.on('error', () => {});              // Redis down: fall back to MongoDB
const key = tenantId => `t:${tenantId}:summary`;
export async function cached(tenantId, load) {
  const start = performance.now();
  const done = (source, value) => {
    console.log(JSON.stringify({ cache: source, ms: +(performance.now() - start).toFixed(1) }));
    return value;
  };
  try { const hit = await redis.get(key(tenantId)); if (hit) return done('hit', JSON.parse(hit)); } catch {}
  const value = await load();
  try { await redis.set(key(tenantId), JSON.stringify(value), 'EX', 60); } catch {}
  return done('miss', value);
}
export const invalidate = async tenantId => { try { await redis.del(key(tenantId)); } catch {} };
