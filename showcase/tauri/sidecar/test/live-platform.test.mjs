// Live works on a Mac only. With 'live' saved (a config that came from a Mac), any other computer is in Classic: the real
// sidecar here, tied to the real panel and setup guide in Chrome, offers no choice, opens no call, and never writes over
// what was saved. Then the pages as each system's sidecar draws them. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bigWindow, chrome, panelWindow, previewed } from './chromewindow.mjs';
import { APP_FOLDER } from '../identity.mjs';
import { GEMINI_VOICES } from '../gemini.mjs';
import { assistantVoice } from '../voicemode.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const UI = new URL('../../../', import.meta.url), LANGS = ['pt', 'en'];
const LIVE = /\bLive\b|Ao vivo/, LIVE_VOICE = /\b(Voice|Voz|Listen to|Ouvir)\b/, NOT_OURS = /Gemini Live Agents/g; // the talk's own name, in What's new
const browser = await chrome(), homes = [], gone = [];
process.on('exit', () => { killAll(); for (const h of homes) fs.rmSync(h, { recursive: true, force: true }); });
const seen = async (page) => (await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[data-tip], [aria-label], [title]')].filter((n) => n.getClientRects().length).map((n) => `\n${n.dataset.tip ?? ''} ${n.getAttribute('aria-label') ?? ''} ${n.title}`).join(''))).replace(NOT_OURS, '');
const shot = (page, name) => (process.env.BALU_SHOTS ? page.screenshot({ path: path.join(process.env.BALU_SHOTS, `${name}.png`) }) : null);
const VOICE = { pt: 'Puck', en: null }; // the saved Live voice: one picked, or the look's
/** The guide on that sidecar, as the shell ties them. */
async function guide(s, lang) {
  const ctx = await browser.newContext({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' }), page = await ctx.newPage(); // main.rs, the guide's window
  ctx.setDefaultTimeout(60000);
  await page.exposeFunction('__shell', (m) => s.send({ ...m, from: 'onboarding' }));
  await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async (cmd, a) => { if (cmd === 'sidecar_send') window.__shell(a.msg); return null; } } }; }, lang);
  let at = s.out.length;
  const pump = setInterval(() => { for (; at < s.out.length; at++) if (s.out[at].type === 'onboard') page.evaluate((m) => window.__onboard?.(m), s.out[at].msg).catch(() => {}); }, 5);
  await page.goto(`${new URL('onboarding/index.html', UI).href}?lang=${lang}`);
  return { page, close: async () => { clearInterval(pump); await ctx.close(); } };
}
/** On the guide's Connect AI step: no pick of a version, no gap where it was, and no word of Live. */
async function noPick(page, what) {
  await page.waitForSelector('#step-ai:not([hidden]) #providers button');
  const m = await page.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { pick: r('ai-version').height, why: r('brain-why').top - r('h-2').bottom, lead: r('ai-lead').top - r('brain-why').bottom, cards: r('providers').top - r('ai-lead').bottom }; });
  assert.equal(m.pick, 0, `${what}: no Classic or Live`);
  assert.ok([m.why, m.lead, m.cards].every((n) => n >= 0 && n < 30), `${what}: no gap (${JSON.stringify(m)})`);
  await page.waitForFunction(() => document.body.innerText.length > 40);
  await settle(900); // the line it says on arriving
  assert.doesNotMatch(await seen(page), LIVE, what);
}

/** The big window's Assistant page, with the Live call's voice to pick or without: then it starts at the language, nothing left behind. */
async function assistantPage(page, live, lang, what) {
  await page.waitForSelector('#as-form');
  assert.deepEqual(await page.evaluate(() => ['as-voice', 'as-listen'].map((id) => !!document.getElementById(id))), [live, live], `${what}: Voice and Listen`);
  const got = await page.evaluate(() => { const r = (n) => n.getBoundingClientRect(), f = document.getElementById('as-form'), kids = [...f.children]; return { labels: [...f.querySelectorAll('.field-label')].map((n) => n.textContent), top: r(kids[0]).top - r(f).top, gaps: kids.slice(1).map((k, i) => r(k).top - r(kids[i]).bottom), empty: kids.filter((k) => r(k).height < 10).length }; });
  const names = lang === 'pt' ? ['Voz', 'Idioma em que o Balu fala', 'Personalidade', 'Saudação ao abrir'] : ['Voice', 'Language Balu speaks', 'Personality', 'Greeting when the app opens'];
  assert.deepEqual(got.labels, live ? names : names.slice(1), `${what}: its fields`);
  assert.ok(got.top <= 24 && got.gaps.every((g) => g <= 24) && !got.empty, `${what}: no gap (${JSON.stringify(got)})`);
  if (!live) assert.doesNotMatch(await seen(page), LIVE_VOICE, `${what}: no word of it`);
}

