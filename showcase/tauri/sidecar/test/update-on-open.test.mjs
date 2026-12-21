// Updates are looked for only at launch and when the user clicks Check for updates: sidekick.mjs has no timer
// that checks again on its own, keeps the one launch check 20 seconds in, and the panel's button (menu id
// 'update') still reaches checkUpdates(true). Installing still waits for the user's click. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const side = fs.readFileSync(fileURLToPath(new URL('../sidekick.mjs', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

// (a) No repeating check: no setInterval (in any form) whose callback calls checkUpdates.
assert.ok(!/setInterval\s*\([^)]{0,40}\)?\s*(?:=>|\{)[\s\S]{0,200}?\bcheckUpdates\b/.test(side),
  'no setInterval calls checkUpdates');
assert.ok(!/setInterval\s*\(\s*checkUpdates\b/.test(side), 'checkUpdates is not handed to setInterval');

// (b) Exactly one launch check, 20 seconds after start.
const launch = side.match(/setTimeout\(\(\) => checkUpdates\(\), 20_000\)/g) ?? [];
assert.equal(launch.length, 1, 'one launch check: setTimeout(() => checkUpdates(), 20_000)');
assert.equal((side.match(/setTimeout\s*\([^;]*?\bcheckUpdates\b/g) ?? []).length, 1, 'no other timer checks for updates');

// (c) The panel's Check for updates button still reaches it: the panel sends {type:'menu', id:'update'},
// the sidecar hands menu messages to onMenu, and onMenu runs a manual check for 'update'.
assert.match(side, /if \(m\.type === 'menu'\) onMenu\(m\.id, m\.via\)/);
assert.match(side, /async function onMenu\(id, via\) \{/);
assert.match(side, /else if \(id === 'update'\) checkUpdates\(true\);/);
assert.match(side, /else if \(id === 'install_update'\) installUpdate\(\);/);
const panel = fs.readFileSync(fileURLToPath(new URL('../../../panel/panel.js', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
assert.match(panel, /const act = \(id, away = false\) => \{ if \(away\) hide\(\); send\(\{ type: 'menu', id \}\); \};/);
assert.match(panel, /link\(\$t\('Check for updates'\), \(\) => act\('update'\)/);

console.log('update on open tests: passed');
