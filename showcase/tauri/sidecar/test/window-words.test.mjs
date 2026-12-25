// The words around the big window: What's new since 1.0.0 as things a person can do, Live by its Portuguese name, the
// guide's chat with no AI connected, and the tour's Messages step. Run: node test/window-words.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');
await import('../../../i18n/pt-BR.js');
await import('../../../i18n/tutorial.js');
const pt = globalThis.JARVIS_PT_BR;
const own = (d) => d.updates.filter((u) => u.version && Number(u.version.split('.')[0]) >= 1);

// What's new: Balu's own versions, in both languages.
const news = { en: JSON.parse(read('panel/whatsnew.json')), pt: JSON.parse(read('panel/whatsnew.pt-BR.json')) };
for (const [lang, d] of Object.entries(news)) {
  for (const v of ['1.3.1', '1.3.0', '1.2.0', '1.1.0', '1.0.0']) assert.ok(d.updates.some((u) => u.version === v), `${lang}: ${v} is there`);
  assert.ok(d.updates.some((u) => u.version === '0.2.12'), `${lang}: the older versions stay in the file`);
  const first = d.updates.find((u) => u.version === '1.0.0').items.map((i) => `${i.title} ${i.text}`).join(' ');
  assert.match(first, /Jarvis 0\.2\.12/, `${lang}: the credit to the first app stays`); assert.match(first, /EricTechPro/);
  for (const u of own(d)) for (const i of u.items) {
    // A line says what you can do now ("Procure", "Ask me"), or what your yes decides: never a bare list of parts.
    assert.match(i.text, lang === 'pt' ? /(?<!\p{L})(você|seu|minha fala|confira|fale|peça|use|guarde|escolha|veja|aprenda|decida|junte|comece)(?!\p{L})/iu
      : /\b(you|your|ask me|check|use|keep|pick|see|learn|decide|put|start|I'm saying)\b/i, `${lang} ${u.version}: "${i.title}" speaks to the person`);
    assert.doesNotMatch(i.text, /—|–/);
    if (lang === 'pt') assert.doesNotMatch(`${i.title} ${i.text}`, /\bLive\b/, `${u.version}: Live is called Ao vivo`);
  }
}

// The privacy question before the first Live call calls it by the same name as the rest of the app.
const privacy = Object.keys(pt).find((k) => k.startsWith('In Live calls, when I look at your screen'));
assert.ok(privacy && read('tauri/sidecar/livecall.mjs').includes(privacy.slice(0, 40)), 'it is what the card asks');
assert.match(pt[privacy], /^Nas chamadas Ao vivo,/); assert.doesNotMatch(pt[privacy], /\bLive\b/);

// The guide opened only for the chat, with no AI: it says what is missing in the same words as the big window.
const noModel = /no_model: \[\$t\('([^']+)'\)/.exec(read('onboarding/onboarding.js'))?.[1];
assert.ok(noModel && pt[noModel], 'the title has its Portuguese');
assert.doesNotMatch(noModel, /brain/i); assert.doesNotMatch(pt[noModel], /cérebro/i);
assert.match(pt[noModel], /conectar uma IA/);

// The tour's Messages step tells about the button back to the end and about the examples of the empty page.
const src = read('i18n/tutorial.js'); const at = src.indexOf("id: 'grande-mensagens'");
const step = src.slice(at, src.indexOf("id: '", at + 10));
for (const w of [/New messages button/, /botão Mensagens novas/, /click on an example puts its text in the field/, /clique num exemplo põe o texto no campo/]) assert.match(step, w);
assert.match(pt['New messages'] || '', /^Mensagens novas$/, 'the button the step names');

console.log('window-words tests: passed');
