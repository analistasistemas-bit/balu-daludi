// The lock on every press Balu makes in another app: on a screen that speaks of money, or that can't be read whole, it
// needs a yes. What the button is called never decides that: only the screen, and a closed list of steps that press
// nothing. Pure, no reading or asking here: tools.mjs reads the window right before each press (the helper's `ui … all`)
// and asks. read: { ok, window: { app, title }, controls, all, bar, whole, url }. all holds the window's every phrase (bar:
// the browser's own tabs and favourites, which aren't the page's): it stays in here and in the lock, never in a log, an
// error, a card or a message to the model.
import { isBrowserApp } from './safety.mjs';
import { HIDDEN, OTHER_CODE, RENEWS, SECRET, fold, from, readings, speaks } from './moneysigns.mjs';

// A plain text field, as the helpers name it: not a combo box or a dropdown, where a key can pick something.
const isText = (c) => /^(?:text field|text area|search field)$/i.test(String(c?.role ?? '').trim());
const nameOf = (c) => String(c?.name ?? c?.label ?? '');
const plainName = (s) => fold(String(s ?? '').replace(HIDDEN, '')).replace(/\s+/g, ' ').trim();
// A field for a password or a code, by its role or what it's called. A postal or a country code is neither, nor source code.
const isSecret = (c) => /password/i.test(c?.role ?? '') || [nameOf(c), c?.label].some((x) => { const n = plainName(x); return (SECRET.test(n) || SECRET.test(n.replace(/(?<=(?<![a-z])[a-z])\. ?/g, ''))) && !OTHER_CODE.test(n); }); // (C.V.V.)
const isField = (c) => /field|area|combo/i.test(c?.role ?? '');
const looksUp = (c) => /^search field$/i.test(String(c?.role ?? '').trim()) || /^(?:search|find|buscar?|pesquisar?|procurar?|localizar)(?![a-z])/.test(plainName(nameOf(c)));

// Too little text to know what a screen is about: it can be the last step of a payment ("Are you sure?"). Only on web pages
// and in apps that aren't one of these well-known ones, by their whole name.
const FEW_WORDS = 12;
const KNOWN_APPS = new Set(`outlook|microsoft outlook|mail|gmail|whatsapp|telegram|slack|microsoft teams|teams|discord|messages|mensagens|facetime|zoom|zoom.us|signal
|microsoft word|word|microsoft excel|excel|microsoft powerpoint|powerpoint|pages|numbers|keynote|preview|pre-visualizacao|notes|notas|textedit|editor de texto|obsidian|notion
|calendar|calendario|reminders|lembretes|contacts|contatos|maps|mapas|waze|weather|tempo|clock|relogio|calculator|calculadora|dictionary|dicionario
|code|visual studio code|cursor|xcode|terminal|iterm2|dbeaver|activity monitor|monitor de atividade|console|system settings|system preferences|settings|ajustes do sistema|ajustes|preferencias do sistema
|spotify|music|musica|podcasts|tv|quicktime player|vlc|photos|fotos|finder`.replace(/\n/g, '').split('|'));
const saidIn = (read) => (Array.isArray(read?.all) ? read.all : []).map((x) => (typeof x === 'string' ? x : String(x?.text ?? '')));
export const saysLittle = (read) => new Set(saidIn(read).flatMap((x) => fold(x).match(/[\p{L}\p{N}]+/gu) ?? [])).size <= FEW_WORDS;
/** An app's name as it is, in small letters and without accents; '' with a letter of another alphabet or something hidden in it. */
const clearName = (app) => { const n = String(app ?? '').normalize('NFD').replace(/(?<=[a-z])[\u0300-\u036f]/gi, '').toLowerCase(); return /^[ -~]+$/.test(n) ? n.trim() : ''; };
export const isClearName = (app) => !!clearName(app);
/** A browser, by a name that hides nothing: only there are the bar and its keys the browser's own. */
export const isBrowser = (app) => isClearName(app) && isBrowserApp(app);
/** One of the well-known apps that shows no web page. */
export const isKnownApp = (app) => !isBrowserApp(app) && KNOWN_APPS.has(clearName(app));
export const tellsNothing = (read) => saysLittle(read) && !isKnownApp(read?.window?.app);

