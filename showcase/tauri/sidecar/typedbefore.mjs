// The text of a Send's card: what the window has NOW, read as the card comes up (tools.mjs addEarlier), with what the plan
// types before the Send, never what was typed as remembered. What was typed only says which fields to look at. The card
// shows a text only when it's sure to be the one that goes, and to whom: in any doubt (another window, the field gone or
// empty, two alike, the cursor elsewhere, somebody else it may go to, not read whole or in time) there's no text, and the
// card says so. The text read is for the person's eyes: it never goes to the model, a file or the log. Password fields
// are never read.
import { MESSAGING, isBrowserApp, mailFieldKind } from './safety.mjs';

export const READ_MS = 900; // the card doesn't wait longer than this
const SHOWN = 80;    // how much of a field's value the helper's `ui` gives (hands/main.swift walk, hands-win uia.rs walk)

/** Text without its spaces, line breaks and invisible characters, for telling whether two are the same. */
const bare = (s) => String(s ?? '').normalize('NFC').replace(/[\s\u200b-\u200d\u2060\ufeff]+/g, '');
const name = (s) => String(s ?? '').trim().toLowerCase().replace(/[\s:*]+$/, '');
export const isField = (c) => /field|area|combo/i.test(c?.role ?? '') && !/password/i.test(c.role);
const alike = (a, b) => a.role === b.role && name(a.label) === name(b.label);
const RECIPIENT = /^(?:(?:to|para|b?cc|cco)(?!\p{L})|.*(?:recipients?|destinat[aá]rios?)(?!\p{L}))/iu;
export const SECRET = /senha|password|passcode|(?:^|\P{L})pin(?!\p{L})/iu;
/** Is this what the field has? A few letters must be all of it; more may have text around them (the person's, or more typed). */
const has = (value, text) => { const v = bare(value), t = bare(text); return !!t && (v === t || (t.length >= 12 && v.includes(t))); };
/** The same with only the start of the field's value to go by. */
const mayHave = (c, text) => { const v = bare(c.value), t = bare(text); return !!v && !!t && (v.startsWith(t) || t.startsWith(v) || has(v, t)); };
/** Did a text typed only in part get into one of these fields? */
export const landed = (controls, text) => (controls ?? []).some((c) => isField(c) && !aside(c) && mayHave(c, text));
const only = (list) => (list.length === 1 ? list[0] : null);
// unread: the helper couldn't tell what the field has, so it isn't an empty one.
const filled = (c) => !!c.unread || !!bare(c.value);
/** A name as it looks: two that only differ in what nobody sees (an invisible letter, a direction mark) are alike. */
const shown = (s) => String(s ?? '').normalize('NFC').replace(/[\p{Cf}\u034f\u115f\u1160\u2800\u3164\uffa0]+/gu, '').replace(/[^\S\n]+/g, ' ').trim().toLowerCase();
// Direction marks, which apps put around names on their own.
const MARKS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g;
const drawn = (s) => String(s ?? '').normalize('NFC').replace(MARKS, '').replace(/[^\S\n]+/g, ' ').trim().toLowerCase();
/** Is there an invisible letter in it, that no writing or emoji needs there? */
const sneaky = (s) => /[\u00ad\u034f\u115f\u1160\u180e\u200b\u2060-\u2064\u2800\u3164\ufeff\uffa0]|[\u{e0000}-\u{e007f}](?<!\u{1f3f4}[\u{e0000}-\u{e007f}]*)|(?:^|[\p{Script=Latin}\d\s])[\u200c\u200d]|[\u200c\u200d](?:[\p{Script=Latin}\d\s]|$)/u.test(String(s ?? '').replace(MARKS, ''));
// A search box or a browser's address bar: what it has never goes in a message.
const aside = (c) => /search/i.test(c.role) || mailFieldKind(c.label) === 'search' || /address bar|enter address|barra de endere[çc]o|(?:digite|insira|introduza) (?:o |um )?endere[çc]o/i.test(c.label ?? '');
/**
 * Typing `text` failed and it isn't there: does its field (label; '' for the one with the cursor, or the only one) have
 * something else than `old`, the text it had (undefined or null: nobody could tell)? A letter that stayed, for one.
 */
