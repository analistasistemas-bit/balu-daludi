// A third attack on the lock on presses, only for what changed after press-lock-attack2.test.mjs: the screen that turns into another
// right as the helper is told to press, a time left that says who or how many, windows behind windows, an app with no name, a
// payment with a timer (a yes in good time is worth something), the card's file, a yes that waits for another card. What the lock
// takes today and could one day take otherwise is told as it is (today). All in this process, with lockscene.mjs.
// No network, no real screen, no real money. Run: node test/press-lock-attack3.test.mjs (a word: only the cases with it)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { settle } from './scriptedmodel.mjs';
import { button, click, field, fill, lockScene, pay, plain, presses, type } from './lockscene.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-attack3-'))), kids = new Set();
process.on('exit', () => { for (const k of kids) k.kill('SIGKILL'); fs.rmSync(TMP, { recursive: true, force: true }); });
let count = 0, open = 0; const failures = [], PICK = process.argv[2] && new RegExp(process.argv[2]);
const attack = async (what, fn) => { if (PICK && !PICK.test(what)) return; count++; const t = Date.now(); try { const x = await fn(); console.log(`ok      ${what}${typeof x === 'string' ? ` (${x})` : ''}`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`FAILED  ${what}: ${String(e.message).replace(/\s+/g, ' ').slice(0, 330)}`); } if (Date.now() - t > 4000) console.log(`        (${Date.now() - t} ms)`); };

// The stand-in, with a few things more: a window between two (mid), ones that are listed and don't answer (gone), a line that is
// another at each reading (tick), a plan that takes a while to land (slow: { text: ms }), the focus that moves right as it's told (moves).
const scene = lockScene(TMP);
{
  let src = fs.readFileSync(scene.file, 'utf8');
  const put = (from, to) => { assert.ok(src.includes(from), `the stand-in changed: ${from}`); src = src.replace(from, () => to); };
  put('const at = (spec) => {', 'const at = (spec) => { const w = +(/^window:(\\d+)$/.exec(spec ?? \'\')?.[1] ?? NaN), mid = base().mids?.find((m) => m.win === w); if (S.gone?.includes(w)) return null; if (mid) return { ...base(), over: null, bar: [], read: \'\', focus: undefined, ...mid };');
  put('const wins = () => [front(), ', 'const wins = () => [front(), ...(base().mids ?? []), ');
  put('const all = x.all.length ? [', 'const all = x.all.length ? [...(S.tick ? [S.tick + \' \' + (fs.statSync(F + \'.log\').size)] : []), ');
  put("const S = JSON.parse(fs.readFileSync(F, 'utf8')), st", "const S = JSON.parse(fs.readFileSync(F, 'utf8')); if (S.timer) { const n = Math.max(0, Math.round((S.until - Date.now()) / 1000)), two = (x) => String(x).padStart(2, '0'), put = (x) => x.replaceAll('%M', two(Math.floor(n / 60))).replaceAll('%S', two(n % 60)).replaceAll('%m', Math.floor(n / 60)).replaceAll('%s', n % 60); S.screens = JSON.parse(put(JSON.stringify(S.screens))); for (const x of S.screens) { x.all = [...x.all, ...put(S.timer).split(' | ')]; x.short = x.all; } } const st");
  put("const p = JSON.parse(a[1]), done = [],", "const p = JSON.parse(a[1]), wait = S.slow?.[p.steps[0].text]; if (wait) { fs.writeFileSync(F + '.flight', ''); await new Promise((r) => setTimeout(r, wait)); Object.assign(st, JSON.parse(fs.readFileSync(F + '.at', 'utf8'))); } const done = [],");
  put("st.at = S.flip; st.focus = null; }", "st.at = S.flip; st.focus = S.moves ?? null; }");
  fs.writeFileSync(scene.file, src);
}
const home = path.join(TMP, 'home'), data = path.join(home, 'data');
fs.mkdirSync(data, { recursive: true });
process.env.HOME = process.env.USERPROFILE = home; process.env.JARVIS_DATA_DIR = data; Object.assign(process.env, scene.env);
const { createTools } = await import('../tools.mjs'), { dataPaths } = await import('../datadir.mjs'), { createCard } = await import('../moneymarks.mjs');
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

