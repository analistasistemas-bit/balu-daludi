// Where things are in Balu's own app: a search over the map read off the screens (i18n/app-map.js) and the tutorial's
// synonyms. All here, no model and no internet, in well under a millisecond. The path it gives is the one the person
// reads on the screen, in their language. It never guesses: an important word that isn't anywhere in the app means it
// wasn't found, and the answer says so.
import '../../i18n/app-map.js';
import '../../i18n/tutorial.js';

const MAP = globalThis.BALU_APP_MAP, TUTORIAL = globalThis.BALU_TUTORIAL;
const BY = new Map(MAP.places.map((p) => [p.key, p]));
const L = (lang) => (/^pt/i.test(lang ?? '') ? 'pt' : 'en');
const at = (lang) => (L(lang) === 'pt' ? 1 : 0);

export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const list = (s) => new Set(s.trim().split(/\s+/));
// Words that ask or fill in: they say nothing about which place it is.
const STOP = list(`a ao aos as o os de do da dos das em no na nos nas num numa um uma uns umas e ou que eu tu voce voces meu minha meus minhas seu sua seus suas
  para pra pro pras pros por pelo pela com sem se me te lhe isso isto esse essa este esta aquele aquela aquilo ele ela eles elas la ali aqui ai ja so mais menos muito tambem mesmo mesma
  como onde aonde cade qual quais quando porque quanto quem fica ficam ficou fico ta to tava estou esta estao estava estar e era ser sou foi vou vai vamos ir indo tem tenho ter tinha
  acho achar achei achando acha encontro encontrar encontrei encontra ver vejo vi vendo quero queria quer querendo preciso precisava posso pode poder podia consigo conseguir da dar dou faco fazer faz fazendo devo
  mexo mexer clico clicar clique aperto apertar entro entrar entrei vejo procuro procurar procurando procurei sei saber sabe diz diga dizer me explica mostra mostrar mostre
  nao sim oi ola ei hey ok entao bom bem tipo assim agora depois antes ainda hoje favor obrigado obrigada tal deixo deixar deixa gente coisa negocio parada treco lugar local parte mesmo ne hein ah eh hum uh um
  opcao opcoes configuracao configuracoes config ajuste ajustes pagina paginas aba abas tela telas botao botoes menu app aplicativo programa sistema balu quais
  the an to of in on at by for from with without and or i im ive id you your yours my mine our we it its it s is are was be been am do does did done dont doesnt cant can could would should will
  this that these those there here where wheres what whats which when why how who whose page pages tab tabs screen button menu option options setting settings app application program thing things place part
  find see look looking show tell get go going want wanted need know let lets have has had please hi hello okay so now then just really some any me us if as not no yes am t re ll m d ve s`);
// What someone wants to do with it, in any form and in either language: it helps to choose, and a place that doesn't say
// it is still right.
const SOFT = new Map(`change mudo mudar muda troco trocar troca trocando altero alterar altera change changing switch switching
on ligo ligar liga ativo ativar ativa habilito habilitar turn enable activate|off desligo desligar desliga desativo desativar off disable
pick escolho escolher escolhe defino definir seleciono selecionar choose pick select set|put coloco colocar coloca boto botar ponho por put
adjust configuro configurar regulo regular configure adjust|use uso usar use using|open abro abrir abre open opening
make crio criar cria criando create make creating|add adiciono adicionar adiciona incluo incluir add adding|link conecto conectar conecta connect connecting
save salvo salvar salva guardo guardar save saving|delete apago apagar apaga excluo excluir limpo limpar delete remove erase clear
search busco buscar busca pesquiso pesquisar search|pause pauso pausar pausa pause|stop paro parar para stop|show mostro mostrar mostra escondo esconder show hide
send envio enviar mando mandar send upload|expand aumento aumentar diminuo diminuir increase decrease|mode modo mode|new novo nova new|name nome name|talk falo falar fala falando talk talking speak speaking say|list lista list|key chave key`
  .split(/[|\n]/).flatMap((g) => { const [to, ...ws] = g.trim().split(/\s+/); return ws.map((w) => [w, `~${to}`]); }));
