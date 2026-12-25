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
export function rank(q, { os } = {}) {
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
  const said = new Set(); // a tab and the only thing in it can read the same
  return out.sort((a, b) => b.s - a.s).filter((x) => !said.has(x.p.en) && said.add(x.p.en));
}

// ---------- what it says ----------
const SYSTEM = { mac: ['the Mac', 'Mac'], win: ['Windows', 'Windows'], linux: ['Linux', 'Linux'] };
const KIND = { page: ['page', 'página'], tab: ['tab', 'aba'], section: ['group', 'grupo'], app: ['app in the list', 'app da lista'], button: ['button', 'botão'], switch: ['on/off switch', 'chave de ligar e desligar'],
  choice: ['choice', 'escolha'], list: ['list to pick from', 'lista para escolher'], slider: ['slider', 'régua'], field: ['field to write in', 'campo para escrever'] };
const nameOf = (p, i) => p.name?.[i] ?? [p.en, p.pt][i].split(' > ').at(-1);
function condition(p, lang, { os, state }) {
  const i = at(lang), out = [], or = [' or ', ' ou '][i], and = [' and ', ' e '][i];
  if (p.os && os && !p.os.includes(os)) out.push([`it doesn't exist on ${SYSTEM[os][0]}`, `não existe no ${SYSTEM[os][1]}`][i]);
  else if (p.os && !os) out.push([`only on ${p.os.map((x) => SYSTEM[x][0]).join(and)}`, `só no ${p.os.map((x) => SYSTEM[x][1]).join(and)}`][i]);
  const why = [...new Set((p.when ?? []).map((id) => MAP.when[p.key.split('|')[0]]?.[id]).filter(Boolean))];
  if (why.length && !why.some((w) => w.on && state?.[w.on] === true)) {
    const say = [...new Set(why.map((w) => (w.on ? [`with “${nameOf(BY.get(w.on), 0)}” on`, `com “${nameOf(BY.get(w.on), 1)}” ligado`][i] : w[i])))];
    out.push([`it only shows ${say.join(or)}`, `só aparece ${say.join(or)}`][i]);
  }
  return out.join('; ') || undefined;
}
const card = (p, { lang, os, state }) => {
  const i = at(lang), v = state?.[p.key], out = { key: p.key, path: p[L(lang)], kind: KIND[p.kind][i] };
  if (p.unseen) out.name = p.name[i]; // no title on the screen: what it does, said after the path
  if (v !== undefined) out.state = v === true ? ['on', 'ligado'][i] : v === false ? ['off', 'desligado'][i] : p.values?.find((x) => x[0] === v || x[0].endsWith(`:${v}`))?.[i + 1] ?? String(v);
  const c = condition(p, lang, { os, state }); if (c) out.condition = c;
  return out;
};
const NOT_FOUND = 'NOT FOUND in Balu\'s app. Say plainly that you did not find it in the app, and do not suggest a page, a tab or a button.';
const FOUND = 'Read off the app\'s own screens. Say the path exactly as written, from the first name on, and its condition when there is one. Never add a step that is not here.';

/** Up to 3 places for a question, as it was spoken or typed. lang: the app's language ('pt-BR' or 'en'); os: 'mac', 'win' or
 * 'linux'; state: { [place key]: true | false | the value in use }, for the ones the caller knows. */
export function findInApp(question, { lang = 'en', os, state, max = 3 } = {}) {
  const hits = rank(question, { os }), top = hits[0]?.s ?? 0;
  const places = hits.filter((h) => h.s >= top * 0.45).slice(0, max).map((h) => card(h.p, { lang, os, state }));
  return places.length ? { found: true, places, say: FOUND } : { found: false, places: [], say: NOT_FOUND };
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
