// Notices a question about where something is in Balu's own app, in what was heard so far or typed: "onde fica a palavra
// de ativação?", "which page has the microphone?". It asks for two things at once: the shape of a question AND something
// that is in the app (appmap.mjs), so talking about anything else never sets it off. After one, the subject stays open for
// two minutes: "estou na página de Escuta, vou aonde?", "e agora?", "não achei" still mean the same place. It closes when
// another program is named or the talk goes elsewhere. Pure: no model, no internet, nothing kept but the last subject.
import { findInApp, pageNamed, pathOf, plain, rank, readQuestion } from './appmap.mjs';

const OPEN_MS = 2 * 60_000;
// The shapes of a "where is it" question. HOW (how do I turn on…) needs more to be about the app: people ask how to do anything.
const WHERE = /\b(?:onde|aonde|cade|(?:em )?(?:que|qual)(?: \w+)? (?:pagina|aba|tela|parte|menu|lugar)|nao (?:acho|achei|encontro|encontrei|estou achando|to achando)|where|wheres|(?:which|what) (?:page|tab|screen|menu|part)|(?:cant|cannot|couldnt|dont) (?:find|see))\b/;
const HOW = /\b(?:como (?:que )?(?:eu |a gente |se |faco (?:para|pra) )?(?:ligo|liga|ligar|desligo|desliga|desligar|ativo|ativa|ativar|desativo|desativar|mudo|muda|mudar|troco|troca|trocar|configuro|configura|configurar|abro|abre|abrir|chego|chegar|coloco|coloca|colocar|uso|escolho|escolher|conecto|conectar|crio|criar)|how (?:do|can|would|to)(?: (?:i|you|we))? (?:turn|switch|enable|disable|activate|change|set|open|get to|find|choose|pick|connect|configure|use|create))\b/;
// The app said by name, or by what only an app has.
const APP = /\b(?:balu|(?:no|do|neste|nesse|deste|desse) (?:app|aplicativo|painel)|configurac\w+|ajustes|opcao|opcoes|pagina|aba|janela grande|settings?|option|page|tab|(?:the|this|your) (?:app|panel)|big window)\b/;
// Changing it is what the app's own controls are for.
const CHANGE = /\b(?:mudo|muda|mudar|troco|trocar|troca|ligo|ligar|liga|desligo|desligar|desliga|ativo|ativar|desativo|desativar|configuro|configurar|escolho|escolher|pauso|pausar|change|switch|turn|enable|disable|activate|set|choose|pick|configure|pause)\b/;
const LINK = /\b(?:conecto|conectar|conecta|connect)\b/;
// Other programs and devices: a question with one of these is about it (unless it is connecting it here).
const OTHER = /\b(?:(?<!wake )word|excel|powerpoint|power point|outlook|teams|chrome|safari|firefox|edge|navegador|browser|whats ?app|zap|telegram|instagram|insta|facebook|tik ?tok|twitter|you ?tube|netflix|spotify|zoom|meet|skype|discord|photoshop|illustrator|premiere|canva|figma|notion|slack|linear|trello|todoist|dropbox|github|git hub|gmail|drive|google|docs|sheets|planilhas?|agenda|calendar|hubspot|obsidian|finder|explorer|terminal|vs ?code|cursor ide|xcode|blender|autocad|sap|erp|oracle|windows|iphone|ipad|android|celular|telefone|phone|tv|televisao|carro|car|site|website|banco|bank|steam|jogo do \w+)\b/;
// Things people have and look for everywhere: alone, they say nothing about the app.
const DAILY = /^(?:arquivos?|files?|pastas?|folders?|documentos?|documents?|fotos?|photos?|contas?|accounts?|conversas?|conversations?|mensage(?:m|ns)|messages?|tarefas?|tasks?|chaves?|keys?|agendas?|livros?|computador|computer|mac|pc)$/;
// The subject goes on, with nothing new in it.
const GO_ON = /(?:^|\b)(?:e agora|e depois|e ai|vou (?:a|para |pra )?onde|(?:para|pra) onde (?:eu )?vou|onde (?:eu )?(?:clico|aperto|toco|vou)|nao (?:achei|acho|encontrei|encontro|apareceu|aparece|estou vendo|to vendo|vi)|cade|(?:ja )?(?:entrei|abri|cheguei)$|(?:ja )?(?:estou|to|abri|entrei|cheguei) (?:na|no|em|nela|nele|ai|la|aqui)|qual (?:aba|pagina|botao)|now what|what now|what next|whats next|then what|and then|where (?:do i (?:go|click|tap)|now|to)|(?:i )?(?:cant|dont|didnt) (?:find|see)|not there|its not (?:there|here)|im (?:on|in|at) (?:the|it)|im there|which (?:tab|page|button))\b/;

