// Nobody who gave me another name is told to say "Hey Balu": it doesn't wake me then. What's new (every page of the list), What
// Balu does (every item, on each computer), the tour's steps about the wake word in every state, Listening > Hands-free and
// the setup guide, in both languages, read as they show: with the name "Assistente", with the longest one wakename.mjs
// takes (nothing cut, nothing off its line) and with my own, where every word is the one of before. The real pages (their
// previews) in a real Chrome. No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. Pictures: BALU_SHOTS=<folder>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';
import { cleanWakeName } from '../wakename.mjs';

const at = (p) => new URL(`../../../${p}`, import.meta.url), SHOTS = process.env.BALU_SHOTS;
const NAME = 'Assistente', LONG = `W${'wm'.repeat(9)}w`; // 20 of the widest letters
assert.deepEqual([cleanWakeName(NAME).name, cleanWakeName(LONG).name, cleanWakeName(`${LONG}w`).ok], [NAME, LONG, false], 'names the app takes, the second as long as they get');
// The one item of What's new that may say it, in the file since before 1.0.0 (the page starts there): news of when my name
// was all there was, "instead of Hey Balu". Any other takes {wake}.
const PAST = { 'whatsnew.json': 'Your own wake word', 'whatsnew.pt-BR.json': 'Sua própria palavra de ativação' };
const FIXED = /(hey|ei|hi|oi)[\s,]*balu\b/i;
// With my own name, the words of 1.3.1 before this: kept here letter by letter.
const BEFORE = {
  en: {
    news: ['Hey Balu, every time', 'Call me several times in a row: I open whenever you say "Hey Balu".'],
    item: 'Say “Hey Balu” and then your request, without touching the keyboard. The microphone stays open while it is on, even after a long silence.',
    mac: 'Say “Hey Balu” and then your request, without touching the keyboard; in Live mode, the call opens right away. The microphone stays open while it is on, even after a long silence.',
    say: '“Hey Balu, what time is it in Lisbon?”', line: 'Say “Hey Balu” to talk. The mic stays open while this is on.',
  },
  pt: {
    news: ['Ei Balu, toda vez', 'Me chame várias vezes seguidas: eu abro sempre que você disser "Ei Balu".'],
    item: 'Diga “Ei Balu” e depois o seu pedido, sem tocar no teclado. O microfone fica aberto enquanto ela estiver ligada, mesmo depois de muito silêncio.',
    mac: 'Diga “Ei Balu” e depois o seu pedido, sem tocar no teclado; no modo Ao vivo, a conversa abre na hora. O microfone fica aberto enquanto ela estiver ligada, mesmo depois de muito silêncio.',
    say: '“Ei Balu, que horas são em Lisboa?”', line: 'Diga “Ei Balu”. O microfone fica aberto enquanto esta opção estiver ligada.',
  },
};
const failed = [];
const check = async (name, f) => { try { await f(); console.log(`ok   ${name}`); } catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 14).join('\n     ')}`); } };

await check("What's new, the whole file: only the old item names me", () => {
  for (const [f, title] of Object.entries(PAST)) {
    const items = JSON.parse(fs.readFileSync(at(`panel/${f}`), 'utf8')).updates.flatMap((u) => u.items);
    assert.deepEqual(items.filter((i) => FIXED.test(`${i.title} ${i.text}`)).map((i) => i.title), [title], f);
  }
});
const browser = await chrome();
if (!browser) process.exit(failed.length ? 1 : 0);

// The page with that name in the state it is sent (the setup guide's own is state.wakeName, as the sidecar has it to send).
async function open(url, fn, size, wake) {
  const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
  page.setDefaultTimeout(20000);
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.addInitScript(([f, name]) => {
    let real; window.__more = {};
    Object.defineProperty(window, f, { configurable: true, get: () => real && ((m) => {
      if (m.kind !== 'state') return real(m);
      if (f === '__onboard') return real({ ...m, wakeName: name });
      const x = window.__more, s = m.state; window.__sent = s;
      real({ ...m, state: { ...s, ...x.state, voice: { ...s.voice, wake: true, wakeWord: false, wakeName: name, ...x.voice }, tour: { ...s.tour, ...x.tour, conds: { ...s.tour.conds, wake: true, ...x.conds } } } });
    }), set: (v) => { real = v; } });
  }, [fn, wake]);
  await page.goto(url); await page.evaluate(() => document.fonts.ready);
  return page;
}
const panel = (lang, wake, query) => open(`${at('panel/index.html')}?lang=${lang}&v=1.3.1&${query}`, '__panel', { width: 560, height: 560 }, wake); // main.rs PANEL_W, PANEL_H
const state = (page, more) => page.evaluate((x) => { document.activeElement?.blur(); /* typing holds the page as it is */ window.__more = x; window.__panel({ kind: 'state', state: window.__sent }); }, more);

// Every line shown in there, with the words of its hints and labels; and what of the name is cut or off its line.
const read = (page, sel, name) => page.evaluate(([q, wake]) => {
  const root = document.querySelector(q), out = [], bad = [], shown = (e) => e.getClientRects().length > 0;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = walk.currentNode; n; n = walk.nextNode()) {
    const e = n.nodeType === 3 ? n.parentElement : n;
    if (!shown(e)) continue;
    if (n.nodeType === 1) { for (const a of ['data-tip', 'aria-label', 'title', 'placeholder', 'value']) if (n.getAttribute(a)) out.push(n.getAttribute(a)); continue; }
    if (!n.data.trim() || e.closest('#quip')) continue; // written letter by letter
    out.push(n.data.trim());
    if (!n.data.includes(wake) || e.closest('.sr-only')) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) for (let p = e; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p), x = p.getBoundingClientRect();
      if (p === e || s.overflowX !== 'visible') if (b.left < x.left - 1 || b.right > x.right + 1) bad.push(`off its line in ${p.id || p.className}: ${n.data}`);
      if (/hidden|clip/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) bad.push(`cut in ${p.id || p.className}: ${n.data}`);
    }
  }
  return { out, bad: [...new Set(bad)] };
}, [sel, name]);

const SCREENS = {
  // Each page of the list, from the first to the last.
  "What's new": async (lang, wake, see) => {
    const page = await panel(lang, wake, 'tab=whatsnew');
    await page.waitForSelector('#pane-whatsnew .wn');
    for (;;) {
      await page.waitForTimeout(120); // the rows that fit are counted once drawn
      await see(page, '#pane-whatsnew');
      const more = page.locator('#pane-whatsnew [data-k$=":next"]:not([disabled])');
      if (!await more.count()) break;
      await more.click();
    }
    return page;
  },
  'What Balu does': async (lang, wake, see) => {
    const page = await panel(lang, wake, 'tab=catalog');
    for (const [platform, voiceMode] of [['mac', 'classic'], ['mac', 'live'], ['windows', 'classic'], ['linux', 'classic']]) {
      await state(page, { state: { voiceMode }, tour: { platform }, conds: { live: voiceMode === 'live' } });
      await page.locator('[data-item="wake-word"] .bt-say').waitFor();
      await see(page, '#pane-catalog');
    }
    return page;
  },
  "the tour's steps": async (lang, wake, see) => {
    const page = await panel(lang, wake, 'tab=catalog');
    await state(page, {}); await page.click('[data-tour="see:wake-word"]');
    const states = [{}, { voice: { wakeWord: true } }, { voice: { wakeWord: true, paused: true } }, { voice: { on: false } }, { voice: { download: { status: 'downloading', pct: 3, size: '1 GB' } } },
      ...[false, true].flatMap((geminiKey) => [false, true].map((wakeWord) => ({ state: { voiceMode: 'live', geminiKey }, voice: { wakeWord } })))];
    for (const x of states) { await state(page, x); await page.locator('.bt-card:not([hidden])').waitFor(); await see(page, '.bt-card'); }
    await state(page, {}); await page.locator('.bt-card [data-tour="next"]').click();
    for (const x of states) { await state(page, x); await see(page, '.bt-card'); }
    return page;
  },
  'Listening > Hands-free': async (lang, wake, see) => {
    const page = await panel(lang, wake, 'tab=listening');
    await page.click('#pane-listening .tab:nth-child(2)');
    for (const voice of [{}, { wakeWord: true }, { on: false }]) { await state(page, { voice }); await see(page, '#pane-listening'); }
    return page;
  },
  'the setup guide': async (lang, wake, see) => {
    let page;
    for (const step of ['welcome', 'perms', 'ai', 'voice', 'looks', 'keys', 'find']) {
      await page?.close();
      page = await open(`${at('onboarding/index.html')}?lang=${lang}&step=${step}&granted=1&replies=voice&fish=1`, '__onboard', { width: 780, height: 540 }, wake);
      await page.waitForFunction(() => [...document.querySelectorAll('.step')].some((s) => !s.hidden) && document.querySelector('#progress li')); await page.waitForTimeout(300);
      if (step === 'voice') await page.locator('#wake-row').waitFor();
      if (step === 'perms') await page.locator('#perm-screen.granted').waitFor(); // it takes its test picture first
      await see(page, 'body');
    }
    return page;
  },
};

await Promise.all(['pt', 'en'].map(async (lang) => { for (const [screen, visit] of Object.entries(SCREENS)) {
  const said = async (wake) => {
    const all = [], bad = [];
    const page = await visit(lang, wake, async (p, sel) => { const r = await read(p, sel, wake); all.push(r.out); bad.push(...r.bad); });
    assert.deepEqual(page.errors, [], 'no errors on the page'); await page.close();
    return { all, lines: all.flat(), bad: [...new Set(bad)] };
  };
  const mine = {};
  await check(`${screen}, ${lang}: my own name says what it always did`, async () => {
    Object.assign(mine, await said('Balu'));
    const B = BEFORE[lang], has = (t) => assert.ok(mine.lines.some((l) => l === t), `not there: ${t}`);
    if (screen === "What's new") B.news.forEach(has);
    if (screen === 'What Balu does') { has(B.item); has(B.mac); assert.ok(mine.lines.some((l) => l.endsWith(B.say)), B.say); }
    if (screen === 'Listening > Hands-free' || screen === 'the setup guide') has(B.line);
    assert.ok(!mine.lines.some((l) => l.includes('{wake}')));
  });
  await check(`${screen}, ${lang}: called ${NAME}, that is the name to say`, async () => {
    const { all, lines, bad } = await said(NAME);
    assert.deepEqual([...new Set(lines.filter((l) => FIXED.test(l) || l.includes('{wake}')))], [], 'still says my own name');
    assert.ok(lines.some((l) => l.includes(`${lang === 'pt' ? 'Ei' : 'Hey'} ${NAME}`)), 'and says the new one');
    // Only the name changes. (What's new may fit another number of rows to a page: its lines, not its pages.)
    const rows = (x) => (screen === "What's new" ? [...new Set(x.flat())].filter((l) => !/\d+ \/ \d+|\d+ (de|of) \d+/.test(l)) : x);
    assert.deepEqual(JSON.parse(JSON.stringify(rows(all)).replaceAll(`Ei ${NAME}`, 'Ei Balu').replaceAll(`Hey ${NAME}`, 'Hey Balu')), rows(mine.all ?? []));
    assert.deepEqual(bad, []);
  });
  await check(`${screen}, ${lang}: the longest name fits`, async () => {
    const { lines, bad } = await said(LONG);
    assert.ok(lines.some((l) => l.includes(LONG))); assert.deepEqual(bad, []);
  });
  if (SHOTS && ["What's new", 'What Balu does'].includes(screen)) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const news = screen === "What's new", page = await panel(lang, NAME, `tab=${news ? 'whatsnew' : 'catalog'}`);
    await state(page, {});
    if (!news) await page.locator('[data-item="wake-word"]').evaluate((n) => n.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, `${news ? 'novidades' : 'o-que-faz'}-${lang}.png`) }); await page.close();
  }
} }));
await browser.close();
if (failed.length) { console.error(`${failed.length} failed`); process.exit(1); }
console.log('wake-name-words tests: passed');
