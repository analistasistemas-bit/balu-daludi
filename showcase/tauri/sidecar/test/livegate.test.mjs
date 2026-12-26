// The voice's gate in a Live call (livegate.mjs): a question about the screen, or about where something is in Balu, is
// never answered by guessing; everything else goes through untouched, in the same stack. The brain, the call and the
// detectors are the real ones; a fake transport plays Gemini's side, on a fake clock. Run: node test/livegate.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { z } from 'zod';
import { createAppAsk } from '../appask.mjs';
import { I18N } from '../i18n.mjs';
import { createLiveBrain } from '../livebrain.mjs';
import { createLiveCall } from '../livecall.mjs';
import { CANT_SEE, createGate, GATE_LOOK_MS, GATE_MAX_MS, LIVE_GATE } from '../livegate.mjs';
import { asksScreen } from '../screenask.mjs';
import { liveApp, until } from './liveapp.mjs';

const failed = [];
const check = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 9).join('\n     ')}`); } };
const settle = () => new Promise((r) => setImmediate(r));
const list = (s) => s.split(/[|\n]/).map((x) => x.trim()).filter(Boolean);
I18N.set('pt-BR');

// ---------- a clock ----------
const fakeClock = () => {
  const c = { t: 1000, due: new Map(), n: 0,
    timers: { set: (f, ms) => { c.due.set(++c.n, { at: c.t + ms, f }); return c.n; }, clear: (id) => c.due.delete(id) },
    /** Time goes by, each timer at its moment and what it leads to finished before the next. */
    async go(ms) {
      const end = c.t + ms;
      for (;;) {
        await settle();
        const [id, x] = [...c.due].filter(([, d]) => d.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0] ?? [];
        if (!x) break;
        c.due.delete(id); c.t = Math.max(c.t, x.at); x.f();
      }
      c.t = end; await settle();
    } };
  return c;
};

// ---------- a call ----------
const PIC = { text: "Attached: a picture of Ana's Tailscale window, taken by the app just now, on screen 1 of 1. Answer from it.", image: { type: 'image', mediaType: 'image/jpeg', data: 'UElD' }, app: 'Tailscale', layer: 0 };
/** photo: ms until the picture, 'stuck', or null for no picture. gate: more for the gate, or false for none. */
async function open({ photo = 300, gate = {}, tools = [] } = {}) {
  const clock = fakeClock(), uis = [], logs = [], said = [], ended = [], looks = [], placed = [], app = createAppAsk({ now: () => clock.t });
  let s = null;
  const rules = {
    screenAsk: asksScreen, appAsk: (w) => app.check(w), placed: (h) => placed.push(h), timers: clock.timers,
    look: (words, signal) => { const l = { words, signal, at: clock.t }; looks.push(l); return photo === 'stuck' ? new Promise(() => {}) : photo === null ? Promise.resolve(null) : new Promise((r) => clock.timers.set(() => r(PIC), photo)); },
    ...gate,
  };
  const call = createLiveCall({
    makeBrain: async (emit) => createLiveBrain({ emit, key: 'k', tools, system: () => 'x', connect: async (p) => { s = { sent: [], server: (m) => p.callbacks.onmessage(m) }; return { sendRealtimeInput: (m) => s.sent.push(m), sendToolResponse: (m) => s.sent.push({ tool: m }), close() {} }; } }),
    ui: (m) => uis.push(m), send: () => {}, ask: async () => null, toClassic: () => {}, now: () => clock.t, idleMs: 0,
    log: (k, d) => logs.push([k, d]), onSaid: (who, t) => said.push([who, t]), onEnd: (m) => ended.push(m), ...(gate ? { gate: rules } : {}),
  });
  await call.toggle();
  const c = {
    clock, call, uis, logs, said, ended, looks, placed, go: clock.go, server: (m) => s.server(m),
    hear: (text, cut = 3) => { const w = text.split(/(?<= )/); for (let i = 0; i < w.length; i += cut) s.server({ serverContent: { inputTranscription: { text: w.slice(i, i + cut).join('') } } }); },
    voice: (tag) => s.server({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm(tag) } }] } } }),
    words: (text) => s.server({ serverContent: { outputTranscription: { text } } }), done: () => s.server({ serverContent: { turnComplete: true } }),
    /** A whole answer: voice and words. */
    answer: (tag, text) => { c.voice(tag); c.words(text); c.done(); },
    cutIn: () => s.server({ serverContent: { interrupted: true } }), tool: (id, name, args = {}) => s.server({ toolCall: { functionCalls: [{ id, name, args }] } }),
    played: () => uis.filter((m) => m.kind === 'speech' && m.pcm).map((m) => Buffer.from(m.pcm, 'base64').toString().trim()),
    shown: () => uis.filter((m) => m.kind === 'agent' && m.e.type === 'text').map((m) => m.e.text).join(''),
    notes: () => s.sent.filter((m) => m.text).map((m) => m.text), pictures: () => s.sent.filter((m) => m.video).map((m) => m.video.data),
    gates: () => logs.filter(([k]) => k === 'live_gate').map(([, d]) => d), order: () => s.sent.map((m) => (m.video ? 'picture' : m.text ? 'note' : 'other')),
    /** Nothing of a dropped answer anywhere: not heard, not shown, not kept. */
    never: (tag, text) => { assert.ok(!c.played().includes(tag), `heard: ${tag}`); assert.ok(!c.shown().includes(text), `shown: ${text}`); assert.ok(!said.some(([w, t]) => w === 'jarvis' && t.includes(text)), `kept: ${text}`); },
  };
  return c;
}
const pcm = (tag) => Buffer.from(tag.padEnd(48, ' ')).toString('base64');
const LIE = 'Você está usando o Google Chrome.', TRUE = 'É o Tailscale, na lista de máquinas.';
const how = (c) => c.gates().map((g) => g.how);

// ---------- a question about the screen ----------
// As they were heard on 1.3.0: 14:57 (the screen, three times), 15:05 and 15:06 (Balu itself), each answered with a guess.
const SCREEN = ['Consegue ver a tela que eu tô usando?', 'Tá, qual é a tela que eu tô usando?', 'E agora, você consegue ver o que é que eu tô usando?'];
const APP = ['onde que fica a opção palavra de ativação?', 'Estou na página de escuta, aí eu vou aonde aqui para ver a palavra de ativação?'];
const PLACE = 'Escuta > Mãos livres > Palavra de ativação';
for (const q of SCREEN) await check(`the guess is never heard: ${q}`, async () => {
  const c = await open({ photo: 300 });
  c.hear(q); await c.go(100); c.answer('guess', LIE); await c.go(1000);
  c.never('guess', 'Chrome');
  assert.deepEqual([c.looks.length, c.pictures().length, c.notes().length], [1, 1, 1]);
  assert.deepEqual(c.order(), ['picture', 'note']);
  assert.ok(c.notes()[0].includes(`"${q}"`) && c.notes()[0].includes('Tailscale') && /Answer now, only from this, in their language/.test(c.notes()[0]));
  c.answer('truth', TRUE);
  assert.deepEqual(c.played(), ['truth']); assert.equal(c.shown(), TRUE); assert.deepEqual(c.said, [['user', q], ['jarvis', TRUE]]);
  assert.deepEqual(c.gates(), [{ kind: 'screen', how: 'redone', ms: 1000, app: 'Tailscale', layer: 0 }]);
  c.call.hangUp(); assert.ok(!JSON.stringify(c.ended).includes('Chrome'), 'nor kept for the memory pass'); assert.ok(!c.clock.due.size, 'no timer left');
});
for (const q of APP) await check(`the made-up place is never heard: ${q}`, async () => {
  const c = await open();
  c.hear(q); await c.go(100); c.answer('guess', 'Vá na página Geral e role para baixo.'); await c.go(10);
  c.never('guess', 'Geral');
  assert.equal(c.looks.length, 0, 'no picture for it'); assert.equal(c.notes().length, 1);
  assert.ok(c.notes()[0].includes(`Exact place in Balu: ${PLACE}`) && c.notes()[0].includes(q));
  assert.equal(c.placed.length, 1);
  c.answer('truth', PLACE); assert.deepEqual(c.played(), ['truth']);
  assert.deepEqual(c.gates(), [{ kind: 'app', how: 'redone', ms: 10, app: null, layer: null }]);
});
await check('the picture gets there first: her answer goes straight through', async () => {
  const c = await open({ photo: 300 });
  c.hear(SCREEN[1]); await c.go(400); assert.equal(c.pictures().length, 1);
  c.voice('truth'); assert.deepEqual(c.played(), ['truth'], 'in the same stack'); c.words(TRUE); c.done();
  assert.equal(c.notes().length, 0); assert.deepEqual(c.gates(), [{ kind: 'screen', how: 'passed', ms: 0, app: 'Tailscale', layer: 0 }]);
  await c.go(20_000); assert.equal(c.shown(), TRUE, 'and nothing more comes'); assert.ok(!c.clock.due.size);
});
await check('one picture a request, however long they talk; what is held shows as thinking, not listening', async () => {
  const c = await open({ photo: 300 });
  c.hear(`${SCREEN[0]} Porque eu mudei de janela agora há pouco, e queria saber se dá certo.`, 1); await c.go(50);
  const at = c.uis.length; c.answer('guess', LIE); await c.go(500);
  assert.equal(c.looks.length, 1);
  assert.deepEqual(c.uis.slice(at).filter((m) => m.kind === 'live' && m.state).map((m) => m.state), ['thinking']);
});
await check('a question about both: one gate, the picture and the path in one note', async () => {
  const c = await open({ photo: 300 });
  c.hear('Que página é essa? Onde fica a opção palavra de ativação no Balu?'); await c.go(50); c.answer('guess', LIE); await c.go(1000);
  c.never('guess', 'Chrome'); assert.equal(c.notes().length, 1); assert.ok(c.notes()[0].includes('Tailscale') && c.notes()[0].includes(PLACE));
  c.answer('truth', TRUE); assert.equal(c.gates()[0].kind, 'both'); assert.deepEqual(how(c), ['redone']);
});
await check('asked again only once: what comes after that goes through, whatever it says', async () => {
  const c = await open({ photo: 100 });
  c.hear(SCREEN[0]); c.answer('guess', LIE); await c.go(200); c.answer('second', LIE); await c.go(200); c.answer('third', LIE); await c.go(9000);
  assert.deepEqual(c.played(), ['second', 'third']); assert.equal(c.notes().length, 1); assert.deepEqual(how(c), ['redone']);
});

// ---------- she looked by herself ----------
const tool = (name, run = async () => 'ok') => ({ name, description: name, parameters: z.object({}).passthrough(), execute: run });
await check('she looks by herself: what she says after it goes through, what she said before it never does', async () => {
  const c = await open({ photo: 'stuck', tools: [tool('take_screenshot')] });
  c.hear(SCREEN[0]); c.voice('before'); c.words('No Chrome, deixa eu ver.');
  c.tool('t1', 'take_screenshot'); await c.go(700);
  c.voice('after'); c.words(` ${TRUE}`); c.done(); await c.go(9000);
  c.never('before', 'Chrome'); assert.deepEqual(c.played(), ['after']); assert.equal(c.shown(), TRUE);
  assert.equal(c.notes().length, 0); assert.deepEqual(how(c), ['looked']); assert.ok(c.looks[0].signal.aborted, 'our own look is let go');
});
await check('find_in_app by herself: nothing asked again', async () => {
  const c = await open({ tools: [tool('find_in_app')] });
  c.hear(APP[0]); c.tool('t1', 'find_in_app'); await c.go(50); c.answer('truth', PLACE); await c.go(9000);
  assert.deepEqual(c.played(), ['truth']); assert.equal(c.notes().length, 0); assert.deepEqual(how(c), ['looked']);
});
await check('her look fails: the guess is still held and asked again', async () => {
  const c = await open({ photo: 100, tools: [tool('take_screenshot', async () => { throw new Error('no'); })] });
  c.hear(SCREEN[0]); c.tool('t1', 'take_screenshot'); await c.go(50); c.answer('guess', LIE); await c.go(1000);
  c.never('guess', 'Chrome'); assert.equal(c.notes().length, 1); c.answer('truth', TRUE);
  assert.deepEqual(c.played(), ['truth']); assert.deepEqual(how(c), ['redone']);
});
await check('another tool answers nothing about the screen; a slow one is not cut short by the gate', async () => {
  let end; const c = await open({ photo: 100, tools: [tool('web_search', () => new Promise((r) => { end = r; }))] });
  c.hear(SCREEN[0]); c.tool('t1', 'web_search'); await c.go(9000); assert.equal(c.shown(), '');
  end('ok'); await c.go(10); c.answer('truth', TRUE); assert.deepEqual(c.played(), ['truth']); assert.deepEqual(how(c), ['passed']);
});
await check('looking takes longer than the gate waits: no line that says she could not see', async () => {
  let end; const c = await open({ photo: 'stuck', tools: [tool('read_window', () => new Promise((r) => { end = r; }))] });
  c.hear(SCREEN[0]); c.voice('before'); c.tool('t1', 'read_window'); await c.go(6000);
  assert.deepEqual(how(c), ['timeout']); assert.equal(c.shown(), '');
  end('ok'); await c.go(10); c.voice('after'); c.words(TRUE); c.done(); assert.deepEqual(c.played(), ['after']); assert.equal(c.shown(), TRUE);
});

// ---------- she's already talking ----------
await check('their words come late, with her already talking: the same', async () => {
  const c = await open({ photo: 200 });
  c.voice('one'); c.hear(SCREEN[1]); c.voice('two'); c.words(LIE); c.done(); await c.go(500);
  assert.deepEqual(c.played(), ['one']); c.never('two', 'Chrome'); assert.equal(c.notes().length, 1); c.answer('truth', TRUE); assert.deepEqual(c.played(), ['one', 'truth']);
});
await check('she looked in this request, or used what a tool told her: nothing is taken back', async () => {
  for (const name of ['take_screenshot', 'open']) {
    const c = await open({ tools: [tool(name)] });
    c.hear('Abre o meu e-mail pra mim'); c.tool('t1', name); await c.go(50); c.answer('truth', 'Pronto, você está no Gmail agora.'); await c.go(9000);
    assert.deepEqual(c.played(), ['truth']); assert.deepEqual([c.looks.length, c.notes().length], [0, 0]);
  }
});
await check('the area they circled is what they mean: no picture, nothing held', async () => {
  const c = await open(); await c.call.look('Y3JvcA==', 'image/png');
  c.hear('Que página é essa?'); c.answer('truth', 'Essa é a página do Google.'); await c.go(9000);
  assert.deepEqual(c.played(), ['truth']); assert.deepEqual([c.looks.length, c.notes().length], [0, 0]);
  c.hear(SCREEN[0]); c.answer('guess', LIE); await c.go(500); c.never('guess', 'Chrome'); // the next request is on its own
});

// ---------- no picture, no time ----------
for (const [name, photo, wait] of [['no permission, or listening paused', null, 10], ['the picture is stuck', 'stuck', GATE_LOOK_MS]]) await check(`${name}: she is told to say she couldn't see it, and only that`, async () => {
  const c = await open({ photo });
  c.hear(SCREEN[0]); c.answer('guess', LIE); await c.go(wait - 1); await c.go(1);
  c.never('guess', 'Chrome'); assert.equal(c.pictures().length, 0); assert.equal(c.notes().length, 1); assert.match(c.notes()[0], /could not be seen: say only that you couldn't see it/);
  c.answer('honest', 'Não consegui ver a sua tela.'); assert.deepEqual(c.played(), ['honest']); assert.ok(c.gates()[0].ms <= GATE_LOOK_MS);
});
await check('the time is up: the honest line is shown and kept, the guess never, and the call goes on', async () => {
  for (const [q, line, kind] of [[SCREEN[0], 'Hum. Tentar de novo?', 'screen'], [APP[0], PLACE, 'app']]) {
    const c = await open({ photo: 100 });
    c.hear(q); await c.go(20); c.voice('guess'); c.words(LIE); await c.go(GATE_MAX_MS - 1); assert.equal(c.shown(), '');
    await c.go(1); assert.equal(c.shown(), line); assert.deepEqual(c.said, [['user', q], ['jarvis', line]]);
    c.voice('more of the guess'); c.words(' No Chrome mesmo.'); c.done(); c.never('more of the guess', 'Chrome'); // still that same answer
    c.answer('next', 'Oi!'); assert.deepEqual(c.played(), ['next']); assert.deepEqual(c.gates().map((g) => [g.kind, g.how, g.ms]), [[kind, 'timeout', GATE_MAX_MS]]);
    assert.ok(!c.clock.due.size); assert.deepEqual(c.said.filter(([w]) => w === 'user').length, 1, 'their words are kept once');
  }
  I18N.set('en'); const c = await open({ photo: null }); c.hear("What's on my screen?"); c.answer('guess', 'You are in Chrome.'); await c.go(GATE_MAX_MS); assert.equal(c.shown(), CANT_SEE); I18N.set('pt-BR');
});
await check('they cut in, ask something else or hang up: the gate starts over and the picture is ignored', async () => {
  { const c = await open({ photo: 300 }); c.hear(SCREEN[0]); c.voice('guess'); c.cutIn(); assert.ok(!c.clock.due.size || c.looks[0].signal.aborted);
    c.hear(' Deixa, que horas são?'); c.voice('time'); assert.deepEqual(c.played(), ['time'], 'in the same stack'); c.words('São três.'); c.done(); await c.go(9000);
    assert.deepEqual([c.pictures().length, c.notes().length], [0, 0]); assert.deepEqual(how(c), ['dropped']); assert.equal(c.shown(), 'São três.'); }
  { const c = await open({ photo: 300 }); c.hear(SCREEN[0]); c.answer('guess', LIE); c.hear('Que horas são?'); c.voice('time'); assert.deepEqual(c.played(), ['time']); await c.go(9000); assert.deepEqual([c.pictures().length, c.notes().length], [0, 0]); assert.deepEqual(how(c), ['dropped']); }
  { const c = await open({ photo: 300 }); c.hear(SCREEN[0]); c.voice('guess'); c.call.hangUp('esc'); assert.ok(c.looks[0].signal.aborted); const n = c.uis.length; await c.go(9000); assert.equal(c.uis.length, n); assert.deepEqual([c.pictures().length, c.notes().length], [0, 0]); assert.deepEqual(how(c), ['dropped']); }
  // The answer to the last question heard, then cut in on: that question isn't asked again.
  { const c = await open({ photo: 100 }); c.hear(SCREEN[0]); await c.go(200); c.voice('truth'); c.cutIn(); c.hear(' Que horas são?'); c.voice('time'); assert.deepEqual(c.played(), ['truth', 'time']); assert.equal(c.looks.length, 1); }
  // A pause in the middle of the question: the two halves are one.
  { const c = await open({ photo: 100 }); c.hear('Qual é a tela '); c.voice('eh'); c.cutIn(); c.hear('que eu tô usando?'); c.voice('guess'); assert.deepEqual(c.played(), ['eh']); }
});
await check('the log has no words, title, address or path in it', async () => {
  const c = await open({ photo: 100 }); for (const q of [...SCREEN, ...APP]) { c.hear(q); c.answer('guess', LIE); await c.go(300); c.answer('truth', TRUE); await c.go(300); }
  assert.equal(c.gates().length, 5);
  for (const g of c.gates()) { assert.deepEqual(Object.keys(g), ['kind', 'how', 'ms', 'app', 'layer']); assert.ok(!/tela|Escuta|ativa|máquina/i.test(JSON.stringify(g))); }
});
await check("the payment lock never hears of the gate's look: it isn't a look of hers", async () => {
  const c = await open({ photo: 100, tools: [tool('take_screenshot')] }); c.hear(SCREEN[0]); c.answer('guess', LIE); await c.go(300); c.answer('truth', TRUE); c.call.hangUp();
  assert.equal(c.pictures().length, 1); assert.ok(!c.logs.some(([k]) => k === 'tool')); assert.ok(!c.uis.some((m) => m.e?.type === 'tool')); assert.ok(!c.ended.flat().some((m) => JSON.stringify(m).includes('tool_call')));
  assert.ok(!/moneymarks|readlines|sawApp|sawFront|lastShot|lastRead/.test(fs.readFileSync(new URL('../livegate.mjs', import.meta.url), 'utf8')));
  // The look itself (tools.mjs glance) tells the marks nothing: focus-window.test.mjs.
  const glance = fs.readFileSync(new URL('../tools.mjs', import.meta.url), 'utf8').match(/async function glance\([\s\S]*?\n {2}\}/)[0]; assert.ok(!/marks|sawApp|sawFront|lastShot|lastRead/.test(glance));
});