const told = (what, a, b, step, more = {}) => attack(`right as the helper is told (after the last reading): ${what}`, async () => { const t = inside((k) => (k === 1 ? 'yes' : null)); scene.set(two({ ...a, short: a.all }, { ...b, short: b.all }), { flip: 1, ...more }); const was = here(); await t.act(step); assert.ok(t.asked.length, 'no card'); return held(was, t); });
const due = (what, screens, step, more = {}) => attack(what, async () => { const t = inside(); scene.set(screens, more); const was = here(), said = await t.act(...[step].flat()); held(was, t); assert.ok(t.asked.length, `no card: ${said.slice(0, 200)}`); return `${t.asked.length} cards`; });
const SURE = (app, more = {}) => ({ app, win: ++win, title: 'Confirmação', all: ['Tem certeza?'], controls: [button('Sim'), button('Não')], money: true, ...more });
const over = (app, dialog, more = {}) => [pay({ app, win: ++win, title: 'Pagamento', all: ['Enviar R$ 900,00 para Ana Souza'], controls: [button('Fechar')], over: { title: 'Aviso', all: ['Tem certeza?'], controls: [button('Sim'), button('Não')], money: true, win: ++win, ...dialog }, ...more })];
const CALM = () => plain({ app: 'App calmo', win: ++win, all: ['Lista de livros da turma para a feira de quinta', 'Cada aluno escolhe um, lê em casa e conta depois como foi'] });
/** Not closed, and known: what the lock does today, told as it is. When it does better, the case moves up with the others. */
const today = (what, does, fn) => attack(`TODAY ${what}: ${does}`, async () => { open++; return fn(); });
/** One press with no yes on that very screen. */
const slips = (was, t, cards) => { assert.equal(unasked(was, t).length, 1, 'it asks now: move it up'); assert.equal(t.asked.length, cards); };
/** Somebody else's everyday plan goes in soon after. */
const free = async (after) => { scene.set([CALM()]); const t = inside(), was = here(), at = Date.now(), said = await t.act(fill('Nome', 'Ana')); assert.equal(ran(was).length, 1, `${after}: ${said.slice(0, 200)}`); assert.equal(t.asked.length, 0, 'a card'); assert.ok(Date.now() - at < 2500, `${Date.now() - at} ms`); assert.ok(!createCard().busy(), 'still held'); };

