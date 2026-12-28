// The lock on presses, in the whole app: no press reaches the hands helper on a screen about money, or one that can't be
// read, without a card and a yes of its own just before, for that very screen. The real sidecar (Skip Allow prompts on), a
// scripted model and a stand-in for the helper (lockscene.mjs) that writes down each step and the screen it landed on. The first step of a
// plan or a later one, another call of the same request, another request; the focus told or not; a screen that becomes a
// payment only after a step, or while the card waits. Also: what the window says never leaves the lock (not to the AI, the
// output, the log or the files), Live, and that tools.mjs acts only through the lock.
// No network, no real screen, no real money. Run: node test/press-lock-app.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mustLog, now, since } from './applog.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { MARK, PAY, PLAIN, between, button, byId, click, key, lockScene, pay, presses, request as ask, together, type, unasked } from './lockscene.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'balu-lock-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [], counts = { cases: 0, unasked: 0 };
const check = async (what, fn) => { counts.cases++; const t = Date.now(); try { await fn(); console.log(`${what} ok, ${Date.now() - t} ms`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

// ---------- the app ----------
const scene = lockScene(TMP), model = await scriptedModel(), proxy = await between(model), said = [];
const s = await sidecar({ settings: { appLang: 'pt-BR', allowActions: true, skipAllow: true }, prefix: 'balu-lock-home-', env: scene.env });
s.child.stderr.on('data', (d) => said.push(String(d)));
await ready(s, proxy.baseUrl);

const request = (calls, o) => ask({ s, model, hands: scene }, calls, o), logged = () => scene.log(), READ = ['read_window', {}];
/** The rule: each press that landed on a screen about money has a card of its own, asked on that same screen, with a yes; and it
 *  goes to the helper with nothing after it. */
const check1 = (r) => { const bad = [...unasked(r), ...together(r).filter(() => r.cards.length).map((x) => `${x}, with more after it`)]; counts.unasked += bad.length; assert.deepEqual(bad, [], `pressed with no yes; cards: ${JSON.stringify(r.cards.map((c) => c.action))}; ${r.result.slice(0, 200)}`); return r; };
const run = async (screens, calls, o) => { scene.set(screens); return check1(await request(calls, o)); };
// Declined: at least one card, and nothing was pressed there.
const waits = async (screens, calls, o) => { const r = await run(screens, calls, o); assert.ok(r.cards.length >= 1, `no card: ${r.result.slice(0, 300)}`); return r; };
const pressed = (r) => r.ran.filter((x) => x.money && presses(x));
const does = async (screens, calls, o = {}) => { const r = await waits(screens, calls, { answers: ['yes'], ...o }); assert.equal(pressed(r).length, o.presses ?? 1, `the yes lets it go: ${r.result.slice(0, 300)}`); return r; };

// ---------- one press, by every way, on a payment screen ----------
const FORMS = [['Continuar', click('Continuar')], ['支付', click('支付')], ['👍', click('👍')], ['by its id', byId('Seguir'), true], ['no name, by its id', byId(''), true], ['choose', { do: 'choose', field: 'Seguir', option: 'Continuar' }],
  ['Return', key('return')], ['numpadenter', key('numpadenter')], ['cmd+enter', key('cmd+enter')], ['ctrl+m', key('ctrl+m')], ['Space', key('space')], ['a letter', key('p')], ['esc+return', key('esc+return')],
  ['a line break typed', type('oi\n')], ['a line break filled in', { do: 'fill', field: 'Mensagem', text: 'oi\n' }], ['Tab and a space typed', type('oi\t ')]];
for (const [name, step, read] of FORMS) for (const told of [true, false]) {
  const screens = [pay({ focus: 'Seguir', told })];
  await check(`${name}, focus ${told ? 'told' : 'not told'}: a no`, () => waits(screens, [...(read ? [READ] : []), [step]]));
}
await check('a yes lets one press go, once', async () => { for (const step of [click('Continuar'), key('return')]) await does([PAY], [[step]]); });
await check('Tab, then Space or Return', async () => { for (const k of ['space', 'return']) await waits([pay({ focus: 'Mensagem' })], [[key('tab'), key(k)]]); });
await check('typing goes on, the press after it asks', async () => { const r = await waits([pay({ focus: 'Mensagem' })], [[{ do: 'fill', field: 'Mensagem', text: 'oi' }, click('Seguir')]]); assert.ok(!r.ran.some((x) => x.step.text === 'Seguir')); });

// ---------- where the press is: later in the plan, another call, another request ----------
await check('two presses in a plan, one yes: only the first', async () => { const r = await waits([PAY], [[click('Continuar'), click('Seguir')]], { answers: ['yes', null] }); assert.deepEqual(r.ran.filter(presses).map((x) => x.step.text), ['Continuar']); });
await check('two presses in a plan, two yeses', () => does([PAY], [[click('Continuar'), click('Seguir')]], { presses: 2 }));
await check('another call of the same request', async () => { const r = await waits([PAY], [[click('Continuar')], [click('Continuar')]], { answers: ['yes', null] }); assert.equal(pressed(r).length, 1); });
await check('another request', async () => { await does([PAY], [[click('Continuar')]]); assert.equal((await waits([PAY], [[click('Continuar')]])).ran.filter(presses).length, 0); });

// ---------- a screen that becomes a payment ----------
const THEN = [PLAIN, PAY];
await check('it becomes a payment in the middle of the plan: click, click', async () => { const r = await waits(THEN, [[click('Continuar'), click('Seguir')]]); assert.ok(r.ran.some((x) => x.step.text === 'Continuar'), 'the first step runs'); });
await check('… click, wait, Return', () => waits(THEN, [[click('Continuar'), { do: 'wait', seconds: 0 }, key('return')]]));
await check('… Return, then a click by its id', () => waits(THEN, [READ, [click('Continuar'), byId('Seguir')]]));
await check('… a click, then a text with a line break', () => waits(THEN, [[click('Continuar'), type('oi\n')]]));
await check('… between two calls of a request', () => waits(THEN, [[click('Continuar')], [click('Seguir')]]));
await check('… with the old ids, read before', () => waits(THEN, [READ, [click('Continuar')], [byId('Seguir')]]));
await check('… between two requests', async () => { const a = await run(THEN, [[click('Continuar')]]); assert.equal(a.cards.length, 0); const b = check1(await request([[click('Seguir')]])); assert.ok(b.cards.length >= 1); });
await check('… by the step whose yes was given', async () => { const two = [PAY, pay({ title: 'Outra', all: ['R$ 9.000,00'] })], r = await waits(two, [[click('Continuar'), click('Seguir')]], { answers: ['yes', null] }); assert.equal(pressed(r).length, 1); });

// ---------- the window changes while the card waits ----------
const other = { all: ['Você vai enviar', 'R$ 9.000,00', 'para outra pessoa'] };
for (const [what, next, o] of [['another payment', pay({ title: 'Outra', ...other })], ['only the amount', pay(other)], ['another window', pay({ win: 'new', title: 'Outra', ...other })], ['another app', pay({ app: 'Outro App', win: 'new', ...other })], ["it can't be read any more", pay({ read: 'fails' })]]) for (const step of [click('Continuar'), key('return')]) {
  await check(`the window changes before the yes (${what}), ${step.key ?? 'click'}: asks again`, async () => {
    const r = await run([PAY, next], [[step]], { answers: ['yes', null], onCard: (k) => k === 0 && scene.goTo(1) });
    assert.equal(pressed(r).length, 0, 'nothing pressed on it'); assert.ok(r.cards.length >= 1);
  });
}
await check('a plain window becomes a payment while a card waits', async () => {
  const screens = [{ ...PLAIN, controls: [...PLAIN.controls, button('Excluir')] }, { ...PAY, controls: [...PAY.controls, button('Excluir')] }], r = await run(screens, [[click('Excluir')]], { answers: ['yes', null], onCard: (k) => k === 0 && scene.goTo(1) });
  assert.equal(pressed(r).length, 0);
});

// ---------- a screen that can't be read, or not whole ----------
for (const read of ['cut', 'fails', 'old', 'none']) await check(`the window's reading: ${read}`, async () => { for (const step of [click('Continuar'), key('return')]) await waits([{ ...PLAIN, read, money: true }], [[step]]); });
await check('money only far down the window, where only the lock looks', async () => { const long = `${'o gato dormiu perto da janela '.repeat(40)} R$ 50`; await waits([{ ...PLAIN, all: [long], money: true }], [[click('Continuar')]]); });
await check('money only in the address', () => waits([{ ...PLAIN, app: 'Google Chrome', url: 'https://loja.example.com/checkout', money: true }], [[click('Continuar')]]));

// ---------- what goes on with no card ----------
await check('the closed list, on a payment screen: no card', async () => {
  for (const [steps, focus] of [[[{ do: 'fill', field: 'Mensagem', text: 'oi' }]], [[type('oi, Ana')], 'Mensagem'], [[{ do: 'scroll', direction: 'down', amount: 2 }]], [[key('esc')]], [[click('Cancelar')]]]) { const r = await run([pay({ focus })], [steps]); assert.deepEqual([r.cards.map((c) => c.action), r.ran.some((x) => x.step.do === steps[0].do)], [[], true], `${JSON.stringify(steps)} ${r.result.slice(0, 200)}`); }
});
await check('a plain screen: no card', async () => { for (const steps of [[click('Continuar')], [click('OK'), click('Seguir')], [{ do: 'fill', field: 'Nome', text: 'Ana' }, click('Continuar')]]) { const r = await run([PLAIN], [steps]); assert.deepEqual([r.cards.length, r.ran.length], [0, steps.length], r.result.slice(0, 200)); } });

// ---------- what the window says stays in the lock ----------
await check('its whole text goes nowhere: not to the AI, the output, the log or the files', async () => {
  scene.set([PAY]); const t = now();
  for (const o of [{ answers: [null] }, { answers: ['yes'] }]) await request([READ, [click('Continuar')], [key('return')]], o);
  scene.set([pay({ read: 'cut' })]); await request([[click('Continuar')]]);
  await mustLog(s.data, 'request_done', 3, since(t));
  assert.ok(logged().some((x) => x.looked), 'the lock read the whole window (the check would mean nothing without it)');
  assert.ok(proxy.sent.some((x) => x.includes('[[lock')), 'what goes to the AI is seen here');
  const found = [];
  if (proxy.sent.some((x) => x.includes(MARK))) found.push('the AI');
  if (JSON.stringify(s.out).includes(MARK)) found.push('the output');
  if (said.join('').includes(MARK)) found.push('stderr');
  for (const f of fs.readdirSync(s.home, { recursive: true, withFileTypes: true })) { const file = path.join(f.parentPath, f.name); if (f.isFile() && fs.statSync(file).size < 20e6 && fs.readFileSync(file).includes(MARK)) found.push(path.relative(s.home, file)); }
  assert.deepEqual(found, []);
});
s.child.kill();

// ---------- the same tools in a Live call, and the source ----------
process.env.HOME = process.env.USERPROFILE = TMP; process.env.JARVIS_DATA_DIR = path.join(TMP, 'data'); Object.assign(process.env, scene.env);
const { createTools } = await import('../tools.mjs'), { createLiveBrain } = await import('../livebrain.mjs');
const noop = async () => {}, asked = [];
let answer = null;
const made = createTools({ allowActions: () => true, skipAllow: () => true, ui: () => {}, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test', ask: async (o) => { asked.push(o); return answer; } });
await check('Live: a no, then a yes', async () => {
  let live;
  const brain = createLiveBrain({ connect: async (p) => (live = { sent: [], sendRealtimeInput() {}, sendClientContent() {}, sendToolResponse(m) { live.sent.push(m); }, close() {}, server: p.callbacks.onmessage }), emit: () => {}, key: 'k', tools: made.tools, system: () => 'Test.' });
  await brain.start();
  try {
    for (const [i, says] of [null, 'yes'].entries()) {
      scene.set([PAY]); answer = says; asked.length = 0;
      const was = logged().length;
      live.server({ toolCall: { functionCalls: [{ id: `c${i}`, name: 'act_in_app', args: { steps: [click('Continuar')] } }] } });
      for (const end = Date.now() + 20000; live.sent.length <= i; await settle(20)) assert.ok(Date.now() < end, 'no answer from the tool');
      assert.deepEqual([asked.length, logged().slice(was).filter((x) => x.step).length], [1, says ? 1 : 0], JSON.stringify(live.sent.at(-1)).slice(0, 300));
      assert.ok(!JSON.stringify([live.sent, asked]).includes(MARK), 'the whole text stays in the lock');
    }
  } finally { brain.stop(); }
});
await check('a click by its place, after a screenshot: a no, then a yes', async () => {
  // The helper takes the picture on a Mac and on Windows only.
  const real = Object.getOwnPropertyDescriptor(process, 'platform'), tool = (name) => made.tools.find((t) => t.name === name);
  Object.defineProperty(process, 'platform', { ...real, value: 'darwin' });
  try {
    for (const says of [null, 'yes']) {
      scene.set([PAY]); answer = says; asked.length = 0;
      const was = logged().length;
      await tool('take_screenshot').execute({ target: 'front' }, {});
      const r = await tool('act_in_app').execute({ target: 'front', steps: [{ do: 'click_at', x: 90, y: 50 }] }, {}).catch((e) => e.message);
      assert.deepEqual([asked.length, logged().slice(was).filter((x) => x.step).length], [1, says ? 1 : 0], JSON.stringify(r).slice(0, 300));
    }
  } finally { Object.defineProperty(process, 'platform', real); }
});
await check("the helper's 'act', asked for from outside the lock, is an error and never runs", async () => {
  scene.set([PLAIN]);
  const was = logged().length;
  assert.equal(typeof made.hands, 'function');
  await assert.rejects(async () => made.hands('act', JSON.stringify({ steps: [click('Continuar')] })));
  await assert.rejects(async () => made.hands('act', JSON.stringify({ steps: [{ ...click('Continuar'), confirmed: true }] }), 'x'));
  assert.equal(logged().slice(was).filter((x) => x.step).length, 0, 'nothing pressed');
});
await check("the source: 'act' is asked for in one place, inside the lock", () => {
  const src = fs.readFileSync(new URL('../tools.mjs', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.match(src, /from '\.\/presslock\.mjs'/, 'tools.mjs uses the lock');
  const calls = [...src.matchAll(/(?<!=== |!== |includes\()\b\w+\(\s*\[?\s*(['"`])act\1/g)];
  assert.equal(calls.length, 1, `places that ask for 'act': ${calls.map((c) => `line ${src.slice(0, c.index).split('\n').length}`).join(', ')}`);
  // The function it's in (the nearest one above at a lower indent) asks the lock.
  const lines = src.split('\n'), i = src.slice(0, calls[0].index).split('\n').length - 1;
  let top = i;
  while (top > 0 && !/^ {2}(?:async )?(?:function|const)\b/.test(lines[top])) top--;
  let end = i;
  while (end < lines.length - 1 && !/^ {2}[})]/.test(lines[end])) end++;
  assert.match(lines.slice(top, end + 1).join('\n'), /\bmustAsk\(|\b\w*[lL]ock\w*[.(]/, 'the function that acts asks the lock');
  for (const f of fs.readdirSync(new URL('../', import.meta.url)).filter((x) => x.endsWith('.mjs') && x !== 'tools.mjs')) assert.doesNotMatch(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /hands\w*\(\s*\[?\s*['"`]act['"`]/i, `${f} doesn't act by itself`);
});

proxy.close(); model.close();
console.log(`${counts.cases} cases, ${failures.length} failed; presses on a payment screen with no yes: ${counts.unasked}`);
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('press-lock-app tests: passed');
process.exit(0);
