// Where the app's data is: its own folder named after the app, nothing created until something is saved, and nothing
// read, copied or moved from the original Jarvis' folders. Every case uses its own temp folders. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-datadir-test-'));
process.env.JARVIS_DATA_DIR = path.join(TMP, 'import');
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const { APP_FOLDER } = await import('../identity.mjs');
const { baseDir, dataPaths, jarvisDir, DATA_DIR, CONFIG_PATH, JARVIS_DIR } = await import('../datadir.mjs');

assert.equal(JARVIS_DIR, path.join(TMP, 'import', APP_FOLDER), 'JARVIS_DATA_DIR stands in for the home folder');
assert.equal(DATA_DIR, path.join(TMP, 'import', APP_FOLDER, 'Data'));
assert.equal(CONFIG_PATH, path.join(DATA_DIR, 'settings.json'));
assert.equal(baseDir({}), os.homedir(), 'the home folder otherwise');
assert.equal(jarvisDir({}), path.join(os.homedir(), APP_FOLDER));

// The original's data, at every place it and its older versions kept it, stays exactly as it was.
{
  const home = path.join(TMP, 'home');
  const theirs = ['Jarvis/Data/settings.json', 'Jarvis/Agents/site/files/a.html', 'Roamies/Data/memory.json', '.gg/auth.json', '.gg/sidekick.json',
    '.gg/sidekick/memory.json', '.gg/sidekick/models/parakeet/vocab.txt', 'sidekick.json', 'sidekick/memory.json'];
  for (const f of theirs) { fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); fs.writeFileSync(path.join(home, f), `{"of":"${f}"}`); }
  const tree = () => fs.readdirSync(home, { recursive: true }).sort();
  const before = tree();
  const p = dataPaths({ JARVIS_DATA_DIR: home });
  assert.deepEqual(p, { root: path.join(home, APP_FOLDER), dir: path.join(home, APP_FOLDER, 'Data'), config: path.join(home, APP_FOLDER, 'Data', 'settings.json') });
  assert.deepEqual(tree(), before, 'nothing moved, copied or created');
  for (const f of theirs) assert.equal(fs.readFileSync(path.join(home, f), 'utf8'), `{"of":"${f}"}`);
}
console.log('datadir tests: passed');