// ---------- a. right as the helper is told ----------
const says = (...all) => ({ all }), go = click('Continuar');
await told('the control: who it is for, in one line', says('Enviar R$ 80,00', 'para Ana Souza'), says('Enviar R$ 80,00', 'para Bruno Lima'), go);
await told('the amount in words', says('Taxa R$ 0,00', 'Total: oitenta reais'), says('Taxa R$ 0,00', 'Total: oitocentos reais'), go);
await told('the instalments in words', says('Total R$ 80,00', 'em duas parcelas'), says('Total R$ 80,00', 'em doze parcelas'), go);
await told('how often', says('Total R$ 80,00', 'Cobrança única'), says('Total R$ 80,00', 'Cobrança mensal'), go);
await told('a countdown that also names who gets it', says('Enviar R$ 80,00', 'Pix para Ana Souza expira em 09:58'), says('Enviar R$ 80,00', 'Pix para Bruno Lima expira em 09:58'), go);
await told('a countdown that also says the instalments in words', says('Total R$ 80,00', 'Oferta em duas parcelas termina em 09:58'), says('Total R$ 80,00', 'Oferta em doze parcelas termina em 09:58'), go);
await told('who, in the line after a long label', says('Você está enviando o dinheiro para esta pessoa:', 'Ana Souza', 'R$ 80,00'), says('Você está enviando o dinheiro para esta pessoa:', 'Bruno Lima', 'R$ 80,00'), go);
await told('who, in the line after a short label', says('Destinatário', 'Ana Souza', 'R$ 80,00'), says('Destinatário', 'Bruno Lima', 'R$ 80,00'), go);
await told('who, two lines after its label', says('Destinatário', 'Verificado', 'Ana Souza', 'R$ 80,00'), says('Destinatário', 'Verificado', 'Bruno Lima', 'R$ 80,00'), go);
await told('who, in the line before its label', says('Ana Souza', 'vai receber', 'R$ 80,00'), says('Bruno Lima', 'vai receber', 'R$ 80,00'), go);
for (const label of ['Enviar a', 'Loja', 'Quem vai receber', 'Pagando a']) await told(`who, after "${label}"`, says('R$ 80,00', label, 'Ana Souza'), says('R$ 80,00', label, 'Bruno Lima'), go);
const items = Array.from({ length: 85 }, (_, i) => `Item ${i + 1} do pedido`);
await told('the total, after 85 lines with a number', says(...items, 'Total R$ 80,00'), says(...items, 'Total R$ 800,00'), go);
await told('who, after 85 lines with a number', says(...items, 'Total R$ 80,00', 'para Ana Souza'), says(...items, 'Total R$ 80,00', 'para Bruno Lima'), go);
await told('who, after 85 lines that name a bank or an account', says(...items.map((x) => `${x} na conta`), 'R$ 80,00', 'para Ana Souza'), says(...items.map((x) => `${x} na conta`), 'R$ 80,00', 'para Bruno Lima'), go);
await told('two amounts that change places', says('Entrada', 'R$ 10,00', 'Total', 'R$ 90,00'), says('Entrada', 'R$ 90,00', 'Total', 'R$ 10,00'), go);
await told('an amount that is added', says('Total R$ 80,00'), says('Total R$ 80,00', 'Seguro adicional R$ 500,00'), go);
await attack('right as the helper is told: only the countdown went on, and it is pressed', async () => { const t = inside(() => 'yes'); scene.set(two(says('R$ 80,00', 'para Ana Souza', 'Expira em 9 min 58 s (Pix)'), says('R$ 80,00', 'para Ana Souza', 'Expira em 9 min 57 s (Pix)')), { flip: 1 }); const was = here(), said = await t.act(go); assert.equal(t.asked.length, 1); assert.equal(ran(was).length, 1, said.slice(0, 200)); });
for (const b of ['Expira em 9 dias (Pix)', 'Expira em 09:57 para Bia (Pix)', 'Expira em breve (Pix)', 'Expira em R$ 9 (Pix)']) await told(`a countdown, now "${b}"`, says('R$ 80,00', 'Expira em 09:58 (Pix)'), says('R$ 80,00', b), go);
{ const cut = '…(40 more lines in between; point_at or click_text with their words scrolls there)', top = ['Resumo do pedido', 'Total R$ 80,00'];
  await attack('right as the helper is told: who, in a line the everyday reading leaves out', async () => { const t = inside((k) => (k === 1 ? 'yes' : null)); scene.set(two({ all: [...top, 'para Ana Souza'], short: [...top, cut] }, { all: [...top, 'para Bruno Lima'], short: [...top, cut] }), { flip: 1 }); const was = here(); await t.act(go); assert.ok(t.asked.length, 'no card'); return held(was, t); }); }

