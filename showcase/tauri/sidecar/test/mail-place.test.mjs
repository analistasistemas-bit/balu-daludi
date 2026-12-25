// Where typed text lands is told by the app and the page's address, never by a title: writing an e-mail of several
// paragraphs asks nothing, sending it always asks and shows the whole text (typed in this call, earlier ones or an
// earlier request), and a line break in a chat, a terminal or a page nobody can read still asks. In English and
// Portuguese, with Skip Allow prompts on and off. End to end: the real sidecar, a scripted model and a stand-in for the
// hands helper. No network, no real screen. Run: JARVIS_LANG=en node test/mail-place.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-mail-place-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const S = await import('../safety.mjs');
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

// ---------- the address, on its own ----------
await check('the kind of a page goes by its exact address', () => {
  const kinds = {
    email: ['https://mail.google.com/mail', 'https://mail.google.com/mail/u/0/#inbox?compose=new', 'https://outlook.live.com/mail/0/', 'https://outlook.office.com/mail/inbox'],
    message: ['https://mail.google.com/mail/u/0/#chat/dm/x', 'https://mail.google.com/chat/u/0/', 'https://chat.google.com/dm/1', 'https://web.whatsapp.com/', 'https://app.slack.com/client/T/C', 'https://teams.microsoft.com/v2/', 'https://outlook.live.com/calendar/',
      'https://mail.google.com.golpe.com/mail', 'https://golpe.com/mail.google.com/mail', 'http://mail.google.com/mail', 'https://www.facebook.com/messages/t/1'],
    page: ['https://docs.google.com/document/d/1/edit', 'https://docs.google.com/spreadsheets/d/1', 'https://www.exemplo.com/contato', 'https://rodoviaria.com.br/terminal-tiete', 'https://blog.exemplo.com/modelo-de-email', 'localhost:3000/x'],
    terminal: ['https://shell.cloud.google.com/?show=ide', 'https://painel.exemplo.com/terminal'],
    unknown: ['gmail', 'about:blank', 'chrome://newtab/', 'https://mail.google.com@golpe.com/mail', 'https://', 'file:///tmp/x.html'],
  };
  for (const [kind, urls] of Object.entries(kinds)) for (const url of urls) for (const title of ['', 'E-mail', 'Documento', 'WhatsApp', 'Terminal']) assert.equal(S.placeKind('Google Chrome', title, { url }), kind === 'page' && title === 'Terminal' && !url.includes('docs.google') ? 'unknown' : kind, `${url} "${title}"`);
});
await check('the kind of an app goes by its bundle id or program, then its name', () => {
  for (const [app, title, id, kind] of [
    ['Mail', 'WhatsApp', 'com.apple.mail', 'email'], ['Microsoft Outlook', '', 'com.microsoft.Outlook', 'email'], ['Outlook', '', 'olk', 'email'], ['Mail', '', '', 'email'], ['Thunderbird', 'x', '', 'email'],
    ['Mail', 'E-mail', 'com.tinyspeck.slackmacgap', 'message'], ['Mail', '', 'com.exemplo.outro', 'message'], ['Mensagens', 'E-mail', 'com.apple.MobileSMS', 'message'], ['Gmail', '', '', 'message'], ['Google Chat', 'E-mail', '', 'message'],
    ['Terminal', 'E-mail', '', 'terminal'], ['Shell', 'Documento', 'com.googlecode.iterm2', 'terminal'], ['Microsoft Word', 'Modelo de e-mail', '', 'editor'], ['Microsoft Excel', 'Lista de e-mail.xlsx', '', 'other'],
    ['Code', 'app.js — meu-terminal', '', 'editor'], ['Code', 'app.js — terminal', '', 'editor'], ['Code', 'zsh — projeto', '', 'terminal'], ['Franz', 'WhatsApp', '', 'message'], ['', '', '', 'unknown'],
  ]) assert.equal(S.placeKind(app, title, { id }), kind, `${app} / ${title} / ${id}`);
});