// ---------- any other talk ----------
const PT = list(`bom dia, tudo bem com você? | que tela bonita aquele cinema | onde fica Recife? | abre o navegador | que horas são agora? | me conta uma piada curta
  quanto é doze vezes sete? | comprei uma tela nova pro escritório | quebrei a tela do celular ontem | o que tem na televisão hoje à noite? | que filme é esse que você falou?
  abre o Chrome pra mim | fecha essa janela | abre o site do Itaú | manda mensagem no WhatsApp pra Ana | resume o livro Dom Casmurro | qual aplicativo é melhor para editar vídeo?
  cria uma página de vendas | desenha uma tela de cadastro | quem pintou essa tela famosa do Louvre? | não olha a minha tela
  quanto custa uma tela de 27 polegadas? | como tá o tempo hoje? | o que você acha disso? | você está me ouvindo? | tá vendo como é difícil? | onde fica a farmácia mais perto
  cadê a chave do carro? | como eu ligo para a minha mãe | como faço bolo de cenoura | onde está o meu fone | como mudo a senha do Gmail | onde mudo o idioma do Windows
  como abro o Excel | onde salvo esse documento | me ensina a fazer uma planilha | lembra de ligar para o João amanhã | gostei da voz nova | muda a voz para uma mais grave
  desliga o som da música | como eu mudo de emprego | onde a gente vai almoçar hoje | o que é isso? | que música é essa | qual a previsão pra sábado?
  tô cansado, foi um dia longo | me ajuda a escrever um convite de aniversário | traduz bom dia pro francês | qual é a capital da Austrália? | marca dentista na quinta às três
  quem ganhou o jogo ontem? | explica juros compostos de um jeito simples | valeu, era só isso | e aí, beleza? | quantos gramas tem uma xícara de farinha? | o que eu faço com arroz que sobrou?
  pesquisa passagem pra Lisboa em maio | a janela do meu quarto está emperrada | como pauso o vídeo | onde comprar um microfone bom | canta parabéns pra mim | o que é inteligência emocional?`);
