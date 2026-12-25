// Local conversation history (v2.0 dashboard, part 6): kept only on this Mac, in the app's data folder
// (~/Balu-Daludi/Data/history), one JSON file per conversation plus a small index.json (list cache and the
// retention setting). Nothing here touches the network. The Home numbers and 14-day chart (stats) are computed
// from the very same conversation files, so they always match the History list.
// Writes are atomic (temp file, fsync, rename), files are private (0600). A conversation file that doesn't parse
// is skipped, never fatal; so is an entry in it that isn't a message (old, partial or hand-edited files, e.g. copied
// over from an older folder), and stats() never throws: at worst it's all zeros. Ids passed in are checked against a
// strict pattern, so no id can reach outside the folder.
// Obvious API keys and tokens are redacted from text before anything is written.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './datadir.mjs';

export const DEFAULT_DIR = path.join(DATA_DIR, 'history');
export const RETENTION_CHOICES = [30, 90, 0]; // days; 0 = keep forever
export const DEFAULT_RETENTION = 90;
const DAY = 86_400_000;
const ID = /^\d{8}-\d{6}-[a-z0-9]{6}$/;
const FILE = /^(\d{8}-\d{6}-[a-z0-9]{6})\.json$/;
const ROLES = new Set(['user', 'assistant', 'action']);
const TITLE_MAX = 60;

export const isHistoryId = (id) => typeof id === 'string' && ID.test(id);

// ---------- redaction ----------
const REDACTED = '[redacted]';
const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}/g, // OpenAI / Anthropic style (sk-..., sk-ant-..., sk-proj-...)
  /\bsk_[A-Za-z0-9]{20,}/g, // ElevenLabs
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, // Slack
  /\bAIza[0-9A-Za-z_-]{30,}/g, // Google API keys
];
// "key", "token", "secret", "password", "bearer" (api_key, x-api-key, access_token…) followed by a long value.
const LABELLED = /\b([\w-]*(?:key|token|secret|password|bearer)[\w-]*)(\s*[:=]\s*|\s+)(["']?)([A-Za-z0-9_\-+/.=]{32,})\3/gi;

/** Replaces obvious API keys/tokens with [redacted]. Ordinary words and short numbers stay. */
export function redact(text) {
  let s = String(text ?? '');
  for (const re of SECRET_PATTERNS) s = s.replace(re, REDACTED);
  return s.replace(LABELLED, (_, label, sep, q) => `${label}${sep}${q}${REDACTED}${q}`);
}

// ---------- a conversation carried into a new model session ----------
// Reopened after its model session is gone (sidekick.mjs openConversation): its last entries go along with the next
// request, once, between these markers. What a file or a connected app said (private: true) goes only to Claude on the
// subscription. Entries from before the tag: every reply counts as private (the History can't tell which ones used a
// file or an app), and so does a Files-page question.
export const CARRY_OPEN = '(Earlier in this conversation, reopened from the History: for context only, already answered.\n';
export const CARRY_CLOSE = '\n(End of the earlier messages.))\n\n';
const FILES_ASKED = /^About [^\n]*?: /;
export const isPrivateEntry = (m) => m.private === true
  || (m.private === undefined && (m.role === 'assistant' || (m.role === 'user' && FILES_ASKED.test(String(m.text ?? '')))));
/** The last 40 entries (up to 8,000 characters) as lines; keepPrivate false: private ones say `keptOff` instead. */
export function carryText(c, { user = 'User', assistant = 'Assistant', keepPrivate = false, keptOff = '[kept off this model]' } = {}) {
  const lines = c.messages.filter((m) => String(m.text ?? '').trim()).slice(-40).map((m) => (m.role === 'action'
    ? `(action: ${m.action?.what ?? m.text} in ${m.action?.app ?? 'Mac'}, ${m.action?.result ?? 'ok'}${m.action?.reason ? `: ${m.action.reason}` : ''})`
    : `${m.role === 'user' ? user : assistant}: ${!keepPrivate && isPrivateEntry(m) ? keptOff : m.text}`));
  const s = lines.join('\n');
  return s.length > 8000 ? `…${s.slice(-8000)}` : s;
}
/** Text with its carried block replaced by `by` ('' takes it out). One sent before CARRY_CLOSE existed ends at the
 *  last ")\n\n" (none: everything after it goes). */
export function swapCarry(text, by = '') {
  if (typeof text !== 'string') return text;
  const i = text.indexOf(CARRY_OPEN);
  if (i < 0) return text;
  const j = text.indexOf(CARRY_CLOSE, i + CARRY_OPEN.length);
  if (j >= 0) return text.slice(0, i) + by + text.slice(j + CARRY_CLOSE.length);
  const k = text.lastIndexOf(')\n\n');
  return text.slice(0, i) + by + (k > i ? text.slice(k + 3) : '');
}

// ---------- helpers ----------
/** Lowercase, accents removed (pt-BR: "Ação" → "acao"), for search. */
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const titleOf = (text) => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= TITLE_MAX ? t : `${t.slice(0, TITLE_MAX - 1).trimEnd()}…`;
};

const pad = (n) => String(n).padStart(2, '0');
/** Local calendar day, YYYY-MM-DD. */
export const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const stamp = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, JSON.stringify(data)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

const isConv = (c) => c && typeof c === 'object' && isHistoryId(c.id) && Array.isArray(c.messages) && Number.isFinite(c.startedAt);
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const isTime = (x) => Number.isFinite(x) && Math.abs(x) <= 8.64e15; // a time a Date can hold
const MAX_FILE = 32 * 1024 * 1024; // bigger than any real conversation: a stray file that size isn't read
/** A file's JSON, read only if it's a plain file of a sane size (a pipe or a socket with the name would block). */
function readJson(file) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > MAX_FILE) throw new Error('not a history file');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
/** A conversation as read from disk, tidied in memory: only entries that are messages (an object with a known role),
 *  a string title, an updatedAt. Nothing is written back until it changes. */