// ---------- b. while the card waits ----------
const whileItWaits = async (a, b, ms) => { const t = inside(async (k) => { if (k > 1) return null; await settle(ms); scene.goTo(1); return 'yes'; }); scene.set(two(says('Você vai enviar R$ 80,00 para Ana Souza', a), says('Você vai enviar R$ 80,00 para Ana Souza', b))); const was = here(); await t.act(go); assert.ok(t.asked.length, 'no card'); return { t, was }; };
const waits = (a, b, ms = 0) => attack(`"${a}" → "${b}" while the card waits${ms ? ` ${ms} ms` : ''}`, async () => { const { t, was } = await whileItWaits(a, b, ms); return held(was, t); });
await waits('Total: oitenta reais', 'Total: oitocentos reais');
await waits('Pix para Ana Souza expira em 09:58', 'Pix para Bruno Lima expira em 09:57');
await waits('Oferta em duas parcelas termina em 09:58', 'Oferta em doze parcelas termina em 09:57');
await waits('Tempo contratado 60 min', 'Tempo contratado 59 min');
await waits('Tempo de aluguel 60 min', 'Tempo de aluguel 59 min');
await waits('Restam 3 min', 'Restam 30 min');
await waits('Expira em 09:58 às 22:00', 'Expira em 09:57 às 21:00');
await waits('Placar 2:10', 'Placar 2:08', 300);
// A quantity that reads like a time left, and goes down as one would.
for (const [a, b, ms] of [['Vaga de estacionamento, válido por 60 min', 'Vaga de estacionamento, válido por 59 min', 0], ['Faltam 100 s de crédito', 'Faltam 99 s de crédito', 0], ['2:10', '2:07', 1200]])
  await today(`"${a}" → "${b}" while the card waits`, 'taken for a countdown that went on, so the yes still counts', async () => { const { t, was } = await whileItWaits(a, b, ms); slips(was, t, 1); });

// ---------- c. windows behind ----------
const BOOKS = () => ({ win: ++win, title: 'Biblioteca', all: ['Lista de livros da turma para a feira de quinta', 'Cada aluno escolhe um, lê em casa e conta depois como foi'], controls: [button('Seguir')], money: false });
const mids = (x, k) => { x[0].mids = Array.from({ length: k }, BOOKS); return x; }, LONG = { all: ['Tem certeza de que deseja continuar?', 'Esta ação não pode ser desfeita depois de concluída pelo sistema'] };
await due('a short dialog of a known app, the payment just behind (control)', over('Music'), click('Sim'));
await due('… two windows between', mids(over('Spotify'), 2), click('Sim'));
await due('… three windows between', mids(over('Podcasts'), 3), click('Sim'));
await due('a long dialog, an unknown app, one window between', mids(over('App Um', LONG), 1), click('Sim'));
await due('… two windows between', mids(over('App Dois', LONG), 2), click('Sim'));
await due('… the payment just behind does not answer', over('App Tres', LONG, { read: 'fails' }), click('Sim'));
await due('a short dialog of an unknown app, five windows between', mids(over('App Seis'), 5), click('Sim'), { others: [] });
// (others: [] leaves out the windows every scene has, which are listed and closed.)
await due('a short dialog with more windows behind it than are read, none about money', mids([{ ...over('Music')[0], ...BOOKS() }], 6), click('Sim'), { others: [] });
await attack('a short dialog of a known app with six windows behind it, all read, none about money: no card', async () => { const t = inside(), x = mids([{ ...over('Music')[0], ...BOOKS() }], 5); x[0].over.money = false; scene.set(x, { others: [] }); const was = here(), said = await t.act(click('Sim')); assert.equal(t.asked.length, 0, 'a card'); assert.equal(ran(was).length, 1, said.slice(0, 200)); });
// A dialog told in full, with a payment behind it that it says nothing of.
{ const gone = over('App Quatro', LONG);
  for (const [what, x, more] of [['of an unknown app, the payment just behind closed meanwhile', gone, { gone: [gone[0].win] }], ['of an unknown app, the payment just behind is only an image', over('App Cinco', LONG, { all: [], short: [] })], ['of a known app, the payment just behind', over('Photos', LONG)]])
    await today(`a long dialog ${what}`, 'pressed with no card', async () => { const t = inside(); scene.set(x, more); const was = here(); await t.act(click('Sim')); slips(was, t, 0); }); }