export function createAppAsk({ now = Date.now, lang = 'pt-BR', os, state, conds } = {}) {
  let open = null, last = null; // { question, results, until }; the conditions read for the words being heard
  const opts = () => ({ lang: typeof lang === 'function' ? lang() : lang, os: typeof os === 'function' ? os() : os, state: typeof state === 'function' ? state() : state });
  // What is on their screen at this moment, read only for a question about a place, and once while it is still being said.
  const find = (question, t) => {
    if (!last || !t.startsWith(last.t) || now() - last.at > 5000) last = { t, at: now(), conds: typeof conds === 'function' ? conds() : conds };
    last.t = t;
    return findInApp(question, { ...opts(), conds: last.conds });
  };

  // The question itself: a form, and a place of the app that answers it well.
  function asks(t) {
    const where = WHERE.test(t), how = HOW.test(t); if (!where && !how) return false;
    const app = APP.test(t), link = LINK.test(t); if (OTHER.test(t) && !app && !link) return false;
    const top = rank(t, opts())[0]; if (!top || !top.all) return false;
    if (app) return 'sure';
    const { must } = readQuestion(t); // said without naming the app: only what is plainly its own
    if (!top.named || !must.length || !t.split(' ').some((w) => !DAILY.test(w) && readQuestion(w).must.length)) return false;
    if (must.length > 1) return 'sure';
    return top.size > 1 || link || (CHANGE.test(t) && ['switch', 'choice', 'list', 'slider', 'tab'].includes(top.p.kind));
  }

  return {
    /** text: what was heard so far, or typed. → { ask, results, followUp, sure, page? } | null. The same question again gives the
     * same answer. sure: false when only one everyday word points at the app, and half a sentence can be a whole question
     * ("onde mudo o idioma" … "do Windows"): wait for the end of the sentence before acting on it. The rest closes it. */
    check(text) {
      const t = plain(text); if (!t) return null;
      if (open && now() > open.until) open = null;
      const kind = asks(t); if (kind) {
        // "Which tab?" and the like, with only a page of the app named, go on with the subject ("I'm on Listening, where now?" alone asks nothing).
        const goesOn = GO_ON.test(t) && !fresh(t) && (open || /\b(?:estou|to|entrei|abri|cheguei|im) (?:na|no|em|on|in|at)\b/.test(t));
        if (!goesOn) { const results = find(t, t); open = { question: String(text).trim(), results, until: now() + OPEN_MS }; return { ask: open.question, results, followUp: false, sure: kind === 'sure' }; }
      }
      if (!open) return null;
      if (OTHER.test(t)) { open = null; return null; }
      if (GO_ON.test(t) && t.split(' ').length <= 14 && !strange(t).length) {
        open.until = now() + OPEN_MS; open.results = find(open.question, t); // they may have turned it on since
        return { ask: open.question, results: open.results, followUp: true, sure: true, ...(pageNamed(t)[0] ? { page: pageNamed(t)[0] } : {}) };
      }
      const q = readQuestion(t), odd = q.unknown.length; if ((odd || q.must.length) && (WHERE.test(t) || HOW.test(t)) || odd > 1 && t.split(' ').length > 4) open = null; // the talk went elsewhere
      return null;
    },
    /** The subject is over. */
    close() { open = null; },
    get open() { return !!open && now() <= open.until; },
  };

  function strange(t) { return readQuestion(t).unknown; }
  // Does it ask about something the page it names doesn't cover?
  function fresh(t) { const said = new Set(pageNamed(t).flatMap((k) => ['en', 'pt'].flatMap((l) => readQuestion(pathOf(k, l)).must))), { must } = readQuestion(t); return must.some((w) => !said.has(w)); }
}