/** Does this screen speak of money? What wasn't read whole does, for all anybody knows. */
export function moneyScreen(read) {
  if (!read || read.ok === false || read.whole !== true || !Array.isArray(read.controls) || !Array.isArray(read.all)) return true;
  const list = (x) => (Array.isArray(x) ? x.map((y) => (typeof y === 'string' ? y : String(y?.text ?? ''))) : []);
  // (An option's mark, see the helper's optionMark, is no text, nor does it part two lines of a phrase.)
  const said = list(read.all).filter((x) => x.trim() && !/^[○◉◐]$/.test(x));
  if (!said.length) return true;
  const { app = '', title = '' } = read.window ?? {}, url = String(read.url ?? '');
  // The browser's own tabs, favourites and address bar say nothing of the page.
  const inBrowser = isBrowser(app), bar = new Set(inBrowser ? list(read.bar).map(plainName) : []);
  let address = url;
  try { address = decodeURIComponent(url); } catch { /* as it is */ }
  const own = read.controls.filter((c) => !(inBrowser && isBar(c)));
  if (own.some((c) => isField(c) && !looksUp(c) && isSecret(c))) return true;
  const controls = own.flatMap((c) => [c?.label, c?.name, c?.value, c?.text]).filter((x) => typeof x === 'string' && x.trim() && !bar.has(plainName(x)));
  return from({ app, title, url, address }) || speaks([app, title, url, address, ...said, ...controls].filter(Boolean).join('\n'));
}

