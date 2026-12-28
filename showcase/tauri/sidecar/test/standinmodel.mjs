// For tests that start the whole sidecar with voice on (not a test itself): the on-device speech model Windows and Linux
// hear through, as files that only have its sizes. NTFS gives an empty file all the room it asks for (670 MB a home, until
// the disk is full), so there is one set per computer, in the temp folder, and each home gets hard links to it. The app
// never writes in those files: a download goes to a .part that takes the name (voicemodel.mjs), so no home changes another's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MODEL } from '../voicemodel.mjs';

const SHARED = path.join(os.tmpdir(), 'balu-standin-model');
const fits = (file, size) => { try { const s = fs.lstatSync(file); return s.isFile() && s.size === size; } catch { return false; } };
const blank = (file, size) => { const fd = fs.openSync(file, 'wx'); try { fs.ftruncateSync(fd, size); } finally { fs.closeSync(fd); } };

/** The shared file of that size. Made under a name of its own, then renamed: another test never sees half of it. */
function shared(f, anew = false) {
  const file = path.join(SHARED, f.name), own = `${file}.${process.pid}.tmp`;
  if (!anew && fits(file, f.size)) return file;
  fs.mkdirSync(SHARED, { recursive: true });
  try { fs.rmSync(own, { force: true }); blank(own, f.size); fs.renameSync(own, file); } finally { fs.rmSync(own, { force: true }); }
  return file;
}

/** Puts the stand-in in `dir` (modelDir of that home), marked as downloaded. */
export function standInModel(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of MODEL.files) {
    const to = path.join(dir, f.name);
    if (fits(to, f.size)) continue; // the app opened again in the same home
    fs.rmSync(to, { force: true }); // never written over: it could be a link
    try {
      try { fs.linkSync(shared(f), to); } catch (e) { if (e.code !== 'EMLINK') throw e; fs.linkSync(shared(f, true), to); } // NTFS: 1,024 links a file
    } catch { blank(to, f.size); } // no links here: a file of its own
  }
  fs.writeFileSync(path.join(dir, 'ready.json'), JSON.stringify({ id: MODEL.id }));
}
