// The short setup guide (1.3.0) against the real app: what's needed first, the first talk by the fifth screen, then Later
// or Now for the rest. In Portuguese and English, with and without an AI, Classic and Live: the whole way through, nothing
// asked of the Mac by itself, and Later never asks again. How they are tied: guideapp.mjs.
import assert from 'node:assert/strict';
import { settle } from './scriptedmodel.mjs';
import { MORE, NEEDED, T, check, model, run, until, walk } from './guideapp.mjs';

// Nothing the Mac would ask about, no microphone, no download, no voice and nobody told "done" before a click for it.
const QUIET = (a) => {
  assert.deepEqual(a.calls.map(([c]) => c).filter((c) => !['perm_status', 'perm_guide', 'focus_guide', 'onboarding_finish', 'guide_aside'].includes(c)), [], 'no permission asked for, no settings opened');
  assert.deepEqual(a.sent.filter((m) => (m.type === 'ob_files' && m.request) || /^(ob_voice_model|ob_login|ob_showcase|ob_replies|ob_tts|live_toggle|ob_wake|ob_autolisten|set_actions|set_login)$/.test(m.type)), [], 'nothing turned on by itself');
  assert.ok(!a.s.out.some((m) => /^(listen|live_start|voice_start|mic_open|perm_request)$/.test(m.type)), 'no microphone');
};

const jobs = [];
for (const lang of ['pt', 'en']) for (const withAI of [true, false]) for (const mode of ['classic', 'live']) {
  const t = T[lang], needed = NEEDED.filter((n) => withAI || n !== 'chat');
  jobs.push(() => check(`${lang}, ${withAI ? 'with' : 'without'} an AI, ${mode}: the whole way, Later, and Now`, async (start) => {
    const a = await start(lang, { onboarded: false }, withAI);
    await a.s.next((m) => m.type === 'onboarding', 'a fresh install opens the guide', 0);
    const seen = [];
    for (let at = await a.open(); at; at = await a.on(at, false)) {
      seen.push(at);
      const l = await a.look();
      assert.match(l.name, t.step(seen.length, needed.length), `${at}: its place`);
      assert.equal(l.bar, needed.length, `${at}: the bar has only the steps there are`);
      await a.saved((c) => c.onboardStep === at, at);
      if (at === 'perms') assert.equal(l.skip, t.put, 'what is missing can wait');
      if (at === 'ai') {
        if (mode === 'live') { await a.page.locator('#ai-version button').nth(1).click(); await a.saved((c) => c.voiceMode === 'live', 'Live'); await a.page.waitForFunction(() => document.querySelectorAll('#ai-version [aria-checked="true"]').length === 1); }
        assert.match(await a.page.textContent('#ai-lead'), /./);
      }
      if (at === 'voice' && mode === 'classic') { // a voice that costs says so, before it is on
        assert.equal(await a.page.locator('#replies [aria-checked="true"]').evaluate((e) => [...e.parentElement.children].indexOf(e)), 0, 'Text only stays picked');
        await a.page.locator('#replies button').nth(1).click();
        await a.page.locator('#fish-form').waitFor();
        assert.match(await a.page.textContent('#fish-note'), t.cost);
        assert.equal(a.config().replies ?? 'text', 'text', 'no key, no voice');
        await a.page.locator('#replies button').nth(0).click();
        a.sent = a.sent.filter((m) => m.type !== 'ob_replies' || m.mode !== 'text'); // that click's
      }
      if (at === 'chat') {
        assert.ok(seen.length <= 5, `the first talk is on screen ${seen.length}`);
        await a.page.locator('#chat-input:not([disabled])').waitFor();
        assert.equal(await a.page.locator('#chat-talk').isVisible(), mode === 'classic', 'hold to talk is said only where it works');
        const mark = `${lang}-${mode}`, asks = `Fine ${mark}?`;
        model.slow(mark, 'Nice. ', asks)();
        await a.page.fill('#chat-input', `Ana [[${mark}]]`); await a.page.click('#next');
        await a.page.waitForFunction((q) => document.getElementById('chat-q').textContent === q, asks); // it answered, and asks on
        await a.page.locator('#chat-input:not([disabled])').waitFor();
      }
    }
    assert.deepEqual(seen, needed, 'only what is needed, in this order');
    QUIET(a);
    await until(() => a.calls.some(([c]) => c === 'onboarding_finish'), 'the hand over');
    assert.match(a.calls.find(([c]) => c === 'onboarding_finish')[1].text, t[mode], 'its last words tell the keys as they work');
    const c = await a.saved((x) => x.onboarded === true && x.onboardStep === 0 && x, 'Later is the end');
    // Later doesn't ask again: started again with what was saved.
    const b = await start(lang, c, false);
    await b.s.next((m) => m.type === 'menu', 'the app starts again', 0); await settle(700);
    assert.ok(!b.s.out.some((m) => m.type === 'onboarding'), 'the guide stays closed');
    // The guide again, from the panel, and Now this time.
    b.s.send({ type: 'menu', id: 'setup', from: 'panel' });
    await b.s.next((m) => m.type === 'onboarding', 'asked for: it opens', 0);
    const again = NEEDED.filter((n) => n !== 'chat');
    assert.deepEqual(await walk(b, await b.open(), true), [...again, ...MORE], 'Now goes through the rest, to the end');
    QUIET(b);
    await b.saved((x) => x.onboarded === true && x.onboardStep === 0, 'done');
  }));
}
await run(jobs, 'guide-short.test.mjs');
