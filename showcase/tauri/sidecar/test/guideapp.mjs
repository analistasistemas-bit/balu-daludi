// The setup guide against the real app, for guide-short and guide-resume: the real sidecar taking itself for a Mac (temp
// home, scripted model on localhost, no key) tied to the real guide in a real Chrome, as main.rs ties them. No Chrome:
// skipped, or fails with BALU_REQUIRE_CHROME=1.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { chrome } from './chromewindow.mjs';
import { killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const PAGE = new URL('../../../onboarding/index.html', import.meta.url).href;
export const NEEDED = ['welcome', 'perms', 'ai', 'voice', 'chat', 'find', 'personalize'], MORE = ['looks', 'keys', 'secondbrain', 'demo'];
export const T = {
  en: { id: 'en', put: 'Do it later', later: 'Later', now: 'Now', live: /^Here I am! Tap Control \+ Option to start a call, or/, classic: /^Here I am! Hold Control \+ Option to talk, or/, cost: /billed to your own Fish Audio account/, step: (n, of) => new RegExp(`^Step ${n} of ${of}: `) },
  pt: { id: 'pt-BR', put: 'Fazer depois', later: 'Depois', now: 'Agora', live: /^Estou aqui! Toque Control \+ Option para abrir a chamada, ou/, classic: /^Estou aqui! Segure Control \+ Option para falar, ou/, cost: /cobradas na sua conta do Fish Audio/, step: (n, of) => new RegExp(`^Passo ${n} de ${of}: `) },
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-guide-short-'));
process.on('exit', () => { killAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
const mac = path.join(tmp, 'mac.mjs');
fs.writeFileSync(mac, "Object.defineProperty(process, 'platform', { value: 'darwin' });\ndelete process.env.NODE_OPTIONS;\n");
const browser = await chrome();
if (!browser) process.exit(0);
export const model = await scriptedModel();
const failed = [];
export const until = async (f, what, ms = 20000) => { let v; for (const end = Date.now() + ms; Date.now() < end; await settle(25)) if ((v = await f())) return v; assert.fail(`timed out: ${what}`); };

/** The app started with those settings: its guide, once open() draws it. */
async function app(lang, settings, withAI) {
  const s = await sidecar({ prefix: 'balu-guide-short-home-', settings: { setupVersion: 2, introDone: false, voice: true, appLang: T[lang].id, ...settings }, env: { JARVIS_LANG: T[lang].id, NODE_OPTIONS: `--import=${pathToFileURL(mac).href}` } });
  if (withAI) await ready(s, model.baseUrl); else await s.next((m) => m.type === 'keybinds', 'the start', 0);
  const a = {
    s, calls: [], sent: [], errors: [],
    config: () => JSON.parse(fs.readFileSync(path.join(s.home, 'data', APP_FOLDER, 'Data', 'settings.json'), 'utf8')),
    saved: (f, what) => until(() => { try { return f(a.config()); } catch { return false; } }, `${what} is saved`),
    async open() {
      await a.ctx?.close();
      a.ctx = await browser.newContext({ viewport: { width: 780, height: 540 }, reducedMotion: 'reduce' }); // main.rs, the guide's window
      const page = a.page = await a.ctx.newPage();
      page.setDefaultTimeout(60000);
      page.on('pageerror', (e) => a.errors.push(e.message));
      await page.exposeFunction('__shell', (cmd, args) => { if (cmd !== 'sidecar_send') { a.calls.push([cmd, args]); return; } a.sent.push(args.msg); s.send({ ...args.msg, from: 'onboarding' }); });
      await page.addInitScript((l) => {
        window.JARVIS_LANG = l;
        window.__TAURI__ = { core: { invoke: async (c, x) => { window.__shell(c, x); return c === 'perm_status' ? { mic: 'unknown', speech: 'granted', speechNeeded: false, screen: 'unknown', accessibility: 'unknown' } : null; } } };
      }, T[lang].id);
      clearInterval(a.pump);
      let at = s.out.length;
      a.pump = setInterval(() => { for (; at < s.out.length; at++) if (s.out[at].type === 'onboard') page.evaluate((m) => window.__onboard?.(m), s.out[at].msg).catch(() => {}); }, 15);
      await page.goto(PAGE);
      return a.step();
    },
    look: () => a.page.evaluate(() => {
      const s = [...document.querySelectorAll('section.step')].filter((x) => !x.hidden), t = (id) => { const e = document.getElementById(id); return e.hidden ? null : e.textContent.trim(); };
      return { steps: s.map((x) => x.id.slice(5)), title: s[0]?.querySelector('h1').textContent.trim(), name: t('step-name'), next: t('next'), off: document.getElementById('next').disabled, skip: t('skip'), bar: document.querySelectorAll('#progress li').length };
    }),
    step: async (not) => { await a.page.waitForFunction((n) => { const s = [...document.querySelectorAll('section.step')].filter((x) => !x.hidden); return s.length === 1 && s[0].id !== `step-${n}` && document.getElementById('step-name').textContent; }, not); const l = await a.look(); assert.equal(l.steps.length, 1); assert.ok(l.title, 'the step has a title'); return l.steps[0]; },
    /** Out of this step by its own buttons; → the next one, or null when the guide ended. now: what to pick at the choice. */
    async on(name, now) {
      const l = await a.look();
      if (name === 'personalize') { assert.deepEqual([l.next, l.skip], [T[lang].now, T[lang].later]); await a.page.click(now ? '#next' : '#skip'); if (!now) return null; } else if (name === 'chat') {
        // Its first words are there to be answered; the rest of the questions can be left out.
        if (!l.skip) assert.fail('the questions can be skipped');
        await a.page.click('#skip'); await a.page.click('#next');
      } else await a.page.click(l.off ? '#skip' : '#next');
      if (await until(async () => a.sent.some((m) => m.type === 'ob_done') || (await a.look()).steps[0] !== name, `on from ${name}`) && a.sent.some((m) => m.type === 'ob_done')) return null;
      return a.step(name);
    },
    async close() { clearInterval(a.pump); await a.ctx?.close().catch(() => {}); s.child.kill(); await until(() => s.child.exitCode != null || s.child.signalCode, 'the app closes'); fs.rmSync(s.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); },
  };
  return a;
}
export async function check(name, f) {
  const open = [];
  try { await f(async (...x) => { const a = await app(...x); open.push(a); return a; }); for (const a of open) assert.deepEqual(a.errors, [], 'no error in the page'); console.log(`ok   ${name}`); }
  catch (e) { failed.push(name); console.error(`FAIL ${name}\n     ${String(e.stack).split('\n').slice(0, 14).join('\n     ')}`); }
  finally { for (const a of open) await a.close().catch(() => {}); }
}
export const walk = async (a, at, now) => { const seen = []; for (let n = at; n; n = await a.on(n, now)) { seen.push(n); assert.ok(seen.length < 20, `goes round: ${seen}`); } return seen; };
/** Three at a time, then the verdict. */
export async function run(jobs, name) {
  let i = 0;
  await Promise.all([1, 2, 3].map(async () => { while (i < jobs.length) await jobs[i++](); }));
  await browser.close(); model.close();
  assert.deepEqual(failed, []);
  console.log(`${name} passed`);
  process.exit(0);
}
