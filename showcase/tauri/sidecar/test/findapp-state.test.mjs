// Where something is, for this person: the real sidecar (sidekick.mjs) with a scripted model. What isn't on their screen
// goes to the model as what to do first, never as a path; it is read again at each question; and of all it is worked out
// from (keys, accounts, apps, lists) nothing goes along. What the model got is read from the request itself. No network.
// Run: node test/findapp-state.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_FOLDER } from '../identity.mjs';
import { logWith, rows } from './applog.mjs';
import { between } from './lockscene.mjs';
import { isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const homes = [], failures = [];
process.on('exit', () => { killAll(); for (const d of homes) fs.rmSync(d, { recursive: true, force: true }); });
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(what); console.log(`${what} FAILED: ${String(e.message).split('\n').slice(0, 5).join(' | ').slice(0, 600)}`); } };
const NOTE = 'Exact place in Balu: ', words = (m) => (Array.isArray(m.content) ? m.content.map((p) => p.text ?? '').join('') : String(m.content ?? ''));

// One Balu: its settings and its connections as they are on the disk when it opens.
async function open(settings, servers) {
  const model = await scriptedModel(), mid = await between(model), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-findstate-data-')); homes.push(dir);
  fs.mkdirSync(path.join(dir, APP_FOLDER, 'Data'), { recursive: true });
  if (servers) fs.writeFileSync(path.join(dir, APP_FOLDER, 'Data', 'mcp.json'), JSON.stringify({ mcpServers: servers }));
  const s = await sidecar({ prefix: 'balu-findstate-home-', settings: { appLang: 'pt-BR', ...settings }, env: { JARVIS_DATA_DIR: dir } }); homes.push(s.home);
  await ready(s, mid.baseUrl);
  const say = async (text) => {
    const from = s.out.length, was = mid.sent.length;
    s.send({ type: 'chat_send', text }); await s.next(isDone, `the reply to ${text}`, from);
    const body = mid.sent.slice(was).map((b) => { try { return JSON.parse(b); } catch { return null; } }).find((b) => { const m = b?.messages?.at(-1); return m?.role === 'user' && words(m).includes(text); });
    assert(body, 'the request went out');
    return (words(body.messages.at(-1)).split('\n').find((l) => l.includes(NOTE)) ?? '').replace(/^[^]*?(?=Exact place)/, '');
  };
  const act = async (m) => { s.send(m); await settle(400); }, logs = () => fs.readdirSync(dir, { recursive: true }).filter((f) => /\d{4}-\d\d-\d\d\.log$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  return { say, act, logs, data: s.data, model, sent: () => mid.sent.join('\n'), close: () => { mid.close(); model.close(); } };
}

const SECRET = 'ck_never_sent_4417', FOLDER = '/tmp/balu-private-folder-9921';
const a = await open({ tts: 'gemini', hybrid: false, backups: false, secondBrain: { root: FOLDER } });
await check('no Composio key: an app that is not listed is asked for in Connect an app, in both languages, and only a main one sends to the key', async () => {
  const pt = await a.say('Onde conecto o Trello?');
  assert.match(pt, /^Exact place in Balu: Recursos > Conexões > Conectar um app \(.*“Trello”, is not on their screen now: só aparece na lista depois de usar esse app aqui; this path is itself where to ask for an app to be connected/); assert(!/Mais apps|Composio|do that first/.test(pt));
  await a.act({ type: 'ob_lang', lang: 'en' });
  const en = await a.say('Where do I connect Trello?'); assert.match(en, /^Exact place in Balu: Abilities > Connections > Connect an app \(.*“Trello”, is not on their screen now: it only shows in the list after you use that app here; this path is itself where/); assert(!/More apps|Composio|do that first/.test(en));
  assert(!(await a.say('Where do I connect Notion?')).includes('More apps'));
  assert.match(await a.say('Where do I connect Gmail?'), /Apps > Gmail \([^)]*it only works after a Composio key is saved; that is done in Big window > Connections > Your Composio key/);
  await a.act({ type: 'ob_lang', lang: 'pt-BR' });
});
await check('it is read again at each question: turned on in between, "e agora?" gives the path itself', async () => {
  const before = await a.say('Onde escolho a primeira reserva?'); assert.match(before, /^Exact place in Balu: Modelo > Avançado > IA reserva \(.*“Primeira reserva”, is not on their screen now: só aparece com “IA reserva” ligado/);
  await a.act({ type: 'menu', id: 'backups' });
  const now = await a.say('e agora?'); assert.match(now, /^Exact place in Balu: Modelo > Avançado > IA reserva > Primeira reserva \(/); assert(!now.includes('is not on their screen'));
});
await check('the find_in_app tool goes by it too', async () => {
  a.model.queue('app', 'find_in_app', { question: 'onde fica mais apps' }); await a.say('me ajuda [[app]]');
  const got = a.model.resultFor('app') ?? ''; assert.match(got, /^- Recursos > Conexões > Conectar um app \(.*“Mais apps”, is not on their screen now: só aparece quando há outros apps já usados aqui, além dos de cima; this path is itself where/); assert(!got.includes('Composio'));
});
const b = await open({ composioMore: ['notion'] }, { composio: { url: 'http://127.0.0.1:9/mcp', headers: { 'x-consumer-api-key': SECRET } } });
await check('with the key and the app in use here, the path to it; one not used yet says so', async () => {
  const r = await b.say('Onde fica o Notion no Balu?'); assert.match(r, /^Exact place in Balu: Janela grande > Conexões > Apps > (?:Mais apps > )?Notion \(app da lista\)/);
  const t = await b.say('Onde fica o Trello no Balu?'); assert.match(t, /^Exact place in Balu: Recursos > Conexões > Conectar um app \(.*“Trello”, is not on their screen now: só aparece na lista depois de usar esse app aqui/); assert(!/> Trello/.test(t));
});
await check('nothing it is worked out from goes to the model, nor to the log', async () => {
  for (const x of [a, b]) {
    const lines = await logWith(x.data, (l) => rows(l, 'app_place').length + rows(l, 'app_place_error').length > 1);
    assert(!x.sent().includes(SECRET), 'the key'); assert(!x.logs().includes(SECRET)); assert(!x.sent().includes('composioKey') && !x.sent().includes('flowRuns'), 'the conditions themselves');
    const places = [...rows(lines, 'app_place'), ...rows(lines, 'app_place_error')]; assert(places.length > 1); for (const r of places) assert.deepEqual(Object.keys(r).sort(), ['places', 'turn', 'via', 'why']);
  }
  for (const n of a.sent().match(/Exact place in Balu: [^"]*/g)) assert(!n.includes(FOLDER), 'a folder of theirs');
});

a.close(); b.close();
console.log(failures.length ? `FAILED: ${failures.length}: ${failures.join('; ')}` : 'findapp-state: all passed');
process.exit(failures.length ? 1 : 0);
