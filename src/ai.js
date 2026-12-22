import { catalogue } from './actions.js';
const API = 'https://api.groq.com/openai/v1';
const auth = () => ({ Authorization: `Bearer ${process.env.GROQ_API_KEY}` });
async function call(path, init, tries = 1) {
  const r = await fetch(API + path, { ...init, signal: AbortSignal.timeout(15000) });
  if (r.status === 429 && tries < 5 && process.env.AI_RETRY) {
    const wait = Math.min(+r.headers.get('retry-after') || 15, 60);
    await new Promise(done => setTimeout(done, (wait + 1) * 1000));
    return call(path, init, tries + 1);
  }
  if (!r.ok) throw new Error(`AI service error ${r.status}`);
  return r.json();
}
export async function transcribe(file, language) {
  if (!process.env.GROQ_API_KEY && file.buffer.toString('utf8', 0, 5) === 'MOCK:') return file.buffer.toString('utf8', 5);
  if (!process.env.GROQ_API_KEY) throw new Error('Voice needs GROQ_API_KEY; use text mode');
  const form = new FormData();
  form.append('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname || 'a.webm');
  form.append('model', process.env.STT_MODEL);
  form.append('response_format', 'verbose_json');
  if (language) form.append('language', ['pa', 'skr', 'sd'].includes(language) ? 'ur' : language);
  const out = await call('/audio/transcriptions', { method: 'POST', headers: auth(), body: form });
  const parts = out.segments || [];
  const score = parts.reduce((s, p) => s + p.avg_logprob, 0) / (parts.length || 1);
  // silence or low confidence: ask the owner to repeat instead of guessing
  const unclear = parts.length && (score < -1 || parts.every(p => p.no_speech_prob > 0.6));
  return unclear ? '' : out.text;
}
// offline fallback: understands simple English only
export function mock(text) {
  const t = text.replace(/(\d),(\d)/g, '$1$2'), actions = [];
  for (const c of t.split(/\s*,?\s+and\s+(?=tell|who|how|give|add|send|remind)/i)) {
    let m;
    if ((m = c.match(/add (?:a )?(?:new )?customer,? (\w+).*?(03\d{2}-?\d{7})/i)))
      actions.push({ type: 'add_customer', name: m[1], phone: m[2].replace('-', '') });
    else if ((m = c.match(/add (\d+) (?:packets? of |pieces? of )?(.+?) at (?:rs\.? )?(\d+)/i)))
      actions.push({ type: 'add_stock', item: m[2], quantity: +m[1], price: +m[3] });
    else if ((m = c.match(/invoice (?:of )?(?:rs\.? )?(\d+) to (?:mr\.? )?(\w+)(?: for (?:the |a )?(.+?))?\.?$/i)))
      actions.push({ type: 'create_invoice', customer: m[2], amount: +m[1], ...(m[3] && { item: m[3] }) });
    else if ((m = c.match(/remind (?:mr\.? )?(\w+)/i)))
      actions.push({ type: 'send_reminder', customer: m[1] });
    else if ((m = c.match(/give (?:mr\.? )?(\w+) (?:rs\.? )?(\d+) off/i)))
      actions.push({ type: 'give_discount', customer: m[1], amount: +m[2] });
    else if ((m = c.match(/(?:mr\.? )?(\w+) (?:has )?paid (?:rs\.? )?(\d+)/i)))
      actions.push({ type: 'record_payment', customer: m[1], amount: +m[2] });
    else if ((m = c.match(/how much (\w+) (?:is )?left/i))) actions.push({ type: 'check_stock', item: m[1] });
    else if (/best customer/i.test(c)) actions.push({ type: 'best_customer' });
    else if (/how much|who.*owes/i.test(c)) actions.push({ type: 'report' });
    else return { english: t, actions: [] };       // never run only part of a request
  }
  return { english: t, actions };
}
export async function interpret(text) {
  if (!process.env.GROQ_API_KEY) return mock(text);
  const system = `Translate the shop owner's speech to English and extract actions. Reply with JSON {"english":string,"actions":[]}.
Action JSON schemas: ${JSON.stringify(catalogue)}
A bill or receipt means an invoice. If the request matches an action but a detail is missing, still return that action with only the known fields. Apply self-corrections. Phones are 03XXXXXXXXX. Write names in Latin letters. Omit any detail not said; never guess. If unsupported or unrelated, actions is [].`;
  const r = await call('/chat/completions', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.LLM_MODEL, temperature: 0, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: text }] }) });
  const out = JSON.parse(r.choices[0].message.content);
  return { english: String(out.english), actions: Array.isArray(out.actions) ? out.actions.slice(0, 5) : [] };
}