// ---------- the real sidecar, where Live doesn't work ----------
if (process.platform === 'darwin') console.log('SKIP (the real sidecar with no Live): this is a Mac');
else await Promise.all(LANGS.map(async (lang) => {
  const s = await sidecar({ prefix: 'balu-live-platform-', settings: { voiceMode: 'live', liveVoice: VOICE[lang], appLang: lang, onboarded: false, onboardStep: 3 }, env: { JARVIS_SESSION: 'x11', JARVIS_LANG: lang } });
  homes.push(s.home); gone.push(new Promise((r) => s.child.once('exit', r)));
  const file = path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const kept = async (k, v) => { for (let i = 0; i < 400; i++) { try { if (saved()[k] === v) break; } catch {} await settle(25); } assert.deepEqual([saved()[k], saved().voiceMode], [v, 'live'], `${k} saved, and voiceMode as it was`); };
  s.send({ type: 'ui_ready' });
  assert.equal((await s.next((m) => m.type === 'voice_config', 'voice_config', 0)).live, false, 'the helper is told Classic');
  s.send({ type: 'ob_hello', from: 'onboarding' });
  assert.equal((await s.next((m) => m.type === 'onboard' && m.msg?.kind === 'state', 'the guide', 0)).msg.voiceMode, 'classic');
  // Saving something else, and even a pick no screen offers, leaves the saved 'live' alone.
  s.send({ type: 'ob_autolisten', on: true, from: 'onboarding' }); await kept('autoListen', true);
  for (const mode of ['classic', 'live']) { s.send({ type: 'ob_voicemode', mode, from: 'onboarding' }); s.send({ type: 'menu', id: `voicemode_${mode}`, from: 'panel' }); }
  s.send({ type: 'ob_autolisten', on: false, from: 'onboarding' }); await kept('autoListen', false);
  // Nothing opens a call: a tap, the wake word, holding the highlight keys.
  const from = s.out.length;
  for (const type of ['live_toggle', 'live_wake', 'live_open']) s.send({ type });
  await settle(1500);
  assert.ok(!s.out.slice(from).some((m) => m.type === 'ui' && m.msg?.kind === 'live'), 'no call');
  if (!browser) return;
  const g = await guide(s, lang);
  await noPick(g.page, `the guide on the real sidecar (${lang})`);
  await shot(g.page, `${lang}-configuracao-inicial-780x540`);
  await g.close();
  s.send({ type: 'ob_done', from: 'onboarding' });
  const w = await panelWindow(browser, s, { lang }), p = w.page;
  await p.click('#nav-speaking'); await p.waitForSelector('[data-k="replies:text"]');
  assert.equal(await p.locator('[data-k^="voicemode"]').count(), 0, 'no choice on Speaking');
  assert.equal((await p.locator('#pane-speaking h2').first().innerText()).toLowerCase(), lang === 'pt' ? 'respostas faladas' : 'spoken replies', 'the page starts at Spoken replies');
  for (const height of [560, 440]) { await p.setViewportSize({ width: 560, height }); assert.doesNotMatch(await seen(p), LIVE); await shot(p, `${lang}-fala-560x${height}`); }
  assert.deepEqual(w.errors, []);
  await w.close();
  await kept('autoListen', false);
  // The big window's Assistant page: no voice to pick, and saving the rest leaves the saved voice as it was.
  const big = await bigWindow(browser, s, { lang }), b = big.page;
  await b.click('#nav-assistant'); await assistantPage(b, false, lang, `the real sidecar (${lang})`);
  await shot(b, `${lang}-assistente-1200x760`);
  await b.fill('#as-personality', 'Short and kind.'); await b.click('#as-save'); await kept('personality', 'Short and kind.');
  assert.deepEqual(big.sent.filter((m) => m.type === 'assistant_save').map((m) => Object.keys(m).sort()), [['greeting', 'lang', 'personality', 'type']], 'the page sends no voice');
  s.send({ type: 'assistant_save', voice: 'Kore', personality: 'Kind.', from: 'dashboard' }); await kept('personality', 'Kind.');
  assert.equal(saved().liveVoice, VOICE[lang], 'the saved voice stays');
  assert.deepEqual(big.errors, []);
  await big.close();
}));

