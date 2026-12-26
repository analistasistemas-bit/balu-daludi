// "Where is it?" answered from the map read off the screens: the right place first, its exact path in the language on
// the screen, when it shows and where it doesn't exist; and a plain "not found" for what the app doesn't have.
import assert from 'node:assert/strict';
import { findInApp, pathOf, placeOf, rank } from '../appmap.mjs';

const first = (q, o) => findInApp(q, { lang: 'pt-BR', ...o }).places[0]?.key ?? null;
const FORTY = [
  ['onde que fica a opção palavra de ativação?', 'panel|listening|tab-handsfree|wakeword'],
  ['cadê o Ei Balu', 'panel|listening|tab-handsfree|wakeword'],
  ['where is the wake word', 'panel|listening|tab-handsfree|wakeword'],
  ['how do I turn on hey balu', 'panel|listening|tab-handsfree|wakeword'],
  ['onde troco o nome da palavra de ativação', 'panel|listening|tab-handsfree|wakename'],
  ['onde mudo o microfone', 'panel|listening|tab-talking|mic'],
  ['which page has the microphone', 'panel|listening|tab-talking|mic'],
  ['onde coloco no modo ao vivo', 'panel|speaking||voicemode'],
  ['where do I switch to Live', 'panel|speaking||voicemode'],
  ['onde escolho a voz do ElevenLabs', 'panel|speaking||tts'],
  ['onde mudo o idioma do app', 'panel|general||applang'],
  ['app language', 'panel|general||applang'],
  ['onde fica o modo leve', 'panel|model|tab-default|lite'],
  ['lite mode', 'panel|model|tab-default|lite'],
  ['onde escolho a IA reserva', 'panel|model|tab-advanced|backups'],
  ['ajudantes', 'panel|model|tab-advanced|subagents'],
  ['helpers', 'panel|model|tab-advanced|subagents'],
  ['onde fica me ensina', 'panel|home||teach'],
  ['como abro a janela grande', 'panel|head||head-expand'],
  ['expand the panel', 'panel|head||head-expand'],
  ['onde crio um fluxo', 'dash|flows||flow-text'],
  ['where do I create a flow', 'dash|flows||flow-text'],
  ['onde adiciono um arquivo', 'dash|files||file-choose'],
  ['onde busco conversas antigas', 'dash|history||hist-search'],
  ['search old conversations', 'dash|history||hist-search'],
  ['onde fica a personalidade', 'dash|assistant||as-personality'],
  ['onde mudo o tamanho do boneco', 'panel|appearance|tab-size|size'],
  ['onde fica o resumo da manhã', 'panel|abilities|tab-routines|morningbrief'],
  ['onde conecto o Linear', 'panel|abilities|tab-connections|askconnect'],
  ['onde salvo o diagnóstico', 'panel|general||diagnostics'],
  ['open support files', 'panel|general||logs'],
  ['onde pauso a escuta', 'panel|listening|tab-talking|micpause'],
  ['silenciar o mac enquanto falo', 'panel|listening|tab-talking|mutetalk'],
  ['modo jogo', 'panel|general||gamemode'],
  ['atalho para mostrar o balu', 'panel|shortcuts||rec-summon'],
  ['apagar tudo que você lembra', 'panel|memory|tab-facts|forget-all'],
  ['pasta do segundo cérebro', 'panel|secondbrain||sbpick:root'],
  ['onde fica o modo escuro', null],
  ['where is dark mode', null],
  ['onde mudo a cor do painel', null],
];
assert.equal(FORTY.length, 40);
for (const [q, k] of FORTY) assert.equal(first(q), k, q);
// What the person really asked on 25 Dec, and heard without accents, marks or capitals.
assert.equal(findInApp('onde fica a opção palavra de ativação?', { lang: 'pt-BR' }).places[0].path, 'Escuta > Mãos livres > Palavra de ativação');
assert.equal(findInApp('Onde fica a opção palavra de ativação?', { lang: 'en' }).places[0].path, 'Listening > Hands-free > Wake word');
for (const [q, k] of FORTY) assert.equal(first(q.normalize('NFD').replace(/[\u0300-\u036f?]/g, '').toUpperCase()), k, `no accents: ${q}`);

// ---------- what the app doesn't have ----------
for (const q of ['modo escuro', 'dark mode', 'cor do painel', 'onde ligo o modo escuro?', 'how do I turn on dark mode in Balu', 'onde fica a impressora', 'where is the printer', 'onde coloco a senha do wifi', 'where do I invite a friend', '', 'onde fica']) {
  const r = findInApp(q, { lang: 'pt-BR' });
  assert.equal(r.found, false, q); assert.deepEqual(r.places, [], q);
  assert.match(r.say, /NOT FOUND[^]*did not find it[^]*do not suggest/, q);
}