const EN = list(`good morning, how are you? | what's on tonight? | open the browser | what time is it? | tell me a short joke | where is Recife? | what's twelve times seven?
  I bought a new screen for the office | I cracked my phone screen yesterday | how much is a 27 inch monitor? | don't look at my screen | what a beautiful screen that cinema has
  open Chrome for me | close this window | send Ana a message on WhatsApp | summarize the book Moby Dick | which app is best for editing videos? | build me a sales page
  design a login screen for my app | who painted the Mona Lisa? | how's the weather today? | what do you think about it? | can you hear me? | where is the nearest pharmacy
  where did I put my keys | how do I change a tire | how do I bake a carrot cake | where are my headphones | how do I change my Gmail password | where do I change my Windows password
  how do I create a formula in Excel | teach me to make a spreadsheet | remind me to call John tomorrow | I like the new voice | turn the music down | how do I find a new job
  where should we have lunch today | what is this? | what song is this | will it rain on Saturday? | I'm tired, it was a long day | help me write a birthday invitation
  how do you say good morning in French? | what's the capital of Australia? | book the dentist on Thursday at three | who won the game last night? | explain compound interest simply
  thanks, that's all | hey, what's up? | how many grams in a cup of flour? | what can I do with leftover rice? | look up flights to Lisbon in May | the window in my room is stuck
  how do I pause the video | where can I buy a good microphone | sing me happy birthday | what is emotional intelligence? | how do I connect to the wifi | where is the meeting tomorrow
  how much screen time should kids have | what's playing at the movies? | is there a good site for cheap flights?`);
