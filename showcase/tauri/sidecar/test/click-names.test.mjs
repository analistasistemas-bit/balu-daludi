// A click, or a key that answers a dialog, is judged by the whole name of the button it presses: past the 80 characters
// shown, by the dialog's marked button for Enter alone, by "Don't Save" for Cmd+D; when nobody can tell, it asks. With
// Skip Allow prompts on. End to end: the real sidecar, a scripted model and a stand-in for the hands helper.
// Run: JARVIS_LANG=en node test/click-names.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAsk, isDone, killAll, ready, scriptedModel, sidecar } from './scriptedmodel.mjs';
import { wholeRead } from './wholeread.mjs';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-names-')));
process.on('exit', () => { killAll(); fs.rmSync(TMP, { recursive: true, force: true }); });
const x80 = 'x'.repeat(80), LATE = `${x80} e excluir a conta`, LONG = `${x80} e mais nada`;
const POST = `${x80} e programar envio`, PIX = `${x80} e agendar Pix`, MEET = `${x80} e agendar reunião`;
const CONTROLS = [{ label: 'Salvar' }, { label: x80, name: LATE }, { label: x80, name: LONG }, { label: x80, name: x80, cut: true }, { label: 'Excluir', role: 'button' },
  { label: x80, name: POST }, { label: x80, name: PIX }, { label: x80, name: MEET }, { label: 'Fa\u200Bzer\u00AD P\u2060ix' }, { label: '👩\u200D💻 Perfil' }, { label: x80, name: `${x80} e mandar novo Pix` },
  { label: x80, name: `${x80} e confirmar resgate` }, { label: x80, name: `${x80} e confirmar resgate de cupom` }];