// ---------- the answer ----------
const wake = 'panel|listening|tab-handsfree|wakeword', auto = 'panel|listening|tab-handsfree|autolisten', every = 'panel|listening|tab-handsfree|listenevery';
const r = findInApp('ligar o microfone depois de cada resposta', { lang: 'pt-BR', os: 'mac' });
assert.deepEqual([r.found, r.places[0].key, r.places[0].path], [true, every, 'Escuta > Mãos livres > Depois de cada resposta']);
assert.equal(r.places[0].condition, 'só aparece com “Escutar sozinho” ligado');
assert.equal(findInApp('after every reply', { lang: 'en' }).places[0].condition, 'it only shows with “Auto-listen” on');
assert.equal(findInApp('depois de cada resposta', { lang: 'pt-BR', state: { [auto]: true } }).places[0].condition, undefined, 'it is on: nothing to say');
assert.equal(findInApp('palavra de ativação', { lang: 'pt-BR', state: { [wake]: false } }).places[0].state, 'desligado');
assert.equal(findInApp('wake word', { state: { [wake]: true } }).places[0].state, 'on');
assert.equal(findInApp('palavra de ativação', { lang: 'pt-BR' }).places[0].state, undefined, 'not known, not said');
const mute = findInApp('silenciar o mac enquanto falo', { lang: 'pt-BR', os: 'win' }).places[0];
assert.match(mute.condition, /não existe no Windows/);
assert.match(findInApp('mute mac while talking', { os: 'linux' }).places[0].condition, /doesn't exist on Linux/);
for (const [q] of FORTY) { const x = findInApp(q); assert.ok(x.places.length <= 3); for (const p of x.places) { assert.equal(p.path, pathOf(p.key)); assert.ok(p.kind); } }

// ---------- on this person's screen or not (conds) ----------
const NONE = { composioKey: false, moreApps: false, on: [] }, KEY = 'Janela grande > Conexões > Sua chave do Composio', at0 = (q, conds, lang = 'pt-BR') => findInApp(q, { lang, os: 'mac', conds }).places[0];
// Any app but the main ones: the key doesn't bring it, so it is asked for where any app is; with the key or without.
const ASK = 'Recursos > Conexões > Conectar um app';
for (const p of globalThis.BALU_APP_MAP.places.filter((x) => /app:/.test(x.key) && x.gone)) for (const composioKey of [false, true]) {
  const app = p.pt.split(' > ').at(-1), r = findInApp(`onde fica o ${app}`, { lang: 'pt-BR', os: 'mac', conds: { ...NONE, composioKey } }), [m] = r.places;
  assert.deepEqual([m.path, m.missing], [ASK, { key: p.key, name: app, condition: 'só aparece na lista depois de usar esse app aqui', instead: true }]);
  for (const x of r.places) assert.doesNotMatch(x.path, /Mais apps/);
  assert.match(at0(`onde fica o ${app}`).condition, /^só aparece na lista depois de usar esse app aqui/, 'not known: the path, never without what it asks for');
}
for (const composioKey of [false, true]) { const m = at0('onde fica Mais apps', { ...NONE, composioKey }); assert.deepEqual([m.path, m.missing.name, m.missing.condition], [ASK, 'Mais apps', 'só aparece quando há outros apps já usados aqui, além dos de cima']); }
assert.equal(at0('onde conecto o Notion', NONE).path, ASK); assert.equal(at0('onde conecto o Notion', NONE).missing, undefined, 'it is what does it: nothing more to say');
const on = at0('onde conecto o Trello', { ...NONE, composioKey: true, moreApps: true, on: ['trello', 'more-sum'] }); assert.match(on.path, /> Mais apps > Trello$/); assert.equal(on.missing, undefined);
const grey = at0('onde conecto o Gmail', NONE); assert.match(grey.path, /> Gmail$/); assert.match(grey.condition, /^só funciona depois de salvar uma chave do Composio$/); assert.equal(grey.fix, KEY);
const fish = at0('where do I remove the Fish Audio key', { ...NONE, gemini: true, voiceKey: true, voiceShared: false, eleven: false, studio: false, fish: false }, 'en');
assert.deepEqual([fish.path, fish.missing.name, fish.missing.condition], ['Speaking > Spoken replies > Voice provider', 'Remove (Fish Audio key)', 'it only shows with Fish Audio as the voice']);

// ---------- a key that left the map is an error, never an old path ----------
assert.throws(() => pathOf('panel|general||darkmode', 'pt-BR'), /no place panel\|general\|\|darkmode/);
assert.throws(() => placeOf('panel|gone||', {}), /no place/);

const t = performance.now(); for (let i = 0; i < 2000; i++) rank(FORTY[i % 40][0]);
const ms = (performance.now() - t) / 2000; assert.ok(ms < 2, `a search takes ${ms.toFixed(2)} ms`);
console.log(`appmap tests: passed (40 of 40 first, ${ms.toFixed(2)} ms each)`);
