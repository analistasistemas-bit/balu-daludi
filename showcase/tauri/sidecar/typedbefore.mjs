// The text of a Send's card: what the window has NOW, read as the card comes up (tools.mjs addEarlier), with what the plan
// types before the Send, never what was typed as remembered. What was typed only says which fields to look at. The card
// shows a text only when it's sure to be the one that goes, and to whom: in any doubt (another window, the field gone or
// empty, two alike, the cursor elsewhere, somebody else it may go to, not read whole or in time) there's no text, and the
// card says so. The text read is for the person's eyes: it never goes to the model, a file or the log. Password fields
// are never read.
import { mailFieldKind } from './safety.mjs';

const READ_MS = 900; // the card doesn't wait longer than this
const SHOWN = 80;    // how much of a field's value the helper's `ui` gives (hands/main.swift walk, hands-win uia.rs walk)

/** Text without its spaces, line breaks and invisible characters, for telling whether two are the same. */
const bare = (s) => String(s ?? '').normalize('NFC').replace(/[\s\u200b-\u200d\u2060\ufeff]+/g, '');
const name = (s) => String(s ?? '').trim().toLowerCase().replace(/[\s:*]+$/, '');
const isField = (c) => /field|area|combo/i.test(c?.role ?? '') && !/password/i.test(c.role);
const alike = (a, b) => a.role === b.role && name(a.label) === name(b.label);
const RECIPIENT = /^(?:(?:to|para|b?cc|cco)(?!\p{L})|.*(?:recipients?|destinat[aá]rios?)(?!\p{L}))/iu;
const SECRET = /senha|password|passcode|(?:^|\P{L})pin(?!\p{L})/iu;
/** Is this what the field has? A few letters must be all of it; more may have text around them (the person's, or more typed). */
const has = (value, text) => { const v = bare(value), t = bare(text); return !!t && (v === t || (t.length >= 12 && v.includes(t))); };
/** The same with only the start of the field's value to go by. */
const mayHave = (c, text) => { const v = bare(c.value), t = bare(text); return !!v && !!t && (v.startsWith(t) || t.startsWith(v) || has(v, t)); };
const only = (list) => (list.length === 1 ? list[0] : null);
const filled = (c) => !!bare(c.value);
// A search box or a browser's address bar: what it has never goes in a message.
const aside = (c) => /search/i.test(c.role) || mailFieldKind(c.label) === 'search' || /address bar|enter address|barra de endere[çc]o|(?:digite|insira|introduza) (?:o |um )?endere[çc]o/i.test(c.label ?? '');
/** Which part of an e-mail a field is: to, cc, bcc, subject, body or '' (none of it). */
const partOf = (c) => {
  const l = name(c.label), kind = mailFieldKind(l);
  if (RECIPIENT.test(l)) return /(?:^|\P{L})(?:bcc|cco)(?!\p{L})/u.test(l) ? 'bcc' : /(?:^|\P{L})cc(?!\p{L})/u.test(l) ? 'cc' : 'to';
  if (/^(?:add a |adicionar um )?(?:assunto|subject)(?!\p{L})/u.test(l)) return 'subject';
  return kind === 'mail' || (kind !== 'chat' && /area/i.test(c.role)) ? 'body' : '';
};
/** The people in a recipient field's text. */
const people = (s) => String(s ?? '').split(/@/.test(s) ? /[\s,;<>]+/ : /[,;\n]+/).map(name).filter(Boolean);
const JOINED = 24; // points between a field and what is right next to it
// Buttons in a recipient's row that aren't somebody it goes to.
const ROW_BUTTON = /^(?:add|adicionar|remove|remover|delete|excluir|close|fechar|choose|escolher|select|selecionar|show|mostrar|hide|ocultar|expand|expandir|send|enviar|x|×|\+)(?!\p{L})/iu;
const UNREAD = { unread: true };

/**
 * What an act typed, marked for a later request: its request, its window and the field it went in, when `controls` (what
 * the act gave back) tells. items: { field, text }, as addMail (tools.mjs) makes them; the marked ones stay as they are.
 * What went in a password field isn't kept.
 */
