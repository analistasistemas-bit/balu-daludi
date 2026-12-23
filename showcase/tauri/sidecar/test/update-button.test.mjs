// The update button at the foot of the panel's menu (panel.js sideFoot): "Try again" only after a check of theirs that
// failed; a check that worked shows "You are up to date" for 5 s and then Check for updates again, never gone; an update
// shows "Version x is out" and Update. The manual check stays on the General page's Help. In a real Chrome:
// side-update.test.mjs. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const js = fs.readFileSync(fileURLToPath(new URL('../../../panel/panel.js', import.meta.url)), 'utf8');
const start = js.indexOf('  const FRESH = 5000;'), end = js.indexOf("  $('side-update').addEventListener");
assert.ok(start > 0 && end > start, 'sideFoot found in panel.js');
const code = js.slice(start, end);

// English strings: a tagged template fills its values in, a plain call drops the §context.
const $t = (s, ...v) => (Array.isArray(s) ? s.reduce((a, x, i) => a + x + (i < v.length ? v[i] : ''), '') : s.replace(/§.*/, ''));
const button = () => {
  const attrs = {};
  return { hidden: true, textContent: '', disabled: false, className: '', title: '', setAttribute: (k, x) => { attrs[k] = x; }, attrs };
};
function run(update) {
  const b = button(), says = { textContent: '', replaceChildren: (...k) => { says.textContent = k.map((x) => x.textContent ?? x).join(''); } }, timers = [];
  const ctx = {
    $: (id) => (id === 'side-update' ? b : id === 'side-says' ? says : assert.fail(id)), $t, Date, el: (t, o) => o, tab: 'home', render() {},
    state: { version: '1.0.0', update: { on: true, available: null, installing: false, checking: false, page: false, done: null, result: null, ...update } },
    setTimeout: (f, ms) => { timers.push(ms); return timers.length; }, clearTimeout: () => {},
  };
  vm.runInNewContext(`${code}\nsideFoot();`, ctx);
  return { b, timers, says: says.textContent };
}
const now = Date.now();

// A check that worked, older than 5 s (status none, "no release yet" included): no "Try again", and the button stays.
let { b, says } = run({ result: { ok: true, at: now - 7000 } });
assert.equal(b.hidden, false, 'the button never goes');
assert.equal(b.textContent, 'Check for updates');
assert.equal(b.disabled, false);
assert.equal(b.title, '');
assert.equal(says, 'v1.0.0', 'beside the version');

// Just checked and it worked: "You are up to date", disabled, and a timer to drop it after the 5 s.
let r = run({ result: { ok: true, at: now - 1000 } });
assert.equal(r.b.hidden, false);
assert.equal(r.b.textContent, 'You are up to date');
assert.equal(r.b.disabled, true);
assert.equal(r.b.attrs['aria-label'], 'Balu 1.0.0 is up to date');
assert.equal(r.b.title, '');
assert.equal(r.timers.length, 1, 'it rechecks when the 5 s are up');
assert.ok(r.timers[0] > 3000 && r.timers[0] <= 4100);

// Their check failed (its result has a code): "I could not update." and "Try again", clickable, the error in its tooltip.
({ b, says } = run({ result: { ok: false, code: 'E44', error: "Couldn't check for updates. Check your internet." } }));
assert.equal(b.hidden, false);
assert.equal(says, 'I could not update.');
assert.equal(b.textContent, 'Try again');
assert.equal(b.disabled, false);
assert.equal(b.attrs['aria-label'], 'I could not update. Try again');
assert.equal(b.title, "Couldn't check for updates. Check your internet.");
// One in the background that failed (no code) says nothing.
({ b, says } = run({ result: { ok: false, error: 'x' } }));
assert.deepEqual([b.textContent, b.disabled, b.title, says], ['Check for updates', false, '', 'v1.0.0']);

// An update: its version and "Update" (or "Get it" for the download page), with no error tooltip.
({ b, says } = run({ available: '1.0.1', result: { ok: true, at: now } }));
assert.equal(b.hidden, false);
assert.equal(says, 'Version 1.0.1 is out');
assert.equal(b.textContent, 'Update');
assert.equal(b.attrs['aria-label'], 'Install Balu 1.0.1 and restart');
assert.match(b.className, /primary/);
assert.equal(b.title, '');
({ b, says } = run({ available: '1.0.1', page: true, result: { ok: false, error: 'x' } }));
assert.equal(b.textContent, 'Get it');
assert.equal(b.title, '', 'an update hides an old error');

// The rest as before: no check yet, checking, installing, done, updates off.
assert.equal(run({}).b.textContent, 'Check for updates');
r = run({ checking: true, result: { ok: false, code: 'E44', error: 'x' } });
assert.equal(r.b.textContent, 'Checking…'); assert.equal(r.b.title, '');
assert.equal(run({ available: '1.0.1', installing: true }).b.textContent, 'Updating…');
assert.equal(run({ available: '1.0.1', done: '1.0.1' }).b.textContent, 'Done');
r = run({ on: false, result: { ok: false } });
assert.equal(r.b.hidden, true, 'updates off: no button');
assert.equal(r.says, 'v1.0.0 · manual updates');

// The manual check is still on the General page (Help), with updates on and none waiting.
const help = js.slice(js.indexOf("group($t('Help'), null, null,"), js.indexOf('// ---------------------------------------------------------------- Second brain'));
assert.match(help, /state\.update\?\.on && !state\.update\.available \? link\(\$t\('Check for updates'\), \(\) => act\('update'\)/);
console.log('update-button tests: passed');