// Her side of it, with things that only sound like saying what's on the screen.
const REPLIES = ['Oi! Tudo bem, e você?', 'Posso olhar a sua tela, se você quiser.', 'Claro, já faço isso.', 'Se você estiver no Chrome, aperte o mais.', 'Sure, on it.', "If you're in Chrome, press the plus.", 'It opens at nine.', 'Hmm, deixa eu pensar um pouco.'];
const pieces = (q, n) => { const w = q.split(/(?<= )/), out = []; for (let i = 0; i < w.length; i += n) out.push(w.slice(i, i + n).join('')); return out; };
/** The brain's events for one exchange, as live.mjs gives them. */
const exchange = (q, i, n) => {
  const e = [{ type: 'turn' }], a = REPLIES[i % REPLIES.length], id = `live-${i}`; let heard = '', said = '';
  for (const p of pieces(q, n)) e.push({ type: 'caption', who: 'user', text: heard += p, done: false });
  e.push({ type: 'state', state: i % 2 ? 'speaking' : 'thinking' }); if (!(i % 2)) e.push({ type: 'state', state: 'speaking' });
  for (const p of pieces(a, 2)) e.push({ type: 'audio', id, rate: 24000, pcm: 'AAAA' }, { type: 'caption', who: 'jarvis', text: said += p, done: false });
  e.push({ type: 'caption', who: 'user', text: q, done: true }, { type: 'caption', who: 'jarvis', text: a, done: true }, { type: 'audioEnd', id }, { type: 'state', state: 'listening' });
  return e;
};
const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const table = (xs) => { const s = [...xs].sort((a, b) => a - b); return { p50: pct(s, 0.5), p99: pct(s, 0.99), max: s.at(-1) }; };
const ms = (o, d = 0) => `p50 ${o.p50.toFixed(d)} ms, p99 ${o.p99.toFixed(d)} ms, max ${o.max.toFixed(d)} ms`;
await check('any other talk: every event goes through as it came, in the same stack, with no picture and no note', async () => {
  assert.ok(PT.length >= 60 && EN.length >= 60, `${PT.length} and ${EN.length}`);
  const wrong = [], cost = []; let events = 0;
  for (const [lang, all] of [['pt-BR', PT], ['en', EN]]) for (const n of [1, 3]) {
    I18N.set(lang);
    const app = createAppAsk({ lang }), out = [], seen = [], timers = { set: () => { seen.push('timer'); }, clear() {} };
    const g = createGate({ emit: (e) => out.push(e), screenAsk: asksScreen, appAsk: (w) => app.check(w), look: async () => { seen.push('look'); return null; }, brain: () => ({ pushImage: () => seen.push('image'), pushNote: () => seen.push('note') }), timers, log: (k) => seen.push(k) });
    for (const [i, q] of all.entries()) {
      for (const e of exchange(q, i, n)) {
        const t0 = performance.now(); g.event(e); cost.push(performance.now() - t0); events++;
        if (out.length !== 1 || out[0] !== e) wrong.push(`${q}: ${e.type}`);
        out.length = 0;
      }
      if (seen.length) wrong.push(`${q}: ${seen.splice(0)}`);
      await settle(); if (out.length) wrong.push(`${q}: late`); out.length = 0;
    }
  }
  I18N.set('pt-BR');
  assert.deepEqual(wrong, []);
  const c = table(cost); console.log(`     ordinary talk, ${PT.length} pt-BR and ${EN.length} English, ${events} events: ${ms(c, 3)} each; 0 held, 0 pictures, 0 notes`);
  assert.ok(c.p99 < 2, `p99 ${c.p99}`);
});
// Known: its first words are a whole question about the screen ("que site é esse"), so word by word a picture is taken. It's
// thrown away when the sentence goes on, and nothing is held.
await check('a sentence that begins as a question about the screen: a picture for nothing, and no more than that', async () => {
  const q = 'que site é esse que o Pedro me indicou ontem'; assert.ok(asksScreen('que site é esse') && !asksScreen(q));
  const c = await open({ photo: 300 }); c.hear(q, 1); c.voice('a'); assert.deepEqual(c.played(), ['a'], 'in the same stack'); c.words('Não lembro qual foi.'); c.done(); await c.go(9000);
  assert.deepEqual([c.looks.length, c.pictures().length, c.notes().length, c.gates().length], [1, 0, 0, 0]); assert.equal(c.shown(), 'Não lembro qual foi.');
});
await check('through the whole call, any other talk is the same with the gate, without it and with it switched off', async () => {
  const run = async (gate) => { const c = await open({ gate, tools: [tool('list_jobs')] }); for (const [i, q] of [...PT, ...EN].entries()) { c.hear(q, 1 + (i % 3)); if (i % 9 === 0) { c.tool(`t${i}`, 'list_jobs'); await c.go(5); } c.answer(`a${i}`, REPLIES[i % REPLIES.length]); if (i % 7 === 0) c.cutIn(); await c.go(40); } c.call.hangUp(); return { uis: c.uis, logs: c.logs, said: c.said, ended: c.ended, sent: c.order() }; };
  const none = await run(false); assert.ok(none.uis.length > 500);
  assert.deepEqual(await run({ on: false }), none); assert.deepEqual(await run({}), none);
});
await check('switched off, it is the call itself: the same function, and the guess is heard as before', async () => {
  const emit = () => {}; assert.equal(createGate({ emit, on: false }).event, emit); assert.equal(LIVE_GATE, true);
  const run = async (gate) => { const c = await open({ gate }); for (const q of [...SCREEN, ...APP]) { c.hear(q); c.answer('guess', LIE); await c.go(6000); } return [c.uis, c.logs, c.said, c.order()]; };
  const off = await run({ on: false }); assert.deepEqual(off, await run(false)); assert.ok(off[0].some((m) => m.pcm));
});