// ---------- end to end ----------
const file = path.join(TMP, 'hands.mjs');
// The window is whatever the scene says; `swap` takes over once the window was read, `failAct` when an act found no
// window; `focus` is the control with the focus, `extra` one more control, `front` another window in front of it. What an
// act types stays in the fields (typing goes to the message) until a click on Enviar, or on Escrever (a new message).
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2), file = process.env.SCENE + '.json';
fs.appendFileSync(process.env.SCENE + '.jsonl', JSON.stringify(a) + '\\n');
let s = JSON.parse(fs.readFileSync(file, 'utf8'));
if (s.failAct && a[0] === 'act') { const { failAct, ...next } = s; fs.writeFileSync(file, JSON.stringify({ ...next, ...failAct })); console.log(JSON.stringify({ ok: false, error: 'No matching window is open.' })); process.exit(0); }
const window = { id: s.id ?? 7, app: s.app, title: s.title ?? '', bounds: [0, 0, 800, 600] };
const vals = process.env.SCENE + '.vals'; let v = {}; try { v = JSON.parse(fs.readFileSync(vals, 'utf8')); } catch {}
if (a[0] === 'act') {
  for (const x of JSON.parse(a[1]).steps) {
    const f = x.do === 'set' ? x.id : /^para/i.test(x.field) ? 1 : /^assunto/i.test(x.field) ? 2 : 3;
    if (x.do === 'type') v[3] = (v[3] ?? '') + x.text; else if (['fill', 'set'].includes(x.do)) v[f] = x.text; else if (/^(?:Enviar|Escrever)$/.test(x.text)) v = {};
  }
  fs.writeFileSync(vals, JSON.stringify(v));
}
const list = [['text field', 'Para'], ['text field', 'Assunto'], ['text area', 'Corpo da mensagem'], ['button', 'Enviar'], ['text field', 'Nome'], ...(s.extra ? [s.extra] : [])]
  .map(([role, label], i) => ({ role, label, id: i + 1, bounds: [10, 10 + 30 * i, 180, 24], ...(v[i + 1] ? { value: [...v[i + 1]].slice(0, 80).join('') } : {}), ...((s.focus ?? (s.row !== undefined ? 3 : 0)) === i + 1 ? { focused: true } : {}) }));