STOP.delete('para'); SOFT.delete('para'); STOP.add('para'); // the preposition, never "stop"
// Same thing, said another way: brought to the word the screen or the tutorial uses.
const SAME = { linguagem: 'idioma', lingua: 'idioma', mic: 'microfone', mike: 'microphone', saio: 'sair', sai: 'sair', login: 'entrar', logar: 'entrar', livro: 'book', livros: 'book', printer: 'impressora' };
const root = (t) => SOFT.get(t) ?? (SAME[t] ?? t).replace(/oes$/, 'ao').replace(/(..[^s])s$/, '$1').replace(/(...)(?:[aei]r|es|[aeo])$/, '$1');
// "Hey Balu" is the wake word when nothing else is asked, and only a call when something is.
const CALL = 'heybalu', called = (s) => plain(s).replace(/\b(?:ei|hei|hey|ok) (?:balu|baloo|baluh?)\b/g, CALL);
const words = (s) => called(s).split(' ').filter((t) => t && (SOFT.has(t) || !STOP.has(t)));
const roots = (s) => words(s).map(root);

// ---------- the index ----------
const NOT_ASKED = /[-|](yes|no|cancel|confirm)(-\*)?$|^(skip(yes|no))$|\|(skipyes|skipno|back|fe-discard)$/; // the second click of something, never where it is
const refs = (a) => [a?.and ?? a ?? []].flat().map((r) => /^[^=^]+/.exec(r)[0]);
const DOCS = (() => {
  const items = new Map(), step = new Map(TUTORIAL.steps.map((s) => [s.id, s]));
  for (const i of TUTORIAL.items) for (const k of refs(i.at)) (items.get(k) ?? items.set(k, []).get(k)).push(i);
  const both = (x) => (x ? [x.en, x.pt] : []);
  const control = new Set(MAP.places.filter((p) => p.kind !== 'section').map((p) => p.en)); // a title over the control of the same name is the same place
  return MAP.places.filter((p) => !NOT_ASKED.test(p.key) && !(p.kind === 'section' && control.has(p.en))).map((p) => {
    const its = items.get(p.key) ?? [], said = TUTORIAL.said[p.key], last = (x) => x.split(' > ').at(-1);
    const names = [...(p.unseen ? p.name : [last(p.en), last(p.pt)]), ...(p.alts ?? []).flat(), ...both(said).flat()];
    const f = [[names, 4], [(p.values ?? []).flatMap((v) => v.slice(1)), 3], [its.flatMap((i) => [...both(i.synonyms).flat(), ...both(i.title)]), 3],
      [(p.steps ?? []).flatMap((s) => both(step.get(s)?.title)), 2], [[p.en, p.pt], 2]];
    const has = new Map(); for (const [xs, w] of f) for (const x of xs) for (const t of roots(x)) if (!(has.get(t) >= w)) has.set(t, w);
    return { p, has, told: its.length > 0, names: names.map((n) => new Set(roots(n))).filter((n) => n.size) };
  });
})();
const COMMON = new Map(); for (const d of DOCS) for (const t of d.has.keys()) COMMON.set(t, (COMMON.get(t) ?? 0) + 1);
const rare = (t) => Math.log(1 + DOCS.length / COMMON.get(t));
// A word heard a little wrong, or in another form: one of the app's that starts the same way, or is one letter away.
const near = new Map();
function oneOff(a, b) { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; return [[1, 1], [1, 0], [0, 1]].some(([x, y]) => a.slice(i + x) === b.slice(i + y)); }
function known(t) {
  const r = root(t); if (COMMON.has(r)) return r;
  if (!near.has(r)) {
    if (near.size > 500) near.clear();
    const like = r.length < 5 ? [] : [...COMMON.keys()].filter((c) => c[0] !== '~' && c.length >= 5 && ((c.startsWith(r) || r.startsWith(c)) && Math.abs(c.length - r.length) <= 3 || (r.length > 6 && (oneOff(r, c) || c.slice(0, 7) === r.slice(0, 7)))));
    near.set(r, like.sort((a, b) => COMMON.get(b) - COMMON.get(a))[0] ?? null);
  }
  return near.get(r);
}

/** The words of a question: `must` have a pair in the app, `help` only choose; `unknown`: those the app doesn't have. */
export function readQuestion(q) {
  const must = new Set(), help = new Set(), unknown = [];
  for (const t of new Set(words(q))) { const r = known(t); if (SOFT.has(t)) { if (r) help.add(r); } else if (r) must.add(r); else unknown.push(t); }
  if (must.size + unknown.length > 1) must.delete(CALL);
  return { must: [...must], help: [...help], unknown };
}