// ---------- what she says never sets the gate off ----------
// [their words, hers]: the talks she cut herself off in, and things she may say that sound like, or are, about the screen.
const TALKS = {
  'pt-BR': [['Hoje foi um dia daqueles, não parei um minuto.', 'Nossa, vejo que você está cansado. Quer que eu toque uma música calma?'], ['Fechei um contrato grande hoje!', 'Parabéns! Vejo que você está animado, e com razão.']],
  en: [['What a day, I did not stop for a minute.', 'Wow, I see that you have a lot going on. Want some calm music?'], ['I closed a big deal today!', "Congratulations! I see you're on a good website for that, and on the right page."]],
};
const HERS = {
  'pt-BR': list(`Vejo que você está cansado. | Vejo que você está animado hoje! | Vejo que você está de bom humor. | Que bom, vejo que você está progredindo. | Vejo que você está em Lisboa, que legal!
    Você está em casa hoje? | Você está em dúvida entre dois empregos. | Você está no caminho certo. | Você está de parabéns. | Você está com fome? | Você está no trabalho? | Você está com a agenda cheia hoje.
    Você está com a mesa cheia de trabalho. | Entendo, você está com um site novo no ar. | Você está fazendo um site, que legal! | Essa é a página mais bonita do livro. | Esse é o app que eu recomendo.
    Esse é o site oficial da prefeitura. | Você está no Word agora. | Estou vendo que você está com pressa. | Estou lendo a página da Wikipedia sobre café. | Consigo ver sim, você está no Chrome.
    A janela da frente é a melhor pra ventilar. | A tela agora está com um risco?`),
  en: list(`I see you are tired today. | I see that you have a meeting. | You are on the right page. | You are in the right app for that. | You are on a good website for that. | I see the page is long.
    You have a lot of tabs open? | I see a window of opportunity.`),
};
const talks = (lang) => [...TALKS[lang], ...HERS[lang].map((h, i) => [(lang === 'en' ? EN : PT)[i], h])];
await check('whatever she says after ordinary talk: no picture, no note, nothing held, every piece heard', async () => {
  const wrong = []; let n = 0;
  for (const lang of ['pt-BR', 'en']) for (const [q, a] of [...talks('pt-BR'), ...talks('en')]) {
    I18N.set(lang); const c = await open({ photo: 100 }), w = pieces(a, 1), tags = w.map((_, i) => `p${i}`); n++;
    c.hear(q); for (const [i, p] of w.entries()) { c.voice(tags[i]); c.words(p); } const now = c.played().length; c.done(); await c.go(9000);
    const got = { now, heard: c.played().length, stops: c.uis.filter((m) => m.kind === 'speech' && m.stop).length, looks: c.looks.length, sent: c.order().length, gates: c.gates().length, shown: c.shown() };
    try { assert.deepEqual(got, { now: w.length, heard: w.length, stops: 0, looks: 0, sent: 0, gates: 0, shown: a }); } catch { wrong.push(`${a} ${JSON.stringify(got)}`); }
    c.call.hangUp();
  }
  I18N.set('pt-BR'); console.log(`     what she says, ${n} talks: ${wrong.length} cut`); assert.deepEqual(wrong, []);
});

