// Names too common to ask every time (safety.mjs maybeRisky) wait for a yes where they publish or pay: "Comentar",
// "Comment" and "Tuitar" with a text on the screen; "Confirmar", "Confirm", "Aprovar", "Liquidar" and "Amortizar" on a page
// about money, or one that can't be read. Whichever way the plan presses them, in a browser and in an app. Elsewhere they
// go straight on (a click by its place always asks: secrev-tools.test.mjs). End to end: the real sidecar, a scripted model
// and stand-ins for the hands helper and the system's opener. The same goes for Return and Space after a step that may have
// opened another screen, and for what is typed there and sent. No network, no real screen, no real money. Run: node test/maybe-click.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as safety from '../safety.mjs';
import { changes } from '../flows.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-maybe-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

const POST = ['Comentar', 'Comment', 'Tuitar', 'Adicionar comentário', 'Add a comment'], SETTLE = ['Confirmar', 'Confirm', 'Aprovar', 'Liquidar', 'Amortizar'];
await check('the names', () => {
  for (const x of [...POST, ...SETTLE]) for (const y of [x, x.toUpperCase(), ` ${x}… `, `✓ ${x}`, `${x[0]}\u200b${x.slice(1)}`]) {
    assert.equal(safety.maybeRisky?.(y), POST.includes(x) ? 'post' : 'money', y);
    assert.ok(!safety.isRiskyClick(y), `${y}: by its name alone it doesn't ask`);
  }
  assert.equal(safety.maybeRisky('Confirmar R$ 120,00'), 'money');
  for (const x of ['Pix', 'Continuar', 'Continue', 'Confirmar e-mail', 'Comentários', 'Comments', 'Confirmação', 'Aprovados', 'OK', '']) assert.equal(safety.maybeRisky(x), '', x);
  for (const x of ['Pagar com Pix', 'Pagamento', 'Transferência', 'transferência'.normalize('NFD'), 'R$ 10', '$5', '5 €', 'Payment']) assert.ok(safety.aboutMoney(x), x);
  for (const x of ['Apagar', 'Pixels', 'Confirmar presença', '']) assert.ok(!safety.aboutMoney(x), x);
});
await check('a flow says that these change something', () => { for (const x of [...POST, ...SETTLE]) assert.ok(changes({ text: x, change: false }), x); });

// Each request has a window of its own, in another app or at another address: what one says about money isn't about the next.
// The scene: { app, title, texts (null: the window can't be read), buttons, value (what the field has), on (the button with
// the focus), dialog, front (opens after the first act) }.
const file = path.join(TMP, 'hands.mjs');
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(process.env.SCENE + 'l', JSON.stringify(a) + '\\n');
const s = JSON.parse(fs.readFileSync(process.env.SCENE, 'utf8')), window = { id: s.win ?? 7, app: s.app, title: s.title, bounds: [0, 0, 800, 600] };
const controls = [{ id: 1, role: 'text area', label: s.field ?? 'Escreva aqui', bounds: [300, 40, 400, 60], ...(s.value ? { value: s.value } : {}), ...(s.on ? {} : { focused: true }) },
  ...s.buttons.map((label, i) => ({ id: i + 2, role: 'button', label, bounds: [10, 10 + 20 * i, 180, 18], ...(s.on === label ? { focused: true } : {}) }))];
