// Parallel tool calls each asking Allow: the questions show one at a time, so none is answered no by the next.
import assert from 'node:assert/strict';
import { oneYesNoAtATime } from '../tools.mjs';

// Like the overlay: one question showing; a new one closes the old one with no answer.
function overlay() {
  let showing = null;
  const shown = [];
  const ask = (opts) => new Promise((resolve) => {
    showing?.resolve(null);
    showing = { opts, resolve };
    shown.push(opts.placeholder);
  });
  return { ask, shown, answer: (text) => { const s = showing; showing = null; s.resolve(text); } };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

{
  const o = overlay();
  const ask = oneYesNoAtATime(o.ask);
  const a = ask({ placeholder: 'one', choices: ['Allow', "Don't allow"] });
  const b = ask({ placeholder: 'two', choices: ['Allow', "Don't allow"] });
  await tick();
  assert.deepEqual(o.shown, ['one'], 'the second waits while the first shows');
  o.answer('yes'); await tick();
  assert.deepEqual(o.shown, ['one', 'two']);
  o.answer('yes');
  assert.deepEqual(await Promise.all([a, b]), ['yes', 'yes'], 'both get their own yes');
}

{
  const o = overlay();
  const ask = oneYesNoAtATime(o.ask);
  const stop = new AbortController();
  const a = ask({ placeholder: 'one', choices: ['Allow'] });
  const b = ask({ placeholder: 'two', choices: ['Allow'] }, stop.signal);
  const c = ask({ placeholder: 'three', choices: ['Allow'] });
  stop.abort();
  assert.equal(await b, null, 'cancelled while waiting: no');
  await tick();
  assert.deepEqual(o.shown, ['one'], 'the one after it still waits for the one showing');
  o.answer('yes'); await tick();
  assert.deepEqual(o.shown, ['one', 'three'], 'a cancelled question never shows');
  o.answer('yes');
  assert.equal(await a, 'yes'); assert.equal(await c, 'yes');
}

{
  const typed = [];
  const ask = oneYesNoAtATime(async (opts) => { typed.push(opts.placeholder); return 'k'; });
  ask({ placeholder: 'blocker', choices: ['Allow'] }).catch(() => {});
  assert.equal(await ask({ placeholder: 'Paste your key' }), 'k', 'typed answers are not queued');
}
// ---------- notices (notice: true, listening is paused): they never hold a card up ----------
/** Like sidekick.mjs showAsk: each question under its id, closed by its signal; an answer to one that's gone does nothing. */
function sidecarAsk() {
  const log = [], open = new Map();
  const ask = ({ placeholder: id, ...rest }, signal) => new Promise((resolve) => {
    log.push(`show ${id}`); open.set(id, resolve);
    assert.ok(!('onShow' in rest) && !('onCovered' in rest), 'what is shown is data only');
    signal?.addEventListener('abort', () => { if (open.delete(id)) { log.push(`close ${id}`); resolve(null); } }, { once: true });
  });
  return { ask, log, answer: (id, v) => { const r = open.get(id); open.delete(id); r?.(v); } };
}
const card = (placeholder) => ({ placeholder, choices: ['Allow', "Don't allow"] });
const note = (placeholder, log, o = {}) => ({ placeholder, choices: ['Resume', 'Not now'], notice: true, onShow: () => log.push(`shown ${placeholder}`), onCovered: () => log.push(`covered ${placeholder}`), ...o });

{ // Ignored, then a card: the notice closes first (no answer), the card shows at once, and answers don't cross.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask);
  const n = ask(note('n', o.log)), a = ask(card('a'));
  assert.equal(await Promise.race([n, tick().then(() => 'open')]), null, 'closed, not answered');
  assert.deepEqual(o.log, ['show n', 'shown n', 'close n', 'covered n', 'show a']);
  o.answer('n', 'yes'); // a late Resume
  assert.equal(await Promise.race([a, tick().then(() => 'open')]), 'open', "never the card's yes");
  o.answer('a', 'yes');
  assert.equal(await a, 'yes');
}
{ // With cards up: the notice waits for all of them, they aren't touched, and it's told only once it shows.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask);
  const a = ask(card('a')), b = ask(card('b')), n = ask(note('n', o.log));
  await tick(); assert.deepEqual(o.log, ['show a']);
  o.answer('a', 'yes'); await tick(); assert.deepEqual(o.log, ['show a', 'show b']);
  o.answer('b', null); await tick(); assert.deepEqual(o.log, ['show a', 'show b', 'show n', 'shown n']);
  o.answer('n', 'yes');
  assert.deepEqual(await Promise.all([a, b, n]), ['yes', null, 'yes']);
  const c = ask(card('c')); await tick(); // answered: nothing left to close
  assert.deepEqual(o.log.slice(4), ['show c']); o.answer('c', null); await c;
}
{ // Two notices: the new one closes the old one. A new request (closeNotice) closes one on screen, not one waiting.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask);
  const n = ask(note('n', o.log)), m = ask(note('m', o.log));
  assert.equal(await n, null);
  assert.deepEqual(o.log, ['show n', 'shown n', 'close n', 'show m', 'shown m']);
  ask.closeNotice(); assert.equal(await m, null, 'a new request closes it');
  assert.ok(!o.log.includes('covered m'), 'which is not a card covering it');
  const a = ask(card('a')); await tick();
  const w = ask(note('w', o.log)); ask.closeNotice();
  o.answer('a', null); await a; await tick();
  assert.equal(o.log.at(-1), 'shown w'); o.answer('w', null); assert.equal(await w, null);
}
{ // Cancelled while waiting (listening resumed another way): never shows.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask), stop = new AbortController();
  const a = ask(card('a')), n = ask(note('n', o.log), stop.signal);
  await tick(); stop.abort(); o.answer('a', 'yes');
  assert.deepEqual([await a, await n, o.log], ['yes', null, ['show a']]);
}
// ---------- cancelled questions: always a no, and never in the way of the next ones ----------
const soon = (p) => Promise.race([p, new Promise((r) => { setTimeout(() => r('stuck'), 50); })]);
{ // Cancelled before it was even asked (Stop, then the step's card): it never shows, and the next ones do.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask), gone = AbortSignal.abort();
  assert.equal(await soon(ask(card('dead'), gone)), null, 'already cancelled: a no, at once');
  const b = ask(card('b')); await tick();
  assert.deepEqual(o.log, ['show b'], 'the next one shows');
  // Several more of them while one is up: they answer without waiting, and the one after still waits its turn.
  assert.deepEqual(await soon(Promise.all([ask(card('dead2'), gone), ask(card('dead3'), gone)])), [null, null]);
  const c = ask(card('c')); await tick();
  assert.deepEqual(o.log, ['show b'], 'one at a time, still');
  o.answer('b', 'yes'); await tick(); o.answer('c', 'yes');
  assert.deepEqual([await soon(b), await soon(c), o.log], ['yes', 'yes', ['show b', 'show c']]);
}
{ // It covers nothing, so a notice up stays up, and one asked right after it shows.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask);
  const n = ask(note('n', o.log));
  assert.equal(await soon(ask(card('dead'), AbortSignal.abort())), null);
  assert.deepEqual(o.log, ['show n', 'shown n'], 'the notice is not covered');
  o.answer('n', 'yes'); assert.equal(await soon(n), 'yes');
  const m = ask(note('m', o.log)); await tick();
  assert.equal(o.log.at(-1), 'shown m'); o.answer('m', null); assert.equal(await soon(m), null);
}
{ // Cancelled with its card up, and again: closed, a no (a late yes changes nothing), and the next one shows.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask), stop = new AbortController();
  const a = ask(card('a'), stop.signal), b = ask(card('b')); await tick();
  stop.abort(); stop.abort(); o.answer('a', 'yes');
  assert.equal(await soon(a), null); await tick();
  assert.deepEqual(o.log, ['show a', 'close a', 'show b']);
  o.answer('b', 'yes'); assert.equal(await soon(b), 'yes');
}
{ // Cancelled while waiting, twice, then the same step asks again with the same (gone) signal: nothing gets stuck.
  const o = sidecarAsk(), ask = oneYesNoAtATime(o.ask), stop = new AbortController();
  const a = ask(card('a')), b = ask(card('b'), stop.signal), c = ask(card('c')); await tick();
  stop.abort(); stop.abort();
  assert.equal(await soon(b), null); assert.equal(await soon(ask(card('b2'), stop.signal)), null);
  assert.deepEqual(o.log, ['show a']);
  o.answer('a', 'yes'); await tick(); o.answer('c', 'yes');
  assert.deepEqual([await soon(a), await soon(c), o.log], ['yes', 'yes', ['show a', 'show c']]);
}
{ // A card that can't be put up fails its own question only.
  let bad = true;
  const ask = oneYesNoAtATime((opts) => { if (bad) { bad = false; throw new Error('no window'); } return Promise.resolve('yes'); });
  assert.equal(await soon(ask(card('a')).catch((e) => e.message)), 'no window');
  assert.equal(await soon(ask(card('b'))), 'yes');
}
console.log('askqueue: ok');
