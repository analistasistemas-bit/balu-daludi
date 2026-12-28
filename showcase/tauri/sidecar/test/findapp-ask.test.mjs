// Where something is in Balu, end to end: the real sidecar (sidekick.mjs) with a scripted model that never calls a tool.
// A request that asks for a place in the app goes out with its exact path, in Classic, typed and Lite, in pt-BR and
// English; anything else goes out just as before. What the model got is read from the request itself. No network.
// Run: node test/findapp-ask.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { logWith, rows } from './applog.mjs';
import { isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { between } from './lockscene.mjs';

const homes = [];
process.on('exit', () => { killAll(); for (const d of homes) fs.rmSync(d, { recursive: true, force: true }); });
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(what); console.log(`${what} FAILED: ${String(e.message).split('\n').slice(0, 5).join(' | ').slice(0, 400)}`); } };

const model = await scriptedModel(), mid = await between(model);
const s = await sidecar({ prefix: 'balu-findapp-home-' });
homes.push(s.home);
await ready(s, mid.baseUrl);
const bodies = (from) => mid.sent.slice(from).map((b) => { try { return JSON.parse(b); } catch { return null; } }).filter(Boolean);
const words = (m) => (Array.isArray(m.content) ? m.content.map((p) => p.text ?? '').join('') : String(m.content ?? ''));
// → the message the model got for it, and what it was told about itself.
async function say(text, type = 'voice') {
  const from = s.out.length, was = mid.sent.length;
  s.send({ type, text }); await s.next(isDone, `the reply to ${text}`, from);
  const body = bodies(was).find((b) => { const m = b.messages?.at(-1); return m?.role === 'user' && words(m).includes(text); });
  assert(body, 'the request went out');
  return { text: words(body.messages.at(-1)), system: words(body.messages[0]), tools: (body.tools ?? []).map((t) => t.function.name) };
}
const lang = async (l) => { s.send({ type: 'ob_lang', lang: l }); await settle(300); };
const lite = async (on) => { s.send({ type: 'ob_lite', on }); await settle(300); };
const fresh = async () => { s.send({ type: 'menu', id: 'new' }); await settle(400); };
const NOTE = 'Exact place in Balu: ';
const leads = (r, where) => { assert(r.text.includes(`${NOTE}${where} (`), `the path goes with it: ${r.text.slice(-300)}`); assert.match(r.text, /answer only with this/); };
const plain = (r, text) => { assert(!r.text.includes(NOTE)); assert.match(r.text, /<\/live-state>\s*/); assert.equal(r.text.split('</live-state>').at(-1).replace(/^\s*\[[^\]\n]*\] /, ''), text, 'the time, their words and nothing else'); };

// The two questions that got a made-up place on 1.3.0 (15:05 and 15:06), as they were heard.
const Q1 = 'onde que fica a opção palavra de ativação?', Q2 = 'Estou na página de escuta, aí eu vou aonde aqui para ver a palavra de ativação?';
const PT = 'Escuta > Mãos livres > Palavra de ativação', EN = 'Listening > Hands-free > Wake word';
for (const [how, type, on] of [['Classic', 'voice', false], ['typed', 'chat_send', false], ['Lite', 'voice', true], ['Lite, typed', 'chat_send', true]]) {
  await check(`${how}: the right path goes with the request, pt-BR and English`, async () => {
    await lite(on); await lang('pt-BR'); await fresh();
    let r = await say(Q1, type); leads(r, PT); assert(r.tools.includes('find_in_app'), 'and the model has the tool');
    leads(await say(Q2, type), PT);
    await fresh(); leads(await say(Q2, type), PT); // on its own too
    await lang('en'); await fresh();
    leads(await say('where is the wake word option?', type), EN);
    leads(await say("I'm on the Listening page, now where do I go?", type), EN); // still about it
  });
}
await lite(false);
await check('ordinary talk goes out as before, word for word', async () => {
  await lang('pt-BR'); await fresh();
  for (const [i, t] of ['Quanto é doze vezes sete?', 'Onde fica Recife?', 'Me conta uma piada curta.', 'Que tela bonita aquele cinema tem', "What's on tonight?", 'abre a porta pra mim'].entries()) plain(await say(t, i % 2 ? 'chat_send' : 'voice'), t);
});
await check('a new conversation leaves the subject', async () => {
  await lang('en'); await fresh(); leads(await say('where is the wake word option?'), EN);
  await fresh(); plain(await say('now where do I go?'), 'now where do I go?');
});
await check('something the app does not have: no made-up place goes with it, and the model is told to say so', async () => {
  await lang('pt-BR'); await fresh();
  const r = await say('onde fica o modo escuro?'); assert(!r.text.includes(NOTE)); assert.match(r.system, /call find_in_app .*when it finds nothing, say the app doesn't have it/);
  model.queue('dark', 'find_in_app', { question: 'onde fica o modo escuro?' });
  await say('onde liga o modo escuro? [[dark]]'); assert.match(model.resultFor('dark') ?? '', /^NOT FOUND in Balu/);
});
await check('the note is the model\'s alone: not in what they see, the History, the memory pass or the log; nor is the question in the log', async () => {
  await lang('pt-BR'); await fresh(); const was = mid.sent.length;
  leads(await say(Q1), PT); model.queue('find', 'find_in_app', { question: 'como eu ligo a palavra de ativação' }); await say('e de novo [[find]]'); assert.match(model.resultFor('find') ?? '', new RegExp(PT));
  await say('Eu sempre tomo café sem açúcar de manhã.'); await fresh(); await settle(600);
  const pass = bodies(was).filter((b) => b.messages.some((m) => /pick out what to remember about/.test(words(m))));
  assert(pass.length, 'the memory pass ran'); assert(!JSON.stringify(pass).includes(NOTE)); assert(JSON.stringify(pass).includes(Q1), 'it reads their own words');
  assert(!JSON.stringify(s.out).includes(NOTE), 'nothing on the screen');
  await logWith(s.data, (l) => rows(l, 'tool').some((r) => r.args?.question === '[34 chars]') && rows(l, 'app_place').length > 10);
  const files = fs.readdirSync(s.home, { recursive: true }).map((f) => path.join(s.home, f)).filter((f) => fs.statSync(f).isFile() && fs.statSync(f).size < 5e6).map((f) => [f, fs.readFileSync(f, 'utf8')]);
  // The model's own copy of the conversation (sessions/) has it, as it has the live state; nothing else on disk does.
  assert.deepEqual(files.filter(([f, t]) => t.includes(NOTE) && path.basename(path.dirname(f)) !== 'sessions').map(([f]) => path.relative(s.home, f)), [], 'nor on disk');
  const logs = files.filter(([f]) => /\d{4}-\d\d-\d\d\.log$/.test(f)).map(([, t]) => t).join('');
  assert.match(logs, /tool \{[^\n]*"find_in_app","args":\{"question":"\[34 chars\]"/); assert.deepEqual(logs.split('\n').filter((l) => /como eu ligo|que fica a opção/.test(l)), []);
  const places = rows(logs.split('\n'), 'app_place');
  assert(places.length > 10); for (const r of places) assert.deepEqual(Object.keys(r).sort(), ['places', 'turn', 'via', 'why']);
});

mid.close(); model.close();
console.log(failures.length ? `FAILED: ${failures.length}: ${failures.join('; ')}` : 'findapp-ask: all passed');
process.exit(failures.length ? 1 : 0);
