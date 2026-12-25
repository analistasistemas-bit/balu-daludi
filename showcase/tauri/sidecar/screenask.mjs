// Questions about the screen, in what they say (pt-BR and English): does this ask what's on it, does Balu's own reply
// claim something about it, and did they name the app a look wants. All pure and quick: they run on every piece of a
// Live call's transcript. And the look Balu takes by itself for such a question (createAutoLook), with everything that stops it.
import { isBrowserApp } from './safety.mjs';

const fold = (s) => String(s ?? '').slice(-1200).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/["“”«»*_]/g, ' ').replace(/\s+/g, ' ').trim();
const clauses = (s) => s.split(/[.!?;:\n]+(?:\s|$)|…/).map((c) => c.trim()).filter(Boolean);
const any = (list) => new RegExp(list.map((r) => `(?:${r.source})`).join('|'), 'u');

// ---------- do they ask about their screen? ----------
// A screen that's this one: theirs, or "the" screen when it isn't the cinema's, a phone's or somebody else's.
const PC = String.raw`(?:(?:meu |minha |do |da )?(?:computador|compu|mac(?:book)?|note(?:book)?|pc|monitor|maquina)\b)`;
const TELA = String.raw`(?:minhas? telas?|(?:a|na|da|pra|para a|nessa|nesta|dessa|desta|essa|esta|que) tela)\b(?! (?:d[eoa]s? (?!${PC})|nov[ao]\b|quebrad|rachad|trincad|grande\b|azul\b|que (?:eu )?(?:comprei|quero|vi\b|pedi|encomendei)))`;
const AMON = String.raw`(?:eu |que eu |e que eu )?(?:to|tou|estou|tava|estava)`;
const LOOKING = '(?:usando|vendo|olhando|lendo|mexendo)';
const SEEN = '(?:tela|janela|pagina|site|aba|aplicativo|app|programa|software)';
const SCREEN_EN = String.raw`(?:my (?:\w+ )?|this |the )(?:screen|display|monitor|desktop)\b(?! (?:time|protector|saver|size|resolution|record|door|share|sharing|play|writer|test)| (?:at|in) the (?:cinema|theat|movie)| of (?!my))`;
const THING_EN = '(?:app|application|program|window|page|web ?page|site|website|tab|screen)';
const NOWISH = String.raw`(?: (?:agora|aqui|neste momento|nesse momento|no momento|na tela|no computador|no mac|hein|ai|entao|mesmo|balu|jarvis))*$`;
const NOWISH_EN = String.raw`(?: (?:right|just|now|here|currently|at the moment|at|balu|jarvis|then|on (?:my|the) (?:screen|computer|mac)))*$`;
const ASKS = any([
  // O que tem (aparece, está escrito) na (minha) tela; o que você vê na minha tela.
  new RegExp(String.raw`\b(?:que|quais?|oq)\b.{0,40}\b(?:n[ao]s?|em) ${TELA.replace('(?:minhas? telas?|', '(?:minhas? telas?|tela|')}`),
  new RegExp(String.raw`\bo que (?:e que )?(?:tem|ta|esta|aparece|apareceu|mostra)\b.{0,20}\b(?:na|em|nessa|nesta) (?:minha )?${SEEN}(?: (?:do|da) ${PC}| aberta| aqui| agora| ai)*$`),
  // Qual (é) a tela que eu tô usando; em que app eu tô; que página é essa.
  new RegExp(String.raw`\b(?:qual|que|quais)\b(?: e)?(?: que)?(?: e)?(?: [ao]s?)? (?:nome d[eao] )?${SEEN}\b.{0,14}\b${AMON}\b(?: (?:${LOOKING}|com|em|dentro|aberto|aberta|na frente)\b.{0,24})?${NOWISH}`),
  new RegExp(String.raw`\b(?:qual|que)\b(?: e)?(?: [ao])? ${SEEN} (?:e )?(?:que )?(?:ta|esta) (?:aberto|aberta|na frente|na tela|em foco|ativo|ativa|selecionad[ao]|aparecendo|aqui)\b`),
  new RegExp(String.raw`\b(?:qual|que)\b(?: [ao])? ${SEEN} (?:e|eh|seria) (?:ess[ea]|est[ea]|isso|isto|aqui|ai)\b(?! (?:que (?!${AMON}|ta\b|esta\b|abriu|apareceu)|d[eao]s? ))`),
  new RegExp(String.raw`\b(?:qual|que) (?:e|eh) (?:ess[ea]|est[ea]) ${SEEN}\b(?! (?:que|d[eao]s?) (?!${AMON}|ta\b|esta\b|abriu|apareceu))`),
  new RegExp(String.raw`\b(?:que|qual|quem|o que) (?:erro|aviso|botao|janela|popup|pop-up|icone|mensagem de erro) (?:e|eh) (?:ess[ea]|est[ea]|isso)\b(?! que (?!ta\b|esta\b|abriu|apareceu))`),
  new RegExp(String.raw`\bqual a tela que (?:voce|vc) (?:ve|ta vendo|esta vendo)\b|\bque tela (?:voce|vc) (?:ve|ta|esta)\b`),
  // O que (é que) eu tô usando, vendo, lendo (com a frase parando aí: "usando de remédio" é outra coisa).
  new RegExp(String.raw`\bo ?q(?:ue)? (?:e )?(?:que )?(?:e )?${AMON} ${LOOKING}${NOWISH}`),
  new RegExp(String.raw`\bo ?q(?:ue)? (?:e )?(?:que )?${AMON} fazendo(?: agora)? (?:na (?:minha )?tela|n[oe]s?t?e? ?(?:computador|mac|pc))\b`),
  new RegExp(String.raw`\bonde (?:e )?(?:que )?${AMON}(?: agora)? n(?:a tela|o (?:computador|mac|pc|app|aplicativo|site|navegador))\b`),
  // Consegue ver a minha tela; tá vendo a tela que eu tô usando; olha a minha tela.
  new RegExp(String.raw`\b(?:consegu\w+|da pra|pode|poderia|voce|vc|ta|esta|sabe|deu pra|quero que)\b.{0,22}\b(?:ver|ve|veja|vendo|enxerga\w*|olha\w*|ler|le|lendo|leia|analisa\w*|dar uma olhad\w+)\b.{0,16}${TELA}`),
  new RegExp(String.raw`^(?:\S+ ){0,4}?(?:olha|olhe|ve|veja|ver|espia|le|leia|analisa|analise|descreve|descreva|explica|explique|resume|resuma|traduz|traduza|(?:da|de) uma olhad\w+)(?: so| ai| aqui| pra mim| agora| o que (?:tem|ta|esta)| em| n?isso)*(?: n?a| pra| para a| da)? ?(?:minha tela|ess[ae] (?:tela|pagina|janela|aba|site|erro)|est[ae] (?:tela|pagina|janela|aba|site|erro)|ness[ae] (?:tela|pagina|janela|aba|site)|nest[ae] (?:tela|pagina|janela|aba|site))\b(?! (?:d[eoa]s? (?!${PC})|que (?!${AMON}|ta\b|esta\b|abriu|apareceu)))`),
  new RegExp(String.raw`\b(?:o que|oq) (?:ta|esta) escrito (?:aqui|ai na tela|na (?:minha )?tela|ness[ae]|nest[ae])\b`),
  new RegExp(String.raw`\b(?:o que|oq) (?:e|significa|quer dizer|faz)(?: ess[ae]| est[ae]| isso| isto)?(?: \S+){0,2} (?:que (?:ta|esta|apareceu|abriu) )?(?:aqui )?na (?:minha )?tela\b(?! d[eoa]s? (?!${PC}))`),
  new RegExp(String.raw`\b(?:sobre|do) (?:o )?que (?:e que )?(?:e|fala|trata) (?:ess[ae]|est[ae]) (?:pagina|site|tela|janela|aba)\b(?! que (?!${AMON}))`),
  new RegExp(String.raw`\b${AMON} (?:em|n[ao]) (?:qual|que) ${SEEN}\b`),
  new RegExp(String.raw`\btem (?:algum|alguma|algo|um|uma)\b.{0,24}\bna minha tela\b`),
  // English.
  new RegExp(String.raw`\b(?:is|are) there (?:an?|any|some|something)\b.{0,24}\bon ${SCREEN_EN}`),
  new RegExp(String.raw`\bwhat(?:'s| is| are| do| can| else| does|'re)?\b.{0,28}\b(?:on|in) ${SCREEN_EN}`),
  new RegExp(String.raw`\bwhat(?:'s| is)? (?:am i|i'm|i am) (?:currently )?(?:looking at|viewing|seeing|using|reading|on)${NOWISH_EN}`),
  new RegExp(String.raw`\bwhat (?:am i|i'm|i am) (?:doing|working on) (?:on (?:my|the|this) (?:screen|computer|mac)|right now)\b`),
  new RegExp(String.raw`\b(?:which|what) ${THING_EN} (?:is (?:this|that|it|open|active|focused|in front|on top|showing)|am i|i'm|i am|do i have open)\b(?! (?:you|he|she|they|we|supposed|for\b|due))`),
  new RegExp(String.raw`\bwhere am i (?:on|in) (?:my|the|this) (?:screen|computer|mac|app|site|browser)\b`),
  new RegExp(String.raw`\b(?:can|could|do|are|did|will) you (?:\w+ )?(?:see|seeing|look(?:ing)? at|read|view|check)\b.{0,12}\b(?:${SCREEN_EN}|this (?:page|window|tab|website|site)\b|what (?:i'm|i am) (?:looking at|using|viewing|seeing|reading|doing)\b)`),
  new RegExp(String.raw`^(?:\S+ ){0,4}?(?:look|take a look|have a look|peek|check|check out|read|describe|summari[sz]e|explain|translate|analy[sz]e)(?: me)?(?: what's)?(?: at| on| out)? (?:${SCREEN_EN}|this (?:page|window|tab|website|site|web ?page|screen|error)\b)`),
  new RegExp(String.raw`\bwhat (?:does|do) (?:this|that) (?:error|button|window|popup|pop-up|page|screen|dialog|icon)(?: message)? (?:mean|say|do)\b`),
  new RegExp(String.raw`\bwhat(?:'s| is) (?:this|that) (?:error|button|window|popup|pop-up|page|dialog|icon|site|website|screen|app)\b(?! (?:you|he|she|they|we)\b)`),
]);
// The screen as a thing (bought, broken, cleaned), as a setting, or told not to be looked at.
const NOT_ASKED = any([
  /\b(?:compr(?:ei|ar|ou|o)|vend(?:i|er|eu)|quebr(?:ei|ou|ar|ada)|trinc(?:ou|ada)|rach(?:ou|ada)|troc(?:ar|ei|ou)|consert\w+|arrum(?:ar|ou) a tela|limp(?:ar|o|ei)|cust(?:a|ou)|preco|polegadas?|risc(?:ou|ada|o)|pelicula|protetor|resolucao|brilho|gravacao de tela|tempo de tela|compartilh\w+|papel de parede|tamanho)\b/,
  /\b(?:bought|buy(?:ing)?|sold|broke|broken|crack(?:ed)?|replace|repair|fix my screen|clean|cost|price|inch(?:es)?|scratch(?:ed)?|brightness|resolution|wallpaper|share my screen|sharing my screen)\b/,
  /\b(?:cinema|filme|celular|telefone|tablet|ipad|iphone|televisao|tv|movies?|theat(?:er|re)|phone)\b/,
  /\bnao (?:e pra |precisa |quero que |pode |deve |fica |fique |vai |va |me |mais )*(?:\w+ )?(?:olh(?:e|a|ar|ando)|veja|leia|ler|espi(?:e|a|ar)|ver|tir(?:e|ar))\b|\b(?:para|pare|parar|chega) de (?:olhar|ver|ler|espiar)\b|\bsem (?:olhar|ver|ler)\b/,
  /\b(?:don't|do not|never|stop|without|quit) (?:\w+ )?(?:look|looking|read|reading|see|seeing|check|checking|watch|watching)\b/,
  /\b(?:nao sei|sei la|esqueci) o que (?:e que )?eu (?:to|tou|estou)\b/,
]);
// "você não consegue ver a minha tela?" is a question, not an order.
const CANT = /\bnao (?:consegu\w+|da pra|ta|esta) (?:ver|vendo|enxerg\w+|olhar|ler)\b/;
/** Do these words (a request, or a piece of a transcript still coming) ask about what's on their screen? */
export function asksScreen(text) {
  return clauses(fold(text)).some((c) => ASKS.test(c) && !NOT_ASKED.test(c.replace(CANT, ' ')));
}

// ---------- does Balu's reply claim something about it? ----------
const SITES = 'google|youtube|gmail|instagram|facebook|linkedin|twitter|whatsapp(?: web)?|github|reddit|netflix|amazon|wikipedia|chatgpt|notion|figma|canva|trello';
const APPS = `${SITES}|(?:google |microsoft )?(?:chrome|edge|word|excel|powerpoint|outlook|teams)|safari|firefox|arc|brave|opera|finder|terminal|slack|telegram|discord|zoom|spotify|photoshop|illustrator|vs ?code|visual studio code|xcode|cursor|preview|pre-visualizacao|calculadora|notas|obsidian|todoist|tailscale|handy|ajustes(?: do sistema)?|system settings|openbot|claude`;
const PLACE = `(?:(?:janela|tela|pagina|aba|site|app|aplicativo|programa|navegador|area de trabalho|mesa)\\b|(?:${APPS})\\b)`;
const PLACE_EN = `(?:(?:\\w+ ){0,2}(?:window|page|tab|site|website|app|browser|desktop|homepage)\\b|(?:${APPS})\\b)`;
const VOCE = '(?:voce|vc)';
const CLAIMS = any([
  new RegExp(String.raw`\b${VOCE} (?:agora |ainda |ja )?(?:ta|esta|continua|segue|parece estar|abriu|voltou)(?: (?:agora|mesmo|aqui|ai|ainda|usando|vendo|olhando|lendo|mexendo|navegando|com|em|de volta|pra|para|dentro|no|na|num|numa|o|a|um|uma|do|da|seu|sua|aberto|aberta)){1,6} ${PLACE}`),
  new RegExp(String.raw`(?<!nao )\b(?:to|estou|consigo) (?:aqui |agora |sim )?(?:vendo|ver|enxergando|de olho|olhando|lendo)(?: (?:sim|aqui|agora|que|n?[ao]|em|toda|tudo))* (?:sua tela|${PLACE}|${VOCE} (?:ta|esta))`),
  new RegExp(String.raw`(?<!nao )\bvejo (?:aqui |agora |que |n?[ao]s? )*(?:sua tela|${PLACE}|${VOCE} (?:ta|esta))`),
  new RegExp(String.raw`(?<!sei )(?<!sei o que )(?:^|[ ,])(?:na|em) sua tela(?: agora| aqui)?,? (?:tem|ta|esta|aparece|ha|vejo|estou|to|mostra|voce|vc|eu vejo|e )\b`),
  new RegExp(String.raw`\b(?:tem|ta|esta|aparece|aberto|aberta)\b (?!alguma|algo)(?:\S+ ){0,5}?na sua tela\b(?!\?)`),
  new RegExp(String.raw`\b(?:sua|a) (?:tela|janela)(?: que (?:ta|esta) (?:aberta|na frente|em foco)| (?:agora|atual|da frente|aberta))*(?: agora)? (?:mostra|e (?:a |o )?(?:d[eoa] )?(?:${APPS}|pagina|janela)|ta (?:no|na|com)|esta (?:no|na|com))\b`),
  new RegExp(String.raw`\b(?:ess[ae]|est[ae]) (?:e|eh) [ao] (?:pagina|site|janela|tela|app|aplicativo)\b`),
  // English.
  new RegExp(String.raw`\byou(?:'re| are)(?: (?:now|currently|still|back|also))* (?:on|in|using|looking at|viewing|reading|browsing)(?: (?:the|a|an|your|my))? ${PLACE_EN}`),
  new RegExp(String.raw`(?<!can't )(?<!cannot )(?<!don't )\b(?:i|i can|i do) see (?:that )?(?:you(?:'re| are) (?:on|in|using|looking)|you have|your (?:screen|desktop|browser)|(?:the|a|an) ${PLACE_EN})`),
  new RegExp(String.raw`\bi(?:'m| am) (?:looking at|seeing|reading) (?:your (?:screen|desktop|browser)|the ${PLACE_EN})`),
  new RegExp(String.raw`\bon your screen(?: right now| now)?,? (?:there(?:'s| is| are)|i|you|is|it|we)\b|\bthere(?:'s| is| are) (?:\S+ ){1,6}on your screen\b|\byour screen (?:shows|is showing|has|displays|is on)\b`),
  new RegExp(String.raw`\byou(?:'ve got| have) (?:the |a |an |your )?${PLACE_EN} (?:\S+ ){0,2}?open\b`),
]);
// Offers, doubts, conditions and orders aren't claims: "posso olhar a sua tela?", "se você estiver no Chrome", "when you're in Chrome".
const NO_CLAIM = any([
  /\b(?:nao (?:consigo|sei|vejo|to vendo|estou vendo|da pra)|se (?:voce|vc)|quando (?:voce|vc)|caso|posso (?:olhar|ver)|quer que|preciso (?:olhar|ver)|deixa eu|vou (?:olhar|ver)|atualizad[ao])\b/,
  /\b(?:can't see|cannot see|don't (?:know|see)|not sure|if you|when you|whenever|once you|while you|let me|i can (?:look|check|take)|want me to|should i|need to (?:look|see))\b/,
]);
/** Does this piece of Balu's own reply say something about what's on their screen? */
export function claimsScreen(text) {
  return clauses(fold(text)).some((c) => CLAIMS.test(c) && !NO_CLAIM.test(c));
}

// ---------- did they name the app a look wants? ----------
const plain = (s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const tight = (s) => plain(s).replace(/ /g, '');
const GENERIC_BROWSER = /^(?:(?:web|my|the|internet|meu|o) ?)*(?:browser|navegador)$/;
/** The same app, as a look names it: "Chrome" and "Google Chrome", or "browser" and any browser. */
export function sameApp(a, b) {
  const x = tight(a), y = tight(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const gx = GENERIC_BROWSER.test(plain(a)), gy = GENERIC_BROWSER.test(plain(b));
  if (gx || gy) return (gx || isBrowserApp(a)) && (gy || isBrowserApp(b));
  // One name inside the other, by whole words, but not two browsers or "Code" in "Codex".
  const [s, l] = x.length < y.length ? [plain(a), plain(b)] : [plain(b), plain(a)];
  return ` ${l} `.includes(` ${s} `);
}
// What each kind of app is called when it isn't called by its name: [which apps, the words for them].
const KINDS = [
  [/\b(?:browser|navegador|safari|chrome|chromium|edge|firefox|arc|brave|opera|vivaldi|orion|zen)\b/, /\b(?:browser|navegador|sites?|websites?|web|internet|online|pagina|paginas|pages?|abas?|tabs?|links?|url|youtube|gmail|google|e-?mails?|artigo|article|noticias?|news|https?|www|\S+\.(?:com|br|org|net|io|dev|ai|app|gov))\b/],
  [/\b(?:mail|outlook|spark|airmail|mimestream|thunderbird|superhuman|gmail)\b/, /\b(?:e-?mails?|mails?|correio|caixa de entrada|inbox|newsletters?)\b/],
  [/\b(?:whatsapp|telegram|signal|messages|mensagens|messenger|slack|discord|teams|imessage)\b/, /\b(?:mensage(?:m|ns)|messages?|conversas?|chats?|dms?|grupos?|zap|zapzap|whats|wpp|texts?|respond(?:e|a|er) (?:o|a|pro|pra|para)|reply to)\b/],
  [/\b(?:calendar|calendario|fantastical|outlook|cron)\b/, /\b(?:agenda|calendario|calendar|reuniao|reunioes|meetings?|compromissos?|eventos?|events?|schedule)\b/],
  [/\b(?:notes|notas|obsidian|notion|bear|evernote|onenote|craft)\b/, /\b(?:notas?|anotac\w+|notes?|cofre|vault)\b/],
  [/\b(?:reminders|lembretes|todoist|things|ticktick|trello|asana|linear|omnifocus|microsoft to do)\b/, /\b(?:tarefas?|tasks?|lembretes?|reminders?|to-?dos?|pendencias?)\b/],
  [/\b(?:spotify|music|musica|deezer|tidal|podcasts)\b/, /\b(?:musicas?|music|songs?|playlists?|album|podcasts?|tocando|playing)\b/],
  [/\b(?:photos|fotos|preview|pre visualizacao)\b/, /\b(?:fotos?|photos?|imagem|imagens|images?|pictures?|pdfs?)\b/],
  [/\b(?:finder|explorer|files|arquivos)\b/, /\b(?:finder|arquivos?|files?|pastas?|folders?|downloads?)\b/],
  [/\b(?:terminal|iterm2?|warp|ghostty|kitty|alacritty|wezterm)\b/, /\b(?:terminal|console|shell|linha de comando|command line)\b/],
  [/\b(?:code|cursor|xcode|windsurf|zed|sublime text|visual studio|intellij|pycharm|webstorm)\b/, /\b(?:codigo|code|editor|ide|projeto|project)\b/],
  [/\b(?:word|pages|google docs|textedit|editor de texto)\b/, /\b(?:documentos?|documents?|docs?|textos?)\b/],
  [/\b(?:excel|numbers|google sheets)\b/, /\b(?:planilhas?|spreadsheets?|sheets?|tabela)\b/],
  [/\b(?:powerpoint|keynote|google slides)\b/, /\b(?:slides?|apresentac\w+|presentations?|deck)\b/],
  [/\b(?:figma|sketch|photoshop|illustrator|canva|affinity \w+)\b/, /\b(?:design|layout|arte|prototipo|prototype|mockup)\b/],
  [/\b(?:zoom(?: us)?|teams|facetime|google meet|webex)\b/, /\b(?:reuniao|chamada|ligacao|video ?chamada|meeting|call)\b/],
  [/\b(?:system settings|system preferences|settings|ajustes(?: do sistema)?|preferencias do sistema)\b/, /\b(?:ajustes|configurac\w+|preferencias|settings|preferences)\b/],
  [/\b(?:calculator|calculadora)\b/, /\b(?:calculadora|calculator|conta|calculo)\b/],
];
// Words of a title too common to tell a window by.
const COMMON = new Set('sobre para como quando onde minha minhas nossa todos todas ainda agora depois antes entre pagina inicio inicial janela documento arquivo titulo semana mensagem projeto page pages about there where which window untitled document google search pesquisa nova about with from your this that home'.split(' '));
// "não estou no navegador", "eu não tô com a tela do Chrome", "it's not the browser": named only to say it isn't there.
// Not "não estou achando o botão no Chrome": a verb of doing in between means they are in it.
const DENIED = /(?:\b(?:nao|nem|nunca)(?: (?:eu|e|era|to|tou|estou|ta|esta|tava|estava|usei|uso|falei|quero|quis|abri|disse|mais|mesmo|to usando|estou usando|usando|vendo|falando|olhando|com|em|no|na|o|a|do|da|de|esse|essa|tela|janela|app|aplicativo|meu|minha|google))+|\b(?:not|isn't|isnt|wasn't|(?:don't|didn't|do not) (?:have|mean|want|use|open))(?: (?:in|on|using|at|the|a|my|any|about|talking|looking|with|google|mean|open))*) $/;
/** Do their words name one of these apps, by its name, its kind ("o navegador", "meu e-mail") or a window's title? */
export function cites(words, names = [], titles = []) {
  const said = ` ${fold(words).replace(/[^\p{L}\p{N}.'@/-]+/gu, ' ').replace(/[.](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()} `;
  if (!said.trim()) return false;
  const has = (re) => { for (const m of said.matchAll(new RegExp(re.source, 'gu'))) if (!DENIED.test(said.slice(0, m.index))) return true; return false; };
  const word = (s) => new RegExp(`(?<![\\p{L}\\p{N}])${s}(?![\\p{L}\\p{N}])`);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const name of names) {
    const n = plain(name);
    if (!n) continue;
    // "Whats App", "Whatsapp"; "Chrome" for "Google Chrome", but not a maker's name alone.
    if (has(word(esc(n).replace(/ /g, "[ -]?"))) || (n.length > 3 && has(word([...tight(name)].map(esc).join('[ -]?'))))) return true;
    if (n.split(' ').some((w) => w.length > 3 && !/^(?:google|microsoft|apple|adobe|desktop|studio|system|sistema|visual|text|player)$/.test(w) && !COMMON.has(w) && has(word(esc(w))))) return true;
    if (KINDS.some(([apps, called]) => apps.test(n) && has(called))) return true;
  }
  return titles.some((t) => new Set(plain(t).split(' ')).size && plain(t).split(' ').some((w) => w.length > 4 && !/^\d+$/.test(w) && !COMMON.has(w) && has(word(esc(w)))));
}

// ---------- the look Balu takes by itself ----------
/**
 * What stops Balu from looking by itself, or '' for nothing. Whatever stops a look they asked for stops this one too,
 * and it never asks for a permission or shows a notice: the request just goes on as it would without it.
 */
export function autoLookBlock({ canLook = false, lite = false, paused = false, micGone = false, busyElsewhere = false, teaching = false, google = false, googleNoticeSeen = false, theirs = true, hasImage = false } = {}) {
  if (!theirs) return 'not_theirs'; // a system line, a routine, a card's button
  if (hasImage) return 'has_image'; // the area they marked is what they mean
  if (!canLook) return 'no_helper';
  if (lite) return 'lite'; // Lite has no screen tools
  if (paused) return 'paused';
  if (micGone) return 'mic_gone';
  if (busyElsewhere) return 'setup'; // the welcome, its chat or the guided tour
  if (teaching) return 'teaching'; // Me ensina looks in its own way
  if (google && !googleNoticeSeen) return 'google_notice'; // the screen goes to Google only once they were told
  return '';
}
/**
 * autoLook(words, how) → { text, image } to send with the request, or null for no look (then nothing changes).
 * state(how): what autoLookBlock reads, plus vision (can the model see pictures?). glance: tools.mjs. One door for
 * Classic, typed requests and the Live call: how.live says it's the call, how.asked skips the detector (already run).
 */
export function createAutoLook({ state, glance, ms = 3500 }) {
  return async function autoLook(words, how = {}) {
    if (!how.asked && !asksScreen(words)) return null;
    const s = state(how);
    if (autoLookBlock(s)) return null;
    let timer;
    const late = new Promise((r) => { timer = setTimeout(r, how.ms ?? ms, null); });
    const got = await Promise.race([Promise.resolve(glance({ text: s.vision === false })).catch(() => null), late]).finally(() => clearTimeout(timer));
    // Paused, or a stop, while it looked: what it saw is dropped.
    return got && !autoLookBlock(state(how)) && !how.signal?.aborted ? got : null;
  };
}
