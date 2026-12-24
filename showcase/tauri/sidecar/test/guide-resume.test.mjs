// The short setup guide (1.3.0) closed half way comes back to the step it was on, also for who stopped in the guide before
// this one, whose steps were numbers in another order; and who had finished it doesn't see it again. Against the real
// app: guideapp.mjs.
import assert from 'node:assert/strict';
import { settle } from './scriptedmodel.mjs';
import { MORE, NEEDED, check, run, walk } from './guideapp.mjs';

const jobs = [];
// Closed on a step, and back: each step, then on to the end with none passed over. The numbers are the older guide's.
const OLD = [['welcome'], ['perms'], ['ai'], ['ai'], ['voice'], ['demo', 'chat', 'find', 'personalize', 'looks', 'keys', 'secondbrain'], ['keys', 'chat', 'find', 'personalize', 'looks', 'secondbrain', 'demo'],
  ['chat'], ['secondbrain', 'find', 'personalize', 'looks', 'keys', 'demo'], ['find']];
const ALL = [...NEEDED, ...MORE];
for (const lang of ['pt', 'en']) for (const withAI of [true, false]) jobs.push(() => check(`${lang}, ${withAI ? 'with' : 'without'} an AI: back to the step it was closed on`, async (start) => {
  const a = await start(lang, { onboarded: false }, withAI);
  for (const saved of [...ALL, ...OLD.keys()]) {
    a.s.send({ type: 'ob_step', step: saved, from: 'onboarding' });
    await a.saved((c) => c.onboardStep === saved, saved);
    a.sent.length = 0;
    const first = typeof saved === 'string' ? [saved] : OLD[saved], want = (first.length > 1 ? first : ALL.slice(ALL.indexOf(first[0]))).filter((n) => withAI || n !== 'chat');
    const at = await a.open();
    assert.equal(at, want[0], `saved on ${saved}`);
    await a.saved((c) => c.onboardStep === (first.length > 1 ? saved : at), `${saved}, open again`); // closed again here: the same place
    // By name the rest is the same way as above, so the next one is enough; from an older number, to the end.
    if (typeof saved === 'string') { assert.equal(await a.on(at, true), want[1] ?? null, `saved on ${saved}: the next one`); continue; }
    assert.deepEqual(await walk(a, at, true), want, `saved on ${saved}: what comes after`);
    await a.saved((c) => c.onboarded === true && c.onboardStep === 0, 'done');
  }
}));
// Who had finished the guide before this version doesn't see it again.
jobs.push(() => check('finished before 1.3.0: not shown again', async (start) => {
  const a = await start('pt', { onboarded: true, onboardStep: 0, introDone: true }, false);
  await settle(700);
  assert.ok(!a.s.out.some((m) => m.type === 'onboarding'));
}));
await run(jobs, 'guide-resume.test.mjs');
