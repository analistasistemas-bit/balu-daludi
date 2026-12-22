// The app's own lines (a mic without sound, an error, …) stay up long enough to be read when no voice reads them out:
// 60 ms a letter, 6 seconds at least, in the bubble and in the capsule, in both languages. The capsule used to fold as
// the take without words ended, right after saying why; the bubble went in under 3 seconds. A line read out and the
// model's replies keep their own time. The real overlay (desktop.html) in a real Chrome, on a clock the test moves.
// No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. No network. Pictures: BALU_SHOTS=<folder>. Run: npm test
import assert from 'node:assert/strict';
import path from 'node:path';
import { chrome } from './chromewindow.mjs';

const browser = await chrome();
if (!browser) process.exit(0);
const MIC = {
  en: "I'm not getting any sound from the microphone AirPods Pro. Pick another in Listening > Microphone.",
  'pt-BR': 'Não estou recebendo som do microfone AirPods Pro. Escolha outro em Escuta > Microfone.',
};
const wrong = [], STEP = 200;
for (const [lang, text] of Object.entries(MIC)) for (const capsule of [false, true]) {
  const where = `${lang}, ${capsule ? 'capsule' : 'bubble'}`;
  const page = await browser.newPage({ viewport: { width: 1000, height: 560 }, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => wrong.push(`${where}: ${e.message}`));
  await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async () => null } }; }, lang);
  await page.clock.install({ time: new Date('2026-01-05T10:00:00') });
  await page.goto(new URL('../../../desktop.html', import.meta.url).href);
  await page.waitForFunction(() => window.__jarvisHost && window.Jarvis?.tiles?.some((t) => t.creature?.agent));
  await page.evaluate(() => window.__jarvisPtr(500, 280));
  await page.clock.pauseAt(new Date('2026-01-05T10:05:00'));
  const host = (...ms) => page.evaluate((l) => l.forEach((m) => window.__jarvisHost(m)), ms);
  if (capsule) await host({ kind: 'notch', on: true });
  /** Whether that text is up, whole. */
  const up = (t) => page.evaluate(([t, capsule]) => {
    const flat = (s) => String(s ?? '').replace(/[\s\u200b]+/g, ' ').trim();
    if (capsule) return !!Jarvis.notch.active && flat(document.querySelector('.nc-text').textContent) === flat(t);
    const b = Jarvis.tiles.find((x) => x.creature?.agent).creature.agent.bubble;
    return !!b && !b.closing && b.shown >= b.text.length && flat(b.text) === flat(t);
  }, [t, capsule]);
  const voice = (on) => page.evaluate((v) => { Object.assign(Jarvis.voiceOut, { playing: () => v, level: () => (v ? 0.4 : 0), samples: () => null, feel: () => null }); }, on);
  /** How long that text stays up once it's all written, in ms (0: it never was). */
  const stays = async (t, during) => {
    for (let i = 0; i < 40 && !(await up(t)); i++) await page.clock.runFor(STEP);
    if (!(await up(t))) return 0;
    await during?.();
    let ms = 0;
    while (ms < 30000 && await up(t)) { await page.clock.runFor(STEP); ms += STEP; }
    await page.clock.runFor(3000);
    return ms;
  };
  const check = (what, got, least, most) => { if (got < least || got > most) wrong.push(`${where}: ${what} stayed ${got} ms, not ${Math.round(least)} to ${Math.round(most)}`); else console.log(`ok   ${where}: ${what} (${got} ms)`); };
  const read = (t) => [Math.max(6000, t.length * 60) - STEP, Math.max(6000, t.length * 60) + 3 * STEP];
  // Today's time for words read out, or the model's.
  const usual = (t) => { const n = capsule ? Math.min(14000, Math.max(3000, t.split(/\s+/).length * 320)) : Math.min(4500, Math.max(1300, 1100 + t.length * 15)); return [n - STEP, n + 3 * STEP]; };

  // As the voice helper sends it: the take opens, no mic sends sound (said), the take ends without words.
  await host({ kind: 'voice', type: 'state', state: 'listening' });
  await page.clock.runFor(1500);
  await host({ kind: 'say', text, mood: 'concerned' }, { kind: 'voice', type: 'state', state: 'idle' });
  check('the mic line', await stays(text, async () => {
    if (!process.env.BALU_SHOTS) return;
    for (const s of [0, 3, 5]) { if (s) await page.clock.runFor(s === 3 ? 3000 : 2000); await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `mic-${capsule ? 'capsule' : 'bubble'}-${lang.slice(0, 2)}-${s}s.png`) }); }
  }), ...(process.env.BALU_SHOTS ? [0, 1e9] : read(text)));
  await host({ kind: 'say', text: 'Ok.', mood: 'happy' });
  check('a short line', await stays('Ok.'), ...read('Ok.'));
  await host({ kind: 'agent', e: { type: 'error', message: text } });
  check('an error', await stays(text), ...read(text));
  // Read out: the voice plays for 4 s, and then it's today's time.
  await host({ kind: 'say', text, mood: 'concerned' });
  const heard = await stays(text, async () => { await voice(true); await page.clock.runFor(4000); await voice(false); });
  check('the mic line read out, after the voice,', heard, ...usual(text));
  // The model's reply: today's time, unchanged.
  await host({ kind: 'agent', e: { type: 'start' } }, { kind: 'agent', e: { type: 'text', text } }, { kind: 'agent', e: { type: 'done' } });
  check('a reply', await stays(text), ...usual(text));
  // A line of the app's in the middle of a turn (a Send they said no to left its text there): it holds while the model
  // thinks, and opens its reply.
  const left = lang === 'en' ? 'The text stayed there as a draft, not sent.' : 'O texto ficou lá como rascunho, sem enviar.', then = (t) => ({ kind: 'agent', e: { type: 'text', text: t } });
  await host({ kind: 'agent', e: { type: 'start' } }, { kind: 'say', first: true, text: left }, { kind: 'agent', e: { type: 'thinking', text: 'Hm.' } });
  await page.clock.runFor(9000);
  if (!(await up(left))) wrong.push(`${where}: the line in the middle of a turn was gone before the reply`);
  await host(then('Ok.'), { kind: 'agent', e: { type: 'done' } });
  check('that line and the reply', await stays(`${left} Ok.`), ...usual(`${left} Ok.`));
  // A take called off with nothing said still folds the capsule at once.
  if (capsule) {
    await host({ kind: 'voice', type: 'state', state: 'listening' });
    await page.clock.runFor(1000);
    await host({ kind: 'voice', type: 'state', state: 'idle', cancelled: true });
    await page.clock.runFor(1500);
    if (await page.evaluate(() => Jarvis.notch.active)) wrong.push(`${where}: a take called off left the capsule out`);
  }
  await page.close();
}
await browser.close();
assert.deepEqual(wrong, []);
console.log('notice-time.test.mjs passed');
process.exit(0);