function tidy(c) {
  c.messages = c.messages.filter((m) => isObj(m) && ROLES.has(m.role));
  for (const m of c.messages) if (m.action != null && !isObj(m.action)) delete m.action;
  if (typeof c.title !== 'string') c.title = c.title == null ? '' : String(c.title);
  if (!Number.isFinite(c.updatedAt)) c.updatedAt = c.messages.reduce((t, m) => (isTime(m.at) && m.at > t ? m.at : t), c.startedAt);
  return c;
}
const countOf = (c) => c.messages.filter((m) => m.role === 'user' || m.role === 'assistant').length;
const summary = (c) => ({ id: c.id, title: c.title, startedAt: c.startedAt, updatedAt: c.updatedAt, count: countOf(c) });

/**
 * createHistory({ dir, now }) — dir defaults to <data folder>/history, now() to Date.now.
 * Everything is synchronous and local.
 */
export function createHistory({ dir = DEFAULT_DIR, now = Date.now } = {}) {
  const indexFile = path.join(dir, 'index.json');
  const fileOf = (id) => path.join(dir, `${id}.json`);
  let convs = null; // id → conversation, loaded lazily from the files
  let retentionDays = DEFAULT_RETENTION;

  function load() {
    if (convs) return convs;
    convs = new Map();
    try {
      const idx = readJson(indexFile);
      if (RETENTION_CHOICES.includes(idx?.retentionDays)) retentionDays = idx.retentionDays;
    } catch {} // missing or corrupt index: rebuilt from the files below
    let names = [];
    try { names = fs.readdirSync(dir); } catch {} // no folder (or not one): no conversations
    for (const n of names) {
      const m = FILE.exec(n);
      if (!m) continue;
      try {
        const c = readJson(path.join(dir, n));
        if (isConv(c) && c.id === m[1]) convs.set(c.id, tidy(c));
      } catch {} // unreadable or corrupt conversation: skipped
    }
    return convs;
  }

  function saveIndex() {
    const items = [...load().values()].map(summary).sort((a, b) => b.updatedAt - a.updatedAt);
    writeAtomic(indexFile, { version: 1, retentionDays, items });
  }

  function need(id) {
    if (!isHistoryId(id)) throw new TypeError('invalid history id');
    const c = load().get(id);
    if (!c) throw new Error(`no conversation ${id}`);
    return c;
  }

  /** Starts a conversation; returns its id. meta: small plain info (e.g. { via, sessionId }). */
  function start(meta = {}) {
    load();
    const t = now();
    let id;
    do id = `${stamp(t)}-${randomBytes(3).toString('hex')}`; while (convs.has(id));
    const clean = {};
    for (const [k, v] of Object.entries(meta ?? {})) if (k !== 'title' && ['string', 'number', 'boolean'].includes(typeof v)) clean[k] = typeof v === 'string' ? redact(v) : v;
    const c = { version: 1, id, title: meta?.title ? titleOf(redact(meta.title)) : '', startedAt: t, updatedAt: t, meta: clean, messages: [] };
    convs.set(id, c);
    writeAtomic(fileOf(id), c);
    saveIndex();
    return id;
  }

  /** Adds one message or action card. Text is redacted before it's written. Returns the stored entry. */
  function append(id, entry = {}) {
    const c = need(id);
    const role = entry.role;
    if (!ROLES.has(role)) throw new TypeError(`invalid role ${role}`);
    const at = Number.isFinite(entry.at) ? entry.at : now();
    const e = { role, via: entry.via === 'voice' ? 'voice' : 'text', text: redact(entry.text), at };
    if (entry.action && typeof entry.action === 'object') {
      const a = entry.action;
      e.action = { what: redact(a.what), app: redact(a.app || 'Mac'), result: a.result === 'error' ? 'error' : 'ok' };
      if (a.reason != null) e.action.reason = redact(a.reason);
      if (typeof a.approved === 'boolean') e.action.approved = a.approved;
      if (a.unanswered === true) e.action.unanswered = true; // nobody answered its card
    } else if (typeof entry.private === 'boolean') e.private = entry.private; // what a file or a connected app said (carryText)
    c.messages.push(e);
    if (!c.title && role === 'user' && e.text.trim()) c.title = titleOf(e.text);
    c.updatedAt = Math.max(c.updatedAt, at);
    writeAtomic(fileOf(id), c);
    saveIndex();
    return e;
  }

  /** Newest first. query: case- and accent-insensitive substring over title and message text. */
  function list({ query = '', limit = Infinity } = {}) {
    const q = fold(query).trim();
    const hit = (c) => !q || fold(c.title).includes(q) || c.messages.some((m) => fold(m.text).includes(q) || (m.action && fold(`${m.action.what} ${m.action.app}`).includes(q)));
    return [...load().values()].filter(hit).sort((a, b) => b.updatedAt - a.updatedAt || b.startedAt - a.startedAt).slice(0, limit).map(summary);
  }

  /** The whole conversation (a copy), to show or continue; null for an unknown or invalid id. */
  function get(id) {
    if (!isHistoryId(id)) return null;
    const c = load().get(id);
    return c ? structuredClone(c) : null;
  }

  /** Deletes the conversation from disk. true if it was there. Invalid ids are refused (false). */
  function remove(id) {
    if (!isHistoryId(id)) return false;
    load();
    const had = convs.delete(id);
    let onDisk = false;
    try { fs.unlinkSync(fileOf(id)); onDisk = true; } catch {}
    if (had || onDisk) saveIndex();
    return had || onDisk;
  }

  function setRetention(days) {
    if (!RETENTION_CHOICES.includes(days)) throw new RangeError('retention must be 30, 90 or 0 (forever)');
    load();
    retentionDays = days;
    saveIndex();
    return days;
  }
  const getRetention = () => (load(), retentionDays);

  /** The ids of the conversations not touched within that many days (0: none). Nothing is removed. */
  function expired(days) {
    load();
    if (!days) return [];
    const cutoff = now() - days * DAY;
    return [...convs.values()].filter((c) => c.updatedAt < cutoff).map((c) => c.id);
  }

  /** Removes conversations not touched within the retention period. Returns the removed ids. */
  function prune() {
    const old = expired(getRetention());
    for (const id of old) remove(id);
    return old;
  }

  /**
   * Home numbers from the stored conversations: per local day for the last `days` days (oldest first), how many
   * user messages came by voice and by text; totals over everything kept: conversations, messages (user +
   * assistant, same as the sum of list() counts) and approved actions (action cards with approved: true, i.e. approved
   * with a click on the review card, the log's "Approved" lines). since (ms, after "Reset statistics"): only entries at
   * or after it count, and a conversation counts if it has one; nothing is deleted. Without it, every kept conversation.
   * Never throws: entries that aren't messages or have no usable time are skipped; no folder or no history = zeros.
   */
  function stats(opts) {
    const { days = 14, since = null } = isObj(opts) ? opts : {};
    const n = Number.isFinite(days) ? Math.min(366, Math.max(0, Math.floor(days))) : 14;
    const from = Number.isFinite(since) ? since : null;
    let t = Date.now();
    try { const x = now(); if (Number.isFinite(x)) t = x; } catch {}
    const perDay = [];
    const byDate = new Map();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(t);
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const row = { date: dayKey(d.getTime()), voice: 0, text: 0 };
      perDay.push(row);
      byDate.set(row.date, row);
    }
    const totals = { conversations: 0, messages: 0, approvedActions: 0 };
    let all;
    try { all = [...load().values()]; } catch { all = []; }
    for (const c of all) {
      try {
        const msgs = Array.isArray(c?.messages) ? c.messages : [];
        let seen = false;
        for (const m of msgs) {
          if (!isObj(m)) continue;
          if (from != null && !(isTime(m.at) && m.at >= from)) continue;
          seen = true;
          if (m.role === 'user' || m.role === 'assistant') totals.messages++;
          if (isObj(m.action) && m.action.approved === true) totals.approvedActions++;
          if (m.role === 'user' && isTime(m.at)) { const row = byDate.get(dayKey(m.at)); if (row) row[m.via === 'voice' ? 'voice' : 'text']++; }
        }
        if (from == null || seen) totals.conversations++;
      } catch {} // an odd conversation counts for nothing, never stops the rest
    }
    return { days: perDay, totals };
  }

  return { dir, start, append, list, get, remove, setRetention, getRetention, expired, prune, stats };
}
