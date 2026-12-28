// Shared by history-retention.test.mjs and others (not a test itself): the big window's real page (showcase/dashboard),
// or the compact panel's (showcase/panel), in a real Chrome, tied to the real sidecar (scriptedmodel.mjs sidecar()) as the shell ties them. Bridged here, in place of
// main.rs and dashboard.rs: a page's message gets `from` and goes on to the sidecar's stdin; the sidecar's panel messages go
// to window.__dashboard, in order; {type:'dashboard'} stays with the "shell" (open: the last state again, or
// panel_open; collapse: the window closes with the panel up, so no panel_closed). The panel hides when it asks to, as
// main.rs hide_panel does. No network, nothing downloaded.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const PAGE = new URL('../../../dashboard/index.html', import.meta.url).href;
const PANEL = new URL('../../../panel/index.html', import.meta.url).href;
const GUARD = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/src/guard.rs', import.meta.url)), 'utf8');

/** Chrome, or null when it or playwright-core isn't there (BALU_REQUIRE_CHROME=1: an error instead). */
export async function chrome() {
  const need = process.env.BALU_REQUIRE_CHROME === '1';
  const file = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f));
  const pw = await import('playwright-core').catch(() => null);
  const why = !file ? 'no Google Chrome or Chromium found (set CHROME_PATH to use one)' : !pw ? 'playwright-core is not installed' : '';
  if (why) { if (need) throw new Error(`BALU_REQUIRE_CHROME=1 and ${why}`); console.log(`SKIP (real Chrome part not run): ${why}`); return null; }
  return (pw.chromium ?? pw.default.chromium).launch({ executablePath: file, headless: true, timeout: 120000, args: ['--allow-file-access-from-files'] });
}

/** The big window's page on its own, with no sidecar: its preview says what is on the page twice, answering the opening and
 *  then the page itself. Call it before the page is opened: what comes back resolves once both came, each time it is
 *  opened, so what a test tells the page from there on is the last word. kind: 'assistant', 'connections' or 'home'. */
export async function previewed(page, kind) {
  await page.addInitScript((k) => { let f; window.__answers = 0; Object.defineProperty(window, '__dashboard', { configurable: true, get: () => f, set: (g) => { f = (m) => { g(m); if ((m?.kind ?? m?.type) === k) window.__answers++; }; } }); }, kind);
  return () => page.waitForFunction(() => window.__answers >= 2);
}

/** The big window on that sidecar: { page, sent, hold(), release(), collapsed }. hold keeps the sidecar's messages back
 *  (a slow sidecar); release lets them through. */
export const bigWindow = (browser, s, o = {}) => open(browser, s, { ...o, url: PAGE, to: '__dashboard', from: 'dashboard', size: { width: 1200, height: 760 }, ready: '#nav-history' });

/** The compact panel on that sidecar, the same way, plus hidden and show() (the icon again). */
export async function panelWindow(browser, s, o = {}) {
  const w = await open(browser, s, { ...o, url: PANEL, to: '__panel', from: 'panel', size: { width: 560, height: 560 }, ready: '#nav-general' }); // main.rs PANEL_W, PANEL_H
  w.show = async () => { w.hidden = false; await w.page.evaluate(() => window.__panelOpen()); s.send({ type: 'panel_open' }); };
  return w;
}

async function open(browser, s, { lang = 'en', url, to, from, size, ready }) {
  const ctx = await browser.newContext({ viewport: size, reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(120000); // only ends a test that hangs: a page can take half a minute on a busy computer
  const page = await ctx.newPage(), w = { page, sent: [], errors: [], collapsed: false, hidden: false };
  page.on('pageerror', (e) => w.errors.push(e.message));
  let held = null, at = s.out.length, line = Promise.resolve();
  const give = (msg) => { line = line.then(() => page.evaluate(([f, m]) => window[f]?.(m), [to, msg])).catch(() => {}); };
  await page.exposeFunction('__shell', (msg) => {
    w.sent.push(msg);
    if (!GUARD.includes(`"${msg.type}"`)) { w.errors.push(`guard.rs drops ${msg.type}`); return; }
    if (msg.type === 'dashboard') {
      if (msg.action === 'open') {
        const kept = s.out.findLast((m) => m.type === 'panel' && m.msg?.kind === 'state');
        if (kept) give(kept.msg);
        s.send({ type: 'panel_open' });
      } else if (msg.action === 'collapse') { w.collapsed = true; setTimeout(() => w.close(), 20); }
      return;
    }
    s.send({ ...msg, from });
  });
  await page.exposeFunction('__hide', async () => {
    if (w.hidden) return;
    w.hidden = true;
    await page.evaluate(() => window.__panelShut());
    s.send({ type: 'panel_closed', why: 'panel' });
  });
  await page.addInitScript((l) => {
    window.JARVIS_LANG = l;
    window.__TAURI__ = { core: { invoke: async (cmd, a) => { if (cmd === 'sidecar_send') window.__shell(a.msg); if (cmd === 'panel_hide') window.__hide(); return null; } } };
  }, lang);
  const pump = setInterval(() => {
    for (; at < s.out.length; at++) if (s.out[at].type === 'panel') { if (held) held.push(s.out[at].msg); else give(s.out[at].msg); }
  }, 5);
  w.hold = () => (held = []); // what it keeps back, as it comes
  w.release = () => { const h = held ?? []; held = null; h.forEach(give); return h; };
  w.close = async () => { clearInterval(pump); await ctx.close().catch(() => {}); };
  await page.goto(url);
  await page.waitForSelector(ready);
  return w;
}