/** The places that answer it, best first, with their score; named: asked by its very name, of `size` words. */
export const rank = (q, opts) => single(ranked(q, opts));
// A tab and the only thing in it can read the same: once, the first.
const single = (hits) => { const said = new Set(); return hits.filter((x) => !said.has(x.p.en) && said.add(x.p.en)); };
function ranked(q, { os } = {}) {
  const { must, help, unknown } = readQuestion(q);
  const lead = must.length ? must : help.includes('~talk') ? ['~talk'] : help; // "how do I turn it off" alone names nothing
  if (unknown.length || (!must.length && lead === help && help.length < 2)) return [];
  const all = [...new Set([...must, ...help])], asked = new Set(all);
  const out = [];
  for (const d of DOCS) {
    let s = 0, hit = 0; for (const t of all) { const w = d.has.get(t); if (w) { s += w * rare(t) * (must.includes(t) || t === '~name' ? 1 : 0.6); if (lead.includes(t)) hit++; } }
    if (hit < lead.length * 0.6) continue;
    s *= (hit / lead.length) ** 2;
    // Its very name: nothing in it that wasn't asked, and nothing important that it lacks.
    const full = d.names.filter((n) => [...n].every((t) => asked.has(t)) && lead.every((t) => n.has(t)));
    const named = Math.max(1, ...full.map((n) => 1.4 + 0.3 * (n.size - lead.length) / Math.max(1, all.length - lead.length))); s *= named;
    if (!must.length && named === 1) continue;
    if (help.includes('~change') && lead.length === 1 && named === 1 && d.p.kind === 'button' && !d.has.has('~change')) continue; // nothing to change there
    if (d.p.when) s *= 0.9; if (d.told) s *= 1.12; // what the tutorial tells comes before a detail
    if (os && d.p.os && !d.p.os.includes(os)) s *= 0.9;
    s *= { page: 1.1, tab: 1.08, section: 0.97 }[d.p.kind] ?? 1; // the page before what is in it
    out.push({ p: d.p, s: s - d.p.en.length / 1000, all: hit === lead.length, named: named > 1, size: Math.max(0, ...full.map((n) => n.size)) });
  }
  return out.sort((a, b) => b.s - a.s);
}

// ---------- what it says ----------
const SYSTEM = { mac: ['the Mac', 'Mac'], win: ['Windows', 'Windows'], linux: ['Linux', 'Linux'] };
const KIND = { page: ['page', 'página'], tab: ['tab', 'aba'], section: ['group', 'grupo'], app: ['app in the list', 'app da lista'], button: ['button', 'botão'], switch: ['on/off switch', 'chave de ligar e desligar'],
  choice: ['choice', 'escolha'], list: ['list to pick from', 'lista para escolher'], slider: ['slider', 'régua'], field: ['field to write in', 'campo para escrever'] };
const nameOf = (p, i) => p.name?.[i] ?? [p.en, p.pt][i].split(' > ').at(-1);
// What the map says of a situation for that place (TELLS in app-map.mjs, which reads it the same way).
const tellOf = (p, sit, how) => [MAP.tells?.[p.key.split('|')[0]]?.[sit] ?? []].flat().find((x) => (!x.key || new RegExp(x.key).test(p.key)) && (!x.how || x.how === how)) ?? {};
// Do these conditions hold? undefined: one of them isn't known. conds.on lists the accounts, apps and lines that are on.
function holds(list, p, conds) {
  let all = true;
  for (const c of list ?? ['?']) {
    const not = c[0] === '!', n = c.slice(not ? 1 : 0).replace('$', p.key.split('|').at(-1).split(':').at(-1)), v = n.startsWith('on:') ? conds?.on?.includes(n.slice(3)) : conds?.[n];
    if (v == null) all = undefined; else if (!!v === not) return false;
  }
  return all;
}
/** Is it on this person's screen? is: 'on', 'off' (there, greyed out), 'missing' or 'unknown'; why: what it asks for; fix: the
 * key of where that is done; instead: that place doesn't bring this one, it serves the same end itself. conds: the app's own conditions at this moment (sidekick.mjs placeConds). */
