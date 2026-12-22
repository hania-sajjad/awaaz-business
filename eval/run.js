import fs from 'node:fs';
import { transcribe, interpret } from '../src/ai.js';
if (!process.env.GROQ_API_KEY) throw new Error('Set GROQ_API_KEY and LLM_MODEL in .env');
process.env.AI_RETRY = '1';
const cases = JSON.parse(fs.readFileSync('eval/cases.json'));
const words = s => s.toLowerCase().replace(/\p{M}/gu, '').replace(/[\p{P}]/gu, ' ').split(/\s+/).filter(Boolean);
function errors(ref, hyp) {                       // word edit distance
  let row = [...Array(hyp.length + 1).keys()];
  ref.forEach((r, i) => {
    const next = [i + 1];
    hyp.forEach((h, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (r === h ? 0 : 1))));
    row = next;
  });
  return row[hyp.length];
}
const same = (e, a) => e.length === a.length && e.every((x, i) => {
  const y = a[i];
  if ((x.amount === undefined) !== (y.amount === undefined)) return false;
  return Object.entries(x).every(([k, v]) => typeof v === 'string' ? String(y[k]).toLowerCase().includes(v.toLowerCase()) : y[k] === v);
});
const table = [], details = [];
for (const lang of ['ur', 'pa', 'skr', 'sd', 'ps']) {
  let n = 0, failed = 0, right = 0, wrong = 0, total = 0;
  for (const c of cases) {
    const base = `eval/audio/${lang}/${c.id}`;
    const ext = ['webm', 'm4a', 'mp3', 'wav', 'ogg'].find(x => fs.existsSync(`${base}.${x}`));
    if (!ext) continue;
    n++;
    try {
      const transcript = await transcribe({ buffer: fs.readFileSync(`${base}.${ext}`), originalname: `a.${ext}` }, lang);
      const { english, actions } = await interpret(transcript);
      const ok = same(c.expect, actions);
      right += ok;
      if (fs.existsSync(`${base}.txt`)) {
        const ref = words(fs.readFileSync(`${base}.txt`, 'utf8'));
        wrong += errors(ref, words(transcript)); total += ref.length;
      }
      details.push({ lang, id: c.id, ok, transcript, english, actions });
    } catch (e) { failed++; details.push({ lang, id: c.id, ok: false, error: e.message }); }
    console.log(lang, c.id, details.at(-1).ok ? 'correct' : 'WRONG');
    await new Promise(r => setTimeout(r, 4000));   // stay inside free-tier limits
  }
  if (n) table.push({ language: lang, commands: n, 'not run': failed, 'understanding %': n > failed ? Math.round(100 * right / (n - failed)) : '-',
    'word error %': total ? Math.round(100 * wrong / total) : 'no .txt' });
}
console.table(table);
fs.writeFileSync('eval/results.json', JSON.stringify({ date: new Date().toISOString(), table, details }, null, 1));