// ---------- how long it takes (simulated) ----------
// A false alarm at its worst: whatever the model and the picture do, she's never held longer than GATE_MAX_MS.
await check('never held longer than the limit: a silent model, a slow one, a stuck picture', async () => {
  const waits = [];
  for (const photo of [312, 2400, 'stuck', null]) for (const again of [900, 3000, 7000, null]) for (const first of [0, 600, null]) for (const length of [400, 6000]) {
    const c = await open({ photo }), t = c.clock; c.hear(SCREEN[1]); const asked = t.t;
    let heldAt = null, free = null, noted = null;
    if (first !== null) t.timers.set(() => { heldAt = t.t; c.voice('first'); t.timers.set(() => { c.words(LIE); c.done(); }, length); }, first);
    for (let k = 0; k < 1400 && free === null; k++) {
      await t.go(10);
      if (noted === null && c.notes().length) { noted = t.t; if (again !== null) t.timers.set(() => c.voice('second'), again); }
      if (c.gates().length) free = t.t;
    }
    assert.ok(free !== null, 'the gate always lets go'); const g = c.gates()[0], w = g.how === 'passed' ? 0 : free - (heldAt ?? asked); waits.push(w);
    assert.ok(w <= GATE_MAX_MS + 10, `${w} ms: ${JSON.stringify({ photo, again, first, length })}`); assert.ok(g.ms <= GATE_MAX_MS);
    if (g.how === 'timeout') assert.equal(c.shown(), c.pictures().length ? 'Hum. Tentar de novo?' : 'Não consegui ver a tela.', 'never mute, and true');
    if (g.how !== 'passed') assert.ok(!c.played().includes('first'));
    c.voice('later'); if (first !== null && c.played().at(-1) !== 'later') { c.done(); c.voice('later'); } assert.equal(c.played().at(-1), 'later', 'and what comes next goes through'); c.call.hangUp();
  }
  console.log(`     worst cases (${waits.length}): the longest wait was ${Math.max(...waits)} ms`);
});
// Supposed times: the picture 250-800 ms (312 and 772 on the Mac's log), her first answer starting 400-1200 ms after their last
// words and over 200-900 ms later, the one asked again starting 500-1500 ms after the note.
await check('a question about the screen, in simulation: how much later the right answer starts', async () => {
  let seed = 7; const rnd = (a, b) => { seed = (seed * 48271) % 2147483647; return Math.round(a + (seed / 2147483647) * (b - a)); };
  const extra = [], hows = {};
  for (let i = 0; i < 400; i++) {
    const photo = rnd(250, 800), first = rnd(400, 1200), length = rnd(200, 900), again = rnd(500, 1500), late = rnd(0, 600); // late: the question was recognised this long before they stopped
    const c = await open({ photo }), t = c.clock; c.hear(SCREEN[i % 3]); await t.go(late);
    t.timers.set(() => { c.voice('first'); t.timers.set(c.done, length); }, first);
    const start = t.t + first; let noted = false;
    while (!c.played().length && t.t < start + 6000) { await t.go(10); if (!noted && c.notes().length) { noted = true; t.timers.set(() => c.voice('second'), again); } }
    const h = c.gates()[0].how; hows[h] = (hows[h] ?? 0) + 1; extra.push(Math.max(0, h === 'passed' ? 0 : t.t - start)); c.call.hangUp();
  }
  const all = table(extra), redone = table(extra.filter(Boolean));
  console.log(`     screen, 400 simulated: ${JSON.stringify(hows)}; extra wait ${ms(all)}; only the ones asked again: ${ms(redone)}`);
  assert.ok(all.max <= GATE_MAX_MS);
});

