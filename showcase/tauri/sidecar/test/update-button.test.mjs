// The header's update button (panel.js updateButton): "Check again" only after a check that failed; a check that
// worked shows "Up to date" for a few seconds and then the button goes; an update shows "Update to x". The manual
// check stays on the General page's Help. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const js = fs.readFileSync(fileURLToPath(new URL('../../../panel/panel.js', import.meta.url)), 'utf8');
const start = js.indexOf('  const FRESH = 6000;'), end = js.indexOf("  $('head-update').addEventListener");
assert.ok(start > 0 && end > start, 'updateButton found in panel.js');
const code = js.slice(start, end);

// English strings: a tagged template fills its values in, a plain call drops the §context.
const $t = (s, ...v) => (Array.isArray(s) ? s.reduce((a, x, i) => a + x + (i < v.length ? v[i] : ''), '') : s.replace(/§.*/, ''));
const button = () => {
  const attrs = {};
  return { hidden: true, textContent: '', disabled: false, className: '', title: '', setAttribute: (k, x) => { attrs[k] = x; }, attrs };
};
function run(update) {
  const b = button(), timers = [];
  const ctx = {
    $: () => b, $t, Date,
    state: { version: '1.0.0', update: { on: true, available: null, installing: false, checking: false, page: false, done: null, result: null, ...update } },
    setTimeout: (f, ms) => { timers.push(ms); return timers.length; }, clearTimeout: () => {},
  };
  vm.runInNewContext(`${code}\nupdateButton();`, ctx);
  return { b, timers };
}
const now = Date.now();

// A check that worked, older than 6 s (status none, "no release yet" included): no "Check again", the button goes.
let { b } = run({ result: { ok: true, at: now - 7000 } });
assert.equal(b.hidden, true, 'an old check that worked hides the button');
assert.notEqual(b.textContent, 'Check again');
assert.equal(b.title, '');

// Just checked and it worked: "Up to date", disabled, and a timer to drop it after the 6 s.
let r = run({ result: { ok: true, at: now - 1000 } });
assert.equal(r.b.hidden, false);
assert.equal(r.b.textContent, 'Up to date');
assert.equal(r.b.disabled, true);
assert.equal(r.b.attrs['aria-label'], 'Balu 1.0.0 is up to date');
assert.equal(r.b.title, '');
assert.equal(r.timers.length, 1, 'it rechecks when the 6 s are up');
assert.ok(r.timers[0] > 4000 && r.timers[0] <= 5100);

// A check that failed: "Check again", clickable, the error in its tooltip.
({ b } = run({ result: { ok: false, error: "Couldn't check for updates. Check your internet." } }));
assert.equal(b.hidden, false);
assert.equal(b.textContent, 'Check again');
assert.equal(b.disabled, false);
assert.equal(b.attrs['aria-label'], "Couldn't check for updates. Check again");
assert.equal(b.title, "Couldn't check for updates. Check your internet.");
({ b } = run({ result: { ok: false } }));
assert.equal(b.title, "Couldn't check for updates.", 'no error text: the generic one');

// An update: "Update to x" (or "Get x" for the download page), with no error tooltip.
({ b } = run({ available: '1.0.1', result: { ok: true, at: now - 60e3 } }));
assert.equal(b.hidden, false);
assert.equal(b.textContent, 'Update to 1.0.1');
assert.match(b.className, /primary/);
assert.equal(b.title, '');
({ b } = run({ available: '1.0.1', page: true, result: { ok: false, error: 'x' } }));
assert.equal(b.textContent, 'Get 1.0.1');
assert.equal(b.title, '', 'an update hides an old error');

// The rest as before: no check yet, checking, installing, done, updates off.
assert.equal(run({}).b.textContent, 'Check for updates');
r = run({ checking: true, result: { ok: false, error: 'x' } });
assert.equal(r.b.textContent, 'Checking…'); assert.equal(r.b.title, '');
assert.equal(run({ available: '1.0.1', installing: true }).b.textContent, 'Updating…');
assert.equal(run({ available: '1.0.1', done: '1.0.1' }).b.textContent, 'Done');
assert.equal(run({ on: false, result: { ok: false } }).b.hidden, true, 'updates off: no button');

// The manual check is still on the General page (Help), with updates on and none waiting.
const help = js.slice(js.indexOf("group($t('Help'), null, null,"), js.indexOf('// ---------------------------------------------------------------- Second brain'));
assert.match(help, /state\.update\?\.on && !state\.update\.available \? link\(\$t\('Check for updates'\), \(\) => act\('update'\)/);
console.log('update-button tests: passed');