function presence(p, lang, { conds, state } = {}) {
  const i = at(lang), or = [' or ', ' ou '][i], and = [' and ', ' e '][i];
  const words = (w) => (w.on ? [`with “${nameOf(BY.get(w.on), 0)}” on`, `com “${nameOf(BY.get(w.on), 1)}” ligado`][i] : w[i]);
  const shows = (say) => [`it only shows ${say}`, `só aparece ${say}`][i], works = (say) => [`it only works ${say}`, `só funciona ${say}`][i];
  // Two situations can ask for the same thing: the one that says less is left out.
  const asks = (list) => [...new Set(list.filter((x) => !list.some((y) => y !== x && y.t.if?.length > (x.t.if?.length ?? 0) && x.t.if?.every((c) => y.t.if.includes(c)))).map((x) => words(x.t.need)))].join(and);
  const read = (how) => (p[how] ?? []).map((sit) => { const t = tellOf(p, sit, how); return { t, is: holds(t.if, p, conds) }; }).filter((x) => x.t.need && x.is !== false);
  const gone = read('gone'), hides = gone.find((x) => x.is);
  if (hides) return { is: 'missing', why: shows(words(hides.t.need)), fix: hides.t.at, instead: hides.t.instead };
  const maybe = gone.length ? [asks(gone)] : [];
  const when = (p.when ?? []).map((sit) => { const t = tellOf(p, sit), w = MAP.when[p.key.split('|')[0]]?.[sit]; return { w: t.says ?? w, fix: t.to ?? w?.on, is: state?.[w?.on] === true || holds(t.if, p, conds) }; }).filter((x) => x.w);
  if (when.length && !when.some((x) => x.is)) {
    const known = when.filter((x) => x.is === undefined), say = [...new Set((known.length ? known : when).map((x) => words(x.w)))].join(or);
    if (!known.length) return { is: 'missing', why: shows(say), fix: when.find((x) => x.fix)?.fix };
    maybe.unshift(say);
  }
  const off = read('off'), dims = off.find((x) => x.is);
  if (dims) return { is: 'off', why: works(words(dims.t.need)), fix: dims.t.at };
  const say = maybe.join(and), dim = asks(off); // greyed out for the same thing it needs to be there: said once
  const why = [say && shows(say), dim && !say.includes(dim) && works(dim)].filter(Boolean).join('; ');
  return why ? { is: 'unknown', why } : { is: 'on' };
}
function condition(p, lang, { os, ...now }, seen = presence(p, lang, now)) {
  const i = at(lang), out = [], and = [' and ', ' e '][i];
  if (p.os && os && !p.os.includes(os)) out.push([`it doesn't exist on ${SYSTEM[os][0]}`, `não existe no ${SYSTEM[os][1]}`][i]);
  else if (p.os && !os) out.push([`only on ${p.os.map((x) => SYSTEM[x][0]).join(and)}`, `só no ${p.os.map((x) => SYSTEM[x][1]).join(and)}`][i]);
  if (seen.why) out.push(seen.why);
  return out.join('; ') || undefined;
}
// Where to do first what a place asks for, when that is on the screen itself.
const fixOf = ({ fix }, { os, ...now }) => { const p = BY.get(fix); return p && (!p.os || !os || p.os.includes(os)) && presence(p, 'en', now).is === 'on' ? p : null; };
// A place this person doesn't have: never its path. What it asks for, and the path where that is done (or, when nothing here
// does it, the page it would be in: page true).
function missing(p, seen, { lang, ...now }) {
  const i = at(lang), [win, page, tab] = p.key.split('|'), fix = fixOf(seen, now), near = fix ?? BY.get(`${win}|${page}|${tab}|`);
  return { ...(near ? card(near, { lang, ...now }) : { key: p.key, path: p[L(lang)].split(' > ').slice(0, -1).join(' > '), kind: KIND.section[i] }), missing: { key: p.key, name: nameOf(p, i), condition: condition(p, lang, now, seen), ...(!fix ? { page: true } : seen.instead ? { instead: true } : {}) } };
}
const card = (p, { lang, os, state, conds }) => {
  const i = at(lang), v = state?.[p.key], out = { key: p.key, path: p[L(lang)], kind: KIND[p.kind][i] };
  if (p.unseen) out.name = p.name[i]; // no title on the screen: what it does, said after the path
  if (v !== undefined) out.state = v === true ? ['on', 'ligado'][i] : v === false ? ['off', 'desligado'][i] : p.values?.find((x) => x[0] === v || x[0].endsWith(`:${v}`))?.[i + 1] ?? String(v);
  const now = { os, state, conds }, seen = presence(p, lang, now), c = condition(p, lang, now, seen); if (c) out.condition = c;
  const fix = seen.is === 'off' && fixOf(seen, now); if (fix) out.fix = fix[L(lang)];
  return out;
};
const NOT_FOUND = 'NOT FOUND in Balu\'s app. Say plainly that you did not find it in the app, and do not suggest a page, a tab or a button.';
const FOUND = 'Read off the app\'s own screens. Say the path exactly as written, from the first name on, and its condition when there is one. When what they asked for is not on their screen, say why and what the path here is for, as its line says, never that it is already there. Never add a step that is not here.';

