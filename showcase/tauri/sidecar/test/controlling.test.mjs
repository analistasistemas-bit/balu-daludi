// Working another app (fatia 3), on the real sidekick.mjs with a scripted model (test/scriptedmodel.mjs) and a fake
// hands helper, File Edits & Commands allowed: while a hands step runs the live status says 'controlling' and the shell
// is asked to watch for the user's own input (control_watch on); when the step ends it goes back to listening and
// stops watching. The user taking the mouse back mid-step (user_took_over) stops everything: the helper is killed, the
// watch ends and the overlay hears 'stopped'. No network, nothing touches the real screen. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeHands, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const model = await scriptedModel();
const isStatus = (state) => (m) => m.type === 'ui' && m.msg?.kind === 'status' && m.msg.status?.state === state;
const isWatch = (on) => (m) => m.type === 'control_watch' && m.on === on;
const at = (s, pred, from) => s.out.findIndex((m, i) => i >= from && pred(m));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

try {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-controlling-')));
  const hands = fakeHands(tmp);
  const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_HANDS: hands.file }, prefix: 'jarvis-controlling-' });
  await ready(s, model.baseUrl);

  // ---------- a step runs: controlling, watched, then back ----------
  {
    model.queue('step', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'fill', field: 'Search', text: 'Ana' }] });
    const from = s.out.length;
    s.send({ type: 'voice', text: 'find Ana in WhatsApp [[step]]' });
    await s.next(isStatus('controlling'), "status 'controlling' during the step", from, 30000);
    await s.next(isWatch(true), 'control_watch on during the step', from);
    await s.next(isDone, 'the reply after the step', from, 30000);
    await s.next(isWatch(false), 'control_watch off after the step', from);
    await s.next(isStatus('listening'), 'status back to listening', from);
    const on = at(s, isStatus('controlling'), from), watch = at(s, isWatch(true), from), off = at(s, isWatch(false), from), back = at(s, isStatus('listening'), from);
    assert.ok(on >= 0 && watch >= 0 && off > watch && back > on, 'controlling and watching start before they end');
    assert.ok(hands.calls().some((c) => c[0] === 'act'), 'the step reached the helper');
    assert.match(model.resultFor('step') ?? '', /In WhatsApp/, 'and its result reached the model');
  }

  // ---------- the user takes the mouse back mid-step ----------
  {
    model.queue('hang', 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'fill', field: 'Message', text: 'hang on a moment' }] });
    const from = s.out.length;
    s.send({ type: 'voice', text: 'write to Ana [[hang]]' });
    await s.next(isStatus('controlling'), "status 'controlling' while the step hangs", from, 30000);
    await s.next(isWatch(true), 'control_watch on while the step hangs', from);
    let pid = 0;
    for (const end = Date.now() + 10000; !pid && Date.now() < end;) { await settle(50); pid = hands.hungPid(); }
    assert.ok(pid && alive(pid), 'the helper is mid-step');

    const took = s.out.length;
    s.send({ type: 'user_took_over', input: 'mouse' });
    await s.next((m) => m.type === 'ui' && m.msg?.kind === 'stopped' && m.msg.via === 'user', 'ui stopped via user', took);
    await s.next(isWatch(false), 'control_watch off once stopped', took);
    await s.next((m) => m.type === 'esc_guard' && m.on === false, 'Esc let go', took);
    await s.next(isStatus('listening'), 'no longer controlling', took);
    for (const end = Date.now() + 5000; alive(pid) && Date.now() < end;) await settle(50);
    assert.equal(alive(pid), false, 'the helper was killed mid-step');
    await settle(500);
    assert.ok(!s.out.slice(took).some(isWatch(true)), 'nothing starts watching again');
    assert.ok(!s.out.slice(took).some(isStatus('controlling')), 'nor controlling');
  }
  s.child.kill();
  console.log('controlling tests: passed');
} finally {
  killAll();
  model.close();
}