let o = { ok: true, window };
if (a[0] === 'ui') o = s.texts || a[2] === 'controls' ? { ok: true, window, controls, ...(a[2] === 'controls' ? {} : { texts: s.texts, elsewhere: [] }) } : { ok: false, error: 'No.' };
if (a[0] === 'ui' && a[2] === 'all' && s.texts) o = { ok: true, window, controls, all: s.texts.length ? [...s.texts, ...s.buttons, ...(s.value ? [s.value] : []), 'Uma janela de todo dia, com notas da turma, receita de bolo, fotos da praia e lista de livros'] : [], bar: [], url: s.url, windows: [{ id: window.id, title: s.title }], dialogs: 0, whole: !s.texts.some((x) => /more lines/.test(x)) };
if (a[0] === 'find-text') o = { ok: true, window, matches: [] };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: s.app, title: s.title };
if (a[0] === 'dialog') o = { ok: true, dialog: s.dialog ?? null };
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((x) => x.do), window, controls, texts: s.texts ?? [] };
console.log(JSON.stringify(o)); process.exit(o.ok ? 0 : 1);
`);

// An address typed in the browser's bar goes to the system's opener: here, one that only writes it down.
const bin = path.join(TMP, 'bin'), opened = path.join(TMP, 'opened');
fs.mkdirSync(bin); fs.writeFileSync(opened, '');
for (const x of ['open', 'xdg-open']) fs.writeFileSync(path.join(bin, x), `#!/bin/sh\necho "$@" >> '${opened}'\n`, { mode: 0o755 });
// Windows opens through PowerShell's Start-Process (tools.mjs winOpen), which no script on PATH can stand in for: there the
// sidecar's own call is caught, and the address handed to it written down.
const opener = path.join(TMP, 'opener.mjs'), catchOpener = process.platform === 'win32' ? { NODE_OPTIONS: `--import=${pathToFileURL(opener).href}` } : {};
fs.writeFileSync(opener, `import cp from 'node:child_process'; import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
const { execFile } = cp;
cp.execFile = (cmd, args, opts, done) => {
  if (cmd !== 'powershell' || !opts?.env?.JARVIS_OPEN || !/Start-Process -FilePath \\$env:JARVIS_OPEN /.test(args.at(-1))) return execFile(cmd, args, opts, done);
  fs.appendFileSync(${JSON.stringify(opened)}, opts.env.JARVIS_OPEN + '\\n');
  return execFile(process.execPath, ['-e', ''], {}, done);
};
syncBuiltinESMExports(); delete process.env.NODE_OPTIONS;
`);

