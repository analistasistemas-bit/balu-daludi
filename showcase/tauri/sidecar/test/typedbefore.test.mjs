// The card of a Send shows what an earlier request typed only as that window has it now (typedbefore.mjs): the same text
// or what the person made of it, whole; in any doubt the card says the text couldn't be read, and never shows the old
// one. End to end: the real sidecar, a scripted model and a stand-in for the hands helper with a window's fields.
// No network, no real screen. Run: JARVIS_LANG=en node test/typedbefore.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-typed-before-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const failures = [];
const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); console.log(`${what} FAILED: ${e.message}`); } };

const file = path.join(TMP, 'hands.mjs');
// The scene: { window, fields: [[role, label, value, focused]], buttons, slow (ms, for reads only), fail, stop (the
// control an act finds itself about to press, until the step has its yes) }. As the real
// helper: `ui` gives the first 80 characters of a value and nothing of a password's; find-text the whole, up to 2000.
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(process.env.SCENE + 'l', JSON.stringify({ a, at: Date.now() }) + '\\n');
const s = JSON.parse(fs.readFileSync(process.env.SCENE, 'utf8')), cut = (t, n) => [...t].slice(0, n).join('');
const window = { id: 7, title: 'Nova mensagem', bounds: [0, 0, 800, 600], ...s.window };
const at = (i) => ({ id: i + 1, bounds: [10, 10 + 30 * i, 180, 24] });
const fields = s.fields.map(([role, label, value, focused], i) => ({ ...at(i), role, label, ...(value && !/password/.test(role) ? { value: cut(value, 80) } : {}), ...(focused ? { focused: true } : {}) }));
const controls = [...fields, ...(s.buttons ?? ['Enviar', 'Programar envio', 'Mais opções de envio', 'Excluir', 'Sair', 'Outra conversa']).map((label, i) => ({ ...at(i + fields.length), role: 'button', label }))];
let o = { ok: true, window };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: window.app, title: window.title, ...(s.url ? { url: s.url } : {}) };
if (a[0] === 'act') o = { ok: true, done: JSON.parse(a[1]).steps.map((x) => x.do), window, controls, texts: [] };
if (a[0] === 'act' && s.stop && !JSON.parse(a[1]).steps[0].confirmed) o = { ok: false, error: 'Step 1 needs a yes.', done: [], stopped: { step: 0, window: window.id, ...s.stop } };
if (a[0] === 'ui' || a[0] === 'find-text') {
  if (s.slow && a.at(-1) !== a[1] || s.slow && a[0] === 'find-text') await new Promise((r) => setTimeout(r, s.slow));
  if (s.fail === a[0]) { console.log(JSON.stringify({ ok: false, error: 'No.' })); process.exit(1); }
  o = a[0] === 'ui' ? { ok: true, window, controls, texts: [] }
    : { ok: true, window, matches: s.fields.flatMap(([role, label, value], i) => (value && !/password/.test(role) && value.toLowerCase().includes(a[2].trim().toLowerCase())
      ? [{ text: cut(value, 80), ...([...value].length >= 80 ? { name: cut(value, 2000) } : {}), ...([...value].length > 2000 ? { cut: true } : {}), match: 'partial', role, ...at(i), window }] : [])) };
}
console.log(JSON.stringify(o));
`);

const type = (text) => ({ do: 'type', text }), fill = (field, text) => ({ do: 'fill', field, text }), key = (k) => ({ do: 'key', key: k }), click = (text) => ({ do: 'click_text', text });
const TEXT = 'Oi, Ana! Segue o resumo da reunião.', EDITED = 'Oi, Ana! Segue o resumo de ontem.';
const LONG = Array.from({ length: 12 }, (_, i) => `Parágrafo ${i + 1}: o texto deste parágrafo tem algumas palavras, acentuação e um número, ${1000 + i}.`).join('\n\n');
const WA = (value, more = {}) => ({ window: { app: 'WhatsApp', title: 'Ana', ...more.window }, fields: [['text field', 'Pesquisar', ''], ['text area', 'Digite uma mensagem', value, true], ...(more.fields ?? [])], ...more.scene });
const MAIL = (value, more = {}) => ({ window: { app: 'Microsoft Outlook', ...more.window }, fields: more.fields ?? [['text field', 'Para', 'ana@exemplo.com'], ['text field', 'Assunto', more.subject ?? 'Resumo'], ['text area', 'Corpo da mensagem', value, true]], ...more.scene });
const DOC = (value, more = {}) => ({ window: { app: 'Google Chrome', title: 'Contato' }, url: 'https://www.exemplo.com/contato', fields: [['text field', 'Nome', 'Ana', !!more.name], ['text area', 'Mensagem', value, !more.name]], ...more.scene });
const mail = [fill('Assunto', 'Resumo'), fill('Corpo da mensagem', TEXT)];
const NONE = null; // the phrase, and no text
// [what, target, the window as it's typed, the steps typed, the window at the next request, its steps, the card's text]
const CASES = [
  // the same text, in every kind of send
  ['Enviar in a chat', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [click('Enviar')], TEXT],
  ['Return in a chat', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [key('return')], TEXT],
  ['Programar envio in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [click('Programar envio')], `Resumo\n${TEXT}`],
  ['the options, then Programar envio', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [click('Mais opções de envio'), click('Programar envio')], `Resumo\n${TEXT}`],
  ['Enviar in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [click('Enviar')], `Resumo\n${TEXT}`],
  ['Ctrl+Enter in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [key('ctrl+enter')], `Resumo\n${TEXT}`],
  ['Enviar on a page', 'Google Chrome', DOC(TEXT), [fill('Mensagem', TEXT)], DOC(TEXT), [click('Enviar')], TEXT],
  ['long text, whole', 'Outlook', MAIL(LONG), [fill('Corpo da mensagem', LONG)], MAIL(LONG), [click('Programar envio')], LONG],
  ['long text in a chat, whole', 'WhatsApp', WA(LONG), [{ do: 'fill', field: 'Digite uma mensagem', text: LONG }], WA(LONG), [click('Enviar')], LONG],
  // the helper stops at a button it finds to be a Send
  ['a button the helper stops at', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { scene: { stop: { label: 'Enviar' } } }), [click('Pronto')], TEXT],
  ['a button the helper stops at, edited', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(EDITED, { scene: { stop: { label: 'Enviar' } } }), [click('Pronto')], EDITED],
  ['a button the helper stops at, the text gone', 'WhatsApp', WA(TEXT), [type(TEXT)], WA('', { scene: { stop: { label: 'Enviar' } } }), [click('Pronto')], NONE],
  // typed bit by bit, and more typed in this request
  ['typed in two steps', 'WhatsApp', WA('Oi, Ana! Tudo bem?'), [type('Oi, Ana! '), type('Tudo bem?')], WA('Oi, Ana! Tudo bem?'), [click('Enviar')], 'Oi, Ana! Tudo bem?'],
  ['the subject written again now', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT), [fill('Assunto', 'Outro'), click('Enviar')], `${TEXT}\nOutro`],
  // the person changed it: what's there now
  ['edited in a chat', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(EDITED), [click('Enviar')], EDITED],
  ['edited in an e-mail', 'Outlook', MAIL(TEXT), mail, MAIL(EDITED, { subject: 'Resumo novo' }), [click('Programar envio')], `Resumo novo\n${EDITED}`],
  ['a long text with its end edited', 'Outlook', MAIL(LONG), [fill('Corpo da mensagem', LONG)], MAIL(`${LONG}\n\nMais uma linha.`), [click('Enviar')], `${LONG}\n\nMais uma linha.`],
  ['who it goes to, now a chip', 'Outlook', MAIL(TEXT), [fill('Para', 'ana@exemplo.com'), ...mail], MAIL(TEXT, { fields: [['text field', 'Para', ''], ['text field', 'Assunto', 'Resumo'], ['text area', 'Corpo da mensagem', TEXT]] }), [click('Enviar')], `Resumo\n${TEXT}`],
  // in doubt
  ['another window of the app', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { window: { id: 9, title: 'Bia' } }), [click('Enviar')], NONE],
  ['another window of the e-mail app', 'Outlook', MAIL(TEXT), mail, MAIL(TEXT, { window: { id: 9 } }), [click('Programar envio')], NONE],
  ['the text gone', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(''), [click('Enviar')], NONE],
  ['the field gone', 'Outlook', MAIL(TEXT), mail, MAIL('', { fields: [['text field', 'Pesquisar', '']] }), [click('Programar envio')], NONE],
  ['two fields alike', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { fields: [['text area', 'Digite uma mensagem', EDITED]] }), [click('Enviar')], NONE],
  ['the cursor in another box with text', 'Google Chrome', DOC(TEXT), [fill('Mensagem', TEXT)], DOC(TEXT, { name: true }), [click('Enviar')], NONE],
  ['another chat opened first', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT), [click('Outra conversa'), click('Enviar')], NONE],
  ['too long to be read whole', 'Outlook', MAIL('a b '.repeat(700)), [fill('Corpo da mensagem', 'a b '.repeat(700))], MAIL('a b '.repeat(700)), [click('Enviar')], NONE],
  ['the window not read', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { scene: { fail: 'ui' } }), [click('Enviar')], NONE],
  ['the rest of the text not read', 'Outlook', MAIL(LONG), [fill('Corpo da mensagem', LONG)], MAIL(LONG, { scene: { fail: 'find-text' } }), [click('Enviar')], NONE],
  ['a slow window', 'WhatsApp', WA(TEXT), [type(TEXT)], WA(TEXT, { scene: { slow: 6000 } }), [click('Enviar')], NONE],
];
const PHRASE = { en: "I couldn't read the text. Check it in the window before approving.", 'pt-BR': 'Não consegui ler o texto. Confira na janela antes de aprovar.' };
const MAIN = /^(?:Enviar in a chat|Programar envio in|edited in an|another window of the app|a slow)/;

const model = await scriptedModel();
try {
  await Promise.all([['en', true], ['pt-BR', false]].map(async ([lang, skipAllow]) => {
    const scene = path.join(TMP, `${lang}.json`);
    fs.writeFileSync(scene, JSON.stringify(WA('')));
    const s = await sidecar({ settings: { appLang: lang, allowActions: true, skipAllow }, prefix: 'jarvis-typed-e2e-', env: { JARVIS_HANDS: file, SCENE: scene } });
    await ready(s, model.baseUrl);
    const calls = () => fs.readFileSync(`${scene}l`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    let k = 0;
    // One request: a window, one act_in_app; gives its cards (answered) and how long the first took after the last read began.
    const request = async (sc, target, steps, answer) => {
      fs.writeFileSync(scene, JSON.stringify(sc));
      const marker = `t${lang}${++k}`, from = s.out.length, began = calls_(), cards = [];
      model.queue(marker, 'act_in_app', { target, steps });
      s.send({ type: 'voice', text: `please [[${marker}]]` });
      for (let seen = from; ;) {
        const m = await s.next((x) => isAsk(x) || isDone(x), `${marker} asking or finishing`, seen, 30000);
        if (isDone(m)) break;
        const at = Date.now();
        seen = s.out.indexOf(m) + 1;
        if (cards.at(-1)?.id === m.msg.id) await settle(100); else cards.push({ ...m.msg, ms: at - (calls().slice(began).find((c) => c.a[0] === 'ui' && c.a[2] === 'controls')?.at ?? at) });
        s.send({ type: 'answer', id: m.msg.id, text: answer, via: 'click', from: 'overlay', nonce: m.msg.review?.nonce });
      }
      return { cards, result: model.resultFor(marker) ?? '' };
    };
    const calls_ = () => (fs.existsSync(`${scene}l`) ? calls().length : 0);
    for (const [what, target, first, typed, then, steps, want, own] of CASES.filter(([w]) => lang === 'en' || MAIN.test(w))) await check(`${lang}: ${what}`, async () => {
      await request(first, target, typed, 'yes');
      const { cards, result } = await request(then, target, steps, 'yes');
      assert.equal(cards.length, 1, result);
      const r = cards[0].review;
      if (want === NONE) {
        assert.equal(r.text, own);
        assert.ok(r.risk?.startsWith(PHRASE[lang]), `the card says so: ${r.risk}`);
        assert.ok(!JSON.stringify(cards[0]).includes(TEXT.slice(0, 20)), 'never the old text');
      } else {
        assert.equal(r.text, want);
        assert.ok(!r.risk?.includes(PHRASE[lang]));
      }
      if (/slow/.test(what)) assert.ok(cards[0].ms < 1600, `the card took ${cards[0].ms} ms`);
      // Sent, or the fields empty: the next case starts with nothing typed.
      await request({ ...first, fields: first.fields.map(([role, label]) => [role, label, '']) }, target, [click('Enviar')], 'yes');
    });
    if (lang === 'en') {
      await check('the text read stays on the card', async () => {
        await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
        const { result } = await request(WA('Texto que só a pessoa escreveu'), 'WhatsApp', [click('Enviar')], 'no');
        assert.ok(!result.includes('Texto que só'), 'the model gets nothing of it');
        const files = fs.readdirSync(s.home, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).filter((f) => fs.statSync(f).size < 5e6);
        for (const f of files) assert.ok(!fs.readFileSync(f, 'utf8').includes('Texto que só'), f);
        assert.ok(files.length);
      });
      await check('Excluir and Sair have neither the text nor the phrase', async () => {
        for (const b of ['Excluir', 'Sair']) {
          await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
          const { cards } = await request(WA(TEXT), 'WhatsApp', [click(b)], 'yes');
          assert.equal(cards[0].review.text, undefined);
          assert.ok(!cards[0].review.risk?.includes(PHRASE.en));
        }
      });
      await check('another app says nothing of it', async () => {
        await request(WA(TEXT), 'WhatsApp', [type(TEXT)], 'yes');
        const { cards } = await request({ ...WA(''), window: { app: 'Telegram', title: 'Ana' } }, 'Telegram', [click('Enviar')], 'yes');
        assert.equal(cards[0].review.text, undefined);
        assert.ok(!cards[0].review.risk?.includes(PHRASE.en));
      });
      await check('a password is neither kept, read nor shown', async () => {
        const login = { window: { app: 'Google Chrome', title: 'Entrar' }, url: 'https://www.exemplo.com/entrar', fields: [['text field', 'Usuário', 'ana', false], ['password field', 'Senha', 'segredo-123456', true]] };
        await request(login, 'Google Chrome', [fill('Senha', 'segredo-123456')], 'yes');
        const from = calls().length, { cards } = await request(login, 'Google Chrome', [click('Enviar')], 'yes');
        assert.ok(!JSON.stringify(cards).includes('segredo'));
        assert.ok(!JSON.stringify(calls().slice(from)).includes('segredo'), 'nor looked for');
      });
    }
    s.child.kill();
  }));
} finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('typedbefore tests: passed');
process.exit(0);