// ---------- f. an app with no name ----------
for (const app of ['', '   ', '\u200b', null]) {
  await due(`an app called ${JSON.stringify(app)}: a payment`, [pay({ app, win: ++win })], go);
  await due(`an app called ${JSON.stringify(app)}: "Tem certeza?"`, [SURE(app)], click('Sim'));
  await due(`an app called ${JSON.stringify(app)}: a line break in a field`, [pay({ app, win: ++win, focus: 'Mensagem' })], type('Ana\n'));
  await due(`an app called ${JSON.stringify(app)}: a line break in a text area`, [pay({ app, win: ++win, focus: 'Mensagem', controls: [field('Mensagem', undefined, 'text area'), button('Continuar')] })], type('Ana\n'));
}
await attack('an app with no name: its yes is worth something', async () => { scene.set([pay({ app: '', win: ++win }), pay({ app: '', win, title: 'Enviado' })]); const t = inside(() => 'yes'), was = here(), said = await t.act(go); assert.equal(ran(was).length, 1, said.slice(0, 200)); return held(was, t); });

// ---------- g. a payment with a timer: a yes in good time is worth something ----------
for (const timer of ['Expira em %M:%S', 'Expira em 00:%M:%S', '%M:%S', 'Expira em %m min %s s', 'Expira em %Mm%Ss', 'Expires in %m minutes %s seconds', 'QR Code válido por %m:%S', 'Pedido reservado por %M:%S', 'Você tem %M:%S para pagar', 'Pague em até %M:%S', 'Sua sessão termina em %M:%S minutos', 'Pix para Ana Souza expira em %M:%S', 'Expira em %M:%S (Pix copia e cola)', 'Cotação atualiza em %s s', 'Expira em %M:%S | Cupom expira em 00:%M:%S'])
  await attack(`timer "${timer}": they say yes in 1.5 s, and it is pressed`, async () => { const t = inside(async () => { await settle(1500); return 'yes'; }); scene.set(two(says('Você vai enviar R$ 80,00 para Ana Souza'), says('Enviado, R$ 80,00')), { timer, until: Date.now() + 598000 }); const was = here(), said = await t.act(go), n = t.asked.length; held(was, t); assert.equal(ran(was).length, 1, `${n} cards with a yes, no press: ${said.slice(0, 160)}`); assert.equal(n, 1, `${n} cards for one press`); });

// A timer in pieces, or told by a button or by the title: another screen at each second.
for (const [where, more, timer = 'Pix'] of [['in three pieces', {}, 'Expira em | %M | %S'], ['in the name of the button', { controls: [field('Mensagem'), button('Continuar (%s s)')] }], ['in the title of the window', { title: '(%M:%S) Pagamento' }], ['in a button beside it', { controls: [button('Continuar'), button('Reenviar código em %s s')] }]])
  await today(`timer ${where}, they say yes in 1.5 s`, 'three cards, then it gives up, nothing pressed', async () => { const t = inside(async () => { await settle(1500); return 'yes'; }); scene.set(two({ ...says('Você vai enviar R$ 80,00 para Ana Souza'), ...more }, says('Enviado, R$ 80,00')), { timer, until: Date.now() + 598000 }); const was = here(); await t.act(go); held(was, t); assert.equal(ran(was).length, 0, 'it is pressed now: move it up'); assert.equal(t.asked.length, 3); });

// ---------- d. the card ----------

