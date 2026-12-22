// The Home page when its numbers can't be worked out: the real sidekick.mjs, driven over stdin like the shell, with
// history.mjs's stats() made to throw (a module hook loaded before it starts, test only). Opening the dashboard still
// sends a Home message right away, empty and in the usual shape (zeros, the last 14 days with nothing in them), and
// the activity log gets a home_error line. No network. Run: JARVIS_LANG=en node test/home-empty.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_FOLDER } from '../identity.mjs';
import { dayKey } from '../history.mjs';
import { killAll, settle, sidecar } from './scriptedmodel.mjs';

const hooks = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-homehook-')), 'hook.mjs');
fs.writeFileSync(hooks, `import { registerHooks } from 'node:module';
registerHooks({
  load(url, ctx, next) {
    const r = next(url, ctx);
    if (!url.endsWith('/history.mjs')) return r;
    const src = String(r.source), end = 'return { dir, start, append, list, get, remove, setRetention, getRetention, expired, prune, stats };';
    if (!src.includes(end)) throw new Error('home-empty test: history.mjs no longer ends as expected');
    return { ...r, source: src.replace(end, end.replace('stats }', "stats: () => { throw new Error('stats broke'); } }")) };
  },
});
`);

const isHome = (m) => m.type === 'panel' && m.msg?.type === 'home';
try {
  const s = await sidecar({ prefix: 'jarvis-homeempty-', env: { NODE_OPTIONS: `--import ${pathToFileURL(hooks).href}` } });
  s.send({ type: 'ui_ready' });
  await s.next((m) => m.type === 'mic_pause' && m.on === false, 'mic_pause off at startup');

  const from = s.out.length;
  s.send({ type: 'dashboard', action: 'open' });
  const home = (await s.next(isHome, 'a Home message even though stats() throws', from)).msg;
  assert.equal(home.type, 'home');
  assert.equal(typeof home.name, 'string');
  assert.deepEqual(home.totals, { conversations: 0, messages: 0, approved: 0 });
  assert.equal(home.since, null);
  assert.equal(home.days.length, 14, 'the last 14 days');
  assert.ok(home.days.every((d) => Object.keys(d).join() === 'date,voice,text' && d.voice === 0 && d.text === 0), 'all empty');
  assert.equal(home.days.at(-1).date, dayKey(Date.now()), 'ends today');
  const dates = home.days.map((d) => d.date);
  assert.deepEqual([...dates].sort(), dates, 'oldest first');
  assert.equal(new Set(dates).size, 14, 'one per day');

  // The failure is in the activity log, with only the message.
  const logs = path.join(s.home, 'data', APP_FOLDER, 'Data', 'logs');
  let line = '';
  for (const end = Date.now() + 5000; Date.now() < end && !line; await settle(50)) {
    const files = fs.existsSync(logs) ? fs.readdirSync(logs) : [];
    line = files.map((f) => fs.readFileSync(path.join(logs, f), 'utf8')).join('').split('\n').find((l) => / home_error /.test(l)) ?? '';
  }
  assert.match(line, / home_error \{"error":"stats broke"\}$/);

  console.log('home-empty: ok');
} finally {
  killAll();
}
