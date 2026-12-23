// The setup guide teaches circling with the keys that really draw: on the Mac the highlight pair in use (⌃⌘ by default,
// ⌥⇧ when that one is taken, no word of circling when both are), on Windows the talk keys. In the shortcuts step's text,
// its try-it line and its drawing, and in the last step's list, following the keys as they change. In a real Chrome,
// Portuguese and English, on the page's sample data; the keys are platform.mjs's own. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { highlightChord, samePair, writeChord } from '../platform.mjs';
import { chrome } from './chromewindow.mjs';

const PAGE = new URL('../../../onboarding/index.html', import.meta.url).href, SHOTS = process.env.BALU_SHOTS;
const KEYS = 6, FIND = 9; // the guide's steps (onboarding.js ALL)
const CO = ['control', 'option'], CC = ['control', 'command'], OC = ['option', 'command'], OS = ['option', 'shift'], CS = ['control', 'shift'];
// What the sidecar sends for those picks (sidekick.mjs keys()).
const keysFor = (os, talk, write, saved = os === 'darwin' ? CC : undefined) => {
  const w = writeChord(os, talk, write);
  return { talk, write: w, highlight: highlightChord(os, talk, w, saved), summon: 'Control+Alt+KeyS', snap: 'Control+Alt+KeyA' };
};
const CASES = [
  { name: 'mac', os: 'darwin', keys: keysFor('darwin', CO, OC), talk: 'Control + Option', circle: 'Control + Command' },
  { name: 'mac-changed', os: 'darwin', keys: keysFor('darwin', CC, OC), talk: 'Control + Command', circle: 'Option + Shift' },
  { name: 'mac-picked', os: 'darwin', keys: keysFor('darwin', CO, OC, CS), talk: 'Control + Option', circle: 'Control + Shift' },
  { name: 'mac-off', os: 'darwin', keys: keysFor('darwin', CC, OS), talk: 'Control + Command', circle: null },
  { name: 'windows', os: 'win32', keys: keysFor('win32', CO, CS), talk: 'Ctrl + Alt', circle: 'Ctrl + Alt' },
  { name: 'linux', os: 'linux', keys: keysFor('linux', CO, CS), talk: 'Ctrl + Alt', circle: null },
];
const T = {
  en: { mac: (k) => `Hold ${k} and circle part of the screen.`, win: 'Hold and circle something to mark it.', now: (k) => `Now hold ${k} and circle something as you ask`,
    talk: 'Hold to talk to me', row: 'Hold and circle something to mark it', both: 'Hold to talk to me. Circle something to mark it', any: /circl/i },
  pt: { mac: (k) => `Segure ${k} e circule uma parte da tela.`, win: 'Segure e circule algo para marcar.', now: (k) => `Agora segure ${k} e circule algo ao perguntar`,
    talk: 'Segure para falar comigo', row: 'Segure e circule algo para marcar', both: 'Segure para falar comigo. Circule algo para marcar', any: /c[ií]rcul/i },
};