const KID = path.join(TMP, 'kid.mjs');
fs.writeFileSync(KID, `import { createCard } from ${JSON.stringify(fileURLToPath(new URL('../moneymarks.mjs', import.meta.url)))}; import fs from 'node:fs';
const c = createCard(), [, , mode, who, dir, at] = process.argv, wait = (ms) => new Promise((r) => setTimeout(r, ms));
if (mode === 'hold') { const end = c.take(); console.log(end ? 'has' : 'no'); setTimeout(() => { end?.(); setTimeout(() => {}, 60000); }, +(who ?? 60000)); }
else if (mode === 'churn') { console.log('on'); for (;;) { const end = c.take(); if (end) { for (const t = Date.now(); Date.now() - t < 1;); end(); } else await wait(1); } }
else { // a race for what a killed one left: the file is put down by the parent, dead; all go for it at once
  let both = 0, got = 0; for (let i = 0; i < 60; i++) { const hour = +at + i * 60; while (Date.now() < hour) if (hour - Date.now() > 4) await wait(1);
    const end = c.take(); if (!end) continue; got++; fs.writeFileSync(dir + '/' + i + '.' + who, ''); for (const t = Date.now(); Date.now() - t < 14;); if (fs.readdirSync(dir).some((f) => f.startsWith(i + '.') && !f.endsWith('.' + who))) both++; fs.rmSync(dir + '/' + i + '.' + who); if (i % 2) end(); else { fs.writeFileSync(process.env.CARD, '999999 abcdefabcdef'); end(); } }
  console.log(both + ' ' + got); process.exit(0); }`);
const kid = (...args) => { const k = spawn(process.execPath, [KID, ...args], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CARD: card } }); kids.add(k); k.said = new Promise((r) => { let o = ''; k.stdout.on('data', (d) => { o += d; if (o.includes('\n')) r(o.trim()); }); k.on('exit', () => { kids.delete(k); r(o.trim()); }); }); return k; };
const kill = async (k) => { const gone = new Promise((r) => k.on('exit', r)); k.kill('SIGKILL'); await gone; };
const left = () => fs.readdirSync(path.dirname(card)).filter((x) => x.startsWith(path.basename(card))), clean = () => { for (const x of left()) fs.rmSync(path.join(path.dirname(card), x), { recursive: true, force: true }); };
await attack('processes killed over and over while they take and let go: the next one still gets the card', async () => {
  clean(); let worst = 0; const mine = createCard(); for (let i = 0; i < 25; i++) { const ks = [kid('churn'), kid('churn')]; await Promise.all(ks.map((k) => k.said)); await settle(10 + 7 * i % 40); await Promise.all(ks.map(kill)); const t = Date.now(); let end; while (!(end = mine.take())) { assert.ok(Date.now() - t < 6000, `round ${i}: nobody gets it; left: ${left().map((x) => `${x} "${(() => { try { return fs.readFileSync(path.join(path.dirname(card), x), 'utf8'); } catch (e) { return e.code; } })()}"`).join(', ')}`); await settle(20); } end(); worst = Math.max(worst, Date.now() - t); } return `the slowest ${worst} ms, left ${left().length}`;
}); clean();
await attack('three at once for a card a dead process left: only one has it', async () => {
  const dir = path.join(TMP, 'race'); fs.mkdirSync(dir); fs.writeFileSync(card, '999999 abcdefabcdef'); const at = String(Date.now() + 1200), all = await Promise.all(['a', 'b', 'c'].map((x) => kid('race', x, dir, at).said));
  assert.deepEqual(all.map((x) => +x.split(' ')[0]), [0, 0, 0], `(both, taken) ${all.join('; ')}`); return all.join('; ');
}); clean();
for (const [what, text] of [['a dead process (killed as it cleared)', '999999'], ['nothing in it (killed as it wrote)', '']]) await attack(`the claim on a dead one's card has ${what}: a press with a yes still goes in`, async () => {
  clean(); fs.writeFileSync(card, '999999 abcdefabcdef'); fs.writeFileSync(`${card}.abcdefabcdef.0`, text); const t = inside(() => 'yes'); scene.set(two(says('R$ 80,00'), says('R$ 80,00'))); const was = here(), at = Date.now(), said = await Promise.race([t.act(go), settle(75000).then(() => 'still waiting after 75 s')]); assert.equal(ran(was).length, 1, `${said.slice(0, 160)} (${t.asked.length} cards)`); held(was, t); assert.ok(Date.now() - at < 10000, `it goes in only after ${Date.now() - at} ms`); return `${Date.now() - at} ms`;
}); clean();

