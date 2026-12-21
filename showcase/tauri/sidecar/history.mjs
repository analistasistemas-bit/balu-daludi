// Local conversation history (v2.0 dashboard, part 6): kept only on this Mac, in the app's data folder
// (~/Balu-Daludi/Data/history), one JSON file per conversation plus a small index.json (list cache and the
// retention setting). Nothing here touches the network. The Home numbers and 14-day chart (stats) are computed
// from the very same conversation files, so they always match the History list.
// Writes are atomic (temp file, fsync, rename), files are private (0600). A conversation file that doesn't parse
// is skipped, never fatal. Ids passed in are checked against a strict pattern, so no id can reach outside the folder.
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
      const idx = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
      if (RETENTION_CHOICES.includes(idx?.retentionDays)) retentionDays = idx.retentionDays;
    } catch {} // missing or corrupt index: rebuilt from the files below
    let names = [];
    try { names = fs.readdirSync(dir); } catch {}
    for (const n of names) {
      const m = FILE.exec(n);
      if (!m) continue;
      try {
        const c = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
        if (isConv(c) && c.id === m[1]) convs.set(c.id, c);
      } catch {} // corrupt conversation: skipped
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
    }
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

  /** Removes conversations not touched within the retention period. Returns the removed ids. */
  function prune() {
    load();
    if (!retentionDays) return [];
    const cutoff = now() - retentionDays * DAY;
    const old = [...convs.values()].filter((c) => c.updatedAt < cutoff).map((c) => c.id);
    for (const id of old) remove(id);
    return old;
  }

  /**
   * Home numbers from the stored conversations: per local day for the last `days` days (oldest first), how many
   * user messages came by voice and by text; totals over everything kept: conversations, messages (user +
   * assistant, same as the sum of list() counts) and approved actions (action cards with approved: true, i.e. approved
   * with a click on the review card, the log's "Approved" lines). since (ms, after "Reset statistics"): only entries at
   * or after it count, and a conversation counts if it has one; nothing is deleted. Without it, every kept conversation.
   */
  function stats({ days = 14, since = null } = {}) {
    load();
    const t = now();
    const from = Number.isFinite(since) ? since : null;
    const perDay = [];
    const byDate = new Map();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(t);
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const row = { date: dayKey(d.getTime()), voice: 0, text: 0 };
      perDay.push(row);
      byDate.set(row.date, row);
    }
    const totals = { conversations: from == null ? convs.size : 0, messages: 0, approvedActions: 0 };
    for (const c of convs.values()) {
      let seen = false;
      for (const m of c.messages) {
        if (from != null && !(m.at >= from)) continue;
        seen = true;
        if (m.role === 'user' || m.role === 'assistant') totals.messages++;
        if (m.action?.approved === true) totals.approvedActions++;
        if (m.role === 'user') { const row = byDate.get(dayKey(m.at)); if (row) row[m.via === 'voice' ? 'voice' : 'text']++; }
      }
      if (from != null && seen) totals.conversations++;
    }
    return { days: perDay, totals };
  }

  return { dir, start, append, list, get, remove, setRetention, getRetention, prune, stats };
}