// ---------- each system's pages ----------
if (browser) await Promise.all(LANGS.map(async (lang) => {
  const ctx = await browser.newContext({ viewport: { width: 560, height: 560 }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  ctx.setDefaultTimeout(60000);
  await p.addInitScript(() => { let f; Object.defineProperty(window, '__panel', { get: () => f, set: (g) => { f = (m) => { if (m.kind === 'state') window.sample = m.state; return g(m); }; } }); });
  await p.goto(`${new URL('panel/index.html', UI).href}?lang=${lang}`);
  await p.waitForSelector('.item .mark');
  for (const here of ['mac', 'win', 'linux']) {
    const mac = here === 'mac';
    await p.evaluate(([here, voiceMode]) => window.__panel({ kind: 'state', state: { ...window.sample, os: here, voiceMode } }), [here, mac ? 'live' : 'classic']);
    await p.click('#nav-speaking');
    assert.equal(await p.locator('[data-k^="voicemode:"]').count(), mac ? 2 : 0, `${here} (${lang}): Voice mode`);
    assert.equal(LIVE.test(await seen(p)), mac, `${here} (${lang}): Speaking`);
    // What's new, every page of it.
    await p.click('#nav-whatsnew'); await p.waitForSelector('#pane-whatsnew .wn');
    const first = p.locator('#pane-whatsnew [data-k$=":prev"]:not([disabled])');
    while (await first.count()) await first.click();
    let all = '';
    for (;;) {
      all += await p.innerText('#pane-whatsnew');
      const more = p.locator('#pane-whatsnew [data-k$=":next"]:not([disabled])');
      if (!await more.count()) break;
      await more.first().click();
    }
    assert.equal(LIVE.test(all.replace(NOT_OURS, '')), mac, `${here} (${lang}): What's new`);
    assert.ok(all.length > 1000 && all.includes('v1.0.0'), `every page was read, to 1.0.0 (${all.length})`);
  }
  await ctx.close();
  // The big window's Assistant page, with what each system's sidecar sends it.
  const big = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' }), d = await big.newPage(), answered = await previewed(d, 'assistant');
  for (const here of ['darwin', 'win32', 'linux']) {
    await d.goto(`${new URL('dashboard/index.html', UI).href}?lang=${lang}&page=assistant&reviews=0`); await answered(); await d.waitForSelector('#as-voice'); // the preview's own voices
    await d.evaluate((m) => window.__dashboard(m), { type: 'assistant', lang: 'en', personality: '', greeting: true, maxPersonality: 2000, ...assistantVoice({ liveVoice: 'Puck' }, 'Kore', GEMINI_VOICES.map((v) => ({ id: v.id, label: v.id, note: 'x' })), here) });
    await assistantPage(d, here === 'darwin', lang, `Assistant on ${here} (${lang})`);
  }
  await big.close();
  for (const here of ['win32', 'linux']) {
    const g = await browser.newContext({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' }), page = await g.newPage();
    await page.goto(`${new URL('onboarding/index.html', UI).href}?lang=${lang}&platform=${here}&step=3&voicemode=live&gemini=1`);
    await noPick(page, `the guide on ${here} (${lang})`);
    await page.goto(`${new URL('onboarding/index.html', UI).href}?lang=${lang}&platform=${here}&step=4&voicemode=live`);
    await page.waitForSelector('#step-voice:not([hidden]) #replies button');
    assert.doesNotMatch(await seen(page), LIVE, `the replies step on ${here} (${lang})`);
    await g.close();
  }
}));
await browser?.close();
killAll(); await Promise.all(gone); // one still closing writes its folder again after it is removed
console.log('live-platform tests: passed');
