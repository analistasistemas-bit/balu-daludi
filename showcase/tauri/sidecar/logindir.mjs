// The libraries keep every sign-in (auth.json, the ChatGPT client, the connections' tokens, and Claude Code with its
// config) in one folder they fix themselves: ~/.gg, which the original Jarvis and GG Coder share. This gives our copy
// of the library its own folder instead (LOGIN_FOLDER, identity.mjs), so signing in or out here never touches theirs.
// It changes one line, getAppPaths() in @kenkaiiii/gg-core, and runs after `npm ci`, before the tests and in bundle.sh.
// It fails, and the build with it, when the line isn't there (a library update moved it), so the app can never quietly
// go back to the shared folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOGIN_FOLDER } from './identity.mjs';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules', '@kenkaiiii', 'gg-core', 'dist');
const LINE = /(const agentDir = [\w.]+\.join\([\w.]+\.homedir\(\), )"\.[\w-]+"(\);)/g;

/** Points the library in `dir` at `folder`, whatever it was pointed at before. Throws if its line isn't found. */
export function setLoginDir(dir = DIST, folder = LOGIN_FOLDER) {
  let found = 0;
  for (const f of fs.readdirSync(dir).filter((n) => /\.(c|m)?js$/.test(n))) {
    const file = path.join(dir, f), text = fs.readFileSync(file, 'utf8');
    const out = text.replace(LINE, (_, a, b) => { found++; return `${a}"${folder}"${b}`; });
    if (out !== text) fs.writeFileSync(file, out);
  }
  if (!found) throw new Error(`logindir: the sign-in folder's line isn't in ${dir}; the library changed, update LINE in logindir.mjs`);
  return found;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try { setLoginDir(); } catch (e) { console.error(e.message); process.exit(1); }
}
