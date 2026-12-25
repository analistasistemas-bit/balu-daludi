// ElevenLabs on the Speaking page, in Portuguese and in English: its place in the list, that it is paid before the key can
// be typed, the steps and their button, the voices, every refusal with its own sentence, no price, and the key never on
// the page once saved. The real panel in Chrome tied to the real sidecar, with a made-up ElevenLabs on localhost
// (elevenfake.mjs). No network. No Chrome: skipped, or fails with BALU_REQUIRE_CHROME=1. Run: node test/eleven-panel.test.mjs [words]
import assert from 'node:assert/strict';
import { chrome, panelWindow } from './chromewindow.mjs';
import { check, finish, until } from './liveapp.mjs';
import { THEIRS, VOICES } from './elevenfake.mjs';
import { KEY, SAYS, SAYS_PT, app, clean, f, kept, opened, state } from './elevenapp.mjs';

const T = {
  pt: {
    why: SAYS_PT, line: 'Vozes naturais. Pago, com uma parte grátis por mês.',
    pays: 'O ElevenLabs cobra pelo que eu falo, direto na sua conta de lá. O plano grátis cobre uma parte por mês e não inclui as vozes da biblioteca deles. Veja os preços em elevenlabs.io/pricing.',
    steps: ['Crie uma conta em elevenlabs.io.', 'Abra API Keys e crie uma chave com permissão para falar (Text to Speech) e ver as vozes (Voices).', 'Copie a chave e cole aqui.'],
    open: 'Abrir API Keys', key: 'Chave ElevenLabs', on: 'Voz ligada. É assim que eu falo.', voice: 'Voz do Balu', loading: 'Buscando as suas vozes…', buttons: ['Trocar a voz', 'Tentar de novo'],
  },
  en: {
    why: SAYS, line: 'Natural voices. Paid, with a free share each month.',
    pays: 'ElevenLabs charges for what I say, straight to your account there. The free plan covers a share each month and does not include voices from their library. See prices at elevenlabs.io/pricing.',
    steps: ['Create an account at elevenlabs.io.', 'Open API Keys and create a key allowed to speak (Text to Speech) and see voices (Voices).', 'Copy the key and paste it here.'],
    open: 'Open API Keys', key: 'ElevenLabs key', on: 'Voice on. This is how I sound.', voice: 'Voice for Balu', loading: 'Getting your voices…', buttons: ['Change the voice', 'Try again'],
  },
};
const browser = await chrome();
if (!browser) process.exit(0);
for (const lang of ['pt', 'en']) await check(`${lang}: from the list to the voices, and each refusal`, async () => {
  const t = T[lang], a = await app({}, { tts: 'fish', appLang: lang === 'pt' ? 'pt-BR' : 'en' }), w = await panelWindow(browser, a.s, { lang }), p = w.page;
  const pane = () => p.locator('#pane-speaking').textContent(), has = (x, what = x) => until(async () => (await pane()).includes(x), what), field = p.locator('#key-elevenlabs');
  await p.click('#nav-speaking');
  const list = p.locator('#pane-speaking [data-k^="tts:"]'); await list.first().waitFor();
  assert.deepEqual(await list.evaluateAll((l) => l.map((x) => x.dataset.k)), ['tts:fish', 'tts:gemini', 'tts:elevenlabs', 'tts:voicestudio'], 'its place'); assert.equal(state(a).tts, 'fish', 'what comes picked is as it was');
  assert.equal(new Set(await list.evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().top)))).size, 1, 'the four on one line (the tutorial lights them together)');
  assert.ok(!(await pane()).includes(t.pays), 'nothing about it until it is picked');
  // Picked: that it is paid, above the steps, above the field.
  await p.click('[data-k="tts:elevenlabs"]'); await until(() => state(a).tts === 'elevenlabs', 'picked'); await field.waitFor();
  const all = await pane(), at = [t.line, t.pays, t.key, ...t.steps, t.open].map((x) => all.indexOf(x)); assert.ok(at.every((n) => n >= 0), `${at}`);
  const y = async (l) => (await l.boundingBox()).y; assert.ok(await y(p.getByText(t.pays)) < await y(p.getByText(t.steps[0])) && await y(p.getByText(t.steps[2])) < await y(field), 'the paid note, the steps, then the field');
  assert.equal(await field.getAttribute('type'), 'password');
  assert.doesNotMatch(all, /(?:R\$|US\$|\$|€)\s?\d/, 'no price'); assert.ok(!all.includes(t.loading), 'no voices before the key');
  await p.click('[data-k="elevenkeys"]'); await until(() => opened().includes('https://elevenlabs.io/app/developers/api-keys'), 'the page of the keys');
  // A wrong key, then the right one.
  await field.fill('another-made-up-key'); await field.press('Enter'); await p.getByText(t.why.key).first().waitFor(); assert.ok(!a.settings().elevenlabsKeySaved);
  assert.ok((await pane()).includes(t.steps[0]), 'the steps are still there'); assert.equal(await p.locator('[data-k="elevenlabskey-remove"]').count(), 0, 'nothing to remove');
  if (!await field.isVisible()) await p.click('[data-k="addkey:elevenlabs"]');
  await field.fill(KEY); await p.click('[data-k="save:elevenlabs"]'); await until(() => f.spoken.some((s) => s.text === t.on), 'said aloud'); await kept(a, { elevenlabsKeySaved: true });
  const pick = p.locator('select[data-k="elevenvoice"]'); await pick.waitFor(); await has(t.voice);
  assert.deepEqual(await pick.locator('option').allTextContents(), ['Marina', 'Caio']); assert.equal(await pick.inputValue(), 'voiceCaio02'); assert.equal(await pick.getAttribute('aria-label'), t.voice);
  assert.ok((await pane()).includes(t.pays), 'still said'); assert.ok(!(await pane()).includes(t.steps[0]), 'the steps are over');
  const onPage = async () => `${await p.content()}${await p.evaluate(() => [...document.querySelectorAll('input')].map((i) => i.value).join(' '))}`;
  assert.ok(!(await onPage()).includes(KEY), 'the key is not on the page once saved'); await p.click('[data-k="addkey:elevenlabs"]'); await field.waitFor(); assert.equal(await field.inputValue(), '', 'nor in the field'); await p.click('[data-k="addkey:elevenlabs"]');
  // Each refusal, on a voice just picked: its sentence, and none of the service's.
  const ids = ['voiceMarina01', 'voiceCaio02']; let n = 0;
  for (const why of ['permission', 'paid', 'busy', 'network', 'unusual', 'refused', 'key', 'credit']) {
    f.speak = why; const from = a.mark(); await pick.selectOption(ids[n++ % 2]); await has(t.why[why], why); assert.doesNotMatch(await pane(), THEIRS);
    if (why === 'credit') { const s = await a.strip(from); assert.deepEqual([s.text, s.choices], [t.why.credit, t.buttons]); }
  }
  f.speak = null; await pick.selectOption(ids[n++ % 2]); await until(async () => !(await pane()).includes(t.why.credit), 'heard: the page says no more');
  // The voices: hidden by the key, none in the account; and while they are being asked.
  const again = async () => { await p.click('#nav-general'); await p.click('#nav-speaking'); };
  f.list = 'permission'; await again(); await has(t.why.hidden); assert.equal(await pick.count(), 0);
  Object.assign(f, { list: null, voices: [] }); await again(); await has(t.why.empty); assert.equal(await pick.count(), 0);
  // And the default voices refused: what to do about it, and once it's done, the voices.
  f.list = 'permission'; await again(); await has(t.why.hidden); f.speak = 'paid'; a.s.send({ type: 'menu', id: 'tts:gemini' }); await until(() => state(a).tts === 'gemini', 'another service'); a.s.send({ type: 'menu', id: 'tts:elevenlabs' });
  await has(t.why.standard); assert.ok(!(await pane()).includes(t.why.paid) && !(await pane()).includes(t.why.hidden), 'no other sentence'); assert.doesNotMatch(await pane(), THEIRS); assert.equal(await pick.count(), 0);
  Object.assign(f, { list: null, speak: null, voices: VOICES }); await again(); await pick.waitFor(); assert.ok(!(await pane()).includes(t.why.standard), 'the page says no more');
  f.list = 'hold'; await p.click('[data-k="tts:voicestudio"]'); await until(() => state(a).tts === 'voicestudio', 'another service'); await until(async () => !(await pane()).includes(t.pays), 'nothing of it there');
  await p.click('[data-k="tts:elevenlabs"]'); await has(t.loading); f.list = null; f.go(); await until(async () => !(await pane()).includes(t.loading), 'the voices came');
  // Taken out: the steps are back.
  await p.click('[data-k="elevenlabskey-remove"]'); await p.click('[data-k="elevenlabskey-remove"]'); await until(() => state(a).elevenlabsKey === false, 'removed'); await has(t.steps[0]);
  assert.ok(!(await onPage()).includes(KEY)); assert.deepEqual(w.errors, []); clean(a); await w.close();
});
f?.close();
await browser.close();
await finish('eleven-panel');
