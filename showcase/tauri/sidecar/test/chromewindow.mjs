// Shared by history-retention.test.mjs (not a test itself): the big window's real page (showcase/dashboard) in a real
// Chrome, tied to the real sidecar (scriptedmodel.mjs sidecar()) as the shell ties them. Bridged here, in place of
// main.rs and dashboard.rs: a page's message gets `from` and goes on to the sidecar's stdin; the sidecar's panel messages go
// to window.__dashboard, in order; {type:'dashboard'} stays with the "shell" (open: the last state again, or
// panel_open; collapse: the window closes with the panel up, so no panel_closed). No network, nothing downloaded.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const PAGE = new URL('../../../dashboard/index.html', import.meta.url).href;
const GUARD = fs.readFileSync(fileURLToPath(new URL('../../src-tauri/src/guard.rs', import.meta.url)), 'utf8');

/** Chrome, or null when it or playwright-core isn't there (BALU_REQUIRE_CHROME=1: an error instead). */
export async function chrome() {
  const need = process.env.BALU_REQUIRE_CHROME === '1';
  const file = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f));
  const pw = await import('playwright-core').catch(() => null);
  const why = !file ? 'no Google Chrome or Chromium found (set CHROME_PATH to use one)' : !pw ? 'playwright-core is not installed' : '';
  if (why) { if (need) throw new Error(`BALU_REQUIRE_CHROME=1 and ${why}`); console.log(`SKIP (real Chrome part not run): ${why}`); return null; }
  return (pw.chromium ?? pw.default.chromium).launch({ executablePath: file, headless: true, args: ['--allow-file-access-from-files'] });
}

/** The big window on that sidecar: { page, sent, hold(), release(), collapsed }. hold keeps the sidecar's messages back
 *  (a slow sidecar); release lets them through. */
export async function bigWindow(browser, s, { lang = 'en' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage(), w = { page, sent: [], errors: [], collapsed: false };
  page.on('pageerror', (e) => w.errors.push(e.message));
  let held = null, at = s.out.length, line = Promise.resolve();
  const give = (msg) => { line = line.then(() => page.evaluate((m) => window.__dashboard?.(m), msg)).catch(() => {}); };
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
    s.send({ ...msg, from: 'dashboard' });
  });
  await page.addInitScript((l) => {
    window.JARVIS_LANG = l;
    window.__TAURI__ = { core: { invoke: async (cmd, a) => { if (cmd === 'sidecar_send') window.__shell(a.msg); return null; } } };
  }, lang);
  const pump = setInterval(() => {
    for (; at < s.out.length; at++) if (s.out[at].type === 'panel') { if (held) held.push(s.out[at].msg); else give(s.out[at].msg); }
  }, 5);
  w.hold = () => { held = []; };
  w.release = () => { const h = held ?? []; held = null; h.forEach(give); return h; };
  w.close = async () => { clearInterval(pump); await ctx.close().catch(() => {}); };
  await page.goto(PAGE);
  await page.waitForSelector('#nav-history');
  return w;
}
