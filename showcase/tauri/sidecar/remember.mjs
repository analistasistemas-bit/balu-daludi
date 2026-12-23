// Remembering at once: what they plainly ask to be remembered ("guarda que…", "remember that…") is saved right then,
// from their own words only (typed or said, sidekick.mjs prompt and liveSaid; never a page, a file, a tool's call or
// the AI's own text), with Undo. The program saves it, not the AI. Anything unclear isn't saved here: it goes to the AI
// as usual, and the memory pass reads the conversation when it ends. A reminder ("me lembra de…") and a question
// ("lembra que dia é?") aren't requests to remember.
import { $k, $t } from './i18n.mjs';
import { isSecret } from './brain.mjs';
import { names } from './forget.mjs';
import { FACT_CAP, FACT_MAX } from './store.mjs';

// ---------- did they ask, in their own words? ----------
// Lower case and without accents, letter by letter: a place in it is the same place in what they wrote.
const plain = (s) => [...s].map((c) => { const p = c.normalize('NFD')[0].toLowerCase(); return p.length === c.length ? p : c; }).join('').replace(/[’‘`´]/g, "'");
const HELLO = String.raw`(?:(?:oi|ola|ei|hey|hi|ok|okay|certo|entao|agora|now|so|balu|por favor|por gentileza|please|pfv|pf)[\s,.!]+)*`;
const EXTRA = String.raw`(?: (?:ai|bem|por favor|pra mim|para mim|na (?:sua )?memoria|please|for me|in (?:your )?memory))*,?`;
// Asks to keep something, and nothing else.
const KEEP = [
  String.raw`(?:guard[ae]|grav[ae]|anot[ae]|memoriz[ae]|registr[ae]|tom[ae] nota)(?: ai)?${EXTRA} (?:de )?que `,
  String.raw`(?:remember|memorize|make a note|note down|keep in mind)${EXTRA} that `,
];
const KEEP_POLITE = [
  String.raw`(?:(?:voce )?(?:pode|poderia|consegue)(?: por favor)? (?:guardar|gravar|anotar|memorizar|registrar)|(?:eu )?(?:quero|preciso|gostaria) que voce (?:guarde|grave|anote|memorize|registre))${EXTRA} (?:de )?que `,
  String.raw`(?:(?:can|could|would|will) you(?: please)?|i(?: want| need|'d like) you to) (?:remember|memorize|make a note|note down|keep in mind)${EXTRA} that `,
];
// "Lembra que…" may also be a reminder, or "do you remember when…": more is asked of what follows (LOOSE_NO).
const LOOSE = [
  String.raw`(?:lembr[ae](?:-se)?|(?:nao )(?:se )?esquec[ae](?:-se)?)${EXTRA} (?:de )?que `,
  String.raw`(?:don't|do not|never) forget${EXTRA} that `,
];
const LOOSE_POLITE = [String.raw`(?:(?:voce )?(?:pode|poderia)(?: por favor)? (?:se )?lembrar|(?:eu )?(?:quero|preciso|gostaria) que voce (?:se )?(?:lembre|nao (?:se )?esqueca))${EXTRA} (?:de )?que `];
const ASKED = [[KEEP, false, false], [KEEP_POLITE, false, true], [LOOSE, true, false], [LOOSE_POLITE, true, true]]
  .flatMap(([list, loose, polite]) => list.map((re) => ({ re: new RegExp(`^${HELLO}${re}`), loose, polite })));
// A change of mind in it, or a second request after it.
const DOUBT = /\b(?:espera|brincadeira|mentira|na verdade|quer dizer|deixa pra la|deixa quieto|esquece isso|cancela|wait|kidding|joking|actually|i mean|never ?mind|cancel that)\b/;
const MORE = /(?: e|,) (?:(?:ja|depois|agora|tambem|ai) )?(?:me (?:lembr|avis|diz|dig|fal|mand|mostr|envi|cont|pass|respond)\w*|abr[ae]|mand[ae]|envi[ae]|mostr[ae]|procur[ae]|pesquis[ae]|cri[ae]|coloqu?[ae]|agend[ae]|respond[ae])\b|(?: and|,) (?:(?:then|please|also|now) \w+|(?:remind|tell|show|send|give|call|email|text) (?:me|it|them|him|her|the)|open|search)\b/;
// What comes first isn't something they tell: "que dia é", "that time we…", or it points at something else ("isso", "it").
const NOT_FIRST = /^(?:(?:dia|dias|horas?|mes|ano|data)(?! \d)|tal|legal|bom|lindo|pena|droga|saco|maravilha|isso|isto|aquilo|ess[ea]s?|est[ea]s?|aquel[ea]s?|el[ea]s?|aqui|this|these|those|that|it|he|she|they|here|(?:one )?(?:time|day|night|moment)|guy|movie|song|film|show|place|trip|girl|party)\b/;
// One day only: a reminder or a plan, not a lasting thing.
const ONCE = /\b(?:hoje|amanha|daqui a|semana que vem|mes que vem|proxim[ao]s? \w+|que vem|tonight|today|tomorrow|next \w+|in (?:an?|\d+) (?:min|hour|day|week)\w*)\b/;
const OFTEN = /\b(?:tod[oa]s?|cada|sempre|diari\w+|semana(?:l|is)|mensa(?:l|is)|every|each|always|daily|weekly|monthly|usually)\b|\b(?:as|nas|aos) (?:segundas|tercas|quartas|quintas|sextas|sabados|domingos)\b|\bon (?:mon|tues|wednes|thurs|fri|satur|sun)days\b/;
const CLOCK = /\b(?:(?:as?|ao) (?:\d|meio|uma\b|duas\b|tres\b|quatro\b|cinco\b|seis\b|sete\b|oito\b|nove\b|dez\b|onze\b)|\d{1,2} ?h(?:\d\d)?\b|\d{1,2}:\d\d|at \d|\d ?(?:am|pm)\b|(?:dia|em) \d|(?:na|n[oa]) (?:segunda|terca|quarta|quinta|sexta|sabado|domingo)\b|on (?:mon|tues|wednes|thurs|fri|satur|sun)day\b)/;
const PAST = /\b(?:ontem|anteontem|outro dia|passad[oa]|aquel[ae] \w+|(?:te|lhe) (?:falei|disse|contei|pedi|mostrei|expliquei)|(?:falei|disse|contei|pedi|comentei|mencionei|combinei|combinamos) |yesterday|the other day|last (?:week|month|year|night|time)|(?:told|asked|showed) you|i (?:said|mentioned))/;
// "Remember that dog?" isn't "remember that the dog is ill": in English something has to be said of it.
const TELLS = /^(?:i|my|we|our|the|his|her|their|every|each|on|at)\b|\b(?:is|are|am|was|were|has|have|had|likes?|loves?|hates?|prefers?|works?|lives?|uses?|needs?|wants?|goes|can|can't|cannot|will|won't|must|should|does|doesn't|don't|gets?|takes?|eats?|drinks?|speaks?|plays?|runs?|starts?|costs?|means?)\b|'(?:m|s|re|ve|ll)\b/;
const LOOSE_NO = (t) => /^(?:voce|a gente|nos|eu tenho que|eu preciso|tenho que|preciso|you|we|i have to|i need to|i must)\b/.test(t) || PAST.test(t);
// Not finished yet: the voice stopped to breathe.
const OPEN_END = /(?:^| )(?:e|eh|sao|era|que|de|do|da|dos|das|em|no|na|com|para|pra|por|um|uma|o|a|os|as|meu|minha|toda|todo|todas|todos|mais|muito|is|are|am|was|the|an|to|of|in|on|at|for|with|my|and|every|very|se|ou|or)$/;
const THANKS = /(?:[\s,.!]+(?:por favor|por gentileza|obrigad[oa]|valeu|please|thanks|thank you|ta bom|ta|ok|beleza))*[\s.!,;:…]*$/;
const ABBREV = /\b(?:dr|dra|sr|sra|srta|prof|profa|av|r|mr|mrs|ms|st|eng|cia|ltda)\.(?=\s)/g;

/** What they asked to be remembered, in their words ("minha reunião é toda terça"): { text }, { long: true } when it's
 *  over FACT_MAX letters, or null: no clear request. */
export function rememberAsked(words) {
  const raw = String(words ?? '').normalize('NFC').trim().replace(/[ \t]+/g, ' ');
  if (raw.length < 12 || raw.length > 4000) return null;
  const s = plain(raw);
  if (s.length !== raw.length) return null;
  for (const { re, loose, polite } of ASKED) {
    const m = s.match(re);
    if (!m) continue;
    let rest = s.slice(m[0].length);
    const question = /\?\s*$/.test(rest);
    if (question && !polite) return null;
    rest = rest.replace(/[\s?]+$/, '').replace(THANKS, '');
    if (rest.length > FACT_MAX) return DOUBT.test(rest) ? null : { long: true };
    if (/\n/.test(rest) || /[.!?;…]\s/.test(rest.replace(ABBREV, (a) => a.replace('.', ' ')))) return null; // more was said
    if (rest.split(' ').length < 2 || NOT_FIRST.test(rest) || OPEN_END.test(rest) || DOUBT.test(rest) || MORE.test(rest) || (ONCE.test(rest) && !OFTEN.test(rest))) return null;
    if (/that $/.test(m[0]) && (!TELLS.test(rest) || /\b(?:i|we) (?:told|showed|asked|gave|sent) you\b/.test(rest))) return null;
    if (loose && (LOOSE_NO(rest) || (CLOCK.test(rest) && !OFTEN.test(rest)))) return null;
    const text = raw.slice(m[0].length, m[0].length + rest.length);
    return { text: text[0].toUpperCase() + text.slice(1) };
  }
  return null;
}
/** Their words with the secret left out, for the conversation on screen and its History. */
export const withoutSecret = (words) => {
  const raw = String(words ?? ''), m = plain(raw).match(/\bque |\bthat /);
  return m ? `${raw.slice(0, m.index + m[0].length)}•••` : '•••';
};

// ---------- what it answers ----------
export const SAVED = $k('Saved: “{0}”.'), SAVED_SAID = $k('Saved.');
const LINES = {
  undone: $k('Undone. I did not keep it.'), known: $k('I already remembered that.'), secret: $k('I do not keep passwords, cards or codes.'),
  full: $k('I already remember {0} things. To save this one, forget one first.'), failed: $k('I could not save it. Try again.'),
  long: $k('That is over {0} letters, so I did not save it. Say it in fewer words.'),
};
/** The line for what became of it, as the person reads it (saved: with its text). */
export const rememberLine = (what, text = '') => (what === 'saved' ? $t(SAVED, text) : $t(LINES[what], what === 'full' ? FACT_CAP : FACT_MAX));
/** What the voice says: only "Saved.", or why not. */
export const rememberSaid = (what) => (what === 'saved' ? $t(SAVED_SAID) : rememberLine(what));

/** Checks and saves one thing they asked for. save: store.mjs rememberFact. → { what, fact } (what: a LINES key or 'saved'). */
export async function rememberOne(asked, save) {
  const text = String(asked?.text ?? '').trim().replace(/\s+/g, ' ');
  if (asked?.long || text.length > FACT_MAX) return { what: isSecret(text) ? 'secret' : 'long' };
  if (isSecret(text)) return { what: 'secret' };
  try { return await save(text); } catch (e) { console.error('remember', e?.code ?? e?.name); return { what: 'failed' }; }
}

// ---------- the memory pass at the end ----------
/** What was settled at once stays settled: the pass at the end reads those requests no more (strip), and doesn't learn
 *  again what they undid, or what's kept already in their own words (settled). For as long as the app is open. */
export function createSettled({ now = () => Date.now(), ms = 12 * 36e5 } = {}) {
  const said = new Set(), kept = new Map(); // words of theirs already dealt with; fact id → { text, undone, at }
  const texts = () => { for (const [id, k] of kept) if (now() - k.at > ms) kept.delete(id); return [...kept.values()]; };
  return {
    said(words) { const t = String(words ?? '').trim(); if (t) said.add(t); },
    saved(fact) { kept.set(fact.id, { text: fact.text, undone: false, at: now() }); for (const [id, k] of kept) if (k.undone && k.text === fact.text) kept.delete(id); },
    undone(fact) { kept.set(fact.id, { text: fact.text, undone: true, at: now() }); },
    /** The messages without those requests and what was answered to them. */
    strip(messages) {
      let off = false;
      return messages.filter((m) => { if (m.role === 'user') off = typeof m.content === 'string' && said.has(m.content.trim()); return !off; });
    },
    /** Is this fact from the pass one of those? */
    settled(f, name = '') {
      return texts().some((k) => (names(k.text, f.text, name) || names(f.text, k.text, name)) && (k.undone || !f.replaces));
    },
  };
}

// ---------- in a Live call ----------
const CONTINUES = /^(?:,|e |de |do |da |dos |das |em |no |na |nos |nas |com |para |pra |por |as? |aos? |ate |desde |quando |porque |tod[oa]s? |sempre |and |or |of |in |on |at |to |for |with |every |because |when |since |until |from )/;
/** A call's words come in pieces: a request counts once they stopped talking (waitMs with no new word, or the turn's
 *  end), is saved once, and grows or is taken back with what they say right after it. save(asked), replace(fact, text) →
 *  the fact, undo(fact). settled: createSettled's. */
export function createHearing({ save, replace, undo, settled, waitMs = 900, askMs = 2500 }) {
  let t = null; // their turn: { text, from, at, parts, start, words, result, timer, over }
  const mark = (part) => { if (t?.words && (t.words.includes(part) || part.includes(t.words))) settled.said(part); };
  const ask = (start, words, asked) => {
    Object.assign(t, { start, words });
    t.parts.forEach(mark); settled.said(words.trim());
    t.result = Promise.resolve(save(asked));
  };
  const settle = () => {
    clearTimeout(t.timer); t.timer = null;
    const { text, from } = t, last = text.slice(from);
    if (!t.words) {
      const whole = rememberAsked(text), asked = whole ?? (from ? rememberAsked(last) : null);
      if (asked) ask(whole ? 0 : from, whole ? text : last, asked);
      return;
    }
    const end = t.start + t.words.length, more = text.slice(end).trim();
    if (!more) return;
    if (from >= end) { const again = rememberAsked(last); if (again) ask(from, last, again); return; } // said after her answer: a request of its own
    const back = DOUBT.test(plain(more));
    if (!back && !CONTINUES.test(`${plain(more)} `)) return;
    const words = text.slice(t.start), asked = back ? null : rememberAsked(words);
    t.words = words; t.parts.forEach(mark); settled.said(words.trim());
    t.result = t.result.then(async (r) => {
      if (!r.fact || r.what !== 'saved') return asked && r.what !== 'known' ? save(asked) : r;
      if (!asked?.text || isSecret(asked.text)) { await undo(r.fact); return asked ? save(asked) : { what: 'undone' }; }
      const fact = await replace(r.fact, asked.text);
      return fact ? { what: 'saved', fact } : r;
    });
  };
  return {
    /** Their words so far this turn. from: where the ones after her last answer start. over: the turn is complete. */
    heard(text, from = 0, over = false) {
      if (!t || t.over) t = { text: '', at: Date.now(), parts: [], start: 0, words: null, result: null, timer: null, over: false };
      if (text !== t.text) { Object.assign(t, { text, from: Math.min(from, text.length) }); clearTimeout(t.timer); t.timer = setTimeout(settle, waitMs); t.timer.unref?.(); }
      if (over) { if (t.timer) settle(); t.over = true; }
    },
    /** A piece of their turn went into the conversation. → how it reads there (a secret is left out). */
    kept(part) {
      if (!t) return part;
      t.parts.push(part); mark(part);
      return isSecret(rememberAsked(part)?.text ?? '') ? withoutSecret(part) : part;
    },
    since: () => t?.at ?? 0,
    /** What became of their request, for the call's AI: { what, fact }, or null when nothing was plainly asked. */
    async outcome() {
      const mine = t;
      for (const end = Date.now() + askMs; mine && !mine.over && Date.now() < end && (mine.timer || !mine.words); await new Promise((r) => setTimeout(r, 50)));
      return mine?.result ?? null;
    },
  };
}