// ---------- what goes ahead there: a closed list ----------
// Letter by letter: one from another alphabet, or something hidden in it, is another name.
const BACK = /^\s*(?:cancelar|cancel|voltar|back)\s*$/i, CANCEL = /^\s*cancel(?:ar)?\s*$/i;
/** Is `part` in it as whole words? What click_text takes when there's no exact name. */
const holds = (whole, part) => { const i = whole.indexOf(part); if (!part || i < 0) return false; for (let k = i; k >= 0; k = whole.indexOf(part, k + 1)) if (!/\p{L}/u.test(whole[k - 1] ?? '') && !/\p{L}/u.test(whole[k + part.length] ?? '')) return true; return false; };
const byId = (step, controls) => { const all = controls.filter((x) => x?.id === step.id), c = all.length === 1 ? all[0] : null; return c && !(step.label != null && plainName(step.label) !== plainName(c.label)) ? c : null; };
const focusOf = (controls) => { const on = controls.filter((c) => c?.focused); return on.length === 1 && on[0].focused === true ? on[0] : null; };
// A browser's own bar, by its whole name: a page's "Endereço de entrega" isn't it.
const isBar = (c) => /address and search bar|address bar|smart search|barra de enderecos?|campo de (?:busca|pesquisa) inteligente|(?:or enter|ou digite (?:um |o )?)(?: ?address| ?endereco)|^search or enter (?:website name|web address)/.test(plainName(nameOf(c)));
/** The browser's address bar that has the cursor: the only one there is, so nothing in the page passes for it. */
export const addressBar = (read) => { const all = (read?.controls ?? []).filter((c) => isText(c) && isBar(c)), on = focusOf(read?.controls ?? []); return isBrowser(read?.window?.app ?? '') && all.length === 1 && on === all[0] ? on : null; };
/** What has the cursor, when it's a text field that isn't for a password or a code. */
export const cursorIn = (read) => { const on = focusOf(read?.controls ?? []); return isText(on) ? on : null; };
/** Every control these words may mean: by its number, or by its name as a field's or a click's words are looked for. */
const named = (words, controls) => { const w = plainName(words); return w ? controls.filter((c) => holds(plainName(nameOf(c)), w) || holds(plainName(c.label), w)) : []; };
const MOD = { command: 'cmd', control: 'ctrl', option: 'alt', opt: 'alt', meta: 'cmd', super: 'cmd', win: 'cmd', cmdorctrl: 'cmd' };
const comboOf = (key) => { const p = String(key ?? '').toLowerCase().replace(/\s+/g, '').split('+').map((x) => MOD[x] ?? x), last = p.pop(); return [...p.sort(), last].join('+'); };
// In a browser: a new tab, the address bar, another tab, the page before.
const BROWSES = /^(?:(?:cmd|ctrl)\+[tl]|ctrl\+(?:shift\+)?tab|ctrl\+(?:pageup|pagedown|page_up|page_down)|(?:cmd|ctrl|alt)\+\d|cmd\+shift\+[[\]{}]|alt\+cmd\+(?:arrow)?(?:left|right)|cmd\+\[|alt\+(?:arrow)?left)$/;
/** Does this key show another tab or page? */
export const turnsPage = (key) => BROWSES.test(comboOf(key)) && !/\+l$/.test(comboOf(key));
const MOVES = /^(?:(?:arrow)?(?:up|down|left|right)|page_?(?:up|down)|home|end)$/;
// (alt+right goes on in a browser's history, wherever the cursor is.)
const IN_TEXT = /^(?:(?:cmd|ctrl|shift)\+)+(?:(?:arrow)?(?:up|down|left|right)|home|end)$/;
// A key inside a text: a Tab, a line break, anything a keyboard would do and not write.
const KEYS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
// One to eight digits by themselves, in any alphabet, with any dash, dot or space: a code, or a piece of one, and many a
// page sends it as the last is typed. (With a comma it's an amount: "120,00".)
const DIGIT = /[\p{N}零〇一二三四五六七八九十壹贰叁肆伍陆柒捌玖拾]/gu;
const isCode = (text) => { const t = String(text).normalize('NFKC').replace(HIDDEN, '').replace(/[\p{M}\s\p{Pd}−.·•‧・_]/gu, ''), n = t.match(DIGIT)?.length ?? 0; return n > 0 && n <= 8 && t.replace(DIGIT, '') === ''; };

/** Is a text of digits alone, or one for a password or a code, going in? In no app is that only writing. */
export const writesCode = (step, read) => isCode(String(step?.text ?? '')) || (step?.do === 'type' ? (Array.isArray(read?.controls) ? read.controls : []).filter((c) => c?.focused) : stepTarget(step, read)).some((c) => isSecret(c) || isCode(`${c.value ?? ''}${step?.text ?? ''}`));
/** Is this one of the few steps that go ahead on a screen about money? Anything else, a kind of step nobody knows too, isn't. */
export function freeOnMoney(step, read) {
  const controls = Array.isArray(read?.controls) ? read.controls : [], app = read?.window?.app ?? '';
  const said = Array.isArray(read?.all) ? read.all : [];
  const text = String(step?.text ?? '');
  const pressesBack = (c) => !!c && !c.cut && isPlain(c) && [nameOf(c), c.label ?? nameOf(c)].every((n) => BACK.test(n)) && read?.whole === true
    && controls.filter((x) => [nameOf(x), x?.label].some((n) => plainName(n) === plainName(nameOf(c)))).length === 1
    && !(CANCEL.test(nameOf(c)) && RENEWS.test(fold([read?.window?.title, ...said, ...controls.flatMap((x) => [x?.label, x?.value])].filter(Boolean).join('\n').replace(HIDDEN, ''))));
  switch (step?.do) {
    case 'scroll': case 'wait': case 'read_window': case 'take_screenshot': case 'screenshot': return true;
    case 'type': case 'fill': case 'set': {
      if (KEYS.test(text) || isCode(text)) return false;
      const at = step.do === 'type' ? [focusOf(controls)] : step.id != null ? [byId(step, controls)] : typeof step.field === 'number' ? [byId({ id: step.field }, controls)] : named(step.field ?? step.label, controls).filter((c, i, l) => isField(c) || !l.some(isField));
      return at.length > 0 && at.every((c) => isText(c) && !isSecret(c) && !(step.do === 'type' && isCode(`${c.value ?? ''}${text}`)));
    }
    case 'focus': return isText(byId(step, controls));
    case 'click': case 'press_button': { const c = byId(step, controls); return isText(c) || pressesBack(c); }
    case 'click_text': {
      const words = plainName(text), hits = named(text, controls);
      if (!hits.length || hits.some((c) => c.cut)) return false;
      // Another thing with these words in its name, a control or not, may be what is clicked.
      if (said.map(plainName).some((x) => x !== words && x.length <= 40 && holds(x, words) && !hits.some((c) => [nameOf(c), c.label, c.value].some((y) => plainName(y) === x)))) return false;
      return hits.length === 1 && (isText(hits[0]) || (BACK.test(text) && pressesBack(hits[0])));
    }
    case 'key': {
      const key = comboOf(step.key), on = controls.filter((c) => c?.focused);
      if (/^esc(?:ape)?$/.test(key) || /^(?:cmd|ctrl)\+[ac]$/.test(key)) return true;
      if (/^(?:return|enter)$/.test(key)) return !!addressBar(read);
      if (MOVES.test(key)) return !on.length || !!cursorIn(read); // (an arrow on a choice picks another)
      return (IN_TEXT.test(key) && !!cursorIn(read)) || (isBrowser(app) && BROWSES.test(key));
    }
    default: return false;
  }
}
const isPlain = (c) => /^(?:button|link)$/i.test(String(c?.role ?? '').trim());

/** Does this step need a yes on the screen as it was just read? */
export const mustAsk = (step, read) => (moneyScreen(read) || tellsNothing(read)) && !freeOnMoney(step, read);

// ---------- is it still the screen a yes was given on ----------
/** What this step may be about, in the window as it was read: the control with its number, or the ones its words mean. */
export function stepTarget(step, read) {
  const controls = Array.isArray(read?.controls) ? read.controls : [];
  if (step?.id != null) return [byId(step, controls)].filter(Boolean);
  const words = step?.do === 'click_text' ? step.text : step?.field ?? step?.label, all = named(words, controls);
  const exact = all.filter((c) => [nameOf(c), c.label].some((n) => plainName(n) === plainName(words)));
  return exact.length ? exact : all;
}
/** Is what this step is about in this window, as a control or in its text? */
export const isThere = (step, read) => stepTarget(step, read).length > 0 || (step?.do === 'click_text' && step.id == null && !!plainName(step.text) && (Array.isArray(read?.all) ? read.all : []).some((x) => holds(plainName(x), plainName(step.text))));
/** What has the cursor, whatever it is; null when nobody can tell. */
export const hasFocus = (read) => focusOf(Array.isArray(read?.controls) ? read.controls : []);
// What can only be a clock, with no other number in its line, nor money: a time left, in a line that says it is one ("Expira
// em 09:58", "restam 30 segundos") or by itself in its line, that went down no more than the time between the two readings;
// or the computer's own hour, by itself too. A train at another hour, or a price that grew, is another screen.
const SEC = 'segs?|segundos?|secs?|seconds?|s', MIN = 'mins?|minutos?|minutes?';
const TIME = new RegExp(`(?<![\\d:.,])(?:(\\d{1,3}):([0-5]\\d)(?::([0-5]\\d))?(?![\\d:]|[.,]\\d)|(\\d{1,3})\\s?(?:${MIN}|m)\\s?([0-5]?\\d)\\s?(?:${SEC})(?![\\p{L}\\d])|(\\d{1,4})\\s?(?:(${SEC})|${MIN})(?![\\p{L}\\d]))`, 'iu');
const TIME_LEFT = /(?<![a-z])(?:expir(?:a|am|ara|ando|es?|ing)|rest(?:am?|antes?|ando)|falta(?:m|ndo)?|valid[oa]s? por|valid for|remaining|left|ends? in|(?:termina|acaba|encerra)m? em)(?![a-z])/;
// These only of a time that is told to the second: "reservado por 30 min" may be what is bought.
const SECONDS_LEFT = /(?<![a-z])(?:reservad[oa]s? por|reserved for|para pagar|to pay|pa(?:gue|gar) em ate|pay (?:with)?in|atualiza(?:m|do)? em|(?:updat|refresh)(?:es?|ing) in)(?![a-z])/;
const AN_HOUR = /(?<![a-z])(?:as|das|(?<!(?<![a-z])em )ate|at|until|till|by)\s*$/, OF_MONEY = /\p{Sc}|(?<![a-z])(?:juros|interest|reais|real|euros?|dolar(?:es)?|dollars?|brl|usd|eur|gbp|btc)(?![a-z])/u;
/** The time a line shows: { before, after (the rest of the line), alone, unit: 'mm:ss' (or hh:mm) | 'hh:mm:ss' | 'm s' | 's' | 'min', at }, or null. */
function timeIn(line) {
  const m = TIME.exec(line);
  if (!m) return null;
  const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length), rest = `${before}\n${after}`, said = fold(rest);
  const unit = m[6] != null ? (m[7] ? 's' : 'min') : m[4] != null ? 'm s' : m[3] ? 'hh:mm:ss' : 'mm:ss', alone = !rest.trim() && m[6] == null;
  if (/\p{N}/u.test(rest) || OF_MONEY.test(said) || !(alone || ((TIME_LEFT.test(said) || (unit !== 'min' && SECONDS_LEFT.test(said))) && !AN_HOUR.test(fold(before))))) return null;
  return { before, after, alone, unit, at: (m[6] != null ? [m[6]] : m[4] != null ? [m[4], m[5]] : [m[1], m[2], m[3]]).reduce((n, x) => (x == null ? n : n * 60 + +x), 0) };
}
const minuteOf = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
function ranOn(x, y, seconds, clock) {
  const s = timeIn(x), t = timeIn(y);
  if (!s || !t || s.before !== t.before || s.after !== t.after || s.unit !== t.unit) return false;
  const down = s.at - t.at, day = 24 * 60, up = (day - down) % day;
  if (s.unit === 'min') return down > 0 && down <= Math.floor(seconds / 60) + 1;
  if (down > 0 && down <= seconds + 2 && (!s.alone || down >= seconds - 5)) return true;
  if (!s.alone || s.unit !== 'mm:ss' || s.at >= day || t.at >= day || up > Math.floor(seconds / 60) + 1) return false;
  return !clock || [s, t].every((z, i) => { const off = Math.abs(z.at - minuteOf(clock[i])); return Math.min(off, day - off) <= 1; });
}
/**
 * Every line of the window, in its order, for the helper to find there again in the same breath as the press: the line as it
 * is, or, for a clock or a countdown that goes on, [what's before it, what's after it]. was: what the yes was given on (a time by
 * itself in its line that hasn't moved since is no clock).
 */
