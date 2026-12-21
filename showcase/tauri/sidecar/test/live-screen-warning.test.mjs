// Before the first Live call, once: a card says that screenshots and window text go to Google Gemini and that on
// Gemini's free plan Google may use them (livecall.mjs liveScreenNotice, wired in sidekick.mjs). Not now: no call.
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLiveCall, LIVE_SCREEN_NOTICE, liveScreenNotice } from '../livecall.mjs';

const src = fs.readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
const pt = fs.readFileSync(new URL('../../../i18n/pt-BR.js', import.meta.url), 'utf8');

{ // The text: both points, in English and in Portuguese, plain (no em dash).
  assert.match(LIVE_SCREEN_NOTICE, /screenshots and window text go to Google Gemini/);
  assert.match(LIVE_SCREEN_NOTICE, /free plan, Google may use/);
  assert.ok(!LIVE_SCREEN_NOTICE.includes('—'));
  const line = pt.split('\n').find((l) => l.includes(JSON.stringify(LIVE_SCREEN_NOTICE)));
  assert.ok(line, 'translated in pt-BR.js');
  assert.match(line, /capturas e os textos das janelas vão para o Google Gemini/);
  assert.match(line, /plano grátis do Gemini, o Google pode usar/);
  assert.ok(!line.includes('—'));
}

// A call whose brain is a stub: counts how many calls were made.
const setup = (answers) => {
  const asks = [];
  let seen = false, made = 0;
  const notice = liveScreenNotice({ ask: async (o) => { asks.push(o); return answers.shift() ?? null; }, seen: () => seen, markSeen: () => { seen = true; } });
  const call = createLiveCall({
    makeBrain: async () => { made++; return { start: async () => {}, stop: () => {}, pushAudio() {}, pushImage() {}, quiet: () => true, news() {} }; },
    ui: () => {}, send: () => {}, ask: async () => null, toClassic: () => {}, notice,
  });
  return { call, asks, made: () => made, seen: () => seen };
};

{ // Not now: the card shows, no call opens, nothing is kept; the next tap shows it again.
  const s = setup([null]);
  await s.call.toggle();
  assert.equal(s.asks.length, 1);
  assert.equal(s.asks[0].placeholder, LIVE_SCREEN_NOTICE);
  assert.equal(s.asks[0].choices.length, 2);
  assert.equal(s.made(), 0, 'no call before a yes');
  assert.equal(s.call.open, false);
  assert.equal(s.seen(), false);
}

{ // Anything but 'yes' (a typed word, a symbol for a card that can't be seen) is a no.
  const s = setup([Symbol('no card')]);
  await s.call.toggle();
  assert.equal(s.made(), 0);
  assert.equal(s.seen(), false);
}

{ // Continue: the call opens and the card is kept as seen; the next call doesn't show it.
  const s = setup(['yes']);
  await s.call.toggle();
  assert.equal(s.asks.length, 1);
  assert.equal(s.made(), 1);
  assert.equal(s.call.open, true);
  assert.equal(s.seen(), true);
  await s.call.toggle(); // hang up
  await s.call.toggle(); // the second call
  assert.equal(s.asks.length, 1, 'shown once');
  assert.equal(s.made(), 2);
}

{ // A second tap while the card is up doesn't stack another card.
  let answer;
  const asks = [];
  const notice = liveScreenNotice({ ask: (o) => { asks.push(o); return new Promise((r) => { answer = r; }); }, seen: () => false, markSeen: () => {} });
  const call = createLiveCall({ makeBrain: async () => ({ start: async () => {}, stop: () => {}, quiet: () => true }), ui: () => {}, send: () => {}, ask: async () => null, toClassic: () => {}, notice });
  const first = call.toggle();
  await call.toggle();
  assert.equal(asks.length, 1);
  answer(null); await first;
  assert.equal(call.open, false);
}

{ // sidekick.mjs: the app's call shows it, kept in config so it's once per install.
  assert.match(src, /notice: liveScreenNotice\(\{ ask, seen: \(\) => !!config\.liveScreenNoticed, markSeen: \(\) => \{ config\.liveScreenNoticed = true; saveConfig\(\); \} \}\)/);
}

console.log('ok live-screen-warning');