/** Up to 3 places for a question, as it was spoken or typed. lang: the app's language ('pt-BR' or 'en'); os: 'mac', 'win' or
 * 'linux'; state: { [place key]: true | false | the value in use }, for the ones the caller knows; conds: the app's conditions
 * at this moment. With them, what isn't on this person's screen never comes out as a path; without, it comes with its condition. */
export function findInApp(question, { lang = 'en', os, state, conds, max = 3 } = {}) {
  const now = { lang, os, state, conds }, hits = ranked(question, { os }), top = hits[0]?.s ?? 0;
  const near = hits.filter((h) => h.s >= top * 0.45).map((h) => ({ ...h, seen: presence(h.p, lang, now) })), there = single(near.filter((h) => h.seen.is !== 'missing'));
  // The words of the question a place says itself: what tells the thing they named from one that only does the same.
  const asked = new Set(plain(question).split(' ')), said = (...of) => new Set(of.flatMap((x) => plain(x).split(' ')).filter((w) => w.length > 2 && asked.has(w)));
  const wordsOf = (p) => said(p.en, p.pt, ...(p.name ?? []), ...(p.values ?? []).flatMap((x) => x.slice(1))), covers = (p, q) => { const has = wordsOf(p); return [...wordsOf(q)].every((w) => has.has(w)); };
  // Its name alone (“Remove”) can leave out what they named: with the group it is in.
  const missed = (h) => { const out = missing(h.p, h.seen, now), over = h.p[L(lang)].split(' > ').at(-2) ?? '', { name } = out.missing; if ([...said(over)].some((w) => !said(name).has(w))) out.missing.name = `${name} (${over})`; return out; };
  let first = near[0];
  if (first?.seen.is === 'missing' && !first.seen.instead) first = there.find((h) => h.all && covers(h.p, first.p)) ?? first; // another place says all that it does
  else if (first?.seen.is !== 'missing') first = near.find((h) => h.seen.is === 'missing' && !h.seen.instead && h.seen.fix === first.p.key && h.all && h.s >= top * 0.6 && !covers(first.p, h.p)) ?? first; // the way to it, and what it is the way to
  const head = first && (first.seen.is === 'missing' ? missed(first) : card(first.p, now));
  const cards = head ? [head, ...there.filter((h) => h.p[L(lang)] !== head.path).map((h) => card(h.p, now))].slice(0, max) : [];
  return cards.length ? { found: true, places: cards, say: FOUND } : { found: false, places: [], say: NOT_FOUND };
}

/** The path of one place, as the person reads it. A key that left the map is an error, never an old path. */
export function pathOf(key, lang = 'en') {
  const p = BY.get(key); if (!p) throw new Error(`app-map.js has no place ${key}`);
  return p[L(lang)];
}
export const placeOf = (key, opts = {}) => { pathOf(key); return card(BY.get(key), { lang: 'en', ...opts }); };
/** The page or tab the words name ("I'm on the Listening page"), or null. */
export function pageNamed(text) {
  const t = ` ${plain(text)} `;
  return MAP.places.filter((p) => ['page', 'tab'].includes(p.kind) && [p.en, p.pt].some((x) => t.includes(` ${plain(x.split(' > ').at(-1))} `))).sort((a, b) => b.en.length - a.en.length).map((p) => p.key);
}
