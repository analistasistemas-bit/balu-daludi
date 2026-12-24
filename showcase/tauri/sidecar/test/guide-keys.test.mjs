// The setup guide's shortcuts step against the real app: keys changed in the panel reach an open guide; what was heard
// has room on the Mac; and in Live, where the talk keys are tapped to open a call, the try-it line says so and follows
// the call. Also the guided tour: no word of circling on a Mac whose highlight keys are off.
// The real sidecar taking itself for a Mac (temp home, no key, no network) tied to the real guide in a real Chrome, as
// main.rs ties them. What a call hears is sent to the page by hand: no call is made. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chrome } from './chromewindow.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

await import('../../../i18n/tutorial.js');
const TOUR = globalThis.BALU_TUTORIAL, PAGE = new URL('../../../onboarding/index.html', import.meta.url).href, SHOTS = process.env.BALU_SHOTS;
const KEYS = 6; // the guide's step (onboarding.js ALL)
const T = {
  en: { hold: /^Try it: hold Control \+ Option and say hi$/, tap: /^Try it: tap Control \+ Option and say hi$/, circle: /^Now hold Control \+ Command and circle/, hint: /^Tap to start a call, again/, connecting: 'Live · Connecting…', listening: 'Listening…', said: 'How much is shipping to this town, please?' },
  pt: { hold: /^Teste: segure Control \+ Option e diga oi$/, tap: /^Teste: toque em Control \+ Option e diga oi$/, circle: /^Agora segure Control \+ Command e circule/, hint: /^Toque para abrir a chamada, de novo/, connecting: 'Ao vivo · Conectando…', listening: 'Escutando…', said: 'Quanto custa o frete para esta cidade aqui?' },
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-guide-keys-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const mac = path.join(tmp, 'mac.mjs');
fs.writeFileSync(mac, "Object.defineProperty(process, 'platform', { value: 'darwin' });\ndelete process.env.NODE_OPTIONS;\n");

const failed = [], browser = await chrome();
async function scenario(name, f, { lang = 'en', settings = {} } = {}) {
  let s, ctx, pump;
  try {
    s = await sidecar({ prefix: 'balu-guide-keys-', settings: { appLang: lang, onboardStep: KEYS, voice: true, ...settings }, env: { JARVIS_LANG: lang, NODE_OPTIONS: `--import=${pathToFileURL(mac).href}` } });
    await s.next((m) => m.type === 'keybinds', 'the start', 0);
    ctx = await browser?.newContext({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' }); // main.rs, the guide's window
    const page = await ctx?.newPage(), errors = [];
    if (page) {
      page.on('pageerror', (e) => errors.push(e.message));
      await page.exposeFunction('__shell', (m) => s.send({ ...m, from: 'onboarding' }));
      await page.addInitScript((l) => {
        window.JARVIS_LANG = l;
        window.__TAURI__ = { core: { invoke: async (c, a) => { if (c === 'sidecar_send') window.__shell(a.msg); return c === 'perm_status' ? { type: 'perm', mic: 'granted', speech: 'granted', screen: 'granted', ax: 'granted' } : null; } } };
      }, lang);
      let at = s.out.length;
      pump = setInterval(() => { for (; at < s.out.length; at++) if (s.out[at].type === 'onboard') page.evaluate((m) => window.__onboard?.(m), s.out[at].msg).catch(() => {}); }, 20);
      await page.goto(PAGE);
      await page.locator('#step-keys:not([hidden]) #talk-caps .cap').first().waitFor({ timeout: 15000 });
    }
    const words = (id) => page.evaluate((i) => document.getElementById(i).textContent.replace(/\s+/g, ' ').trim(), id);
    await f({
      s, page, words, say: (m) => page.evaluate((x) => window.__onboard(x), m),
      menu: (id) => s.send({ type: 'menu', id, from: 'panel' }),
      reads: async (id, want, what) => { const ok = (t) => (want instanceof RegExp ? want.test(t) : t === want); for (const end = Date.now() + 5000; Date.now() < end; await settle(40)) if (ok(await words(id))) return; assert.fail(`${what}: ${JSON.stringify(await words(id))}`); },
      shot: async (n) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(1600); await page.screenshot({ path: path.join(SHOTS, `${n}-${lang === 'en' ? 'en' : 'pt'}.png`) }); },
    });
    assert.deepEqual(errors, [], 'no error in the page');
    console.log(`ok   ${name}`);
  } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 8).join('\n     ')}`); }
  finally { clearInterval(pump); await ctx?.close().catch(() => {}); s?.child.kill(); }
}

// The tour and the catalog, from the panel's own state.
await scenario('the tour speaks of circling only while the highlight keys are on', async ({ s, menu }) => {
  const shown = async (what) => {
    const from = s.out.length; s.send({ type: 'panel_open', from: 'panel' });
    const c = (await s.next((m) => m.type === 'panel' && m.msg?.kind === 'state', what, from)).msg.state.tour.conds;
    return TOUR.items.filter((i) => i.platforms.includes('mac') && i.when.every((w) => (w.startsWith('!') ? !c[w.slice(1)] : c[w]))).map((i) => i.id);
  };
  assert.ok((await shown('the panel')).includes('circle-talk'), 'on by default');
  let from = s.out.length; menu('write:control+command');
  assert.deepEqual((await s.next((m) => m.type === 'keybinds', 'the first keys', from)).highlight, ['option', 'shift']);
  assert.ok((await shown('the panel')).includes('circle-talk'), 'moved to another pair: still on');
  from = s.out.length; menu('talk:option+shift');
  assert.equal((await s.next((m) => m.type === 'keybinds', 'the other keys', from)).highlight, null);
  assert.ok(!(await shown('the panel')).includes('circle-talk'), 'off: not a word of it');
}, { settings: { onboarded: true } });

if (browser) for (const [lang, id] of [['en', 'en'], ['pt', 'pt-BR']]) {
  const t = T[lang];
  await scenario(`${lang}: keys changed in the panel show in the open guide`, async (a) => {
    a.menu('write:control+command');
    await a.reads('write-caps', 'Control + Command', 'the type-to-ask keys');
    await a.reads('draw-tip', /Option \+ Shift/, 'and the circling keys that moved for them');
    a.menu('talk:control+shift');
    await a.reads('talk-caps', 'Control + Shift', 'the talk keys');
    a.menu('shortcut:summon:Control+Alt+KeyJ');
    await a.reads('summon-caps', /J$/, 'show or hide');
  }, { lang: id });

  await scenario(`${lang}: what was heard has room on the Mac`, async (a) => {
    assert.match(await a.words('try-label'), t.hold);
    await a.say({ kind: 'voice', type: 'final', text: 'Oi' });
    await a.reads('try-label', t.circle, 'the try-it line moves on to circling');
    await a.say({ kind: 'voice', type: 'final', text: t.said });
    const box = await a.page.evaluate(() => { const h = document.getElementById('heard'), r = h.getBoundingClientRect(), t = document.getElementById('try').getBoundingClientRect(); return { cut: h.scrollWidth - h.clientWidth, out: r.right - t.right, below: r.bottom - t.bottom }; });
    assert.ok(box.cut <= 0 && box.out <= 0 && box.below <= 0, `the whole sentence shows: ${JSON.stringify(box)}`);
    assert.equal(await a.words('heard'), `“${t.said}”`);
    await a.shot('guia-7-frase-ouvida');
  }, { lang: id });

  await scenario(`${lang}: in Live the try-it line is a tap, and follows the call`, async (a) => {
    assert.match(await a.words('talk-hint'), t.hint);
    assert.match(await a.words('try-label'), t.tap);
    await a.shot('guia-7-ao-vivo');
    const from = a.s.out.length;
    a.s.send({ type: 'live_toggle' });
    await a.s.next((m) => m.type === 'onboard' && m.msg?.kind === 'live' && m.msg.state === 'connecting', 'the guide hears of the call', from, 6000);
    await settle(1500); // no key: that call ends by itself
    await a.say({ kind: 'live', state: 'connecting', hint: t.connecting });
    await a.reads('heard', t.connecting, 'connecting');
    await a.say({ kind: 'live', state: 'listening' });
    await a.reads('heard', t.listening, 'listening');
    await a.say({ kind: 'live', heard: t.said });
    await a.reads('heard', `“${t.said}”`, 'what it heard');
    await a.reads('try-label', t.circle, 'the test is done: on to circling');
    await a.say({ kind: 'live', state: 'listening' }); // after the answer
    assert.equal(await a.words('heard'), `“${t.said}”`, 'the sentence stays');
    await a.shot('guia-7-ao-vivo-ouviu');
    await a.say({ kind: 'live', look: true });
    await a.reads('try-label', t.tap, 'circled: back to the start');
    await a.say({ kind: 'live', state: 'closed' });
    await a.say({ kind: 'live', state: 'connecting', hint: t.connecting });
    await a.say({ kind: 'live', state: 'closed' });
    await a.reads('heard', '', 'hung up with nothing heard: no "Connecting…" left behind');
  }, { lang: id, settings: { voiceMode: 'live', liveScreenNoticed: true } });
}
await browser?.close();
assert.deepEqual(failed, []);
console.log('guide-keys.test.mjs passed');