export function markTyped(items, { turn, win = null, controls = [] }) {
  const fields = (controls ?? []).filter(isField), secret = (controls ?? []).filter((c) => /password/i.test(c?.role ?? ''));
  return items.flatMap((x) => {
    if (x.turn != null) return [x];
    if (SECRET.test(x.field) || secret.some((c) => (x.field ? name(c.label) === name(x.field) : c.focused))) return [];
    const c = only(fields.filter((f) => mayHave(f, x.text))) ?? (x.field ? only(fields.filter((f) => name(f.label) === name(x.field))) : fields.find((f) => f.focused && bare(f.value)));
    return [{ ...x, turn, win, ...(c ? { at: { role: c.role, label: c.label ?? '' } } : {}) }];
  });
}

/**
 * hands(args, ms): the helper's answer. What the card's Send is about:
 * kept: [{ app, mail, items }], what earlier acts typed (markTyped); items with `here` were typed in this very window.
 * next: [{ field, text, to, all }], what the plan types before the Send, not run yet (to: the field it's typed in, when
 * told; all: over everything that field has).
 * kind: 'mail', 'chat' or 'page' (anywhere else). sends: a message goes, so one only the person wrote counts too.
 * key: it's a key that sends, so what goes is where the cursor is. moved: steps before it may change what the window
 * shows. typing: the card is for typing `next`, whose line break sends.
 * Gives { parts: [{ label, text }] } (whole, as they go), { unread: true } or null (nothing here says otherwise).
 */