const browser = await chrome();
if (!browser) process.exit(0);
const failed = [];
const frame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
const say = (page, m) => page.evaluate((x) => window.__onboard(x), m);
/** What the guide shows about circling now. */
const look = async (page) => { await frame(page); return page.evaluate(() => {
  const text = (id) => { const n = document.getElementById(id); return n.getClientRects().length ? n.textContent.replace(/\s+/g, ' ').trim() : null; };
  const over = document.getElementById('try-label').getBoundingClientRect().right - document.getElementById('try').getBoundingClientRect().right;
  return { over, tip: text('draw-tip'), label: text('try-label'), pen: document.getElementById('pen-demo').hidden ? null : text('pen-keys'), all: `${document.querySelector('section.step:not([hidden])').innerText} ${document.getElementById('quip').textContent}`,
    list: [...document.querySelectorAll('#recap dt')].map((d) => [d.textContent, d.nextElementSibling.textContent]) };
}); };
const shot = async (page, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(1600); // the step has come in and the mascot has finished what it says
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};
async function guide(lang, os, step, f) {
  const page = await browser.newPage({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' }), errors = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push(e.message));
  // Every bubble the guide's mascot says.
  await page.addInitScript(() => { window.__quips = []; addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.__quips.push(document.getElementById('quip').textContent)).observe(document.getElementById('quip'), { childList: true, characterData: true, subtree: true })); });
  await page.goto(`${PAGE}?lang=${lang}&step=${step}&granted=1&platform=${os}&model=ready`);
  await page.waitForFunction((s) => document.querySelector(s)?.getClientRects().length, step === KEYS ? '#talk-caps .cap' : '#recap .cap');
  await page.evaluate(() => document.fonts.ready);
  await f(page);
  assert.deepEqual(errors, [], 'no error in the page');
  await page.close();
}
async function check(name, f) {
  try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 12).join('\n     ')}`); }
}

for (const lang of ['pt', 'en']) {
  const t = T[lang];
  for (const c of CASES) {
    await check(`${lang}, ${c.name}: the shortcuts step`, () => guide(lang, c.os, KEYS, async (page) => {
      await say(page, { kind: 'keys', keys: c.keys });
      const mac = c.os === 'darwin';
      if (c.circle) await page.waitForFunction(() => !document.getElementById('pen-demo').hidden, null, { timeout: 10000 }).catch(() => {});
      let l = await look(page);
      assert.equal(l.tip, !c.circle ? null : mac ? t.mac(c.circle) : t.win, 'the text');
      assert.equal(l.pen, c.circle, 'the keys on the drawing');
      await shot(page, `guia-7-${c.name}-${lang}`);
      // Talking worked: the next try is the circle, with its own keys, or nothing more to wait for.
      await say(page, { kind: 'voice', type: 'final', text: 'Oi' });
      l = await look(page);
      assert.ok(l.over <= 0, `the try-it line fits its card (${l.over} px over)`);
      if (c.circle) assert.equal(l.label, t.now(c.circle), 'the try-it line');
      else { assert.ok(l.label.includes(c.talk), `the try-it line stays on talking: ${l.label}`); assert.doesNotMatch(l.all, t.any, 'no word of circling'); }
      await say(page, { kind: 'voice', type: 'final', text: 'Oi' });
      await page.waitForFunction((n) => window.__quips.length > n, 0);
      // The whole bubble typed out. The step's own greeting may cut it on a slow computer: then they talk once more.
      for (let k = 0; c.circle && k < 5; k++) {
        if (await page.waitForFunction((any) => window.__quips.some((q) => new RegExp(any, 'i').test(q)), t.any.source, { timeout: 4000 }).then(() => true, () => false)) break;
        await say(page, { kind: 'voice', type: 'final', text: 'Oi' });
      }
      if (!c.circle) await page.waitForTimeout(1500);
      const quips = await page.evaluate(() => window.__quips);
      assert.equal(quips.some((q) => t.any.test(q)), !!c.circle, `what the mascot says: ${quips.at(-1)}`);
      await shot(page, `guia-7-${c.name}-tentar-${lang}`);
      if (!c.circle) return;
      await say(page, { kind: 'voice', type: 'final', text: 'Oi', area: { file: '/x.png' } });
      l = await look(page);
      assert.ok(l.label.includes(c.talk) && !t.any.test(l.label), `drawn: back to talking: ${l.label}`);
    }));
    await check(`${lang}, ${c.name}: the last step`, () => guide(lang, c.os, FIND, async (page) => {
      await say(page, { kind: 'keys', keys: c.keys }); // changed while it's up: the list follows
      const l = await look(page), mac = c.os === 'darwin';
      const row = (keys) => l.list.filter(([k]) => k === keys).map(([, what]) => what);
      assert.deepEqual(row(c.talk), [c.circle && !mac ? t.both : t.talk], 'the talk keys');
      if (mac && c.circle) assert.deepEqual(row(c.circle), [t.row], 'the highlight keys');
      if (!c.circle) assert.doesNotMatch(l.all, t.any, 'no word of circling');
      const cut = await page.evaluate(() => { const s = document.querySelector('section.step:not([hidden])'); return s.scrollHeight - s.clientHeight; });
      if (mac) assert.ok(cut <= 1, `the whole step fits (${cut} px over)`);
      await shot(page, `guia-10-${c.name}-${lang}`);
    }));
  }
  // The keys changed on the step itself, the ways to circle go with them at once.
  await check(`${lang}: the Mac's keys changed in the guide`, () => guide(lang, 'darwin', KEYS, async (page) => {
    await say(page, { kind: 'voice', type: 'final', text: 'Oi' });
    const pick = async (which, pair) => {
      await page.click(`#${which}-change`);
      await page.locator(`#${which === 'talk' ? 'chords' : 'write-chords'} .chord`, { hasText: pair }).click();
      await page.waitForFunction(([id, p]) => document.getElementById(id).textContent === p, [`${which}-caps`, pair]);
      return look(page);
    };
    let l = await look(page);
    assert.deepEqual([l.tip, l.pen, l.label], [t.mac('Control + Command'), 'Control + Command', t.now('Control + Command')]);
    l = await pick('talk', 'Control + Command');
    assert.deepEqual([l.tip, l.pen, l.label], [t.mac('Option + Shift'), 'Option + Shift', t.now('Option + Shift')], 'the highlight keys moved');
    l = await pick('write', 'Option + Shift');
    assert.deepEqual([l.tip, l.pen], [null, null], 'both taken: off');
    assert.doesNotMatch(l.label, t.any);
    l = await pick('talk', 'Control + Option');
    assert.deepEqual([l.tip, l.pen, l.label], [t.mac('Control + Command'), 'Control + Command', t.now('Control + Command')], 'back once they are free');
  }));
}
await browser.close();
assert.deepEqual(failed, []);
assert.ok(samePair(CASES[0].keys.highlight, CC) && CASES[3].keys.highlight === null, "the cases are platform.mjs's");
console.log('guide-circle.test.mjs passed');