export function everyLine(read, was = null) {
  const there = new Set(saidIn(was));
  return saidIn(read).map((x) => { const t = timeIn(x); return t && !(t.alone && there.has(x)) ? [t.before, t.after] : x; });
}
/**
 * Two readings of a window: is it the very same screen to the person who said yes? Its address, its window and the one in
 * front, its dialogs, its title, every line, what each control has in it, whoever put it there, what the step is about and
 * what has the cursor. Only a clock or a countdown may go on. was, now: the step, by its number in each; seconds: between them;
 * clock: the computer's hour at each (in ms).
 */
export function sameScreen(a, b, { was, now, seconds = 60, clock = null } = {}) {
  if (!a || !b) return !a && !b;
  const list = (x) => (Array.isArray(x) ? x : []), say = (c) => `${c?.role ?? ''}\n${nameOf(c)}\n${c?.label ?? ''}`;
  const facts = (r) => [r.window?.id, r.window?.app, r.url ?? '', r.whole === true, r.dialogs ?? null, list(r.windows)[0]?.id ?? null].join('\n');
  const about = (s, r) => [stepTarget(s, r).map(say), ...(['key', 'type'].includes(s?.do) ? [hasFocus(r)].map((c) => (c ? say(c) : '')) : [])].join('\n\n');
  if (facts(a) !== facts(b) || about(was, a) !== about(now, b)) return false;
  const lines = (r) => [r.window?.title, ...list(r.all).map((x) => (typeof x === 'string' ? x : x?.text))].map((x) => String(x ?? '')), x = lines(a), y = lines(b);
  const has = (r) => { const inBrowser = isBrowser(r.window?.app ?? ''); return list(r.controls).filter((c) => c?.value != null && !(inBrowser && isBar(c))).map((c) => `${say(c)}\n${c.value}`).join('\n\n'); };
  return has(a) === has(b) && x.length === y.length && x.every((line, i) => line === y[i] || ranOn(line, y[i], seconds, clock));
}

