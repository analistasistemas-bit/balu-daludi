// The History's numbers (stats, the Home page's) on odd data: no folder, an empty one, a file where the folder should
// be, and conversation files that are old, partial or corrupt (as after copying the data over from an older folder):
// stats() never throws, skips what isn't a message and counts the rest; list(), get(), append() and prune() still work.
// A pipe with a conversation's name is never read (it would block). Run: npm test
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHistory } from '../history.mjs';

const DAY = 86_400_000;
const clock = new Date(2026, 11, 1, 12, 0, 0).getTime(); // 1 Dec 2026, noon local
const now = () => clock;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-history-odd-'));
const zero = { conversations: 0, messages: 0, approvedActions: 0 };
const empty = (s, why) => {
  assert.deepEqual(s.totals, zero, why);
  assert.equal(s.days.length, 14, `${why}: 14 days`);
  assert.ok(s.days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.voice === 0 && d.text === 0), `${why}: all zero`);
};

// ---------- no history at all ----------
empty(createHistory({ dir: path.join(tmp, 'missing', 'history'), now }).stats({ days: 14 }), 'no folder');
const emptyDir = path.join(tmp, 'empty'); fs.mkdirSync(emptyDir);
empty(createHistory({ dir: emptyDir, now }).stats({ days: 14, since: null }), 'empty folder');
const notDir = path.join(tmp, 'file'); fs.writeFileSync(notDir, 'x');
empty(createHistory({ dir: notDir, now }).stats(), 'a file where the folder should be');
assert.deepEqual(createHistory({ dir: notDir, now }).list(), []);

// ---------- odd files ----------
const dir = path.join(tmp, 'history'); fs.mkdirSync(dir);
const at = (d, h = 10) => clock - d * DAY + (h - 12) * 3_600_000;
const put = (name, data) => fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
const ID = (n) => `20261101-10000${n}-abc${n}${n}${n}`;

put('index.json', '[1, 2'); // corrupt index
// A good one with odd entries mixed in.
put(`${ID(1)}.json`, {
  id: ID(1), startedAt: at(2), title: 42, // no updatedAt, a number for a title
  messages: [
    null, 7, 'hello', [], {}, { role: 'system', text: 'x', at: at(2) }, { text: 'no role', at: at(2) },
    { role: 'user', via: 'voice', text: 'Oi', at: at(2) },
    { role: 'assistant', text: 'Olá', at: at(2) },
    { role: 'user', text: 'no time' }, // counted, not on a day
    { role: 'user', text: 'a string time', at: '2026-11-29T10:00:00Z' },
    { role: 'user', text: 'far future', at: 8.64e15 + 1 },
    { role: 'action', text: '', at: at(2), action: 'Criou cartão' }, // an action that's a string
    { role: 'action', text: '', at: at(2), action: null },
    { role: 'action', text: '', at: at(1), action: { what: 'Enviou', approved: true } },
    { role: 'action', text: '', at: at(1), action: { what: 'Pagou', approved: 'yes' } },
  ],
});
put(`${ID(2)}.json`, { id: ID(2), startedAt: at(0), updatedAt: at(0), title: 'Hoje', messages: [{ role: 'user', via: 'text', text: 'Bom dia', at: at(0) }] });
// Skipped whole: not JSON, not a conversation, no messages array, a string start time, another id inside, null, an array.
put(`${ID(3)}.json`, '{"id": "');
put(`${ID(4)}.json`, { id: ID(4), startedAt: at(1), messages: { 0: { role: 'user' } } });
put(`${ID(5)}.json`, { id: ID(5), startedAt: '2026-11-30', messages: [{ role: 'user', at: at(1) }] });
put(`${ID(6)}.json`, { id: ID(1), startedAt: at(1), messages: [{ role: 'user', at: at(1) }] });
put(`${ID(7)}.json`, 'null');
put(`${ID(8)}.json`, '[]');
put('notes.json', { id: 'x', messages: [] }); // not a conversation's name
fs.mkdirSync(path.join(dir, `${ID(9)}.json`)); // a folder with a conversation's name
const pipe = `20261101-100010-pipe00.json`;
let piped = false;
// A pipe would block a read forever. Only where one really was made: on Windows, Git Bash's mkfifo succeeds but
// makes a pipe only its own programs see (nothing on disk for Node), so the case is skipped there.
try { execFileSync('mkfifo', [path.join(dir, pipe)]); piped = fs.lstatSync(path.join(dir, pipe)).isFIFO(); } catch {}
const big = '20261101-100011-big000.json';
fs.writeFileSync(path.join(dir, big), ''); fs.truncateSync(path.join(dir, big), 33 * 1024 * 1024); // too big to be one

const h = createHistory({ dir, now });
const s = h.stats({ days: 14 });
assert.deepEqual(s.totals, { conversations: 2, messages: 6, approvedActions: 1 }, 'only real messages and approved: true count');
const day = (d) => s.days.find((x) => x.date === s.days.at(-1 - d).date);
assert.deepEqual([day(2).voice, day(2).text], [1, 0], 'voice two days ago');
assert.deepEqual([day(0).voice, day(0).text], [0, 1], 'typed today');
assert.equal(s.days.reduce((n, d) => n + d.voice + d.text, 0), 2, 'no time, a string time or a time out of range: on no day');
// The same numbers the History shows.
const l = h.list();
assert.deepEqual(l.map((c) => c.id), [ID(2), ID(1)]);
assert.equal(l.reduce((n, c) => n + c.count, 0), s.totals.messages, 'messages match the History');
assert.equal(l[1].title, '42');
assert.ok(Number.isFinite(l[1].updatedAt), 'an updatedAt from its messages');
assert.deepEqual(h.list({ query: 'cartao' }), [], 'a string action is not searched as a card');
assert.equal(h.get(ID(1)).messages.length, 9, 'what is not a message is left out');
// A reset time: only what came after it, and an entry with no usable time never counts.
const r = h.stats({ days: 14, since: at(1, 0) });
assert.deepEqual(r.totals, { conversations: 2, messages: 1, approvedActions: 1 });
// Odd arguments: never a throw.
empty(createHistory({ dir: emptyDir, now }).stats(null), 'stats(null)');
assert.equal(h.stats({ days: NaN }).days.length, 14, 'days NaN: 14');
assert.equal(h.stats({ days: 1e9 }).days.length, 366, 'days capped');
assert.equal(h.stats({ days: -3 }).days.length, 0);
assert.equal(createHistory({ dir, now: () => { throw new Error('clock'); } }).stats().days.length, 14, 'a broken clock: today');
assert.equal(createHistory({ dir, now: () => NaN }).stats().days.length, 14);
// Still usable: append to the odd one (only the messages are written back), prune, a new one.
h.append(ID(1), { role: 'user', text: 'E agora?' });
const back = JSON.parse(fs.readFileSync(path.join(dir, `${ID(1)}.json`), 'utf8'));
assert.ok(back.messages.every((m) => m && typeof m === 'object' && ['user', 'assistant', 'action'].includes(m.role)), 'only messages written back');
assert.equal(h.stats().totals.messages, 7);
assert.deepEqual(h.prune(), [], 'nothing old enough to prune');
assert.ok(h.start());
assert.equal(createHistory({ dir, now }).stats().totals.conversations, 3, 'read again from disk');
if (piped) assert.ok(fs.lstatSync(path.join(dir, pipe)).isFIFO(), 'the pipe was left alone');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`history odd data: ok${piped ? '' : ' (no mkfifo here: pipe case skipped)'}`);
