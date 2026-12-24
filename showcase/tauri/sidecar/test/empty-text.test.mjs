// Nothing empty shows as text: "null", "undefined" or "false" on screen means an empty child reached append (or
// replaceChildren), which writes it as text. The real pages (the big window, the panel and the first setup) in a real
// Chrome, on their browser previews' sample data, every page and step in several states and both languages; and the big
// window before anything came from the sidecar. Then each file's own element builder, given empty children.
// It needs Google Chrome and playwright-core: without either it prints SKIP and passes, or fails with
// BALU_REQUIRE_CHROME=1. BALU_SHOTS=folder keeps pictures of Connections. No network. Run: node test/empty-text.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const SHOW = new URL('../../../', import.meta.url);
const url = (page, q = {}) => { const u = new URL(`${page}/index.html`, SHOW); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); return u.href; };
const browser = await chrome();
if (!browser) process.exit(0);

// Runs in the page: clicks through `steps` (selectors; each visible match is clicked, one by one) and gives the texts with
// a loose empty word: on their own or glued to others in a text, and in the attributes read out or shown.
const walk = async (steps) => {
  const bad = /\b(?:null|undefined|NaN)\b|\[object |^(?:null|undefined|false|true)+$/, out = new Set();
  let seen = 0, at = '';
  const shown = (e) => e.getClientRects().length > 0;
  const look = async () => {
    await new Promise((r) => setTimeout(r, 40));
    seen++;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (bad.test(n.data.trim()) && !n.parentElement.closest('script, style')) out.add(`${at} "${n.data.trim().slice(0, 80)}" in #${n.parentElement.closest('[id]')?.id}`);
    }
    for (const e of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) {
      for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (bad.test(e.getAttribute(a) ?? '')) out.add(`${at} ${a}="${e.getAttribute(a)}" on #${e.id}`);
    }
  };
  const go = async ([sel, ...rest], where) => {
    if (!sel) return;
    for (let i = 0; i < document.querySelectorAll(sel).length; i++) {
      const e = document.querySelectorAll(sel)[i];
      if (!shown(e)) continue;
      at = `${where} > ${e.id || e.textContent.trim()}`;
      e.click(); await look(); await go(rest, at);
    }
  };
  await look(); await go(steps, '');
  return { seen, out: [...out] };
};
const wrong = [], views = [];
let seen = 0;
const add = (size, page, q, steps = [], more = {}) => views.push({ size, page, q, steps, ...more });
async function view({ size, page, q, steps, tauri, shot }) {
  const ctx = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
  const p = await ctx.newPage(), where = `${page} ${new URLSearchParams(q)}${tauri ? ' (nothing came yet)' : ''}`;
  p.on('pageerror', (e) => wrong.push(`${where}: ${e.message}`));
  // As in the app before the sidecar answers: what the page sends goes nowhere.
  if (tauri) await p.addInitScript(() => { window.__TAURI__ = { core: { invoke: async () => null } }; });
  await p.goto(url(page, q));
  await p.waitForTimeout(250); // the sample data comes within 120 ms
  const r = await p.evaluate(walk, steps);
  seen += r.seen;
  for (const t of r.out) wrong.push(`${where}${t}`);
  if (shot && process.env.BALU_SHOTS) await p.evaluate(() => { for (const e of document.querySelectorAll('*')) if (e.contains(document.querySelector('#page-connections'))) e.scrollTop = 1e6; });
  if (shot && process.env.BALU_SHOTS) await p.screenshot({ path: path.join(process.env.BALU_SHOTS, `${shot}.png`) });
  await ctx.close();
}

const BIG = { width: 1200, height: 760 }, SMALL = { width: 960, height: 620 }, PANEL = { width: 520, height: 640 }, GUIDE = { width: 860, height: 620 };
// ---------- the big window ----------
const PAGES = [...fs.readFileSync(new URL('dashboard/dashboard.js', SHOW), 'utf8').match(/const PAGES = \{[\s\S]*?\n {2}\};/)[0].matchAll(/^ {4}(\w+): \{/gm)].map((m) => m[1]);
assert.ok(PAGES.length >= 7 && PAGES.includes('connections'), 'the pages are read from the code');
const NAV = [PAGES.map((id) => `#nav-${id}`).join(', ')];
for (const lang of ['pt', 'en']) {
  add(BIG, 'dashboard', { lang, page: 'home' }, NAV);
  add(BIG, 'dashboard', { lang, page: 'connections' }, [], { shot: `connections-${lang}` });
  add(SMALL, 'dashboard', { lang, page: 'connections' }, [], { shot: `connections-${lang}-960` });
}
for (const more of [{ empty: '' }, { nokey: '' }, { bridge: '' }, { nohome: '', voiceoff: '', reviews: '0' }, { paused: '', reviews: '1' }, { controlling: '' }]) add(BIG, 'dashboard', { lang: 'en', page: 'home', ...more }, NAV);
add(BIG, 'dashboard', { lang: 'en', page: 'home' }, NAV, { tauri: true });
// ---------- the panel ----------
const TABS = ['[id^="nav-"]', '.pane:not([hidden]) [role="tab"]']; // the pages, and the tabs inside one (Abilities, Memory)
for (const more of [{ lang: 'pt' }, {}, { empty: '' }, { many: '', busy: '' }, { local: '', update: '1', updates: 'on' }, { problem: '', update: 'failed' }, { studio: 'on', tts: 'gemini', shared: '' }, { voiceoff: '', nokeys: '', paused: '' }]) add(PANEL, 'panel', { lang: 'en', ...more }, TABS);
// ---------- the first setup ----------
const STEPS = [...fs.readFileSync(new URL('onboarding/index.html', SHOW), 'utf8').matchAll(/<section class="step" id="step-(\w+)"/g)].map((m) => m[1]);
assert.ok(STEPS.length >= 11 && STEPS.includes('personalize'), 'the steps are read from the page');
for (const step of STEPS) {
  add(GUIDE, 'onboarding', { lang: 'pt', step, platform: 'win32', model: 'error', replies: 'voice' });
  add(GUIDE, 'onboarding', { lang: 'en', step, granted: '1', claude: '1', gemini: '1', voicemode: 'live' });
}
add(GUIDE, 'onboarding', { lang: 'en', mode: 'chat' });

const queue = [...views];
await Promise.all([1, 2, 3].map(async () => { while (queue.length) await view(queue.shift()); }));
assert.deepEqual(wrong, [], 'no loose empty word on any page');

// ---------- each file's element builder ----------
const p = await browser.newPage();
for (const [file, end] of [['dashboard/dashboard.js', /^ {2}\};$/m], ['panel/panel.js', /^ {2}\};$/m], ['onboarding/onboarding.js', /\n/]]) {
  const src = fs.readFileSync(new URL(file, SHOW), 'utf8'), at = src.indexOf('  const el = ('), rest = src.slice(at);
  const helper = src.match(/^ {2}const filled = .*$/m)?.[0] ?? '';
  const got = await p.evaluate((code) => new Function(`${code}\nreturn el('p', {}, 'a', null, undefined, false, 'b').textContent;`)(), `${helper}\n${rest.slice(0, rest.search(end))}${end.source.includes('}') ? '\n  };' : ''}`);
  assert.equal(got, 'ab', `${file}: empty children are left out`);
}
await browser.close();
console.log(`empty-text.test.mjs passed (${seen} views)`);
