import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHistory, redact, fold, isHistoryId } from '../history.mjs';

const DAY = 86_400_000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-history-'));
let clock = new Date(2026, 11, 1, 12, 0, 0).getTime(); // 1 Dec 2026, noon local
const now = () => clock;
const h = createHistory({ dir, now });

// ---------- start / append / list order ----------
const a = h.start({ via: 'voice' });
assert.ok(isHistoryId(a));
h.append(a, { role: 'user', via: 'voice', text: '  Qual é a minha   agenda de hoje?  ' });
h.append(a, { role: 'assistant', via: 'voice', text: 'Você tem duas reuniões.' });
clock += 60_000;
const b = h.start();
h.append(b, { role: 'user', via: 'text', text: 'Crie uma ação no Trello para revisar o relatório de vendas da filial norte, por favor, ainda hoje' });
h.append(b, { role: 'action', text: '', action: { what: 'Criou cartão', app: 'Trello', result: 'ok', approved: true } });
h.append(b, { role: 'assistant', via: 'text', text: 'Pronto.' });
clock += 60_000;
h.append(a, { role: 'user', via: 'text', text: 'E amanhã?' }); // a is now the most recently updated

let l = h.list();
assert.deepEqual(l.map((c) => c.id), [a, b], 'newest (by last update) first');
assert.equal(l[0].title, 'Qual é a minha agenda de hoje?', 'title = first user message, trimmed');
assert.equal(l[0].count, 3);
assert.equal(l[1].count, 2, 'action cards are not messages');
assert.ok(l[1].title.length <= 60 && l[1].title.endsWith('…'), 'long title cut to ~60 chars');
assert.equal(l[0].startedAt + 120_000, l[0].updatedAt);
assert.deepEqual(h.list({ limit: 1 }).map((c) => c.id), [a]);

// ---------- search: case- and accent-insensitive ----------
assert.equal(fold('AÇÃO'), 'acao');
assert.deepEqual(h.list({ query: 'acao' }).map((c) => c.id), [b], '"acao" finds "ação"');
assert.deepEqual(h.list({ query: 'REUNIOES' }).map((c) => c.id), [a], 'message text is searched, not just the title');
assert.deepEqual(h.list({ query: 'amanha' }).map((c) => c.id), [a]);
assert.deepEqual(h.list({ query: 'trello' }).map((c) => c.id), [b], 'action cards are searchable');
assert.deepEqual(h.list({ query: 'nada disso' }), []);
assert.equal(h.list({ query: '' }).length, 2);

// ---------- get (to open and continue) ----------
const got = h.get(a);
assert.equal(got.messages.length, 3);
assert.deepEqual(got.messages.map((m) => [m.role, m.via]), [['user', 'voice'], ['assistant', 'voice'], ['user', 'text']]);
got.messages.length = 0;
assert.equal(h.get(a).messages.length, 3, 'get returns a copy');
assert.equal(h.get('20261201-120000-zzzzzz'), null);

// A fresh instance (app restart) reads the same thing back from disk, so a conversation can be continued.
const h2 = createHistory({ dir, now });
assert.deepEqual(h2.list().map((c) => c.id), [a, b]);
h2.append(a, { role: 'assistant', text: 'Amanhã está livre.' });
assert.equal(h2.get(a).messages.length, 4);
const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
assert.deepEqual(idx.items.map((i) => i.id), [a, b], 'index kept in step');

// ---------- stats: per day voice vs text, totals match list ----------
{
  const s = createHistory({ dir, now }).stats({ days: 14 });
  assert.equal(s.days.length, 14);
  assert.equal(s.days.at(-1).date, '2026-12-01');
  assert.equal(s.days[0].date, '2026-11-18');
  assert.deepEqual(s.days.at(-1), { date: '2026-12-01', voice: 1, text: 2 });
  assert.ok(s.days.slice(0, -1).every((d) => d.voice === 0 && d.text === 0));
  const listed = createHistory({ dir, now }).list();
  assert.deepEqual(s.totals, { conversations: listed.length, messages: listed.reduce((n, c) => n + c.count, 0), approvedActions: 1 });
  assert.equal(s.totals.messages, 6); // a: 4, b: 2 (the action card isn't a message)
}