export async function readTyped(hands, spec, { kept = [], next = [], kind = 'page', sends = false, key = false, moved = false, typing = false, ms = READ_MS } = {}) {
  const end = Date.now() + ms;
  let timer;
  const late = new Promise((r) => { timer = setTimeout(r, ms, UNREAD); });
  try { return await Promise.race([look().catch(() => UNREAD), late]); } finally { clearTimeout(timer); }

  async function look() {
    const ask = (...args) => hands(args, Math.max(1, end - Date.now()));
    const ui = await ask('ui', spec, 'controls'), win = ui?.window;
    if (win?.id == null || !Array.isArray(ui.controls)) return UNREAD;
    const here = kept.map((k) => ({ ...k, items: k.items.filter((x) => x.here || name(k.app) === name(win.app)) })).filter((k) => k.items.length);
    const mine = here.map((k) => ({ ...k, items: k.items.filter((x) => x.here || x.win === win.id) })).filter((k) => k.items.length), items = mine.flatMap((k) => k.items);
    if (here.length && !items.length && !next.length) return UNREAD; // typed in another window
    if (mine.some((k) => k.mail)) kind = 'mail';
    const fields = ui.controls.filter(isField), focus = ui.controls.find((c) => c.focused);
    const boxes = fields.filter((c) => !aside(c) && (!/combo/i.test(c.role) || partOf(c)));
    if (typing) return (focus ? isField(focus) && !aside(focus) && filled(focus) : boxes.some(filled)) ? UNREAD : null;
    if (!items.length && !next.length) return !sends || (!moved && boxes.some((c) => kind !== 'mail' || partOf(c) === 'body') && !boxes.some(filled)) ? null : UNREAD;
    // A chat or a message the plan opens first can't be seen yet: what it types there is all there is to show, unless it
    // may go after a text that's here now.
    if (moved) return kept.some((k) => k.mail) || !next.length || (kind === 'mail' || next.some((x) => !x.field)) && boxes.some(filled) ? UNREAD : null;

    // All of a field's text: `ui` gives its start, and find-text, asked for that start, the rest (up to 2000 characters;
    // a longer one says it's cut).
    const find = async (q) => (await ask('find-text', `window:${win.id}`, q))?.matches ?? [];
    const whole = async (c) => {
      const start = String(c.value ?? '');
      if ([...start].length < SHOWN) return start;
      const m = only((await find(start)).filter((x) => x.role === c.role && String(x.bounds) === String(c.bounds)));
      const text = String(m?.name ?? m?.text ?? '');
      return m && !m.cut && text.startsWith(start) ? text : null;
    };

    // What the plan types, in the field it goes in: a fill (or select all first) replaces what's there, typing adds to it
    // at a cursor nobody sees, so only an empty field is sure.
    const put = new Map();
    for (const x of next) {
      const to = name(x.field || x.to), same = to ? fields.filter((c) => name(c.label) === to) : [];
      const c = to ? only(same.length ? same : fields.filter((f) => name(f.label).includes(to)))
        : focus ? (isField(focus) && !aside(focus) ? focus : null)
        : only(kind === 'mail' ? boxes.filter((f) => partOf(f) === 'body') : boxes);
      if (c ? !x.field && !(x.all && c === focus) && !put.has(c) && filled(c) : kind !== 'page' || boxes.some(filled) && !x.field) return UNREAD;
      put.set(c ?? { label: to }, (x.field || x.all ? '' : put.get(c) ?? '') + x.text);
    }
    const textOf = async (c) => put.get(c) ?? whole(c);
    const cursorOut = (list) => !!focus && !put.size && (isField(focus) || key) && !list.includes(focus);
    return kind === 'mail' ? mail() : kind === 'chat' ? chat() : page();

    // One draft, all of it: who it goes to (To, Cc, Bcc), the subject and the text.
    async function mail() {
      const draft = { to: [], cc: [], bcc: [], subject: [], body: [] };
      for (const c of boxes) draft[partOf(c) || (items.some((x) => x.at && alike(x.at, c)) ? 'body' : 'other')]?.push(c);
      const all = Object.values(draft).flat();
      if (Object.values(draft).some((g) => g.length > 1) || !draft.to.length || !draft.body.length) return UNREAD;
      if (cursorOut(all) || boxes.some((c) => filled(c) && !all.includes(c))) return UNREAD;
      const emails = await find('@');
      const texts = await Promise.all(all.map((c) => (RECIPIENT.test(name(c.label)) ? sentTo(c, all, emails) : textOf(c))));
      if (texts.includes(null) || !bare(texts[all.indexOf(draft.body[0])])) return UNREAD;
      return { parts: all.map((c, i) => ({ label: c.label ?? '', text: texts[i] })).filter((p) => bare(p.text)) };
    }

    // Who a recipient field has: its text, and the people that turned into chips, which aren't in it any more. A chip only
    // counts in that field's own row, between its label and the field with no room left for anybody else; anything there
    // that isn't what was typed, or can't be told, is null.
    async function sentTo(c, all, emails) {
      const text = await textOf(c);
      if (text == null || !box(c)) return null;
      const typed = people(items.filter((x) => RECIPIENT.test(x.at?.label || x.field) && partOf({ label: x.at?.label || x.field }) === partOf(c)).map((x) => x.text).join(', '));
      const left = [...new Set(typed.filter((p) => !people(text).includes(p)))];
      const at = box(c), rest = all.filter((f) => f !== c).map(box);
      if (rest.includes(null)) return null;
      const from = Math.min(at.x, ...rest.map((b) => b.x)), to = Math.max(at.right, ...rest.map((b) => b.right));
      const inRow = (b) => b && b.midY > at.y && b.midY < at.bottom;
      const over = ui.controls.filter((f) => f !== c).map(box).filter((b) => b && b.bottom <= at.y + 4 && b.right > from && b.x < to);
      let top = Math.max(win.bounds?.[1] ?? -Infinity, ...over.map((b) => b.bottom));
      let start = from;
      if (at.x - from > JOINED || at.y - top >= at.h) {
        const word = /destinat/.test(name(c.label)) ? { to: 'para', cc: 'cc', bcc: 'cco' }[partOf(c)] : name(c.label).split(/\s/)[0];
        const label = (await find(word)).filter((m) => name(m.name ?? m.text) === word).map(box).filter((b) => inRow(b) && b.right <= at.x + 4).sort((a, b) => b.right - a.right)[0];
        if (!label) return null;
        if (at.x - from > JOINED) start = label.right;
        top = at.y;
      }
      const chips = (await Promise.all(left.map(async (p) => (await find(p)).filter((m) => !m.cut && name(m.name ?? m.text) === p).map((m) => ({ ...box(m), p }))))).flat()
        .filter((b) => inRow(b) && b.x >= start - 4 && b.right <= at.x + 4).sort((a, b) => a.x - b.x);
      if (left.length && (chips.length || !bare(text)) && left.some((p) => !chips.some((b) => b.p === p))) return null;
      let end = start;
      for (const b of [...chips, at]) { if (b.x - end > JOINED) return null; end = Math.max(end, b.right); }
      // Somebody else in the row, or in a line of chips above it.
      const near = (b) => b && b.midY > top && b.midY < at.bottom && b.midX > start && b.midX < to;
      const known = (said) => people(said).every((p) => chips.some((b) => b.p === p) || people(text).includes(p));
      if (emails.some((m) => near(box(m)) && String(m.bounds) !== String(c.bounds) && (m.cut || !known(m.name ?? m.text)))) return null;
      if (ui.controls.some((f) => !all.includes(f) && near(box(f)) && !RECIPIENT.test(name(f.label)) && !ROW_BUTTON.test(name(f.label)) && !(name(f.label) && known(f.name ?? f.label)))) return null;
      return [...new Set(chips.map((b) => b.p)), text].filter((x) => bare(x)).join(', ');
    }

    // One box: the one with the cursor for a key, the only one with a text for a click.
    async function chat() {
      const byCursor = key && focus && !put.size;
      const c = put.size ? only([...put.keys()]) : byCursor ? boxes.find((f) => f === focus) : only(boxes.filter(filled));
      if (!c || (!byCursor && (cursorOut([c]) || boxes.some((f) => f !== c && (filled(f) || alike(f, c)))))) return UNREAD;
      if (!put.size && !byCursor && !items.some((x) => (x.at ? alike(x.at, c) : x.field ? name(c.label).includes(name(x.field)) : mayHave(c, x.text)))) return UNREAD;
      const text = await textOf(c);
      return bare(text) ? { parts: [{ label: c.label ?? '', text }] } : UNREAD;
    }

    // Any other window: the fields that were typed in.
    async function page() {
      const part = async (c) => { const text = await whole(c); return bare(text) ? { c, label: c.label ?? '', text } : null; };
      if (key && focus && !put.size) { const p = isField(focus) ? await part(focus) : null; return p ? { parts: [{ label: p.label, text: p.text }] } : UNREAD; }
      const full = fields.filter(filled), wanted = [];
      // Text typed bit by bit in the same field is one.
      for (const x of items) {
        const last = wanted.at(-1);
        if (last && !x.field && !last.field && (!x.at || !last.at || alike(x.at, last.at))) { last.text += x.text; last.at ??= x.at; } else wanted.push({ ...x });
      }
      const read = await Promise.all(wanted.map(async (x) => {
        const named = x.at ? full.filter((c) => alike(c, x.at)) : x.field ? full.filter((c) => name(c.label) === name(x.field)) : [];
        const c = named.length ? only(named) : x.at ? null : only(full.filter((f) => mayHave(f, x.text)));
        if (!c) return named.length || !put.size ? null : 'gone'; // no longer there: what the plan types is all that goes
        if (put.has(c)) return 'gone';
        const p = fields.filter((f) => alike(f, c)).length === 1 ? await part(c) : null;
        return p && (named.length || has(p.text, x.text)) ? p : null;
      }));
      if (read.includes(null)) return UNREAD;
      const parts = read.filter((p, i) => p !== 'gone' && read.findIndex((q) => q.c === p.c) === i);
      // The cursor in another box with text in it: that one may be what goes.
      if (focus && !put.size && isField(focus) && filled(focus) && !parts.some((p) => p.c === focus)) return UNREAD;
      return { parts: [...parts.map(({ label, text }) => ({ label, text })), ...[...put].map(([c, text]) => ({ label: c.label ?? '', text }))] };
    }
  }
}

/** Where something is, in screen points, or null when the helper didn't say. */
function box({ bounds: b } = {}) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite) || b[2] <= 0 || b[3] <= 0) return null;
  const [x, y, w, h] = b;
  return { x, y, h, right: x + w, bottom: y + h, midX: x + w / 2, midY: y + h / 2 };
}