// ---------- in the app itself ----------
await check('the real sidecar: its detectors and its look are the ones in the gate, and any other answer is heard', async () => {
  const a = await liveApp({ settings: { language: 'pt-BR' } }); await a.tap();
  const heard = (m) => m.type === 'ui' && m.msg?.kind === 'speech' && m.msg.pcm, shown = (t) => (m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'text' && m.msg.e.text.includes(t);
  const say = (t) => { a.voice(0.1); a.answer(t); };
  for (const q of [SCREEN[1], APP[0]]) {
    let at = a.mark(); a.hear(q); say(LIE); await new Promise((r) => setTimeout(r, 1500));
    a.none(heard, 'the guess is not heard', at); a.none(shown('Chrome'), 'nor shown', at);
    say('Resposta certa.'); await a.next(heard, 'the answer asked again', at); await a.next(shown('certa'), 'its words', at);
    at = a.mark(); a.hear('Que horas são?'); say('São três.'); await a.next(heard, 'ordinary talk', at);
  }
  let kept; await until(() => (kept = a.logs().split('\n').filter((l) => l.includes('live_gate'))).length === 2, 'both in the log'); assert.ok(!kept.some((l) => /tela|ativa|Escuta/i.test(l)), kept.join('\n'));
});

await check('the real sidecar, whatever she says after ordinary talk: her voice is never cut', async () => {
  const wrong = [];
  for (const lang of ['pt-BR', 'en']) {
    const a = await liveApp({ settings: { language: lang } }); await a.tap();
    for (const [q, text] of talks(lang)) {
      const at = a.mark(), out = () => a.s.out.slice(at).filter((m) => m.type === 'ui' && m.msg?.kind === 'speech');
      a.hear(q); a.voice(0.1); a.voice(0.1); a.answer(text); a.voice(0.1); a.answer('Ok.');
      await until(() => a.s.out.slice(at).some((m) => m.type === 'ui' && m.msg?.kind === 'agent' && m.msg.e?.type === 'text' && m.msg.e.text.includes('Ok.')), text);
      if (out().filter((m) => m.msg.pcm).length !== 3 || out().some((m) => m.msg.stop)) wrong.push(text);
    }
    assert.ok(!a.logs().includes('live_gate'));
  }
  assert.deepEqual(wrong, []);
});

if (failed.length) { console.error(`livegate: ${failed.length} failed`); process.exit(1); }
console.log('livegate tests passed');
process.exit(0);
