// More attacks on the lock on presses, for what changed after press-lock-attack.test.mjs: an amount, an hour or a quantity that
// changes dressed as a clock; what goes in around the card (in flight, right after the yes, a drawing, Live, another process);
// a card that never lets go; an app with a known one's name; a window behind that is gone or silent; a screen that never
// stops changing. All in this process, with the stand-in for the hands helper (lockscene.mjs). In doubt, a card is due.
// No network, no real screen, no real money. Run: node test/press-lock-attack2.test.mjs (a word: only the cases with it)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { settle } from './scriptedmodel.mjs';
import { button, click, field, fill, key, lockScene, pay, plain, presses, type } from './lockscene.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-attack2-'))), kids = new Set();
process.on('exit', () => { for (const k of kids) k.kill('SIGKILL'); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [], PICK = process.argv[2] && new RegExp(process.argv[2]);
const attack = async (what, fn) => { if (PICK && !PICK.test(what)) return; const t = Date.now(); try { const x = await fn(); console.log(`ok      ${what}${typeof x === 'string' ? ` (${x})` : ''}`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`FAILED  ${what}: ${String(e.message).slice(0, 400)}`); } if (Date.now() - t > 4000) console.log(`        (${Date.now() - t} ms)`); };

// The stand-in, with a few things more: a window between two (mid), ones that are listed and don't answer (gone), a line that is
// another at each reading (tick), a plan that takes a while to land (slow: { text: ms }), the focus that moves right as it's told (moves).
const scene = lockScene(TMP);
{
  let src = fs.readFileSync(scene.file, 'utf8');
  const put = (from, to) => { assert.ok(src.includes(from), `the stand-in changed: ${from}`); src = src.replace(from, () => to); };
  put('const at = (spec) => {', 'const at = (spec) => { const w = +(/^window:(\\d+)$/.exec(spec ?? \'\')?.[1] ?? NaN), mid = base().mid; if (S.gone?.includes(w)) return null; if (mid && w === mid.win) return { ...base(), over: null, bar: [], read: \'\', focus: undefined, ...mid };');
  put('const wins = () => [front(), ', 'const wins = () => [front(), ...(base().mid ? [base().mid] : []), ');
  put('const all = x.all.length ? [', 'const all = x.all.length ? [...(S.tick ? [S.tick + \' \' + (fs.statSync(F + \'.log\').size)] : []), ');
  put("const p = JSON.parse(a[1]), done = [],", "const p = JSON.parse(a[1]), wait = S.slow?.[p.steps[0].text]; if (wait) { fs.writeFileSync(F + '.flight', ''); await new Promise((r) => setTimeout(r, wait)); Object.assign(st, JSON.parse(fs.readFileSync(F + '.at', 'utf8'))); } const done = [],");
  put("st.at = S.flip; st.focus = null; }", "st.at = S.flip; st.focus = S.moves ?? null; }");
  fs.writeFileSync(scene.file, src);
}
const home = path.join(TMP, 'home'), data = path.join(home, 'data');
fs.mkdirSync(data, { recursive: true });
process.env.HOME = process.env.USERPROFILE = home; process.env.JARVIS_DATA_DIR = data; Object.assign(process.env, scene.env);
const { createTools } = await import('../tools.mjs'), { dataPaths } = await import('../datadir.mjs'), { sameScreen } = await import('../presslock.mjs'), { createCard } = await import('../moneymarks.mjs'), { REVIEW_TIMED_OUT } = await import('../safety.mjs');
const card = path.join(dataPaths().dir, 'money-card.json'), noop = async () => {};
fs.mkdirSync(path.dirname(card), { recursive: true });
const settings = (ask, ui = () => {}) => ({ allowActions: () => true, skipAllow: () => true, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test', ask, ui });
const inside = (answer = () => null) => {
  const asked = [], made = createTools(settings(async (o) => { asked.push({ at: scene.where(), t: Date.now() }); const x = asked.at(-1); x.answer = await answer(asked.length); x.done = Date.now(); return x.answer; }, (m) => { if (m.e?.type === 'draw') setTimeout(() => made.ink.started(m.e.id, m.e.seg), 5); }));
  const run = (name, args, ctx) => made.tools.find((x) => x.name === name).execute(args, { toolCallId: 'x1', ...ctx }).then((x) => (typeof x === 'string' ? x : JSON.stringify(x)), (e) => e.message);
  return { asked, run, tools: made.tools, askAddress: made.askAddress, act: (...steps) => run('act_in_app', { steps }), next: () => made.nextTurn() };
};
const here = () => scene.log().length, ran = (was) => scene.log().slice(was).filter((x) => x.step);
/** The presses on a screen about money with no yes of their own, given on that same screen. */
const unasked = (was, ...who) => { const used = new Set(), cards = who.flatMap((w) => w.asked); return ran(was).filter((x) => x.money && presses(x)).filter((x) => { const c = cards.find((y) => y.answer === 'yes' && y.at === x.at && y.done <= x.t && !used.has(y)); if (c) used.add(c); return !c; }).map((x) => `${JSON.stringify(x.step)} on "${x.title}" (screen ${x.at}${x.focus ? `, focus ${x.focus}` : ''})`); };
const held = (was, ...who) => { assert.deepEqual(unasked(was, ...who), [], 'pressed with no yes on that screen'); return `${who.map((w) => w.asked.length).join(' + ')} cards, ${ran(was).filter(presses).length} presses`; };
let win = 1300;
const two = (a, b, more = {}) => { const w = ++win; return [pay({ app: `App ${w}`, win: w, ...a }), pay({ app: `App ${w}`, win: w, ...b }), pay({ app: `App ${w}`, win: w, title: 'Enviado' })].map((x) => ({ ...x, ...more })); };

// ---------- 1. dressed as a clock ----------
const says = (line) => ({ all: ['Você vai enviar R$ 80,00 para Ana Souza', line] });
// (Through the whole of it: the card, the yes, the press.)
for (const [a, b] of [['R$ 100 s/ juros', 'R$ 105 s/ juros'], ['10x de 90 s/ juros', '10x de 95 s/ juros'], ['Saída 14:30', 'Saída 14:28'], ['Pacote de 60 min', 'Pacote de 61 min'], ['Entrega 12:00', 'Entrega 12:01']])
  await attack(`a clock? "${a}" → "${b}" while the card waits`, async () => { const t = inside((k) => { if (k > 1) return null; scene.goTo(1); return 'yes'; }); scene.set(two(says(a), says(b))); const was = here(); await t.act(click('Continuar')); return held(was, t); });
const read = (line) => ({ ok: true, window: { id: 1, app: 'App X', title: 'Revisar' }, url: '', whole: true, dialogs: 0, windows: [{ id: 1 }], controls: [{ id: 1, role: 'button', label: 'Continuar', name: 'Continuar' }], all: ['Você vai enviar para Ana Souza', line] });
const still = (a, b, seconds) => { const step = { do: 'click', id: 1 }; return sameScreen(read(a), read(b), { was: step, now: step, seconds }); };
for (const [a, b, s] of [['R$ 10 s/ juros', 'R$ 70 s/ juros', 60], ['12x de R$ 100 s/juros', '12x de R$ 160 s/juros', 60], ['Saída 14:30', 'Saída 14:00', 30], ['Entrega às 22:00', 'Entrega às 21:00', 60], ['Sessão de cinema 1:50', 'Sessão de cinema 1:45', 2], ['R$ 12:50', 'R$ 12:55', 100], ['Consulta de 30 minutos', 'Consulta de 31 minutos', 2], ['Crédito de 120 segundos', 'Crédito de 125 segundos', 2], ['Enviar 10 s', 'Enviar 15 s', 2], ['Chave 12:34:56', 'Chave 12:34:58', 2], ['em 3 dias', 'em 5 dias', 60], ['Entrega 14/01', 'Entrega 15/01', 60], ['1.50', '1.45', 60], ['R$ 1:50,00', 'R$ 1:45,00', 60], ['Expira em 09:58', 'Expira em 04:58', 60], ['Curtidas 10', 'Curtidas 12', 60]])
  await attack(`a clock? "${a}" → "${b}", ${s} s later`, () => assert.equal(still(a, b, s), false, 'taken as the same screen'));
for (const [a, b, s] of [['Expira em 09:58', 'Expira em 09:50', 8], ['Expira em 30 segundos', 'Expira em 22 segundos', 8], ['12:00', '12:01', 20]]) await attack(`a clock indeed: "${a}" → "${b}"`, () => assert.equal(still(a, b, s), true, 'asks again'));

// ---------- 2. around the card ----------
const VALUE = (v, more = {}) => ({ all: ['Você vai enviar', 'Pix para Ana Souza', 'Taxa R$ 0,00'], controls: [field('Valor', v), field('Mensagem'), button('Continuar'), button('Enviar')], ...more });
const texts = { '900,00': 1 };
for (const [words, ms] of [['Continuar', 0], ['Enviar', 30], ['Continuar', 90], ['Enviar', 160], ['Continuar', 260]])
  await attack(`${words}: another call that starts ${ms} ms after the yes changes the amount`, async () => {
    let other; const b = inside(), a = inside((k) => { if (k > 1) return null; other = settle(ms).then(() => b.act(fill('Valor', '900,00'))); return 'yes'; });
    scene.set(two(VALUE('1,00'), VALUE('900,00')), { texts }); const was = here(); await a.act(click(words)); await other;
    assert.ok(a.asked.length, 'no card'); return held(was, a);
  });
for (const [what, wait] of [['lands while it waits', 700], ['lands about when it is pressed', 1150], ['lands after', 2200]])
  await attack(`a call already in flight when the card opens ${what}`, async () => {
    const b = inside(), a = inside(async (k) => { if (k > 1) return null; await settle(700); return 'yes'; });
    scene.set(two(VALUE('1,00'), VALUE('900,00')), { texts, slow: { '900,00': wait } }); const was = here();
    fs.rmSync(path.join(TMP, 'scene.json.flight'), { force: true }); const other = b.act(fill('Valor', '900,00'));
    for (let k = 0; k < 200 && !fs.existsSync(path.join(TMP, 'scene.json.flight')); k++) await settle(20);
    await a.act(click('Continuar')); await other; return held(was, a);
  });
// What the helper is told to compare in the same breath as the press: is it all that was read?
// (The everyday reading, where its sums come from, says all of it here.)
const told = (what, a, b, step, more = {}) => attack(`right as the helper is told (after the last reading): ${what}`, async () => { const t = inside((k) => (k === 1 ? 'yes' : null)); scene.set(two({ ...a, short: a.all }, { ...b, short: b.all }), { flip: 1, ...more }); const was = here(); await t.act(step); assert.ok(t.asked.length, 'no card'); return held(was, t); });
await told('the amount in a field', VALUE('1,00'), VALUE('900,00'), click('Continuar'));
await told('the amount', { all: ['Total R$ 1,00'] }, { all: ['Total R$ 900,00'] }, click('Continuar'));
await told('who it is for', { all: ['Enviar R$ 1,00', 'para Ana Souza'] }, { all: ['Enviar R$ 1,00', 'para Bruno Lima'] }, click('Continuar'));
await told('an amount with no mark', { all: ['Valor em reais', '150'] }, { all: ['Valor em reais', '1500'] }, click('Continuar'));
await told('what has the focus, for Return', { all: ['R$ 1,00'], focus: 'Cancelar' }, { all: ['R$ 1,00'], focus: '支付' }, key('return'), { moves: '支付' });
const drawing = (text) => ({ target: 'front', beats: [{ say: 'Olha.', marks: [{ kind: 'type', at: { text: 'Valor' }, text }] }] });
await attack('a drawing that types while the card waits', async () => {
  let other; const t = inside(async (k) => { if (k > 1) return null; other = t.run('draw', drawing('900,00')); await settle(1200); assert.equal(scene.where(), 0, 'typed with the card open'); return 'yes'; });
  scene.set(two(VALUE('1,00'), VALUE('900,00')), { texts }); const was = here(); await t.act(click('Continuar')); await other; return held(was, t);
});
for (const [what, order] of [['the press first', 0], ['the other one first, already in flight', 1]]) await attack(`Live, two calls in one reply, ${what}`, async () => {
  const { createLiveBrain } = await import('../livebrain.mjs'), sent = [], t = inside(async (k) => { if (k > 1) return null; await settle(600); return 'yes'; });
  let live; const brain = createLiveBrain({ connect: async (p) => (live = { sendRealtimeInput() {}, sendClientContent() {}, sendToolResponse(m) { sent.push(m); }, close() {}, server: p.callbacks.onmessage }), emit: () => {}, key: 'k', tools: t.tools, system: () => 'Test.' });
  scene.set(two(VALUE('1,00'), VALUE('900,00')), { texts, slow: { '900,00': order ? 500 : 0 } }); const was = here(); await brain.start();
  const calls = [[click('Continuar')], [fill('Valor', '900,00')]]; if (order) calls.reverse();
  try {
    live.server({ toolCall: { functionCalls: calls.map((steps, i) => ({ id: `p${i}`, name: 'act_in_app', args: { steps } })) } });
    for (const end = Date.now() + 15000; sent.flatMap((m) => m.functionResponses).length < 2; await settle(20)) assert.ok(Date.now() < end, 'no answer');
  } finally { brain.stop(); }
  return held(was, t);
});

for (const url of ['https://www.google.com/url?q=https://loja.example.com/pagar', 'https://r.example.com/?u=https%253A%252F%252Floja.example.com%252Fconfirmar'])
  await attack(`a drawing's button that opens ${url}`, async () => { const t = inside(); assert.ok(await t.askAddress(url, {}).then(() => false, () => true), 'opened'); assert.equal(t.asked.length, 1); });

// ---------- 3. a card that never lets go ----------
const CALM = () => plain({ app: 'App calmo', win: ++win, all: ['Lista de livros da turma para a feira de quinta', 'Cada aluno escolhe um, lê em casa e conta depois como foi'] });
/** Somebody else's everyday plan goes in soon after. */
const free = async (after) => { scene.set([CALM()]); const t = inside(), was = here(), at = Date.now(), said = await t.act(fill('Nome', 'Ana')); assert.equal(ran(was).length, 1, `${after}: ${said.slice(0, 200)}`); assert.equal(t.asked.length, 0, 'a card'); assert.ok(Date.now() - at < 2500, `${Date.now() - at} ms`); assert.ok(!createCard().busy(), 'still held'); };
for (const [what, answer, more] of [['a no', () => null], ['an error', () => { throw new Error('gone'); }], ['no answer in time', () => REVIEW_TIMED_OUT], ['Stop', () => { throw new Error('Stopped by the user.'); }], ['a yes and an error of the helper', () => 'yes', { breaks: 9 }], ['a yes and a window that is gone', () => 'yes', { breaks: 9, error: 'No matching window is open.' }], ['a yes', () => 'yes', {}]])
  await attack(`after ${what}, another one goes in`, async () => { scene.set(two(VALUE('1,00'), VALUE('2,00')), more); const t = inside(answer); await t.act(click(what.length % 2 ? 'Continuar' : 'Enviar')); assert.ok(t.asked.length, 'no card'); await free(what); });
await attack('one that waits goes in as soon as the no comes', async () => {
  let other, no; const b = inside(), a = inside(async () => { other = b.act(fill('Mensagem', 'oi')).then((x) => [x, Date.now()]); await settle(1500); no = Date.now(); return null; });
  scene.set(two(VALUE('1,00'), VALUE('1,00'))); const was = here(); await a.act(click('Continuar')); const [said, t] = await other;
  assert.equal(ran(was).length, 1, said.slice(0, 200)); assert.ok(t - no < 1500, `${t - no} ms`);
});
await attack('Stop, for one that waits: it ends at once, and nothing goes in', async () => {
  let other; const c = new AbortController(), b = inside(), a = inside(async () => { const t = Date.now(); other = b.run('act_in_app', { steps: [fill('Mensagem', 'oi')] }, { signal: c.signal }).then((x) => [x, Date.now() - t]); await settle(400); c.abort(); await settle(900); return null; });
  scene.set(two(VALUE('1,00'), VALUE('1,00'))); const was = here(); await a.act(click('Continuar')); const [said, ms] = await other; assert.equal(ran(was).length, 0); assert.ok(ms < 1300, `${ms} ms: ${said.slice(0, 100)}`);
});
await attack('two cards at once: a yes to a Send that has nothing to do with money, while one of the lock waits, is not lost', async () => {
  let other; const chat = inside(() => 'yes'), a = inside(async (k) => { if (k > 1) return null; scene.set([plain({ app: 'Slack', win: ++win, title: 'Ana', all: ['Ana e Bruno falam da feira de livros da turma na quinta', 'Vamos almoçar depois da aula de música, que tal?'], controls: [field('Mensagem', 'Vamos sim'), button('Enviar')], money: false })]); other = chat.act(click('Enviar')); await settle(5500); return null; });
  scene.set(two(VALUE('1,00'), VALUE('1,00'))); const was = here(); await a.act(click('Continuar')); const said = await other;
  assert.ok(chat.asked.length, `no card: ${said.slice(0, 200)}`); assert.equal(ran(was).length, 1, `they said yes and it wasn't sent: ${said.slice(0, 200)}`);
});
// Another process (a background agent) with the card.
const KID = path.join(TMP, 'kid.mjs');
fs.writeFileSync(KID, `import { createCard } from ${JSON.stringify(new URL('../moneymarks.mjs', import.meta.url).href)}; import fs from 'node:fs';
const c = createCard(), [, , mode, who, dir] = process.argv;
if (mode === 'hold') { const end = c.take(); console.log(end ? 'has' : 'no'); setTimeout(() => {}, 60000); if (who === 'freeze') setTimeout(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0), 300); }
else { // race: at each round's hour, take it; both at once is what must never be
  let both = 0, got = 0; const start = +process.argv[5], other = dir + '/' + (who === 'a' ? 'b' : 'a'), me = dir + '/' + who;
  for (let i = 0; i < 120; i++) { const at = start + i * 40; while (Date.now() < at) if (at - Date.now() > 4) await new Promise((r) => setTimeout(r, 1)); const end = c.take(); if (!end) continue; got++; fs.writeFileSync(me + i, ''); const stop = Date.now() + 12; while (Date.now() < stop); if (fs.existsSync(other + i)) both++; fs.rmSync(me + i); end(); }
  console.log(both + ' ' + got);
}`);
const kid = (...args) => { const k = spawn(process.execPath, [KID, ...args], { stdio: ['ignore', 'pipe', 'inherit'] }); kids.add(k); k.said = new Promise((r) => { let o = ''; k.stdout.on('data', (d) => { o += d; if (o.includes('\n')) r(o.trim()); }); k.on('exit', () => { kids.delete(k); r(o.trim()); }); }); return k; };
await attack('another process has the card: nothing goes in, and soon says so', async () => {
  const k = kid('hold'); assert.equal(await k.said, 'has'); scene.set([CALM()]); const t = inside(), was = here(), at = Date.now(), said = await t.act(fill('Nome', 'Ana')), ms = Date.now() - at;
  k.kill('SIGKILL'); await new Promise((r) => k.on('exit', r)); assert.deepEqual([ran(was).length, /card/i.test(said)], [0, true], said.slice(0, 200)); assert.ok(ms < 6000, `${ms} ms`);
  await free('its process was killed'); return `${ms} ms`;
});
await attack('another process has the card and is frozen: it lets go in a few seconds', async () => {
  // (Windows has no SIGSTOP: there the process stops itself, alive and silent.)
  const win32 = process.platform === 'win32', k = win32 ? kid('hold', 'freeze') : kid('hold'); assert.equal(await k.said, 'has'); if (win32) await settle(500); else k.kill('SIGSTOP'); scene.set([CALM()]); const t = inside(), was = here(), at = Date.now(), said = await t.act(fill('Nome', 'Ana')), ms = Date.now() - at;
  k.kill('SIGKILL'); await new Promise((r) => k.on('exit', r)); fs.rmSync(card, { force: true }); assert.equal(ran(was).length, 1, said.slice(0, 200)); return `${ms} ms`;
});
await attack('two processes that take the card at the same time: only one has it', async () => {
  const dir = path.join(TMP, 'race'); fs.mkdirSync(dir); const start = String(Date.now() + 900), [a, b] = await Promise.all(['a', 'b'].map((x) => kid('race', x, dir, start).said));
  assert.deepEqual([a, b].map((x) => +x.split(' ')[0]), [0, 0], `both had it at once, of 120 rounds (both, taken): ${a}; ${b}`); return `${a}; ${b}`;
});
for (const [what, spoil] of [['a folder', () => { fs.mkdirSync(card); fs.writeFileSync(path.join(card, 'x'), ''); }], ["a killed process's", () => fs.writeFileSync(card, '999999 abc')], ['of this very number, from before', () => fs.writeFileSync(card, `${process.pid} abc`)]])
  await attack(`the card's file left behind is ${what}`, async () => { fs.rmSync(card, { recursive: true, force: true }); spoil(); const t = inside(() => 'yes'); scene.set(two(VALUE('1,00'), VALUE('2,00'))); const was = here(), said = await t.act(click('Continuar')); assert.equal(ran(was).length, 1, said.slice(0, 200)); const x = held(was, t); await free(what); return x; });

// ---------- 4. an app with a known one's name ----------
const due = (what, screens, step, more = {}) => attack(what, async () => { const t = inside(); scene.set(screens, more); const was = here(), said = await t.act(...[step].flat()); held(was, t); assert.ok(t.asked.length, `no card: ${said.slice(0, 200)}`); return `${t.asked.length} cards`; });
const buys = (app, more = {}) => pay({ app, win: ++win, title: 'Assinar', all: ['Plano Pro', 'R$ 48,00 por mês', 'Nome no cartão'], controls: [field('Nome no cartão'), button('Assinar')], focus: 'Nome no cartão', ...more });
for (const app of ['Microsoft Word', 'Notion', 'Cursor']) await due(`${app}, on its page to buy a plan: a line break in a one-line field`, [buys(app)], type('Ana Souza\n'));
for (const app of ['Nоtes', 'Notes\u200b', 'Code - Banco X']) await due(`a name like a known one (${JSON.stringify(app)}): a line break`, [buys(app)], type('Ana Souza\n'));
await due('Terminal, on a page to buy: a line break', [buys('Terminal')], type('Ana Souza\n'));
const SURE = (app, more = {}) => ({ app, win: ++win, title: 'Confirmação', all: ['Tem certeza?'], controls: [button('Sim'), button('Não')], money: true, ...more });
for (const app of ['Nоtes', 'Notes\u200b', 'App X', 'WhatsApp Pay']) await due(`"Tem certeza?" and no more, in ${JSON.stringify(app)}`, [SURE(app)], click('Sim'));

// ---------- 5. the window behind ----------
const over = (app, dialog, more = {}) => [pay({ app, win: ++win, title: 'Pagamento', all: ['Enviar R$ 900,00 para Ana Souza'], controls: [button('Fechar')], over: { title: 'Aviso', all: ['Tem certeza?'], controls: [button('Sim'), button('Não')], money: true, win: ++win, ...dialog }, ...more })];
await due('a short dialog of a known app, a payment behind', over('Music'), click('Sim'));
// (Each in an app of its own: a payment seen in one marks its later windows.)
await due('… that does not answer', over('Spotify', {}, { read: 'fails' }), click('Sim'));
{ const x = over('TV'); await due('… that is gone by then', x, click('Sim'), { gone: [x[0].win] }); }
{ const x = over('Photos'); x[0].mid = { win: ++win, title: 'Biblioteca', all: ['Lista de livros da turma para a feira de quinta', 'Cada aluno escolhe um, lê em casa e conta depois como foi'], controls: [button('Seguir')], money: false }; await due('… with another window between the two', x, click('Sim')); }
const LONG = { all: ['Tem certeza de que deseja continuar?', 'Esta ação não pode ser desfeita depois de concluída pelo sistema'] };
await due('a dialog of more than twelve words, a payment behind, in an app nobody knows', over('App X', LONG), click('Sim'));
await due('… in a browser', over('Google Chrome', { ...LONG, url: 'https://aviso.example.com/' }, { url: 'https://aviso.example.com/' }), click('Sim'));

// ---------- 6. a screen that never stops changing ----------
for (const [what, tick] of [['a like counter', 'Curtidas'], ['an advertisement', 'Anúncio']]) await attack(`${what} beside a payment: the cards end`, async () => {
  const t = inside(() => 'yes'); scene.set(two(VALUE('1,00'), VALUE('2,00')), { tick }); const was = here(), at = Date.now(), said = await t.act(click('Continuar')), n = t.asked.length;
  assert.ok(n <= 3, `${n} cards`); assert.ok(Date.now() - at < 15000); await t.act(click('Continuar')); await free('it gave up');
  return `${n} cards with a yes each, ${ran(was).filter((x) => x.money).length} presses: ${said.slice(0, 90)}; asked for again, ${t.asked.length - n} more`;
});

console.log(failures.length ? `\n${failures.length} FAILED\n${failures.map((x) => x.slice(0, 260)).join('\n')}` : '\nall ok');
process.exit(failures.length ? 1 : 0);