// A chat: the message's box, which has the focus, its name at the top, and its row in the list of chats beside.
if (s.row !== undefined) { list[2].bounds = [220, 540, 500, 40]; list.push({ id: 9, role: 'button', label: s.row, bounds: [10, 200, 180, 24] }, { id: 10, role: 'button', label: s.row, bounds: [230, 12, 80, 20] }); }
let o = { ok: true, window };
if (a[0] === 'ui') o = { ok: true, window, controls: list, texts: [] };
if (a[0] === 'find-text') o = { ok: true, window, matches: list.filter((c) => c.value?.includes(a[2])).map((c) => ({ text: c.value, name: v[c.id], match: 'partial', role: c.role, bounds: c.bounds, window })).concat(list.filter((c) => c.id > 8 && c.label.includes(a[2])).map((c) => ({ text: c.label, match: 'partial', role: c.role, bounds: c.bounds, window }))) };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'locate' && a[1] === 'front' && s.front) o = { ok: true, window: { ...window, ...s.front } };
if (a[0] === 'front') o = { ok: true, app: s.app, title: s.title ?? '', ...(s.bundle ? { bundle: s.bundle } : {}), ...(s.exe ? { exe: s.exe } : {}), ...(s.url ? { url: s.url } : {}) };
if (s.swap && a[0] === 'ui' && a[2] !== 'controls') fs.writeFileSync(file, JSON.stringify(s.swap));
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((x) => x.do), window, controls: list, texts: [] };
const wholeRead = ${wholeRead};
console.log(JSON.stringify(wholeRead(a, o, { url: s.url })));
`);
const END = process.platform === 'darwin' ? 'cmd+right' : 'end'; // only takes the cursor to the end of a text that's there
const type = (text) => ({ do: 'type', text }), fill = (field, text) => ({ do: 'fill', field, text }), key = (k) => ({ do: 'key', key: k }), click = (text) => ({ do: 'click_text', text });
const BODY = 'Oi, Ana!\n\nSegue o resumo.\n\nAbraço', TWO = 'Oi, Ana!\nTudo bem?';
const MAIL = { app: 'Mail', title: 'Nova mensagem', bundle: 'com.apple.mail' }, OUTLOOK = { app: 'Microsoft Outlook', title: 'Sem título', exe: 'olk' };
const GMAIL = { app: 'Google Chrome', title: 'Escrever - Gmail', url: 'https://mail.google.com/mail/u/0/#inbox?compose=new' };
const DOCS = 'https://docs.google.com/document/d/1/edit';
// [what, the scene, target, the calls ('read' is a read_window, a scene is what the screen shows from there on, 'turn'
// starts another request), the cards ([kind, the whole text])]
const CASES = [
  // A. the text of an e-mail
  ['paragraphs in Mail', MAIL, 'Mail', [[type(BODY)]], []],
  ['paragraphs in the app in front', MAIL, '', [[type(BODY)]], []],
  ['paragraphs in Mail with no bundle id', { ...MAIL, bundle: undefined }, 'Mail', [[fill('Mensagem', BODY)]], []],
  ['paragraphs in Outlook on Windows', OUTLOOK, 'Outlook', [[fill('Corpo da mensagem', BODY)]], []],
  ['paragraphs in Gmail', GMAIL, 'Google Chrome', [[fill('Mensagem', BODY)]], []],
  ['paragraphs in Gmail, read first', GMAIL, 'browser', ['read', [{ do: 'set', id: 3, text: BODY }]], []],
  ['a whole message in Gmail', GMAIL, '', [[click('Escrever'), fill('Para', 'ana@exemplo.com'), fill('Assunto', 'Resumo'), key('tab'), type(BODY)]], []],
  ['paragraphs in Outlook on the web', { app: 'Microsoft Edge', title: 'Email - Outlook', url: 'https://outlook.live.com/mail/0/' }, 'Microsoft Edge', [[type(BODY)]], []],
  // sending it asks, with all of it
  ['Send in the same call', MAIL, 'Mail', [[fill('Corpo', BODY), click('Enviar')]], [['send', BODY]]],
  ['Send in the next call', GMAIL, 'Google Chrome', [[fill('Corpo', BODY)], [click('Enviar')]], [['send', BODY]]],
  ['Send after several calls', MAIL, 'Mail', [[type('Oi, Ana!\n')], [type('Segue o resumo.\n')], [type('Abraço')], [click('Send')]], [['send', 'Oi, Ana!\nSegue o resumo.\nAbraço']]], // as the window has it
  ['Send in a later request', GMAIL, '', [[fill('Assunto', 'Resumo')], [fill('Corpo', BODY)], 'turn', [click('Enviar')]], [['send', `Resumo\n${BODY}`]]],
  ['Command+Return after several requests', MAIL, 'Mail', [[type('Um\n')], 'turn', [type('Dois\n')], 'turn', [key('cmd+return')]], [['send', 'Um\nDois\n']]], // as the window has it
  ['Ctrl+Enter in Outlook on Windows', OUTLOOK, 'Outlook', [[type(BODY)], [key('ctrl+enter')]], [['send', BODY]]],
  ['a text written again shows only the last', MAIL, 'Mail', [[fill('Corpo', 'Um\nDois')], [fill('Corpo', BODY)], [click('Enviar')]], [['send', BODY]]],
  ['a new message in a later request', GMAIL, '', [[type('Um\nDois')], 'turn', [click('Escrever'), type(BODY)], [click('Enviar')]], [['send', BODY]]],
  ['after a Send, the next message starts clean', MAIL, 'Mail', [[fill('Corpo', 'Um\nDois'), click('Enviar')], [type(BODY)], [click('Enviar')]], [['send', 'Um\nDois'], ['send', BODY]]],
  // only the typed line break is free
  ['Return pressed on its own', MAIL, 'Mail', [[type('Oi'), key('return')]], [['send', 'Oi']]],
  ['Return, then Send, both with the whole text', MAIL, 'Mail', [[type(TWO), key('return')], [click('Enviar')]], [['send', TWO], ['send', TWO]]],
  ['the keypad Enter in the text', MAIL, 'Mail', [[type('oi\u0003')]], [['send', 'oi\u0003']]],
  ['a Tab before the line break', GMAIL, '', [[type('oi\ta\nb')]], [['send', 'oi\ta\nb']]],
  ['a Tab that may stop on Send', GMAIL, '', [[fill('Corpo', 'oi'), key('tab'), type(TWO)]], [['send', `oi\n${TWO}`]]],
  // a chat inside Gmail
  ['Google Chat in Gmail, by its address', { ...GMAIL, url: 'https://mail.google.com/mail/u/0/#chat/dm/x', row: 'Escrever' }, '', [[type(TWO)]], [['send', TWO]]],
  ['a chat box open over Gmail', { ...GMAIL, extra: ['text field', 'O histórico está ativado'] }, '', [[type(TWO)]], [['send', TWO]]],
  ['a chat box with the focus', { ...GMAIL, extra: ['text area', 'Message Ana'], focus: 6 }, '', [[type(TWO)]], [['send', TWO]]],
  ['the message itself, with a chat box open', { ...GMAIL, extra: ['text area', 'Message Ana'] }, '', [[fill('Corpo da mensagem', BODY)]], []],
  ['a click on somebody in Gmail first', GMAIL, '', [[click('Ana Souza'), type(TWO)]], [['send', TWO]]],
  ['the focus on a button', { ...GMAIL, focus: 4 }, '', [[type(TWO)]], [['send', TWO]]],
  // B. never by the title
  ['a chat called e-mail', { app: 'Slack', title: 'E-mail - Ana', row: 'E-mail - Ana', bundle: 'com.tinyspeck.slackmacgap' }, 'Slack', [[type(TWO)]], [['send', TWO]]],
  ['a chat page called e-mail', { app: 'Google Chrome', title: 'Escrever - Gmail', row: 'Escrever', url: 'https://web.whatsapp.com/' }, '', [[type(TWO)]], [['send', TWO]]],
  ['a chat page called document', { app: 'Google Chrome', title: 'Documento', row: 'Documento', url: 'https://app.slack.com/client/T1/C1' }, '', [[type(TWO)]], [['send', TWO]]],
  ['an address that only looks like Gmail', { ...GMAIL, url: 'https://mail.google.com.golpe.com/mail', row: 'Escrever' }, '', [[type(TWO)]], [['send', TWO]]],
  ['an address that cannot be read', { ...GMAIL, title: 'Contato', url: 'about:blank' }, '', [[type(TWO)]], [['other', TWO]]],
  ['Gmail by its title alone', { ...GMAIL, url: undefined, row: 'Escrever' }, '', [[type(TWO)]], [['send', TWO]]],
  ['another window of the browser in front', { ...GMAIL, front: { id: 9 }, row: 'Escrever' }, 'Google Chrome', [[type(TWO)]], [['send', TWO]]],
  ['a Google Doc called e-mail', { app: 'Google Chrome', title: 'Modelo de e-mail - Documentos Google', url: DOCS }, '', [[type(TWO)]], []],
  ['a Google Doc called WhatsApp', { app: 'Safari', title: 'WhatsApp', url: DOCS }, 'Safari', ['read', [type(TWO)]], []],
  ['a page about a bus terminal', { app: 'Safari', title: 'Terminal rodoviário de Curitiba' }, 'Safari', [[fill('Nome', TWO)]], []],
  ['a page about a bus terminal, with its address', { app: 'Safari', title: 'Terminal rodoviário', url: 'https://rodoviaria.com.br/terminal' }, 'Safari', [[fill('Nome', TWO)]], [['other', TWO]]],
  ['a sheet called e-mail', { app: 'Microsoft Excel', title: 'Lista de e-mail.xlsx' }, 'Microsoft Excel', [[type('10\n20')]], []],
  ['a project called meu-terminal', { app: 'Code', title: 'app.js — meu-terminal' }, 'Code', [[type('a\nb')]], []],
  ['the terminal inside the code editor', { app: 'Code', title: 'app.js — projeto', extra: ['text area', 'Terminal 1, zsh'], focus: 6 }, 'Code', [[type('ls\n')]], [['other', 'ls\n']]],
  ['the terminal opened by the plan', { app: 'Code', title: 'app.js — projeto' }, 'Code', [[key('ctrl+`'), type('ls\n')]], [['other', 'ls\n']]],
  // another app between reading and typing
  ['Mail read, a chat there when typing', MAIL, '', ['read', { app: 'WhatsApp', title: 'Ana', row: 'Ana' }, [type(TWO)]], [['send', TWO]]],
  ['Gmail read, another tab when typing', GMAIL, 'browser', ['read', { ...GMAIL, url: 'https://web.whatsapp.com/', row: 'Escrever' }, [type(TWO)]], [['send', TWO]]],
];
const MAIN = new Set(['paragraphs in Mail', 'paragraphs in Gmail', 'Send in a later request', 'Command+Return after several requests', 'Ctrl+Enter in Outlook on Windows', 'a chat box open over Gmail', 'a chat page called e-mail', 'an address that cannot be read', 'a Google Doc called e-mail', 'Mail read, a chat there when typing']);
assert.equal(CASES.filter(([what]) => MAIN.has(what)).length, MAIN.size);
const model = await scriptedModel();
try {
  // Every case in English with Skip Allow on and in Portuguese with it off; the main ones the other way round too.
  await Promise.all([['en', true, true], ['pt-BR', false, true], ['en', false], ['pt-BR', true]].map(async ([lang, skipAllow, every]) => {
    const base = path.join(TMP, `${lang}-${skipAllow}`), scene = `${base}.json`, log = `${base}.jsonl`;
    const acts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1])) : []);
    const s = await sidecar({ settings: { appLang: lang, allowActions: true, skipAllow }, prefix: 'jarvis-mail-e2e-', env: { JARVIS_HANDS: file, SCENE: base } });
    await ready(s, model.baseUrl);
    let k = 0;
    const turn = async (what, calls, answer, before = () => {}) => {
      const marker = `m${lang}${skipAllow}${++k}`, from = s.out.length, cards = [];
      calls.forEach(([tool, args], i) => model.queue(marker + '>'.repeat(i), tool, args));
      s.send({ type: 'voice', text: `please [[${marker}]]` });
      for (let seen = from; ;) {
        const m = await s.next((x) => isAsk(x) || isDone(x), `${what} asking or finishing`, seen, 30000);
        if (isDone(m)) break;
        seen = s.out.indexOf(m) + 1;
        if (cards.at(-1)?.id === m.msg.id) await settle(100); else { cards.push(m.msg); before(); }
        s.send({ type: 'answer', id: m.msg.id, text: answer, via: 'click', from: 'overlay', nonce: m.msg.review?.nonce });
      }
      return { cards, result: model.resultFor(marker + '>'.repeat(calls.length - 1)) ?? '' };
    };
    const run = async (what, sc, target, calls, answer) => {
      fs.writeFileSync(scene, JSON.stringify(sc));
      fs.rmSync(`${base}.vals`, { force: true });
      const out = { cards: [], result: '', from: acts().length }, to = target ? { target } : {};
      let queue = [];
      const go = async () => { if (!queue.length) return; const r = await turn(what, queue, answer); out.cards.push(...r.cards); out.result = r.result; queue = []; };
      for (const c of calls) {
        if (c === 'turn') await go();
        else if (!Array.isArray(c) && c !== 'read') fs.writeFileSync(scene, JSON.stringify({ ...sc, swap: c }));
        else queue.push(c === 'read' ? ['read_window', to] : ['act_in_app', { ...to, steps: c }]);
      }
      await go();
      return { ...out, ran: acts().slice(out.from) };
    };
    // What a case left written is sent, so the next one starts clean.
    const clean = (sc, target) => (/^(?:Mail|Microsoft Outlook|Microsoft Edge|Google Chrome)$/.test(sc.app) ? run('clean', { ...sc, ...(sc.app === 'Google Chrome' ? GMAIL : {}), front: undefined }, target, [[click('Enviar')]], 'yes') : null);
    const on = `${lang}, Skip Allow ${skipAllow ? 'on' : 'off'}`;
    for (const [what, sc, target, calls, want] of CASES.filter(([what]) => every || MAIN.has(what))) await check(`${on}: ${what}`, async () => {
      const n = calls.filter(Array.isArray).flat().length, steps = (r) => r.ran.flatMap((x) => x.steps).filter((x) => x.key !== END).length, yes = await run(what, sc, target, calls, 'yes');
      assert.deepEqual(yes.cards.map((c) => [c.review?.kind, c.review?.text]), want);
      assert.equal(steps(yes), n, yes.result); // each step once; a Send runs on its own, after the window was read again
      if (!want.length) return clean(sc, target);
      const no = await run(what, sc, target, calls.filter((c) => c !== 'turn'), null);
      assert.ok(steps(no) < n, 'a no stops it');
      assert.match(no.result, /said no/);
      await clean(sc, target);
    });
    await check(`${on}: the card names Send and its key`, async () => {
      const c = (await run('key', MAIL, 'Mail', [[type(BODY), key('cmd+return')]], null)).cards[0];
      assert.equal(c.review.action, lang === 'en' ? 'Press Cmd+Enter' : 'Apertar Cmd+Enter');
      for (const [k2, en, pt] of [['delete', 'Delete', 'Apagar'], ['backspace', 'Delete', 'Apagar'], ['cmd+backspace', 'Cmd+Delete', 'Cmd+Apagar']]) {
        const d = (await run('key', { app: 'Safari', title: 'Arquivos' }, 'Safari', [[key(k2)]], null)).cards[0];
        assert.equal(d.review.target, lang === 'en' ? en : pt, k2);
      }
    });
    await check(`${on}: an app that comes up while the card waits gets no text`, async () => {
      fs.writeFileSync(scene, JSON.stringify(MAIL));
      const from = acts().length;
      const r = await turn('swap', [['act_in_app', { steps: [type('Oi'), key('return'), type(TWO)] }]], 'yes', () => fs.writeFileSync(scene, JSON.stringify({ app: 'WhatsApp', title: 'Ana' })));
      assert.deepEqual(r.cards.map((c) => c.review.app.split(' — ')[0]), ['Mail', 'WhatsApp'], 'the window there now has a card of its own');
      assert.equal(acts().length, from, 'nothing typed');
      assert.match(r.result, /changed before the typing/);
    });
    await check(`${on}: the window closed and a chat took its place`, async () => {
      fs.writeFileSync(scene, JSON.stringify({ ...MAIL, failAct: { app: 'WhatsApp', title: 'Ana', bundle: undefined } }));
      const from = acts().length;
      const r = await turn('closed', [['act_in_app', { steps: [type(TWO)] }]], 'yes');
      assert.equal(acts().length, from + 1, 'only the first try, which found no window');
      assert.match(r.result, /changed before the typing/);
    });
    s.child.kill();
  }));
} finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('mail-place tests: passed');
process.exit(0);
