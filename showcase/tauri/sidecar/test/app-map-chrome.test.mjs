// The map of the app against the app itself: opens every screen again in a real Chrome, in every situation, and it must
// read exactly what i18n/app-map.js says. Takes a minute or more; app-map.test.mjs is the quick one, with no Chrome.
import assert from 'node:assert/strict';
import { COMMAND, diff, saved } from '../../scripts/app-map.mjs';
import { chrome } from './chromewindow.mjs';
import { build } from './mapwalk.mjs';

const b = await chrome(); if (!b) process.exit(0); await b.close(); // no Chrome here: chrome() said so
const t = Date.now(), real = await build(undefined, { launch: chrome }), was = saved();
const d = diff(was, real);
assert.equal(d.length, 0, `i18n/app-map.js is not what the screens show (- the file, > the screen). Run: ${COMMAND}\n${d.join('\n')}`);
assert.deepEqual(real.seen, was.seen, `the steps of the tour seen on the screens changed. Run: ${COMMAND}`);
console.log(`app-map (Chrome) tests: passed (${real.places.length} places, ${real.pages} views, ${Math.round((Date.now() - t) / 1000)} s)`);
process.exit(0);