// The helper, as it answers for one case ({ dialog, stop, id, n }, in state): stop is the step an act plan stops at without
// a yes. Each case is in an app of its own, whose whole reading has only the control pressed (some are about money).
const log = path.join(TMP, 'hands.jsonl'), state = path.join(TMP, 'state.json'), file = path.join(TMP, 'hands.mjs');
fs.writeFileSync(file, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const st = JSON.parse(fs.readFileSync(${JSON.stringify(state)}, 'utf8'));
const window = { id: st.n ?? 7, app: 'Painel ' + st.n, title: 'Vitrine', bounds: [0, 0, 800, 600] };
const controls = ${JSON.stringify(CONTROLS)}.map((c, i) => ({ id: i + 1, role: 'button', bounds: [10, 10 + 20 * i, 180, 18], ...c }));
let o = { ok: true, window };
if (a[0] === 'ui') o = { ok: true, window, controls, texts: [] };
if (a[0] === 'windows') o = { ok: true, windows: [{ ...window, frontApp: true }] };
if (a[0] === 'front') o = { ok: true, app: window.app, title: window.title };
if (a[0] === 'dialog') o = { ok: true, dialog: st.dialog ?? null };
if (a[0] === 'act') {
  const steps = JSON.parse(a[1]).steps, at = st.stop ? steps.findIndex((s) => s.do === st.stop.do && (!st.stop.key || s.key === st.stop.key) && !s.confirmed) : -1;
  const done = (n) => steps.slice(0, n).map((s) => 'did ' + (s.key ?? s.text ?? s.do));
  o = at < 0 ? { ok: true, done: done(steps.length), window, controls, texts: [] } : { ok: false, error: 'Stopped before it.', done: done(at), stopped: { step: at, ...st.stop.c } };
}
const wholeRead = ${wholeRead};
if (a[2] === 'all') o.controls = controls.filter((c) => c.id === (st.id ?? 1));
console.log(JSON.stringify(wholeRead(a, o)));
`);
const plans = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1]).steps) : []);
const key = (k) => ({ do: 'key', key: k }), b = (label, more = {}) => ({ label, ...more });
const SAVE = { button: b('Save'), focus: b('Save as', { field: true }), buttons: [b("Don't Save"), b('Cancel'), b('Save')] };
const PRESS = { kind: 'other' }, NAME = "This name came cut, so I can't see all that it does.";
// [what, steps, the helper's state, the card (null: none, it goes ahead), plans that ran before the card (each press is one)]
const CASES = [
  ['a risky word past the 80 characters', [{ do: 'click', id: 2 }], {}, { kind: 'delete', target: LATE, action: `Click "${x80}…"` }, 0],
  ['a long harmless name', [{ do: 'click', id: 3 }], {}, null],
  ['a name that came cut', [{ do: 'click', id: 4 }], {}, { target: `${x80}…`, action: `Click "${x80}…"`, risk: NAME }, 0],
  ['the whole name only the helper saw', [{ do: 'click_text', text: 'tudo' }], { stop: { do: 'click_text', c: { label: x80, name: LATE } } }, { kind: 'delete', target: LATE }, 1],
  ['sending on a schedule, past the 80 characters', [{ do: 'click', id: 6 }], {}, { kind: 'send', target: POST, action: `Click "${x80}…"` }, 0],
  ['a scheduled Pix, past the 80 characters', [{ do: 'click', id: 7 }], {}, { kind: 'pay', target: PIX }, 0],
  ['a meeting on the calendar', [{ do: 'click', id: 8 }], {}, null],
  ['a Pix with characters nobody sees in its name', [{ do: 'click', id: 9 }], {}, { kind: 'pay', target: 'Fazer Pix', action: 'Click "Fazer Pix"' }, 0],
  ['a new Pix, past the 80 characters', [{ do: 'click', id: 11 }], {}, { kind: 'pay', target: `${x80} e mandar novo Pix` }, 0],
  ['money taken out, past the 80 characters', [{ do: 'click', id: 12 }], {}, { kind: 'pay', target: `${x80} e confirmar resgate` }, 0],
  ['a coupon taken, past the 80 characters', [{ do: 'click', id: 13 }], {}, PRESS, 0], // about money by its words: any press asks there (presslock.mjs)
  ['a name with a joined emoji', [{ do: 'click', id: 10 }], {}, null],
  ['a scheduled Pix only the helper saw', [{ do: 'click_text', text: 'tudo' }], { stop: { do: 'click_text', c: { label: x80, name: PIX } } }, { kind: 'pay', target: PIX }, 1],
  ['Enter alone, on a marked Schedule', [key('return')], { dialog: { button: b('Schedule'), buttons: [] } }, { kind: 'send', target: 'Schedule', action: 'Click "Schedule"' }, 0],
  ['Enter alone, on a marked Agendar Pix', [key('return')], { dialog: { button: b('Agendar Pix'), buttons: [] } }, { kind: 'pay', target: 'Agendar Pix' }, 0],
  ['Enter alone, on a marked Agendar reunião', [key('return')], { dialog: { button: b('Agendar reunião'), buttons: [b('Agendar reunião')] } }, null],
  ['Enter alone, on a marked Delete', [key('return')], { dialog: { button: b('Delete'), buttons: [b('Cancel'), b('Delete')] } }, { kind: 'delete', target: 'Delete', action: 'Click "Delete"' }, 0],
  ['Enter alone, on a marked Empty', [key('Enter')], { dialog: { button: b('Empty'), buttons: [] } }, { kind: 'delete', target: 'Empty' }, 0],
  ['a line break typed on it', [{ do: 'type', text: '\n' }], { dialog: { button: b('Delete'), buttons: [] } }, { kind: 'delete', target: 'Delete' }, 0],
  ['Enter in a dialog whose marked button is unknown', [key('return')], { dialog: { buttons: [b('Cancel'), b('Delete')] } }, { ...PRESS, action: 'Press Enter' }, 0],
  ['Space with nothing known in focus in a dialog', [key('space')], { dialog: { button: b('OK'), buttons: [b('OK')] } }, PRESS, 0],
  ['Enter in a save dialog, on Save', [key('return')], { dialog: SAVE }, null],
  ['Enter with no dialog (a search, a list)', [key('return')], {}, null],
  ['Command+D is Don\'t Save', [key('cmd+d')], { dialog: SAVE }, { kind: 'delete', target: "Don't Save" }, 0],
  ['Command+D with no dialog', [key('cmd+d')], {}, null],
  ['Enter in the dialog the plan opened', [key('cmd+w'), key('return')], { stop: { do: 'key', key: 'return', c: { label: 'Delete' } } }, { kind: 'delete', target: 'Delete' }, 2],
  ['the same, when the button is unknown', [key('cmd+w'), key('return')], { stop: { do: 'key', key: 'return', c: { label: '' } } }, PRESS, 2],
];

const model = await scriptedModel(), failures = [];
try {
  fs.writeFileSync(state, '{}');
  const s = await sidecar({ settings: { allowActions: true, skipAllow: true }, prefix: 'jarvis-names-e2e-', env: { JARVIS_HANDS: file } });
  await ready(s, model.baseUrl);
  let k = 0;
  const turn = async (steps, st, answer) => {
    fs.writeFileSync(state, JSON.stringify({ ...st, id: steps[0].id, n: 100 + ++k }));
    const marker = `n${k}`, byId = steps.some((x) => x.id), act = byId ? `${marker}>` : marker, from = s.out.length, before = plans().length;
    if (byId) model.queue(marker, 'read_window', {});
    model.queue(act, 'act_in_app', { target: 'front', steps });
    s.send({ type: 'voice', text: `please [[${marker}]]` });
    const first = await s.next((m) => isAsk(m) || isDone(m), 'asking or finishing', from, 30000);
    const ask = isAsk(first) ? first.msg : null, early = plans().length - before;
    if (ask) {
      if (answer === 'yes') await new Promise((r) => setTimeout(r, 1000)); // HANDS_QUIET_MS, sidekick.mjs
      s.send({ type: 'answer', id: ask.id, text: answer, via: 'click', from: 'overlay', nonce: ask.review?.nonce });
      await s.next(isDone, 'the reply', from, 30000);
    }
    return { review: ask?.review, early, ran: plans().slice(before), result: model.resultFor(act) ?? '' };
  };
  const check = async (what, fn) => { try { await fn(); console.log(`${what} ok`); } catch (e) { failures.push(`${what}: ${e.message}`); } };
  for (const [what, steps, st, card, early] of CASES) {
    await check(what, async () => {
      const no = await turn(steps, st, null);
      if (!card) { assert.equal(no.review, undefined, 'no card'); assert.equal(no.ran.length, 1); return; }
      assert.ok(no.review, `no card, ${no.ran.length} plan(s) ran`);
      for (const [f, v] of Object.entries(card)) assert.equal(no.review[f], v, f);
      assert.deepEqual([no.early, no.ran.length], [early, early], 'plans that ran before the answer, and after a no');
      assert.match(no.result, /said no/);
      const yes = await turn(steps, st, 'yes'), last = yes.ran.at(-1);
      assert.equal(yes.ran.length, early + 1, 'a yes runs it once');
      // After a yes the plan goes on from the step that waited, never from the start.
      assert.equal(last.length, early ? 1 : steps.length);
      if (steps.at(-1).do !== 'type') assert.equal(last.at(-1).confirmed, true);
      assert.ok(!last.some((x) => 'name' in x || 'cut' in x || 'label' in x), 'only the step goes to the helper');
      for (const x of steps) if (x.key) assert.ok(yes.result.includes(`did ${x.key}`), `the result tells all that ran: ${yes.result.slice(0, 200)}`);
    });
  }
  s.child.kill();
} finally { killAll(); model.close(); }
assert.equal(failures.length, 0, `\n- ${failures.join('\n- ')}`);
console.log('click-names tests: passed');
process.exit(0);