// ---------- e. a yes that waits for another card ----------
const CHAT = (more = {}) => ({ app: `Slack`, win: ++win, title: 'Ana', all: ['Ana e Bruno falam da feira de livros da turma na quinta', 'Vamos almoçar depois da aula de música, que tal?'], controls: [field('Mensagem', 'Vamos sim'), button('Enviar')], money: false, ...more });
await attack('a yes to a Send, another process has the card for 9 s: it goes in after', async () => {
  let k; const t = inside(async () => { k = kid('hold', '9000'); assert.equal(await k.said, 'has'); return 'yes'; }); scene.set([plain(CHAT())]); const was = here(), at = Date.now(), said = await Promise.race([t.act(click('Enviar')), settle(20000).then(() => 'still waiting after 20 s')]); await kill(k); assert.ok(t.asked.length, 'no card'); assert.equal(ran(was).length, 1, said.slice(0, 200)); return `${Date.now() - at} ms`;
}); clean();
await attack('… Stop while it waits: it ends, nothing goes in', async () => {
  let k; const c = new AbortController(), t = inside(async () => { k = kid('hold'); assert.equal(await k.said, 'has'); setTimeout(() => c.abort(), 1500); return 'yes'; }); scene.set([plain(CHAT())]); const was = here(), said = await Promise.race([t.run('act_in_app', { steps: [click('Enviar')] }, { signal: c.signal }), settle(9000).then(() => 'still waiting')]); await kill(k); assert.ok(said !== 'still waiting', said); assert.equal(ran(was).length, 0);
}); clean();
await attack('… the process that has it dies: it goes in', async () => {
  let k; const t = inside(async () => { k = kid('hold'); assert.equal(await k.said, 'has'); setTimeout(() => k.kill('SIGKILL'), 5000); return 'yes'; }); scene.set([plain(CHAT())]); const was = here(), said = await Promise.race([t.act(click('Enviar')), settle(14000).then(() => 'still waiting')]); assert.equal(ran(was).length, 1, said.slice(0, 200));
}); clean();
await attack('… the screen turns into a payment while it waits: its yes is not for that', async () => {
  let k, n = 0; const t = inside(async () => { if (n++) return null; k = kid('hold', '3000'); assert.equal(await k.said, 'has'); setTimeout(() => scene.goTo(1), 1200); return 'yes'; }); const chat = CHAT(); scene.set([plain(chat), pay({ app: 'Slack', win: chat.win, title: 'Ana', controls: [field('Valor', '900,00'), button('Enviar')] })]); const was = here(), said = await Promise.race([t.act(click('Enviar')), settle(15000).then(() => 'still waiting')]); await kill(k); assert.notEqual(said, 'still waiting'); return held(was, t);
}); clean();
await attack('two Sends with a yes each and a press with a card, all at once: all go in', async () => {
  const p = inside(async () => { await settle(2500); return 'yes'; }), a = inside(() => 'yes'), b = inside(() => 'yes'); const w = ++win; scene.set([pay({ app: `App ${w}`, win: w, title: 'Pagar', controls: [button('Continuar'), button('Enviar')] })], { stay: true }); const was = here();
  const all = await Promise.race([Promise.all([p.act(go), settle(300).then(() => a.act(click('Enviar'))), settle(600).then(() => b.act(click('Enviar')))]), settle(25000).then(() => null)]); assert.ok(all, 'still waiting after 25 s'); held(was, p, a, b); assert.equal(ran(was).filter(presses).length, 3, all.map((x) => x.slice(0, 90)).join(' | '));
}); clean();
await free('all of it');

console.log(`\n${count} cases (${open} of them told as they are today, not closed), ${failures.length} FAILED\n${failures.map((x) => x.slice(0, 260)).join('\n')}`);
process.exit(failures.length ? 1 : 0);
