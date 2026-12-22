// Forgetting with care: what the AI may forget at once, what it asks about first, and Undo.
// The program, not the AI, checks that the person asked: forgetAsked reads only the words they typed or said this turn
// (sidekick.mjs ownNow, never a page, a file, a tool's result or the AI's own text), and asksFor that the memory the
// AI picked is the one those words name. Any doubt is a question on the review card (only a click on Approve forgets).
import { $t } from './i18n.mjs';
import { REVIEW_TIMED_OUT, makeReview } from './safety.mjs';

export const UNDO_MINUTES = 10;
/** A memory inside quotes: without its own full stop. */
export const quoted = (text) => String(text).replace(/\.$/, '');

// ---------- did they ask, in their own words? ----------
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘`´]/g, "'").toLowerCase();
// Hello and please, in front: nothing else may come before the request.
const HELLO = String.raw`(?:(?:oi|ola|ei|hey|hi|ok|okay|certo|entao|agora|now|so|balu|por favor|por gentileza|please|pfv|pf)[\s,.!]+)*`;
const FORGET = String.raw`(?:esquece|esqueca|forget)`, FORGET_INF = String.raw`(?:esquecer|forget)`;
const DROP = String.raw`(?:apaga|apague|remove|remova|exclui|exclua|deleta|delete|tira|tire|erase)`, DROP_INF = String.raw`(?:apagar|remover|excluir|deletar|tirar|delete|remove|erase)`;
const POLITE = String.raw`(?:(?:voce )?(?:pode|poderia)|(?:eu )?(?:quero|preciso|gostaria) que voce|(?:can|could|would|will) you|i(?: want| need|'d like) you to)(?: por favor| please)?`;
// "that", "about" or "my", right after the verb: what follows is what to forget. "Forget it", "esquece, deixa pra lá"
// and "esquece tudo" have none of them.
const WHAT = String.raw`(?:que|de que|do que|da|do|de|sobre|a|o|minha|meu|that|about|what|where|who|my|the)`;
const MEMORY = String.raw`(?:(?:da|de|a|o|sua|essa|your|the|that|this|from) ){0,3}(?:memoria|lembranca|memory)`;
const ASKED = [
  [new RegExp(`^${HELLO}${FORGET} (${WHAT} .+)$`), false],
  [new RegExp(`^${HELLO}${POLITE} ${FORGET_INF} (${WHAT} .+)$`), true],
  [new RegExp(`^${HELLO}${DROP} ${MEMORY} (${WHAT}|of) (.+)$`), false],
  [new RegExp(`^${HELLO}${POLITE} ${DROP_INF} ${MEMORY} (${WHAT}|of) (.+)$`), true],
];
// A condition, an exception, a change of mind or "everything" in it: not one clear request.
const DOUBT = /\b(?:se(?! chama)|caso|quando|mas|menos|exceto|so que|espera|brincadeira|mentira|na verdade|quer dizer|deixa|tudo|todas|todos|ambas|if|when|unless|until|but|except|wait|kidding|joking|actually|i mean|never ?mind|all|every|everything|both)\b/;
const THANKS = /(?:[\s,.!]+(?:por favor|por gentileza|obrigad[oa]|valeu|please|thanks|thank you|ta|ok))*[\s.!]*$/;

/** What they asked to forget, in plain lower case ("that i prefer morning meetings"), or null: no clear request. */
export function forgetAsked(words) {
  const raw = String(words ?? '').trim();
  if (!raw || raw.length > 240 || /[\n\r"“”«»<>`]|(?:^|\s)['‘]|['’](?:\s|$)/.test(raw)) return null; // long, pasted or quoted
  let s = plain(raw).replace(/\s+/g, ' ');
  const question = /\?$/.test(s);
  s = s.replace(/[\s?]+$/, '').replace(THANKS, '');
  if (/[.!?;:()]/.test(s) || DOUBT.test(s)) return null; // more was said, or it isn't sure
  for (const [re, polite] of ASKED) {
    const m = s.match(re);
    if (m) return question && !polite ? null : m.slice(1).join(' ');
  }
  return null;
}

// ---------- is this memory the one they named? ----------
const FILLER = new Set(('a o as os um uma uns umas de do da dos das em no na nos nas ao aos e ou que por para pra pro com como sobre eu me mim meu minha meus minhas voce te seu sua seus suas ele ela eles elas isso isto esse essa '
  + 'este esta aquele aquela sou es era foi ser estou estar esta tem tenho ter ha vou vai la ja mais muito quem qual onde disse falei contei pedi mencionei lembranca memoria fato coisa usuario '
  + 'the an of in on at to for with and or that this these those about my i you your he she it its his her they them their is am are was were be been do does did have has had will would what where who which how told said mentioned '
  + 'asked thing fact memory user s m re ve ll d t').split(' '));
const NOT = new Set(['nao', 'nunca', 'jamais', 'nem', 'sem', 'not', 'never', 'no', 'without', 'cannot']);
const tokens = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘`´]/g, "'").replace(/n't\b/gi, ' not').match(/[\p{L}\p{N}]+/gu) ?? [];
/** The words that say something ({ word, exact }: a name or a number must match whole) and whether it's a "not". */
function gist(text, name = '') {
  const skip = new Set(tokens(name).map(plain)), out = [];
  let not = false;
  for (const t of tokens(text)) {
    const word = plain(t);
    // "no" is "in the" in Portuguese far more often than a "not" that matters here.
    if (word !== 'no' && NOT.has(word)) { not = !not; continue; }
    if (FILLER.has(word) || skip.has(word) || out.some((o) => o.word === word)) continue;
    out.push({ word, exact: /\d/.test(word) || t !== t.toLowerCase() });
  }
  return { words: out, not };
}
/** The same word in another form (prefiro / prefere, meeting / meetings)? */
function sameWord(a, b, exact) {
  if (a === b) return true;
  const short = Math.min(a.length, b.length), long = Math.max(a.length, b.length);
  if (exact || short < 3 || (short === 3 && long > 4)) return false;
  let n = 0;
  while (n < short && a[n] === b[n]) n++;
  return n >= Math.max(3, Math.ceil(long * 0.55), short <= 5 ? short - 1 : 0);
}
/** Every word they named is in this memory, it's at least half of what the memory says, and neither denies the other. */
export function names(asked, fact, name = '') {
  const said = gist(asked, name), has = gist(fact, name);
  if (!said.words.length || said.not !== has.not) return false;
  const hit = has.words.filter((h) => said.words.some((s) => sameWord(s.word, h.word, h.exact)));
  if (!said.words.every((s) => has.words.some((h) => sameWord(s.word, h.word, h.exact)))) return false;
  return hit.length * 2 >= has.words.length && (hit.length > 1 || has.words.length === 1);
}
/** Did they clearly ask, in these words, to forget this one memory (of all of them)? */
export function asksFor(words, fact, facts, name = '') {
  const asked = forgetAsked(words);
  return !!asked && !!fact && names(asked, fact.text, name) && !facts.some((f) => f.id !== fact.id && names(asked, f.text, name));
}

// ---------- the memories the AI wants to forget ----------
/**
 * ask, facts (listFacts), forget (forgetFact), userName: as in tools.mjs. turn(): this turn, an object ({ words }: their
 * own words in it, '' when nothing in it is theirs); without it (background agents, tests) it always asks. conv(): the
 * conversation. onForgot(fact): forgotten because they asked, so Undo shows. onMissing(): there's no such memory.
 * changed(): the list changed. gap: how long calls made together (the AI may call once per memory) are waited for.
 */
export function createForget({ ask, facts, forget, userName, turn = () => null, conv = () => '', onForgot = () => {}, onMissing = () => {}, changed = () => {}, gap = 250 }) {
  const refused = new Map(); // conversation → what they said no to (or didn't answer) in it: never asked again there
  const no = (key) => refused.get(conv())?.has(key) ?? false;
  const used = new WeakSet(); // turns whose words already forgot one memory: from the second on, it asks
  const KEPT = `${userName} said no to that (or didn't answer) in this conversation, so it stays. Don't ask again and don't try it another way: if they want it gone, they can say which one, or use the Memory page.`;
  /** The question on the card: true, or throws saying why not. keys: what a no counts for. */
  async function approve(question, more, keys, signal) {
    const where = conv(), { items, ...parts } = more;
    // Asked with Skip Allow on too, and only a click on Approve counts (cardOnly).
    const review = { ...makeReview({ kind: 'delete', action: question, ...parts }), ...(items ? { items } : {}), decline: true };
    delete review.app; // a memory or a skill isn't in one app or on one computer
    const answer = await ask({ placeholder: question, choices: [$t('Approve'), $t('Decline')], review, cardOnly: true }, signal);
    if (answer === 'yes') return;
    if (signal?.aborted) throw new Error('Stopped before an answer. Nothing was forgotten.');
    if (answer !== null && answer !== REVIEW_TIMED_OUT) throw new Error(`${userName} couldn't see the question just now, so nothing was forgotten.`);
    refused.set(where, new Set([...(refused.get(where) ?? []), ...keys]));
    throw new Error(answer === null ? `${userName} said no, so nothing was forgotten. Don't ask about it again in this conversation.`
      : `${userName} didn't answer in time, so nothing was forgotten. Don't ask about it again in this conversation.`);
  }
  let open = null; // the calls being gathered: { turn, conv, ids, done }
  function request(ids, signal) {
    const t = turn();
    if (open && open.turn === t && open.conv === conv()) { ids.forEach((id) => open.ids.add(id)); return open.done; }
    const mine = open = { turn: t, conv: conv(), ids: new Set(ids) };
    mine.done = new Promise((r) => { setTimeout(r, gap); }).then(() => { if (open === mine) open = null; return run(mine, signal); });
    return mine.done;
  }
  async function run({ turn: t, ids }, signal) {
    if (signal?.aborted) throw new Error('Stopped. Nothing was forgotten.');
    const all = facts(), found = all.filter((f) => ids.has(f.id));
    if (!found.length) { onMissing(); throw new Error(`No memory like that is saved. ${userName} sees that on screen, with a button to the list.`); }
    if (found.length === 1 && t && !used.has(t) && asksFor(t.words, found[0], all, userName)) {
      used.add(t);
      const f = await forget(found[0].id);
      if (f) { onForgot(f); changed(); }
      return `Forgotten. ${userName} sees it on screen, with Undo for ${UNDO_MINUTES} minutes. Don't repeat what it said.`;
    }
    const list = found.filter((f) => !no(`f:${f.id}`));
    if (!list.length) throw new Error(KEPT);
    const question = list.length === 1 ? $t`Can I forget “${quoted(list[0].text)}”?` : $t`Can I forget these ${list.length} memories?`;
    await approve(question, list.length === 1 ? {} : { items: list.map((f) => f.text) }, list.map((f) => `f:${f.id}`), signal);
    if (t) used.add(t);
    let n = 0; // only what the card showed: one that changed meanwhile stays
    for (const f of list) if (facts().some((x) => x.id === f.id && x.text === f.text) && await forget(f.id)) n++;
    changed();
    const kept = found.length - list.length;
    return `Forgotten: ${n} (${userName} approved it).${kept ? ` ${kept} more stay: they said no to those before.` : ''}`;
  }
  /** Always asks, with the name and what it does. remove(): deletes it. */
  async function skill(s, remove, signal) {
    if (no(`s:${s.slug}`)) throw new Error(KEPT);
    await approve($t`Delete the skill “${s.name}”?`, { text: s.description, textKind: 'details' }, [`s:${s.slug}`], signal);
    return remove();
  }
  return { request, skill };
}

// ---------- Undo ----------
/** The memories forgotten because they asked, each for UNDO_MINUTES or until the app closes: only here, in this
 *  process's memory (never on disk, in a log, to the AI or to the other computers). onChange(): one came or went. */
export function createUndo({ onChange = () => {}, now = () => Date.now(), ms = UNDO_MINUTES * 60_000 } = {}) {
  const kept = new Map();
  const drop = (id) => { const k = kept.get(id); if (!k) return null; clearTimeout(k.timer); kept.delete(id); return k; };
  return {
    add(fact) {
      drop(fact.id);
      const timer = setTimeout(() => { if (drop(fact.id)) onChange(); }, ms);
      timer.unref?.();
      kept.set(fact.id, { fact, at: now(), until: now() + ms, timer });
      onChange();
    },
    /** The memory, whole, once; null when it's too late. */
    take(id) { const k = drop(id); if (!k) return null; onChange(); return k.until > now() ? k.fact : null; },
    clear() { if (!kept.size) return; for (const id of [...kept.keys()]) drop(id); onChange(); },
    list: () => [...kept.values()].filter((k) => k.until > now()).map(({ fact, at, until }) => ({ id: fact.id, text: quoted(fact.text), at, until })),
  };
}
