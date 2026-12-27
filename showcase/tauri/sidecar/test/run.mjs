// Runs the sidecar's tests (npm test): every test/*.test.mjs, each in its own process, the original ones first in
// their old order and any newer file after them by name. Every file runs even after one fails; the failing ones are
// listed at the end and the run exits 1. A new test file is picked up
// without touching package.json (they run in English; i18n.test.mjs covers Portuguese), so changes that each add one don't collide there.
// `npm test -- --shard=2/4` runs only part 2 of 4 (CI splits the files that way) and prints each file's seconds;
// `--list` prints the file names instead of running them. Anything else is an error, so a typo never skips tests.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const FIRST = [
  'reply.test.mjs',
  'store.test.mjs',
  'repeat.test.mjs',
  'brain.test.mjs',
  'pointing.test.mjs',
  'safety.test.mjs',
  'voicemodel.test.mjs',
  'agentstream.test.mjs',
  'claudecode.test.mjs',
  'providers.test.mjs',
  'toolschema.test.mjs',
  'hands.test.mjs',
  'toolplay.test.mjs',
  'marks.test.mjs',
  'draw.test.mjs',
  'markdown.test.mjs',
  'caret.test.mjs',
  'tagplace.test.mjs',
  'intro.test.mjs',
  'speech.test.mjs',
  'fish.test.mjs',
  'gemini.test.mjs',
  'elevenlabs.test.mjs',
  'voicestudio.test.mjs',
  'wintray.test.mjs',
  'speaker.test.mjs',
  'secrets.test.mjs',
  'looks.test.mjs',
  'activity.test.mjs',
  'prompt.test.mjs',
  'platform.test.mjs',
  'hitrects.test.mjs',
  'askbar.test.mjs',
  'diagnostics.test.mjs',
  'errors.test.mjs',
  'local.test.mjs',
  'about.test.mjs',
  'agents.test.mjs',
  'agentrun.test.mjs',
  'agenthome.test.mjs',
  'whatsnew.test.mjs',
];
const all = readdirSync(dir).filter((f) => f.endsWith('.test.mjs'));
const order = [...FIRST.filter((f) => all.includes(f)), ...all.filter((f) => !FIRST.includes(f)).sort()];

const stop = (why) => { console.error(`${why}\nUsage: npm test -- [--shard=PART/PARTS] [--list], such as --shard=2/4. No test ran.`); process.exit(1); };
let shard, list = false;
for (const arg of process.argv.slice(2)) {
  if (arg === '--list' && !list) list = true;
  else if (arg.startsWith('--shard=') && !shard) {
    const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(arg.slice('--shard='.length));
    if (!m) stop(`"${arg}" is not a part such as --shard=2/4.`);
    shard = { part: Number(m[1]), parts: Number(m[2]) };
    if (shard.part > shard.parts) stop(`"${arg}" asks for part ${m[1]}, but there are only ${m[2]}.`);
    if (shard.parts > order.length) stop(`"${arg}" asks for more parts than the ${order.length} test files.`);
  } else stop(arg === '--list' || arg.startsWith('--shard=') ? `"${arg}": this option was given twice.` : `Unknown argument "${arg}".`);
}

// The files of one part: heaviest first, each goes to the part with the fewest seconds so far (the lowest number on a
// tie), so every part gets the same files on every machine. seconds.json has the approximate seconds on GitHub (the
// average of Linux and Mac) of the files that take 30 s or more; the others count as 7. It only balances the parts: a
// file that isn't in it still runs, and a name in it without a file is ignored.
function filesOf({ part, parts }) {
  const known = JSON.parse(readFileSync(path.join(dir, 'seconds.json'), 'utf8'));
  const seconds = (f) => (known[f] > 0 ? Number(known[f]) : 7);
  const total = Array(parts).fill(0), mine = new Set();
  for (const f of [...order].sort((a, b) => seconds(b) - seconds(a))) {
    const to = total.indexOf(Math.min(...total));
    total[to] += seconds(f);
    if (to === part - 1) mine.add(f);
  }
  return order.filter((f) => mine.has(f));
}

const files = shard ? filesOf(shard) : order;
if (shard && !files.length) stop(`Part ${shard.part} of ${shard.parts} has no test files.`);
if (list) { console.log(files.join('\n')); process.exit(0); }
const name = shard && `Part ${shard.part} of ${shard.parts}`;
if (shard) console.log(`${name}: ${files.length} of ${order.length} test files.`);
const failed = [];
for (const f of files) {
  const started = Date.now();
  // Each file gets its own home folder, so no test ever reads or migrates the real ~/.gg or ~/Jarvis.
  const data = mkdtempSync(path.join(os.tmpdir(), 'jarvis-test-'));
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit', env: { ...process.env, HOME: data, USERPROFILE: data, JARVIS_LANG: 'en' } });
  rmSync(data, { recursive: true, force: true });
  if (r.status !== 0) { console.error(`\n${f} failed`); failed.push(f); }
  if (shard) console.log(`${f}: ${Math.round((Date.now() - started) / 1000)} s`);
}
if (failed.length) {
  console.error(`\n${shard ? `${name}: ` : ''}${failed.length} of ${files.length} test files failed:\n${failed.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(shard ? `\n${name}: all ${files.length} test files passed.` : `\nAll ${files.length} test files passed.`);