const model = await scriptedModel();
let n = 0;
// keys: only the cases further down, from "What the plan can't know" on, in a sidecar of their own (they run side by side).
async function part(where, app, keys = false) {
  let down = false;
  const web = where !== 'app';
  const scene = path.join(TMP, `${where}${keys}.json`), log = `${scene}l`;
  fs.writeFileSync(scene, '{}'); fs.writeFileSync(log, '');
  const s = await sidecar({ settings: { appLang: 'pt-BR', allowActions: true, skipAllow: where === 'app' }, prefix: 'jarvis-maybe-home-', env: { JARVIS_HANDS: file, SCENE: scene, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...catchOpener } });
  await ready(s, model.baseUrl);
  const acts = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter((l) => l.startsWith('["act"')).flatMap((l) => JSON.parse(JSON.parse(l)[1]).steps);
  // One request: the plan's calls, one after the other; gives the cards and what ran. before: a plan that ran first.
  const request = async (sc, steps, answer = null, read = false, before = null) => {
    fs.writeFileSync(scene, JSON.stringify({ app: web ? app : `${app} ${n}`, url: web ? `https://pagina${n}.exemplo.com/` : '', win: 100 + n, texts: ['Bem-vindo'], title: 'Cadastro', ...sc }));
    const m = `m${where}${++n}`, from = s.out.length, was = acts().length, cards = [];
    let last;
    // (read: read_window in the same request, first. "m>" is the call after m's result.)
    const plan = read || before ? `${m}>` : m;
    if (read) model.queue(m, 'read_window', { target: app });
    if (before) model.queue(m, 'act_in_app', { target: app, steps: before });
    model.queue(plan, 'act_in_app', { target: app, steps });
    s.send({ type: 'voice', text: `please [[${m}]]` });
    for (let seen = from; ;) {
      const x = await s.next((y) => isAsk(y) || isDone(y), `${m} asking or finishing`, seen, 30000);
      if (isDone(x)) break;
      seen = s.out.indexOf(x) + 1;
      // (Asked again: a card can't be answered too soon after the hands moved.)
      if (last === x.msg.id) await settle(100); else cards.push(x.msg.review);
      last = x.msg.id;
      s.send({ type: 'answer', id: x.msg.id, text: answer, via: 'click', from: 'overlay', nonce: x.msg.review?.nonce });
    }
    return { cards, ran: acts().slice(was), result: String(model.resultFor(plan) ?? '') };
  };
  const asks = async (sc, steps, name, read) => {
    const no = await request(sc, structuredClone(steps), null, read);
    assert.equal(no.cards.length, 1, `one card: ${no.result}`);
    if (name) assert.ok(no.cards[0].action.includes(name), no.cards[0].action);
    assert.ok(!no.ran.some((x) => /click|key/.test(x.do) && x.key !== 'end' && x.key !== 'cmd+right'), `nothing pressed: ${JSON.stringify(no.ran)}`);
    return no;
  };
  const goes = async (sc, steps, read) => {
    const r = await request(sc, steps, null, read);
    assert.deepEqual([r.cards, r.ran.length], [[], steps.length], r.result);
  };
  const click = (text) => ({ do: 'click_text', text }), key = (k) => ({ do: 'key', key: k }), it = (what, fn) => (keys === down ? check(`${where}: ${what}`, fn) : null);
  const all = [...SETTLE.slice(0, -1), ...POST, 'Continuar', 'Pix']; // ("Amortizar" is about money by itself: only in PAY)
  const PAY = { title: 'Meu Banco', texts: ['Total R$ 120,00'], buttons: [...all, 'Amortizar'] }, PLAIN = { buttons: all.slice(0, -1) }, WRITTEN = { title: 'Notícias', buttons: PLAIN.buttons, value: 'Texto que eu escrevi' };

  for (const name of SETTLE) await it(`${name}: asks where there is money, not elsewhere`, async () => {
    await asks(PAY, [click(name)], name);
    await asks({ ...PAY, texts: null }, [click(name)], name);
    if (name === 'Amortizar') await asks({ buttons: [name] }, [click(name)], name); else await goes(PLAIN, [click(name)]);
    const yes = await request(PAY, [click(name)], 'yes');
    assert.deepEqual([yes.cards.length, yes.ran.map((x) => x.text)], [1, [name]], yes.result);
  });
  for (const name of POST) await it(`${name}: asks with a text on the screen, not without`, async () => {
    const card = (await asks(WRITTEN, [click(name)], name)).cards[0];
    assert.equal(card.text, 'Texto que eu escrevi');
    assert.equal((await asks(PLAIN, [{ do: 'type', text: 'Gostei muito' }, click(name)], name)).cards[0].text, 'Gostei muito');
    await asks({ ...PLAIN, texts: null }, [click(name)], name);
    await goes(PLAIN, [click(name)]);
    await goes({ ...PLAIN, field: 'Pesquisar', value: 'gatos' }, [click(name)]);
  });
  await it('money in the title, a field, a button or what is typed', async () => {
    await asks({ ...PLAIN, title: 'Pagar com Pix' }, [click('Confirmar')]);
    await asks({ ...PLAIN, value: 'R$ 50' }, [click('Confirmar')]);
    await asks({ buttons: ['Confirmar', 'Escolher transferência'] }, [click('Confirmar')]);
    await asks(PLAIN, [{ do: 'type', text: 'R$ 50' }, click('Confirmar')]);
    await asks({ buttons: ['Confirmar R$ 120,00'] }, [click('Confirmar')]);
    await asks({ buttons: ['Confirmar R$ 120,00'] }, [click('R$ 120,00')], 'Confirmar', true);
  });
  await it('a page cut short, with no text, or a button that is not in what was read', async () => {
    for (const texts of [[], ['Bem-vindo', '…(40 more lines further down this screen; read_window shows them all)']]) await asks({ ...PLAIN, texts }, [click('Confirmar')]);
    await asks({ buttons: ['Pix'] }, [click('Confirmar')]);
  });
  // (On a page about money any press asks, whatever the button is called: presslock.mjs.)
  await it('Pix and Continuar: ask where there is money, not elsewhere', async () => { for (const x of ['Pix', 'Continuar']) await asks(PAY, [click(x)], x); await goes(PLAIN, [click('Continuar')]); });

  const id = (name) => all.indexOf(name) + 2;
  for (const [name, scene] of [['Confirmar', PAY], ['Comentar', WRITTEN]]) {
    await it(`${name}, by its id`, async () => {
      await asks(scene, [{ do: 'click', id: id(name) }], name, true);
      await goes(PLAIN, [{ do: 'click', id: id(name) }], true);
      await asks(scene, [{ do: 'click', id: 1 }, { do: 'type', text: 'oi' }, { do: 'click', id: id(name) }], name, true);
    });
    await it(`${name} with the focus: Return, Space, a space typed`, async () => {
      for (const read of [false, true]) for (const step of [key('return'), key('space'), { do: 'type', text: ' ' }]) {
        const r = await request({ ...scene, on: name }, [step], null, read);
        assert.deepEqual([r.cards.length, r.ran.filter((x) => x.key !== 'end' && x.key !== 'cmd+right')], [1, []], `${JSON.stringify(step)} ${read} ${r.result}`);
      }
      for (const read of [false, true]) for (const k of ['return', 'space']) await goes({ ...PLAIN, on: name }, [key(k)], read);
      await asks(scene, [{ do: 'focus', id: id(name) }, key('return')], null, true).catch((e) => { if (!/nothing pressed/.test(e.message)) throw e; });
    });
    await it(`${name} in an open dialog`, async () => {
      const d = { web: false, button: { label: name }, focus: null, buttons: [{ label: name }, { label: 'Cancelar' }] };
      await asks({ ...scene, dialog: d }, [key('return')], name);
      await goes({ ...PLAIN, dialog: d, field: 'Nome' }, [key('return')]);
    });
    await it(`${name} after a step that may open another screen`, async () => {
      await asks(PLAIN, [click('Continuar'), click(name)], name);
      await asks(PLAIN, [key('esc'), { do: 'wait', ms: 200 }, click(name)], name);
    });
  }
  await it('Return after a click: on what, nobody knows', async () => { for (const sc of [PAY, PLAIN]) await asks(sc, [click('Continuar'), key('return')]); });
  await it('Return after another key, on Confirmar', async () => {
    const r = await request({ ...PAY, on: 'Confirmar' }, [key('esc'), key('return')]);
    assert.deepEqual([r.cards.length, r.ran.some((x) => x.key === 'return')], [1, false], r.result);
  });
  await it('a form with no money, filled in and confirmed in one go', async () => {
    await goes(PLAIN, [{ do: 'fill', field: 'Escreva aqui', text: 'Ana' }, key('tab'), click('Confirmar')]);
  });
  await it('one yes covers one click', async () => {
    const r = await request(PAY, [click('Confirmar'), click('Aprovar')], 'yes');
    assert.equal(r.cards.length, 2, r.result);
  });

  down = true;
  // What the plan can't know: the window that a shortcut opened, the rest of a button's name, where a typed text goes.
  const type = (text) => ({ do: 'type', text }), fill = (field, text) => ({ do: 'fill', field, text });
  // One card, and what waits for it didn't run.
  const waits = async (sc, steps, read, before) => {
    const r = await request(sc, steps, null, read, before), last = steps.at(-1);
    assert.deepEqual([r.cards.length, r.ran.some((x) => x.do === last.do && x.key === last.key && x.text === last.text)], [1, false], `${JSON.stringify(steps)} ${r.result}`);
  };
  for (const [lang, ok, next, find, amount, search] of [['pt', 'Confirmar', 'Continuar', ['Continuar', 'Próximo', 'Pesquisar', 'OK'], 'Valor', 'Buscar'], ['en', 'Confirm', 'Continue', ['Continue', 'Next', 'Search', 'OK'], 'Amount', 'Search']]) {
    const buttons = [ok, ...find, '7', '+'], BANK = { title: 'Meu Banco', texts: ['Total R$ 120,00'], buttons }, SHOP = { buttons }, PRICED = { ...BANK, buttons: [`${ok} R$ 120,00`, ...find] };
    const that = (what, fn) => it(`${lang}: ${what}`, fn);
    for (const k of ['cmd+shift+p', 'ctrl+j', 'f5', 'cmd+n', 'j', 'cmd+1', ...(web ? ['cmd+w', 'alt+left', 'cmd+['] : [])]) await that(`${k}, then Return or Space: asks`, async () => {
      for (const [sc, x, read] of lang === 'pt' ? [[BANK, 'return'], [SHOP, 'space', true]] : [[BANK, 'space', true], [SHOP, 'return']]) await waits(sc, [key(k), { do: 'wait', ms: 50 }, key(x)], read);
    });
    await that('a button pressed by a key, then Return: asks', async () => { for (const x of ['return', 'space']) await waits({ ...BANK, on: next }, [key(x), key('return')]); });
    await that('typed, another screen, then Space or a line break: asks', async () => {
      await waits({ ...BANK, field: amount }, [fill(amount, '50'), click(next), key('space')]);
      await waits({ ...SHOP, field: amount }, [fill(amount, '50'), click(next), key('space')]);
      await waits({ ...SHOP, field: amount }, [fill(amount, '50'), key('cmd+shift+p'), key('space')]);
      await waits({ ...BANK, field: amount }, [click(next), type('50\n')]);
    });
    await that('a click by a part of the name, with nothing read before: asks', async () => {
      for (const read of [false, true]) await asks(PRICED, [click('R$ 120,00')], ok, read);
      await asks(PRICED, [click('120,00')], ok);
      await asks(PRICED, [click(ok)], ok);
      await asks(BANK, [click(ok.slice(0, 4))], ok);
      await asks({ ...PRICED, texts: null }, [click('R$ 120,00')], 'R$ 120,00');
      await asks({ ...BANK, texts: ['Total R$ 120,00'] }, [click('R$ 120,00')], 'R$ 120,00');
      await asks(SHOP, [click(next), click('R$ 120,00')], 'R$ 120,00');
    });
    await that('typed and sent on a payment page: asks', async () => {
      for (const field of [amount, search]) for (const x of ['return', 'cmd+enter']) {
        const sc = { ...BANK, field };
        await waits(sc, [fill(field, '50,00'), key(x)]);
        await waits(sc, [type('50,00'), key(x)]);
        await waits(sc, [type('50')]); // only digits: it may be a code
        await waits({ ...sc, value: '50,00' }, [key(x)], false, [fill(field, '50,00')]);
      }
      for (const step of [type('50,00'), key('return'), key('space')]) await waits({ ...BANK, on: ok }, [step]); // (with the button in focus, typing asks too)
    });
    await that('typed with its line break on a payment page: asks', async () => {
      for (const step of [type('50\n'), fill(amount, '50\n')]) await waits({ ...BANK, field: amount }, [step]);
      for (const texts of [null, ['Bem-vindo', '…(40 more lines further down this screen; read_window shows them all)']]) await waits({ ...SHOP, field: amount, texts }, [type('50\n')]);
    });
    await that('Return on a payment page with an amount already there: asks', async () => { for (const read of [false, true]) await waits({ ...BANK, field: amount, value: '50' }, [key('return')], read); });

    await that('any button on a page about money, or on one that can\'t be read: asks', async () => {
      for (const x of [...find, '7', '+']) for (const read of [false, true]) await asks(BANK, [click(x)], x, read);
      for (const x of find) await asks({ ...BANK, texts: null }, [click(x)], x);
      await asks({ ...BANK, field: search }, [fill(search, 'gatos fofos'), click(find[2])], find[2]);
    });
    // These asked nothing before, and still don't.
    await that('common: a harmless button by its whole name', async () => {
      for (const x of [...find, '7', '+']) for (const read of [false, true]) await goes(SHOP, [click(x)], read);
      await goes(SHOP, [click(next), click(find[1])]);
      await goes(SHOP, [click('7'), click('+'), click('7')]);
    });
    await that('common: a new tab, the address bar and a search', async () => {
      for (const k of ['cmd+t', 'ctrl+t', 'cmd+l', 'ctrl+l']) {
        if (web) await goes(BANK, [key(k)]); else await waits(BANK, [key(k)]); // (an app's own shortcut may do anything there)
        await goes(SHOP, [key(k), key('return')]);
        await goes(SHOP, [key(k), type('gatos fofos')]);
        // (Return after a text asked before too: once.)
        assert.equal((await request(BANK, [key(k), type('gatos fofos'), key('return')])).cards.length, 1);
      }
      if (web) {
        for (const k of ['cmd+t', 'cmd+l']) {
          fs.writeFileSync(opened, '');
          assert.deepEqual((await request(BANK, [key(k), type('exemplo.invalid'), key('return')])).cards, []);
          assert.match(fs.readFileSync(opened, 'utf8'), /exemplo\.invalid/);
        }
      }
      await goes({ ...SHOP, field: search }, [fill(search, 'gatos fofos'), click(find[2])]);
      await goes({ ...SHOP, field: search, value: 'gatos' }, [key('return')]);
    });
    await that('common: editing and moving around', async () => {
      for (const k of ['cmd+a', 'ctrl+a', 'cmd+c', 'ctrl+c', 'cmd+v', 'ctrl+v', 'cmd+z', 'cmd+shift+z', 'ctrl+y', 'cmd+b', 'cmd+s', 'cmd+f', 'shift+left', 'ctrl+right', 'down', 'home', 'end', 'pagedown', 'esc']) await goes(SHOP, [key(k), key('return')]);
      await goes({ ...SHOP, field: search }, [fill(search, 'cinquenta'), key('space'), key('space'), type('por dia')]);
      await goes(SHOP, [type('um\ndois')]);
      await goes(SHOP, [type('Pode ser amanhã'), key('cmd+a'), key('cmd+c')]);
      await goes({ ...BANK, field: search }, [type('Pode ser amanhã'), key('cmd+a'), key('cmd+c')]);
    });
  }
  s.child.kill();
}
try { await Promise.all([part('browser', 'Google Chrome'), part('app', 'Meu App'), part('browser', 'Google Chrome', true), part('app', 'Meu App', true)]); } finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('maybe-click tests: passed');
process.exit(0);
