// The walk of the app's map (build in scripts/app-map.mjs) for the tests that open Chrome, waiting for a frame before it
// reads. A card hides its "See all" when its first frame measures it, before anyone sees it; on a slow Mac that frame came
// after the walk's 10 ms and it read the button. app-map.mjs is part of the map's fingerprint (app-map.test.mjs), so it
// stays as it is: only the walk runs from a changed copy, outside the repository and gone once loaded, with the real folder
// as its own. Everything else (diff, saved, sources) the tests take from the real script.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../../scripts/app-map.mjs';

async function framed() {
  const real = new URL('../../scripts/app-map.mjs', import.meta.url);
  const SETTLE = 'const settle = async () => { const from = performance.now();';
  const FRAME = 'const settle = async () => { await new Promise((r) => requestAnimationFrame(() => window.__later(r))); const from = performance.now();';
  const parts = fs.readFileSync(real, 'utf8').replace(/\r\n/g, '\n').split(SETTLE);
  assert.equal(parts.length, 2, `app-map.mjs must have this exactly once, for the wait for a frame to go in (found ${parts.length - 1}): ${SETTLE}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-map-walk-')), file = path.join(dir, 'app-map.mjs');
  try {
    fs.writeFileSync(file, parts.join(FRAME).replaceAll('import.meta.url', JSON.stringify(real.href)));
    const walk = await import(pathToFileURL(file).href);
    assert.equal(walk.ROOT, ROOT, 'the copy reads the real screens');
    return walk.build;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
export const build = await framed();