// ---------- an address that does it by being opened ----------
const ACTS = new Set('pagar pague paga pay paynow confirmar confirme confirma confirm confirmation confirmacao aprovar aprove aprova approve approval autorizar autorize authorize assinar assine assina subscribe'.split(' '));
const LOOKED_FOR = /^(?:q|query|search|search_query|busca|pesquisa|k)$/;
// An address inside another one: "google.com/url?q=https://…", "?next=…", with its signs written as %2F or not.
function inside(u) {
  const found = [], rest = `${u.pathname}${u.search}${u.hash}`;
  for (let t = rest, i = 0; i < 6; i++) {
    for (const m of t.matchAll(/(?<=[=/?&#;:,\s]|^)(?:https?:\/{0,3}|\/\/)[^\s"'<>]+/gi)) if (m.index > 0) found.push(m[0].replace(/^(?:https?:)?\/*/i, 'https://'));
    for (const m of t.matchAll(/[=#](?=((?:[a-z\d-]+\.)+[a-z]{2,}(?::\d+)?[/?#][^\s"'<>]*))/gi)) found.push(`https://${m[1]}`);
    let next;
    try { next = decodeURIComponent(t); } catch { next = t.replace(/(?:%[0-9a-f]{2})+/gi, (x) => { try { return decodeURIComponent(x); } catch { return x; } }); }
    if (next === t) break;
    t = next;
  }
  return found;
}
/** Does opening this address pay, confirm, approve or subscribe, going by its path, what comes after it and any address in it? */
export function riskyAddress(url, deep = 0) {
  let u;
  try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(String(url).trim()) && !/^[\w.-]+:\d/.test(String(url).trim()) ? String(url).trim() : `https://${String(url).trim()}`); } catch { return false; }
  const plain = (s) => { let t = String(s); for (let i = 0; i < 2; i++) try { t = decodeURIComponent(t.replace(/\+/g, ' ')); } catch { break; } return t.replace(HIDDEN, ''); };
  const words = (part) => fold(part.replace(/([a-z\d])([A-Z])/g, '$1 $2')).split(/[^a-z\d]+/).filter(Boolean);
  // (A few words and one of these: "/confirm-order". A title of an article is longer.)
  const acts = (part) => { const w = words(part); return (w.length <= 3 && w.some((x) => ACTS.has(x))) || (w.length === 1 && w[0] === 'sign'); };
  const inPath = (s) => plain(s).split(/[/?&=#;:,\s]+/).some(acts);
  const inQuery = (s) => [...new URLSearchParams(s)].some(([k, v]) => {
    const key = words(plain(k)), name = key.join('_');
    if (LOOKED_FOR.test(name)) return false;
    if (acts(plain(k)) || inPath(v)) return true;
    if (/^(?:otp|.*tokens?)$/.test(name) && !/^(?:next|page|continuation)/.test(name)) return true;
    return key.some((x) => /^cod(?:e|igo)$/.test(x)) && (key.some((x) => /^(?:confirm|verif|auth|secur|segur)/.test(x)) || (key.length === 1 && v.length >= 4 && /\d/.test(v)));
  });
  if (deep < 4 && inside(u).some((x) => riskyAddress(x, deep + 1))) return true;
  const hash = u.hash.slice(1), at = hash.indexOf('?');
  return inPath(/^https?:$/.test(u.protocol) ? u.pathname : `${u.host}/${u.pathname}`) || inQuery(u.search)
    || inPath(at < 0 ? (/[=&]/.test(hash) ? '' : hash) : hash.slice(0, at)) || inQuery(at < 0 ? (/[=&]/.test(hash) ? hash : '') : hash.slice(at + 1));
}
/** Did they write (or say) this very address in their own words? */
export function saidAddress(url, words) {
  const same = (x) => String(x).trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/^[^/?#]+/, (h) => h.toLowerCase()).replace(/\/$/, '');
  const said = String(words ?? ''), spoken = said.replace(/\s+(?:ponto|dot)\s+/gi, '.').replace(/\s+(?:barra|slash)\s+/gi, '/');
  return !!same(url) && [said, spoken].some((t) => t.split(/[\s<>"'“”‘’`]+/).some((x) => [x, x.replace(/[.,;:!?)\]}]+$/, ''), x.replace(/^[([{]+|[.,;:!?)\]}]+$/g, '')].some((y) => same(y) === same(url))));
}