// ---------- stats for Home: 14 local days (zeros filled), voice/text split, and a reset (since) ----------
{
  const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-history-stats-'));
  let t = new Date(2026, 11, 21, 9, 0, 0).getTime(); // 21 Dec 2026, 9:00 local
  const at = (daysAgo, h) => { const d = new Date(2026, 11, 21 - daysAgo, h, 0, 0); return d.getTime(); };
  const r = createHistory({ dir: sdir, now: () => t });
  const old = r.start();
  r.append(old, { role: 'user', via: 'voice', text: 'há vinte dias', at: at(20, 10) }); // outside the 14 days
  r.append(old, { role: 'user', via: 'voice', text: 'há treze dias', at: at(13, 23) }); // the first day shown
  r.append(old, { role: 'assistant', text: 'ok', at: at(13, 23) });
  r.append(old, { role: 'action', action: { what: 'Enviou e-mail', app: 'Gmail', result: 'ok', approved: true }, at: at(13, 23) });
  const mid = r.start();
  r.append(mid, { role: 'user', via: 'text', text: 'há três dias', at: at(3, 0) }); // just after midnight: that day
  r.append(mid, { role: 'user', via: 'voice', text: 'de novo', at: at(3, 1) });
  r.append(mid, { role: 'action', action: { what: 'Apagar', app: 'Mac', result: 'error', approved: false }, at: at(3, 1) });
  r.append(mid, { role: 'action', action: { what: 'Ler', app: 'Mac', result: 'ok' }, at: at(3, 1) });
  let s = r.stats();
  assert.equal(s.days.length, 14, '14 days');
  assert.deepEqual([s.days[0].date, s.days.at(-1).date], ['2026-12-08', '2026-12-21'], 'oldest first, local dates, today last');
  assert.ok(s.days.every((d, i) => i === 0 || d.date > s.days[i - 1].date), 'in order, no gaps');
  assert.deepEqual(s.days[0], { date: '2026-12-08', voice: 1, text: 0 });
  assert.deepEqual(s.days[10], { date: '2026-12-18', voice: 1, text: 1 }, 'voice and typed apart');
  assert.equal(s.days.filter((d) => d.voice || d.text).length, 2, 'every other day is a zero');
  const listed = r.list();
  assert.deepEqual(s.totals, { conversations: listed.length, messages: listed.reduce((n, c) => n + c.count, 0), approvedActions: 1 }, 'the History\'s numbers; approved = approved: true only');
  // Reset at 9:00 today: only what comes after counts; nothing is deleted.
  const since = t;
  s = r.stats({ since });
  assert.deepEqual(s.totals, { conversations: 0, messages: 0, approvedActions: 0 }, 'zero after the reset');
  assert.ok(s.days.every((d) => !d.voice && !d.text), 'the chart too');
  assert.equal(r.list().length, 2, 'the conversations stay');
  t += 3_600_000;
  r.append(mid, { role: 'user', via: 'text', text: 'depois de zerar', at: t });
  r.append(mid, { role: 'action', action: { what: 'Criar evento', app: 'Agenda', result: 'ok', approved: true }, at: t });
  s = createHistory({ dir: sdir, now: () => t }).stats({ since });
  assert.deepEqual(s.totals, { conversations: 1, messages: 1, approvedActions: 1 }, 'a conversation counts once it has something after the reset');
  assert.deepEqual(s.days.at(-1), { date: '2026-12-21', voice: 0, text: 1 });
  assert.deepEqual(r.stats({ since: null }).totals, r.stats().totals, 'no reset: everything kept');
  fs.rmSync(sdir, { recursive: true, force: true });
}

// ---------- remove deletes from disk ----------
{
  const c = createHistory({ dir, now });
  const tmp = c.start();
  c.append(tmp, { role: 'user', text: 'apagar isto' });
  assert.ok(fs.existsSync(path.join(dir, `${tmp}.json`)));
  assert.equal(c.remove(tmp), true);
  assert.ok(!fs.existsSync(path.join(dir, `${tmp}.json`)), 'file gone');
  assert.equal(c.get(tmp), null);
  assert.equal(c.remove(tmp), false);
  assert.ok(!createHistory({ dir, now }).list().some((x) => x.id === tmp));
}

// ---------- ids are safe: no path traversal ----------
{
  const outside = path.join(path.dirname(dir), `victim-${path.basename(dir)}.json`);
  fs.writeFileSync(outside, '{}');
  const evil = ['../' + path.basename(outside, '.json'), '..', '/etc/passwd', 'a/b', `${a}/../../x`, '', null, 42];
  for (const id of evil) {
    assert.equal(h.get(id), null);
    assert.equal(h.remove(id), false);
    assert.throws(() => h.append(id, { role: 'user', text: 'x' }), /invalid history id/);
  }
  assert.ok(fs.existsSync(outside), 'nothing outside the folder was touched');
  fs.unlinkSync(outside);
  assert.throws(() => h.append(a, { role: 'system', text: 'x' }), /invalid role/);
}

// ---------- corrupt file skipped, not fatal ----------
{
  const bad = path.join(dir, '20261130-100000-abcdef.json');
  fs.writeFileSync(bad, '{"id": "20261130-100000-abcdef", "messages": [');
  fs.writeFileSync(path.join(dir, '20261130-100001-abcdef.json'), JSON.stringify({ id: '20261130-100001-zzzzzz', messages: [], startedAt: 1 })); // id doesn't match its name
  const c = createHistory({ dir, now });
  assert.deepEqual(c.list().map((x) => x.id), [a, b]);
  assert.equal(c.get('20261130-100000-abcdef'), null);
  assert.equal(c.stats().totals.conversations, 2);
  fs.writeFileSync(path.join(dir, 'index.json'), 'not json'); // corrupt index: rebuilt from the files
  assert.deepEqual(createHistory({ dir, now }).list().map((x) => x.id), [a, b]);
  fs.unlinkSync(bad);
  fs.unlinkSync(path.join(dir, '20261130-100001-abcdef.json'));
}