export function leftover(controls, label, old) {
  const all = (controls ?? []).filter((c) => isField(c) && !aside(c)), its = label ? all.filter((c) => name(c.label) === name(label)) : [];
  const c = only(its) ?? all.find((c) => c.focused) ?? only(all), v = bare(c?.value), was = bare(old);
  return !!v && !(was && (v === was || ([...String(c.value)].length >= SHOWN && was.startsWith(v))));
}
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
// Points from a window's top (a browser's, from its address bar) where a chat's header is: under it come its messages, and
// in a group each has the name of who wrote it.
const TOP = 75, WEB_TOP = 110;
// A part of a chat window's title, or of what's at its top, that says nothing about whose chat it is.
const NOBODY = /^(?:channels?|cana(?:l|is)|search|pesquisar?|buscar?|(?:mentions|men[çc][õo]es)(?: (?:&|and|e) (?:reactions|rea[çc][õo]es))?|notifica(?:tions?|[çc](?:[ãa]o|[õo]es))|saved(?: items)?|salv[ao]s|(?:itens )?salvos|everyone|todos|apps?|people|pessoas|directories|diret[óo]rios?|files|arquivos|stories|status|requests|solicita[çc][õo]es|unreads?|n[ãa]o lidas?|chats?|conversas?|bate-?papos?|direct|conversations?|inbox|caixa de entrada|home|in[ií]cio|web|activity|atividade|facebook|twitter|x|untitled|sem t[ií]tulo|(?:direct )?messages?|mensage(?:m|ns)(?: diretas?)?|dms?|threads?|groups?|grupos?|contacts?|contatos?|unknown|desconhecido|(?:new|nov[ao]) (?:message|mensagem|chat|conversa|tab|guia|aba|group|grupo)|\d*)$/i;
// The buttons and notes next to the name in a chat's header.
const HEADER_WORDS = /^(?:search|pesquisar?|buscar?|procurar|(?:video |voice |start (?:a )?|audio )?calls?|(?:video|audio|voice) ?call|ligar|liga[çc](?:[ãa]o|[õo]es)|chamadas?(?: de (?:v[ií]deo|voz|[áa]udio))?|v[ií]deo|video|voice|voz|[áa]udio|online|offline|away|ausente|dispon[ií]vel|available|details|detalhes|info|menu|more(?: options)?|mais(?: op[çc][õo]es)?|options|op[çc][õo]es|back|voltar|close|fechar|minimi[sz]e|minimizar|maximi[sz]e|maximizar|zoom|settings|ajustes|configura[çc][õo]es|profile|perfil|contact info|dados do (?:contato|grupo)|archived?|arquivad[ao]s?|status|calls|send|enviar|add|adicionar|mute|silenciar|unread|n[ãa]o lidas?|all|tod[ao]s|favorites|favorit[ao]s|pin(?:ned)?|fixad[ao]s?|today|hoje|yesterday|ontem)$|^(?:last seen|visto por|(?:tap|click|clique|toque) )|(?:typing|digitando|escrevendo|recording|gravando)(?:…|\.{3})?$|^[\d\s:.,/+()-]*(?:[ap]\.?m\.?)?$/iu;
// "Message to Ana", "Digite uma mensagem para Ana", "Message #team".
const NAMED_BOX = /(?:message|mensagem)\s+(?:(?:to|para|for)\s+|(?=[@#]))(\S.*)$/iu;
const quoted = (s) => String(s).replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'); // (only these: with u, any other one escaped is an error)
/** A window's title without what changes on its own: the unread count next to the app's name ("(3) WhatsApp"; in any other
 *  place "(1)" may be somebody's name), "Edited", a browser's name. */
export const plainTitle = (title, app = '') => {
  const apps = `(?:${MESSAGING.source.replace(/\\b/g, '')}${app ? `|${quoted(app)}` : ''})(?![\\p{L}\\d])`;
  const t = String(title ?? '').replace(/(?![\u200c\u200d])\p{Cf}/gu, '').replace(new RegExp(`(^|[-–—|•·]\\s+)\\(\\d+\\+?\\)\\s*(?=${apps})`, 'giu'), '$1').replace(new RegExp(`((?:^|[-–—|•·]\\s+)${apps})\\s*\\(\\d+\\+?\\)(?=\\s*(?:$|[-–—|•·]))`, 'giu'), '$1').replace(/\s+[-–—|]\s+\d+ (?:new items?|nov[oa]s? ite[mn]s?|ite[mn]s? nov[oa]s?)/i, '').replace(/\s+[—–-]\s+Edited$/i, '').replace(/^[\s*!•●]+/, '').trim();
  const at = isBrowserApp(app) ? t.search(new RegExp(`\\s[-–—]\\s${quoted(app)}(?:\\s|$)`, 'iu')) : -1;
  return at > 0 ? t.slice(0, at) : t;
};
// A title that tells of something else than the chat that's open: a message that came, or a page of the app.
const ELSE = /^(?:friends|amigos|later|mais tarde|drafts?|rascunhos?|calls?|chamadas?|calendar|calend[áa]rio|(?:new|nov[ao]) (?:message|mensagem)\s.*|\(?\d+\)? (?:new|unread|nov[ao]s?|mensage(?:m|ns)|messages?)(?:\s.*)?|.*\s(?:sent|messaged|replied|reacted|mentioned|liked|loved|commented|shared|tagged|invited|added|unsent|deleted|enviou|mandou|respondeu|reagiu|mencionou|curtiu|amou|comentou|compartilhou|marcou|convidou|adicionou|apagou|cancelou|is (?:typing|calling)|est[áa] digitando|est[áa] (?:te )?ligando)(?:\s.*)?)$/iu;
const APP_PART = new RegExp(`^(?:${MESSAGING.source.replace(/\\b/g, '')}|microsoft teams|whatsapp (?:web|business|beta))$`, 'i');
/** Whose chat a window's title says is open, all it has but for the app's own name ("Obra 12 - Cliente"), or '' when it
 *  doesn't start with that ("WhatsApp", "Threads - Acme - Slack"). parts: that, and its first part. */
export const titleWho = (title, app) => {
  const parts = plainTitle(title, app).split(/(\s+[-–—|•·]\s+|\s*[|•]\s*)/);
  const its = parts.flatMap((x, i) => (i % 2 || !x.trim() || APP_PART.test(x.trim()) || name(x) === name(app) ? [] : [[parts[i - 1] ?? '', x.trim()]]));
  if (its.length > 1 && /^chats?$/i.test(its[0][1])) its.shift(); // Teams: "Chat | Ana | Microsoft Teams"
  const first = its[0]?.[1] ?? '';
  return !first || sneaky(title) || NOBODY.test(first) || ELSE.test(first) ? [] : [its.map(([gap, x], i) => (i ? gap : '') + x).join(''), first];
};
/** The same name without the sign of a channel or a person, or what kind of chat it is ("Ana (DM)" in Slack). */
const plainName = (s) => shown(s).replace(/^[@#]\s*/, '').replace(/\s*\((?:dm|mpdm|canal|channel|direct message|mensagem direta|private channel|canal privado|grupo|group)\)$/, '');
/** Text as it's compared before it's sent: runs of spaces and line breaks count as one. */
const flat = (s) => String(s ?? '').normalize('NFC').replace(/[\u200b-\u200d\u2060\ufeff]+/g, '').replace(/\s+/g, ' ').trim();

// Lines that change on their own: somebody typing, or being there, and how long ago.
const LIVELY = /^(?:.{0,40}\s)?(?:typing|digitando|escrevendo|recording|gravando)(?: (?:audio|[áa]udio))?(?:…|\.{3})?$|^online$|^(?:last seen|visto por [uú]ltimo)\b.*$|^(?:h[áa] )?\d+\s*(?:s|seg|segundos?|min|minutos?|h|horas?|sec|seconds?|minutes?|hours?)(?: (?:ago|atr[áa]s))?$|^(?:agora|just now|now)$/iu;
const linesOf = (list) => [...new Set((list ?? []).map(flat))].filter((l) => l && !/^…\(\d+ more/.test(l) && !LIVELY.test(l));
/** The lines the window had are still there, in the same order, number by number (more may have come). */
const sameLines = (a, b) => {
  const on = b.lines.filter((l) => a.lines.includes(l));
  return a.lines.every((l) => b.lines.includes(l) || b.off?.includes(l)) && a.lines.filter((l) => on.includes(l)).join('\n') === on.join('\n');
};
/**
 * The ONE place that says when nothing is ever sent and no card asks: a chat, and nobody can tell whose. To ask with the
 * warning card instead, make this give false (and let sameSend pass it).
 */
export const unnamed = (seen) => seen?.kind === 'chat' && !seen.who && !seen.search;
/** Would the steps still to come take the place of a text that's there now, or may be there? */
export const loses = (seen) => !!seen?.over && seen.old !== undefined && seen.old !== '';
/**
 * Is what's there now (b) still what the card showed (a)? Both: { win, title, who, lines, off, whole, kind, text, unread,
 * old, todo, typing, before, moved, search } (tools.mjs addEarlier). unread: approved with no text on the card. todo: read
 * before the plan typed in it; old: the text it had then. before: read with typing still to come, which may change the
 * title of anything but a chat. moved: read before steps that open something, so only its text can be told. place: only
 * the window, whose message it is and the text it had, whatever the new one.
 */
export function sameSend(a, b, place = false) {
  if (b.win == null) return false;
  if (!a.moved) {
    if (a.win !== b.win || (a.title !== b.title && (a.kind === 'chat' || a.before === b.before)) || (a.who || '') !== (b.who || '')) return false;
    if (b.todo && (b.over || b.typing || b.old === null) && a.old !== b.old) return false; // the text it would replace, or send
    if (a.search || b.search) return !!a.search === !!b.search && (place || flat(a.text) === flat(b.text));
    if (a.kind === 'chat' && !(a.who && a.lines && b.lines && sameLines(a, b))) return false;
    // The card had only the warning: all of it was read, and nothing in it changed.
    if (a.kind !== 'page' && a.unread && !place && !a.todo) return a.whole != null && a.whole === b.whole;
  }
  // Approved with no text before it was typed: what's there now has a card of its own.
  return place || (a.unread ? a.kind === 'page' || !a.todo || !!b.todo : !b.unread && flat(a.text) === flat(b.text));
}

// What a read says of the fields, and of one thing it found.
const fieldsOf = (controls) => JSON.stringify(controls.filter(isField).map((c) => [c.role, c.label ?? '', c.value ?? '', !!c.focused, !!c.unread]));
const mark = (m) => JSON.stringify([m.role, m.bounds, m.name ?? m.text, !!m.cut]);
/** A short sum of a text (FNV-1a, 32 bits, over its UTF-8), as the helpers make it: a long one doesn't fit in a call. */
export const sumOf = (text) => { let h = 0x811c9dc5; for (const b of Buffer.from(String(text), 'utf8')) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h; };
/**
 * What the helper itself looks at again right before the step that sends (act's `expect`), with no other program in
 * between: the window's title, its fields (role, label, how their text starts, and the sum of a long one) and its last lines.
 */
export const expectOf = (seen) => (seen?.win == null || seen.raw == null || !seen.controls ? undefined : {
  title: seen.raw, fields: seen.controls.filter((c) => isField(c) && !c.offscreen).map((c) => { const t = seen.long?.find((l) => l.at === String(c.bounds))?.text; return [c.role, c.label ?? '', c.value ?? '', ...(t == null ? [] : [sumOf(t)])]; }),
  lines: seen.kind === 'chat' ? (seen.texts ?? []).filter((l) => seen.lines?.includes(flat(l))).slice(-6) : [],
});
/**
 * The last read before something is sent, or a text replaced: one look at the window, which must still be as the reads
 * just before it had it (seen: its win, title, fields, lines, and again, the long texts and the name found in it).
 */
export async function asSeen(hands, seen, ms = READ_MS) {
  const spec = `window:${seen.win}`;
  let timer;
  const late = new Promise((r) => { timer = setTimeout(r, ms, []); });
  const again = seen.again ?? [], long = (seen.long ?? []).filter((l) => l.asked);
  const [ui, ...found] = await Promise.race([Promise.all([['ui', spec], ...again.map(([q]) => ['find-text', spec, q]), ...long.map((l) => ['field-text', spec, l.at])].map((x) => hands(x, ms))).catch(() => []), late]);
  clearTimeout(timer);
  const w = ui?.window;
  if (w?.id !== seen.win || plainTitle(w.title, w.app) !== seen.title || (seen.who && sneaky(w.title)) || !Array.isArray(ui.controls) || fieldsOf(ui.controls) !== seen.fields) return false;
  if (again.some(([, was], i) => !(found[i]?.matches ?? []).some((m) => mark(m) === was)) || long.some((l, i) => found[again.length + i]?.text !== l.text)) return false;
  return !(seen.kind === 'chat' || (seen.kind === 'mail' && seen.unread)) || !seen.lines || (Array.isArray(ui.texts) && sameLines(seen, { lines: linesOf(ui.texts), off: linesOf(ui.elsewhere) }));
}
/** Are these texts, typed one after the other, in the window's fields now, every letter of them? */
export async function inField(hands, spec, texts, ms = READ_MS) {
  const list = [texts].flat().map(bare).filter(Boolean), one = list.join('');
  const fields = ((await hands(['ui', spec, 'controls'], ms).catch(() => null))?.controls ?? []).filter((c) => isField(c) && !aside(c) && bare(c.value));
  const values = (await Promise.all(fields.map(async (c) => {
    const start = String(c.value);
    if ([...start].length < SHOWN) return start;
    const m = only(((await hands(['find-text', spec, start], ms).catch(() => null))?.matches ?? []).filter((x) => x.role === c.role && String(x.bounds) === String(c.bounds)));
    const text = m && !m.cut ? m.name ?? m.text : (await hands(['field-text', spec, String(c.bounds)], ms).catch(() => null))?.text;
    return typeof text === 'string' && text.startsWith(start) ? text : start;
  }))).map(bare);
  const inOne = (t) => values.some((v) => v.endsWith(t) || (t.length >= 12 && v.includes(t)));
  return !!one && (inOne(one) || (new Set(list).size === list.length && list.every(inOne)));
}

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
 * about: an object that gets the window read: win, title, controls; who the message goes to (a chat: by the window's title,
 * its box or its header, where one of `names`, the words the plan clicked or typed, is; an e-mail: what its recipient
 * fields have, but for what the plan types there); lines, its words (off: the ones scrolled out of sight); whole, all of a
 * chat's or an e-mail's fields when the card has no text of them (null: some of it couldn't be read). A window that can't be read still says its title.
 * touch: [{ field, to, over, cut }], where the plan is about to type (over: in the place of what's there; cut: a key that
 * only takes it away). old: the text that's there now, '' (none, for sure) or null (nobody could tell). search: it's only a
 * search box. over: what the plan types would replace a text that's in the window now. fields, again: for the last look
 * (asSeen). mixed: the window changed between one read and the next.
 */
export async function readTyped(hands, spec, { kept = [], next = [], kind = 'page', sends = false, key = false, moved = false, typing = false, names = [], touch = [], about = null, ms = READ_MS } = {}) {
  const end = Date.now() + ms;
  const ask = async (...args) => {
    const r = await hands(args, Math.max(1, end - Date.now())), w = r?.window ?? r?.matches?.[0]?.window;
    if (w && at.win != null && (w.id !== at.win || plainTitle(w.title, w.app) !== at.title)) at.mixed = true;
    return r;
  };
  const at = { again: [] }, found = new Map();
  let timer, got = UNREAD;
  const late = new Promise((r) => { timer = setTimeout(r, ms); });
  try { await Promise.race([all().catch(() => {}), late]); } finally { clearTimeout(timer); }
  if (about) {
    if (at.win == null) await titled().catch(() => {});
    Object.assign(about, at);
  }
  return got;

  async function titled() {
    const w = (await Promise.race([hands(['locate', spec], ms), new Promise((r) => { timer = setTimeout(r, ms); })]).finally(() => clearTimeout(timer)))?.window;
    if (w?.id != null) Object.assign(at, { win: w.id, title: plainTitle(w.title, w.app), raw: String(w.title ?? ''), app: w.app, ...(touch.length && kind !== 'page' ? { old: null, over: touch.some((x) => x.over) } : {}) });
  }

  async function all() {
    const ui = await ask('ui', spec, 'controls'), win = ui?.window;
    if (win?.id == null || !Array.isArray(ui.controls)) return;
    Object.assign(at, { win: win.id, title: plainTitle(win.title, win.app), raw: String(win.title ?? ''), app: win.app, controls: ui.controls, fields: fieldsOf(ui.controls) });
    const isChat = kind === 'chat', cursor = ui.controls.find((c) => c.focused); // `look` may find that it's an e-mail
    if (isChat && (key || typing) && !touch.some((x) => x.field || x.to) && cursor && isField(cursor) && aside(cursor)) at.search = true;
    const [read, held] = await Promise.all([look(ui, win).catch(() => UNREAD), kind === 'page' || !touch.length ? undefined : heldNow(ui, win).catch(() => null)]);
    // Anywhere but in a message, only what the plan itself fills tells whether it takes the place of something.
    at.over = kind === 'page' ? next.some(replaces) : touch.some((x) => x.over) || !!at.blind;
    if (held !== undefined) at.old = held;
    got = read;
    if (about) await whose(ui, win, read, isChat);

    function replaces(x) {
      const all = ui.controls.filter(isField), to = x.field ? all.filter((c) => name(c.label).includes(name(x.field))) : all.filter((c) => c.focused);
      return !!(x.field || x.all) && (to.length ? to : all).some(filled);
    }
  }

  // What the window says for some words (find-text), once for each.
  // off: the ones scrolled out of sight too (the helper gives them last).
  function find(win, q, off = false) {
    if (!found.has(q)) found.set(q, ask('find-text', `window:${win.id}`, q, 'off').then((r) => r?.matches ?? []));
    return off ? found.get(q) : found.get(q).then((all) => all.filter((m) => !m.offscreen));
  }
  // All of a field's text: `ui` gives its start, and find-text, asked for that start, the rest (up to 2000 characters;
  // a longer one says it's cut, and field-text gives it).
  async function whole(win, c) {
    const start = String(c.value ?? '');
    if (c.unread) return null;
    if ([...start].length < SHOWN) return start;
    const had = at.long?.find((l) => l.at === String(c.bounds) && l.text.startsWith(start));
    if (had) return had.text;
    const m = only((await find(win, start)).filter((x) => x.role === c.role && String(x.bounds) === String(c.bounds)));
    let text = String(m?.name ?? m?.text ?? '');
    if (m && !m.cut) at.again.push([start, mark(m)]);
    else text = (await ask('field-text', `window:${win.id}`, String(c.bounds)).catch(() => null))?.text;
    if (typeof text !== 'string' || !text.startsWith(start)) return null;
    (at.long ??= []).push({ at: String(c.bounds), text, asked: !m || !!m.cut });
    return text;
  }

  // The text the fields the plan is about to type in have now: '' (none, for sure) or null (nobody could tell). What the
  // plan typed itself, or would type again, isn't somebody's text.
  async function heldNow(ui, win) {
    const fields = ui.controls.filter(isField), focus = ui.controls.find((c) => c.focused), boxes = fields.filter((c) => !aside(c) && (!/combo/i.test(c.role) || partOf(c)));
    const mine = kept.flatMap((k) => k.items.filter((x) => x.here)).map((x) => bare(x.text)), typedAll = mine.join('');
    // An e-mail's text from an act before, still as Balu typed it.
    const earlier = kept.filter((k) => k.mail).flatMap((k) => k.items.filter((x) => !x.here && x.win === win.id)).map((x) => bare(x.text));
    if (touch.every((x) => !(x.field || x.to)) && focus && isField(focus) && aside(focus)) return '';
    // Typing where nobody can tell what there is, or where: some of it may be selected, and would go.
    if (touch.some((x) => !x.over && !(x.field || x.to)) && (focus ? isField(focus) && focus.unread : !boxes.length || boxes.some((c) => c.unread))) { at.blind = true; return null; }
    const texts = [], done = new Set();
    for (const x of touch) {
      const to = name(x.field || x.to), same = to ? fields.filter((c) => name(c.label) === to) : [];
      const list = to ? (same.length ? same : fields.filter((c) => name(c.label).includes(to))) : focus ? (isField(focus) ? [focus] : []) : boxes;
      if (!list.length) { if (x.cut && focus && !to) continue; return null; }
      const c = only(list) ?? (list.some(filled) ? only(list.filter((f) => f === focus)) : list[0]);
      if (!c) return null;
      if (done.has(c)) continue;
      done.add(c);
      const text = name(c.value) === name(c.label) ? '' : await whole(win, c), t = bare(text);
      if (text == null) return null;
      if (!t || (typedAll && typedAll.endsWith(t)) || [...mine, ...earlier].includes(t) || next.some((n) => (n.field || n.all) && bare(n.text) === t)) continue;
      if (!x.over && c !== focus) return null; // where it would be typed in that text, nobody knows
      texts.push(text);
    }
    return texts.join('\n');
  }

  async function whose(ui, win, read, isChat) {
    const boxes = ui.controls.filter((c) => isField(c) && !aside(c));
    if (kind === 'page' || at.search) return;
    const own = [...ui.controls.filter(isField).flatMap((c) => [flat(c.label), flat(c.value)]), flat(at.old), ...kept.flatMap((k) => k.items.map((x) => flat(x.text)))].filter(Boolean);
    const lines = (list) => linesOf(list).filter((l) => !own.some((o) => o === l || (l.length >= 12 && o.includes(l))));
    const all = ask('ui', `window:${win.id}`).then((r) => { if (Array.isArray(r?.controls) && fieldsOf(r.controls) !== at.fields) at.mixed = true; if (Array.isArray(r?.texts)) Object.assign(at, { texts: r.texts, lines: lines(r.texts), off: lines(r.elsewhere) }); return r?.texts ?? []; });
    if (isChat && kind === 'chat') {
      const who = await named(ui, win, boxes, all).catch(() => '');
      await all;
      at.who = at.lines ? who : '';
      if (!read?.parts) at.whole = await textsOf(boxes, (c) => [c.label, !!c.focused]);
      return;
    }
    const typed = [...kept.flatMap((k) => k.items.filter((x) => x.here)), ...next].map((x) => name(x.field || x.to)).filter(Boolean);
    at.who = boxes.filter((c) => RECIPIENT.test(name(c.label)) && !typed.some((t) => name(c.label).includes(t)) && filled(c)).map((c) => `${name(c.label)}: ${flat(c.value)}`).join('\n');
    await all;
    if (read?.parts) return;
    const its = boxes.filter((c) => partOf(c)), texts = at.title && at.lines && its.filter((c) => partOf(c) === 'body').length === 1 ? await textsOf(its, partOf) : null;
    at.whole = texts && JSON.stringify([texts, at.lines, at.off]);

    // Every one of these fields with all its text, or null when one of them couldn't be read whole.
    async function textsOf(list, what) {
      const texts = await Promise.all(list.map((c) => whole(win, c)));
      return texts.includes(null) ? null : JSON.stringify(list.map((c, i) => [what(c), flat(texts[i])]));
    }
  }

  // Where things are in a chat's window: its box, its header (over the box, at the top), its messages (between them) and
  // its list of chats (beside).
  function spots(ui, win, boxes) {
    const b = box(only(boxes) ?? boxes.find((c) => c.focused)), web = isBrowserApp(win.app);
    const bar = web ? only(ui.controls.filter((c) => isField(c) && mailFieldKind(c.label) !== 'search' && aside(c)).map(box).filter(Boolean)) : null;
    const top = bar?.bottom ?? win.bounds?.[1], end = top + (web ? (bar ? WEB_TOP : TOP + WEB_TOP) : TOP);
    const atTop = (m) => !!m && !!b && m.bottom <= b.y && m.midY >= top && m.midY < end && m.midX > b.x - 160 && m.x < b.right;
    return { b, top, atTop, beside: (m) => !!m && !!b && !atTop(m) && (m.right <= b.x || m.x >= b.right), inTalk: (m) => !!m && !!b && !atTop(m) && m.bottom <= b.y && m.midY >= end && m.midX > b.x - 160 && m.x < b.right };
  }
  // Is one of the last lines in sight among the messages?
  async function saidHere(win, { inTalk }, lines) {
    return (await Promise.all(lines.slice(-6).map(async (l) => (await find(win, l)).some((m) => inTalk(box(m)))))).includes(true);
  }

  // Whose chat is open, or '': only a name that the open chat itself has. The window's title says it when the chat's own
  // header or its box ("Message to Ana") has that same name; alone, or with the list of chats, it may be a notice about
  // somebody else. When the header or the box has another name, it's nobody's. With a title that has no name, its box says
  // it, or the name at its top: one the plan opened it with, or one that's in the list of chats too. Two that look alike
  // in that list are nobody's: which of them is open can't be told.
  async function named(ui, win, boxes, all) {
    const { b, top, atTop, beside } = spots(ui, win, boxes), said = (m) => String(m.name ?? m.text ?? m.label ?? '').trim();
    const asHit = (m) => ({ ...box(m), at: box(m), said: said(m), is: m });
    const hits = async (q) => (await find(win, q)).map(asHit);
    // The list's rows out of sight count too.
    const listed = async (q) => [...(await find(win, q, true)).map(asHit), ...ui.controls.filter((c) => !isField(c)).map((c) => asHit({ role: c.role, bounds: c.bounds, name: c.label }))];
    // How many of the list it is: rows, one over the other; a row's name may come with more ("Ana, See you", "Ana 10:32"),
    // but a text right under the name is that row's own last message.
    const rows = (list, name) => {
      const q = shown(name), side = list.filter((m) => beside(m.at)).map((m) => ({ ...m, said: shown(m.said) })), same = side.filter((m) => m.said === q);
      const more = side.filter((m) => /^\s*(?:[,\n]|\d)/.test(m.said.slice(q.length)) && m.said.startsWith(q) && !(/^(?:static )?text$/i.test(m.is.role ?? '') && same.some((x) => m.y >= x.y && m.y < x.bottom + x.h)));
      const its = [...same, ...more].sort((x, y) => x.y - y.y);
      return Math.max(0, ...its.map((m) => { let n = 0, low = -Infinity; for (const x of its) if (Math.abs(x.x - m.x) <= 12 && x.y >= low - 2) { n++; low = x.bottom; } return n; }));
    };
    // The name, unless another that looks just like it is around, or it has a letter nobody sees.
    const sure = async (q, count = null) => {
      if (sneaky(q) || (count ?? rows(await listed(q), q)) > 1) return '';
      const words = [...ui.controls.filter((c) => !isField(c)).map((c) => c.label), ...(await all), ...(at.off ?? [])].flatMap((t) => [String(t ?? ''), String(t ?? '').split(/[,\n]/)[0]]);
      return new Set([q, ...words.filter((t) => shown(t) === shown(q))].map(drawn)).size > 1 ? '' : q;
    };
    const isName = (t) => t.length <= 60 && /\p{L}|\d{4}/u.test(t) && !NOBODY.test(t) && !ELSE.test(t) && !HEADER_WORDS.test(t) && !MESSAGING.test(t);
    const heads = ui.controls.filter((c) => !isField(c) && !c.offscreen && atTop(box(c))).map((c) => ({ ...box(c), said: String(c.label ?? '').split(/[,\n]/)[0].trim() })).filter((c) => isName(c.said)).sort((x, y) => x.y - y.y);
    const [full, start] = titleWho(win.title, win.app), label = NAMED_BOX.exec(String(only(boxes)?.label ?? ''))?.[1]?.trim() ?? '', boxed = NOBODY.test(label) || ELSE.test(label) ? '' : label;
    const heading = async (q) => heads.some((h) => plainName(h.said) === plainName(q)) || (await hits(q)).some((m) => atTop(m.at) && plainName(m.said.split(/[,\n]/)[0]) === plainName(q));
    // Is somebody else's name at the top? With this one there too, only another of the list of chats counts (it also has
    // tabs and a group's people); else any name.
    const clash = async (q, title = q) => {
      const mine = [q, ...title.split(/\s+[-–—|•·]\s+/)].map(plainName), texts = (await all).map((t) => String(t).trim()).filter(isName), up = await heading(q);
      const others = [...new Set([...heads.map((h) => h.said), ...texts])].filter((t) => !mine.includes(plainName(t))).slice(0, 12);
      return (await Promise.all(others.map(async (t) => { const l = await hits(t); return l.some((m) => atTop(m.at) && shown(m.said) === shown(t)) && (!up || rows(l, t) > 0); }))).includes(true);
    };
    if (full) {
      // The header, or the box, has all of the title, or only its start ("Ana - Acme" is Ana there), or that without the
      // unread count ("(2) Bia" is Bia there).
      const uncounted = (t) => t.replace(/^\(\d+\+?\)\s+/, ''), tried = [...new Set([full, start, plainName(start), uncounted(start)])];
      await Promise.all(tried.map((q) => find(win, q)));
      for (const q of tried) {
        const n = rows(await listed(q), q), its = !!boxed && plainName(boxed) === plainName(q);
        if (n > 1) return '';
        // Only the list has it: it's a name, but not the open chat's. (A row's last message can have the very words of a
        // notice, "Bia: hi", which is no name.)
        if (!its && !(await heading(q))) { if (n && !/:\s/.test(q)) return ''; continue; }
        if (boxed && !its && ![full, start].some((x) => plainName(x) === plainName(boxed))) return '';
        return (await sure(q, n)) && !sneaky(full) && !(await clash(q, full)) ? (q === uncounted(start) ? uncounted(full) : full) : '';
      }
    }
    if (boxed) return (await clash(boxed)) ? '' : sure(boxed);
    if (!b || !Number.isFinite(top)) return '';
    const first = (list) => list.filter((m) => atTop(m.at)).sort((x, y) => x.y - y.y)[0];
    const words = [...new Set(names.map(name))].filter((x) => x && x.length <= 60 && !NOBODY.test(x) && !ELSE.test(x) && !HEADER_WORDS.test(x)).slice(-4);
    const opened = first((await Promise.all(words.map(async (q) => (await hits(q)).filter((m) => name(m.said) === q)))).flat());
    if (opened) return heads.some((h) => h.bottom <= opened.y && name(h.said) !== name(opened.said)) ? '' : at.again.push([opened.said, mark(opened.is)]) && sure(opened.said);
    const texts = (await all).map((t) => String(t).trim()), seen = heads.map((h) => h.said);
    const more = texts.filter((t) => isName(t) && !seen.includes(t)).slice(0, 12), tries = [...new Set([...seen.slice(0, 3), ...more])];
    for (let i = 0; i < tries.length; i += 4) {
      const up = (await Promise.all(tries.slice(i, i + 4).map(async (q) => ({ q, list: await hits(q) })))).map(({ q, list }) => ({ q, list, head: first(list.filter((m) => m.said === q || /^[,\n]/.test(m.said.slice(q.length)) && m.said.startsWith(q))) })).filter((x) => x.head).sort((x, y) => x.head.y - y.head.y), got = up[0];
      if (!got) continue;
      if (up.some((x) => name(x.q) !== name(got.q) && x.head.y < got.head.midY && rows(x.list, x.q)) || heads.some((h) => h.bottom <= got.head.y && h.said !== got.q) || rows(await listed(got.q), got.q) !== 1) return '';
      // Only seen at the top: some of what was said there must be in sight too.
      at.again.push([got.q, mark(got.head.is)]);
      return (await saidHere(win, spots(ui, win, boxes), (at.lines ?? []).filter((l) => l !== got.q))) ? sure(got.q, 1) : '';
    }
    return '';
  }

  async function look(ui, win) {
    const here = kept.map((k) => ({ ...k, items: k.items.filter((x) => x.here || name(k.app) === name(win.app)) })).filter((k) => k.items.length);
    const mine = here.map((k) => ({ ...k, items: k.items.filter((x) => x.here || x.win === win.id) })).filter((k) => k.items.length), items = mine.flatMap((k) => k.items);
    if (here.length && !items.length && !next.length) return UNREAD; // typed in another window
    if (mine.some((k) => k.mail)) kind = 'mail';
    const fields = ui.controls.filter(isField), focus = ui.controls.find((c) => c.focused);
    const boxes = fields.filter((c) => !aside(c) && (!/combo/i.test(c.role) || partOf(c)));
    if (typing) {
      if (touch.length && touch.every((x) => x.over)) return null; // it takes the place of all there is
      const full = focus ? [focus].filter((c) => isField(c) && !aside(c) && filled(c)) : boxes.filter(filled);
      // Only what the plan itself typed there just before, which the card has too.
      return !full.length || (items.length && only(full) && bare(await whole(win, full[0])) === bare(items.filter((x) => x.here).map((x) => x.text).join(''))) ? null : UNREAD;
    }
    if (!items.length && !next.length) {
      if (!sends || (!moved && boxes.some((c) => kind !== 'mail' || partOf(c) === 'body') && !boxes.some(filled))) return null;
      if (kind !== 'mail' || moved) return UNREAD; // an e-mail's fields say what goes, whoever wrote it
    }
    // A chat or a message the plan opens first can't be seen yet: what it types there is all there is to show, unless it
    // may go after a text that's here now.
    if (moved) return kept.some((k) => k.mail) || !next.length || (kind === 'mail' || next.some((x) => !x.field)) && boxes.some(filled) ? UNREAD : null;

    // What the plan types, in the field it goes in: a fill (or select all first) replaces what's there, typing adds to it
    // at a cursor nobody sees, so only an empty field is sure.
    const put = new Map();
    for (const x of next) {
      const to = name(x.field || x.to), same = to ? fields.filter((c) => name(c.label) === to) : [];
      const c = to ? only(same.length ? same : fields.filter((f) => name(f.label).includes(to)))
        : focus ? (isField(focus) && !aside(focus) ? focus : null)
        : only(kind === 'mail' ? boxes.filter((f) => partOf(f) === 'body') : boxes);
      if (c ? !x.field && !(x.all && (c === focus || !focus)) && !put.has(c) && filled(c) : kind !== 'page' || boxes.some(filled) && !x.field) return UNREAD;
      put.set(c ?? { label: to }, (x.field || x.all ? '' : put.get(c) ?? '') + x.text);
    }
    const textOf = async (c) => put.get(c) ?? whole(win, c);
    const cursorOut = (list) => !!focus && !put.size && (isField(focus) || key) && !list.includes(focus);
    return kind === 'mail' ? mail() : kind === 'chat' ? chat() : page();

    // One draft, all of it: who it goes to (To, Cc, Bcc), the subject and the text.
    async function mail() {
      const draft = { to: [], cc: [], bcc: [], subject: [], body: [] };
      for (const c of boxes) draft[partOf(c) || (items.some((x) => x.at && alike(x.at, c)) ? 'body' : 'other')]?.push(c);
      const all = Object.values(draft).flat();
      if (Object.values(draft).some((g) => g.length > 1) || !draft.to.length || !draft.body.length) return UNREAD;
      if (cursorOut(all) || boxes.some((c) => filled(c) && !all.includes(c))) return UNREAD;
      const emails = await find(win, '@');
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
        const label = (await find(win, word)).filter((m) => name(m.name ?? m.text) === word).map(box).filter((b) => inRow(b) && b.right <= at.x + 4).sort((a, b) => b.right - a.right)[0];
        if (!label) return null;
        if (at.x - from > JOINED) start = label.right;
        top = at.y;
      }
      const chips = (await Promise.all(left.map(async (p) => (await find(win, p)).filter((m) => !m.cut && name(m.name ?? m.text) === p).map((m) => ({ ...box(m), p }))))).flat()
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
      const text = await textOf(c), just = items.filter((x) => x.here);
      // What the plan just typed is in it, with whatever was there before, or went in it (the person changed it since);
      // else, the field it was typed in.
      if (!put.size && !byCursor && !(just.length ? c === focus || just.some((x) => (x.at && alike(x.at, c)) || bare(text).includes(bare(x.text))) : items.some((x) => (x.at ? alike(x.at, c) : x.field ? name(c.label).includes(name(x.field)) : mayHave(c, x.text))))) return UNREAD;
      return bare(text) ? { parts: [{ label: c.label ?? '', text }] } : UNREAD;
    }

    // Any other window: the fields that were typed in.
    async function page() {
      const part = async (c) => { const text = await whole(win, c); return bare(text) ? { c, label: c.label ?? '', text } : null; };
      if (key && focus && !put.size && !items.some((x) => x.here)) { const p = isField(focus) ? await part(focus) : null; return p ? { parts: [{ label: p.label, text: p.text }] } : UNREAD; }
      const full = fields.filter(filled), wanted = [];
      // Text typed bit by bit in the same field is one.
      for (const x of items) {
        const last = wanted.at(-1);
        if (last && !x.field && !last.field && (!x.at || !last.at || alike(x.at, last.at))) { last.text += x.text; last.at ??= x.at; } else wanted.push({ ...x });
      }
      const read = await Promise.all(wanted.map(async (x) => {
        const named = x.at ? full.filter((c) => alike(c, x.at)) : x.field ? full.filter((c) => name(c.label) === name(x.field)) : x.here && focus && full.includes(focus) && bare(focus.value).includes(bare(x.text).slice(0, 40)) ? [focus] : [];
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
