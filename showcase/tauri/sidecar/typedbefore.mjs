// The text of a Send's card when it was typed in an earlier request: what the window has NOW, read as the card comes up
// (tools.mjs addEarlier), never what was typed as remembered. What was typed only says which fields to look at. In any
// doubt (another window, the field gone or empty, two alike, not read whole or in time) there's no text, and the card says
// so. The text read is for the person's eyes: it never goes to the model, a file or the log. Password fields are never read.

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
 * kept: [{ app, mail, items }], what was typed in earlier requests (markTyped). hands(args, ms): the helper's answer.
 * key: it's a key that sends, so in a chat what goes is the field with the focus. moved: steps before it may change what
 * the window shows. Gives { parts: [{ label, text }] } (whole, as they are now), { unread: true, elsewhere? } (elsewhere:
 * it was typed in another window) or null (the app isn't one of these).
 */
export async function readTyped(hands, spec, kept, { key = false, moved = false, ms = READ_MS } = {}) {
  const end = Date.now() + ms;
  let timer;
  const late = new Promise((r) => { timer = setTimeout(r, ms, { unread: true }); });
  try { return await Promise.race([look().catch(() => ({ unread: true })), late]); } finally { clearTimeout(timer); }

  async function look() {
    const ask = (...args) => hands(args, Math.max(1, end - Date.now()));
    const ui = await ask('ui', spec, 'controls'), win = ui?.window;
    if (win?.id == null || !Array.isArray(ui.controls)) return { unread: true };
    const here = kept.filter((k) => name(k.app) === name(win.app));
    if (!here.length) return null;
    const mine = here.map((k) => ({ ...k, items: k.items.filter((x) => x.win === win.id) })).find((k) => k.items.length);
    if (!mine) return { unread: true, elsewhere: true };
    if (moved) return { unread: true };
    const fields = ui.controls.filter(isField), full = fields.filter((c) => bare(c.value)), focus = ui.controls.find((c) => c.focused);

    // All of a field's text: `ui` gives its start, and find-text, asked for that start, the rest (up to 2000 characters;
    // a longer one says it's cut).
    const whole = async (c) => {
      const start = String(c.value);
      if ([...start].length < SHOWN) return start;
      const found = await ask('find-text', `window:${win.id}`, start);
      const m = only((found?.matches ?? []).filter((x) => x.role === c.role && String(x.bounds) === String(c.bounds)));
      const text = String(m?.name ?? m?.text ?? '');
      return m && !m.cut && text.startsWith(start) ? text : null;
    };
    const part = async (c) => { const text = await whole(c); return text == null ? null : { label: c.label ?? '', text }; };
    if (key && !mine.mail && focus) {
      const p = isField(focus) && bare(focus.value) ? await part(focus) : null;
      return p ? { parts: [p] } : { unread: true };
    }

    // The fields to look at: text typed bit by bit in the same one is one.
    const wanted = [];
    for (const x of mine.items) {
      const last = wanted.at(-1);
      if (last && !x.field && !last.field && (!x.at || !last.at || alike(x.at, last.at))) { last.text += x.text; last.at ??= x.at; } else wanted.push({ ...x });
    }
    const read = await Promise.all(wanted.map(async (x) => {
      const named = x.at ? full.filter((c) => alike(c, x.at)) : x.field ? full.filter((c) => name(c.label) === name(x.field)) : [];
      const c = named.length ? only(named) : x.at ? null : only(full.filter((f) => mayHave(f, x.text)));
      const p = c && full.filter((f) => alike(f, c)).length === 1 ? await part(c) : null;
      if (p && (named.length || has(p.text, x.text))) return { ...p, c };
      if (!mine.mail || !RECIPIENT.test(x.at?.label || x.field)) return null;
      // Who it's to turns into a chip, which isn't a field any more: shown only if the window still says it.
      const found = await ask('find-text', `window:${win.id}`, x.text.trim()).catch(() => null);
      const chip = (found?.matches ?? []).find((m) => !m.cut && name(m.name ?? m.text) === name(x.text));
      return chip ? { label: x.field, text: String(chip.name ?? chip.text) } : 'chip';
    }));
    const parts = read.filter((p, i) => p && p !== 'chip' && read.findIndex((q) => q === p || (q?.c && q.c === p.c)) === i);
    if (read.includes(null) || !parts.some((p) => !RECIPIENT.test(p.label))) return { unread: true };
    // In a chat, the cursor in another box with text in it: that one may be what goes.
    if (!mine.mail && focus && isField(focus) && bare(focus.value) && !parts.some((p) => p.c === focus)) return { unread: true };
    return { parts: parts.map(({ label, text }) => ({ label, text })) };
  }
}

/** The card's text: what was read, then what this request typed (items), each once. */
export function joinTyped(parts, items) {
  const next = items.filter((x) => x.turn == null); // not run yet: a fill replaces what its field has
  const left = parts.filter((p) => !next.some((x) => x.field && name(x.field) === name(p.label)));
  const more = items.filter((x) => x.turn == null || !left.some((p) => has(p.text, x.text)));
  return [...left, ...more].map((x) => x.text).join('\n');
}