// ---------- retention 30 / 90 / forever + prune ----------
{
  const rdir = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-history-ret-'));
  let t = new Date(2026, 0, 1, 12).getTime();
  const r = createHistory({ dir: rdir, now: () => t });
  assert.equal(r.getRetention(), 90, 'default 90 days');
  const old = r.start(); r.append(old, { role: 'user', text: 'velha' }); // day 0
  t += 40 * DAY;
  const mid = r.start(); r.append(mid, { role: 'user', text: 'média' }); // day 40
  t += 59 * DAY; // day 99: old is 99 days old, mid is 59
  const fresh = r.start(); r.append(fresh, { role: 'user', text: 'nova' });

  assert.equal(r.setRetention(0), 0);
  assert.deepEqual(r.prune(), [], 'forever keeps everything');
  assert.throws(() => r.setRetention(7), RangeError);
  assert.throws(() => r.setRetention('90'), RangeError);

  r.setRetention(90);
  assert.equal(createHistory({ dir: rdir, now: () => t }).getRetention(), 90, 'retention persisted');
  assert.deepEqual(r.prune(), [old]);
  assert.ok(!fs.existsSync(path.join(rdir, `${old}.json`)));

  r.setRetention(30);
  assert.equal(createHistory({ dir: rdir, now: () => t }).getRetention(), 30);
  assert.deepEqual(r.prune(), [mid]);
  assert.deepEqual(r.list().map((x) => x.id), [fresh]);

  // Continuing an old conversation counts as recent (by updatedAt).
  const kept = r.start(); r.append(kept, { role: 'user', text: 'antiga' });
  t += 29 * DAY;
  r.append(kept, { role: 'user', text: 'continuando' });
  t += 2 * DAY;
  assert.deepEqual(r.prune(), [fresh], 'fresh is now 31 days idle; kept was touched 2 days ago');
  fs.rmSync(rdir, { recursive: true, force: true });
}

// ---------- redaction: nothing secret is written ----------
{
  assert.equal(redact('minha chave é sk-ant-api03-AbCdEfGhIjKlMnOpQrStUv_123 ok'), 'minha chave é [redacted] ok');
  assert.equal(redact('sk-proj-1234567890abcdefghij'), '[redacted]');
  assert.equal(redact('api_key=0123456789abcdef0123456789abcdef0123'), 'api_key=[redacted]');
  assert.equal(redact('Token: "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY="'), 'Token: "[redacted]"');
  assert.equal(redact('composio key ak_9f8e7d6c5b4a39281706f5e4d3c2b1a0ffee'), 'composio key [redacted]');
  assert.equal(redact('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghij'), 'Authorization: Bearer [redacted]');
  assert.equal(redact('token ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'), 'token [redacted]');
  assert.equal(redact('AIzaSyA-1234567890abcdefghijklmnopqrstu'), '[redacted]');
  assert.equal(redact('minha chave é sk_4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d, tá?'), 'minha chave é [redacted], tá?'); // ElevenLabs
  // Ordinary text stays as it is.
  for (const s of ['the key is under the mat', 'token de acesso expirou', 'skate sk-8', 'sk_8', 'sk_abcdefghij123456789', 'task_list_with_many_words_here', 'task_abcdefghijklmnopqrstuvwxyz', 'pedido 1234567890123456789012345678901234567890', 'Ação concluída']) assert.equal(redact(s), s);

  const c = createHistory({ dir, now });
  const id = c.start();
  c.append(id, { role: 'user', text: 'use a chave sk-ant-api03-SECRETSECRETSECRET123 no Composio' });
  c.append(id, { role: 'user', text: 'ops, colei sk_SECRETSECRETSECRET1234567890' });
  c.append(id, { role: 'action', action: { what: 'Conectou com api_key=0123456789abcdef0123456789abcdef0123', app: 'Gmail', result: 'error', reason: 'token=ffffffffffffffffffffffffffffffffffff inválido' } });
  const raw = fs.readFileSync(path.join(dir, `${id}.json`), 'utf8') + fs.readFileSync(path.join(dir, 'index.json'), 'utf8');
  assert.ok(!raw.includes('SECRETSECRET') && !raw.includes('0123456789abcdef0123') && !raw.includes('ffffffffffff'), 'no secret on disk');
  assert.equal(c.get(id).title, 'use a chave [redacted] no Composio');
  assert.equal(c.get(id).messages[2].action.reason, 'token=[redacted] inválido');
  assert.equal(c.get(id).messages[2].action.result, 'error');
  c.remove(id);
}

// Files are private.
if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, `${a}.json`)).mode & 0o777, 0o600);
assert.ok(!fs.readdirSync(dir).some((n) => n.endsWith('.tmp')), 'no temp files left behind');

fs.rmSync(dir, { recursive: true, force: true });
console.log('history: ok');
