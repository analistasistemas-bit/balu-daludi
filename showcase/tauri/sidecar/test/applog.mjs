// The app's log as a test reads it (<data>/logs/<day>.log). Each line is written on its own, with no queue: it comes a
// little after what the app showed, and two close together can come the other way round. So a test waits for the lines
// it needs and looks at what they say, never at their place.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const settle = (ms) => new Promise((r) => setTimeout(r, ms));
/** The whole lines so far, of every day ([]: no log yet). */
export function logLines(data) {
  const dir = path.join(data, 'logs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).flatMap((t) => t.split('\n').slice(0, -1)).filter(Boolean);
}
/** What the lines of a kind say. */
export const rows = (lines, kind) => lines.filter((l) => l.split(' ')[1] === kind).map((l) => JSON.parse(l.slice(l.indexOf('{'))));
/** The log's lines once has(lines), and a moment more, so that one too many is there too. After ms, the lines as they are: the test's own check then says what is missing. */
export async function logWith(data, has, ms = 10000) {
  for (const t0 = Date.now(); !has(logLines(data)) && Date.now() - t0 < ms;) await settle(50);
  await settle(300);
  return logLines(data);
}
/** The same for n lines of a kind (those is() takes), and fails without them. Called before looking for what must NOT be in the log, so that it isn't only late. */
export async function mustLog(data, kind, n = 1, is = () => true) {
  const count = (lines) => lines.filter((l) => rows([l], kind).some((r) => is(r, l))).length;
  const lines = await logWith(data, (l) => count(l) >= n);
  assert.ok(count(lines) >= n, `the log has ${count(lines)} of ${n} "${kind}" lines`);
  return lines;
}
/** The time as the log writes it, to tell the lines from here on: is = since(now()). */
export const now = () => new Date().toISOString(), since = (t) => (_, line) => line.slice(0, t.length) >= t;
