// Hearing a question about where something is in the app: every way of asking below is noticed, with the right place, and
// ordinary talk never is, not even half said. Then the subject stays open two minutes: "I'm on the page, now what?".
import assert from 'node:assert/strict';
import { createAppAsk } from '../appask.mjs';

const list = (s) => s.split(/[|\n]/).map((x) => x.trim()).filter(Boolean), one = (text) => createAppAsk().check(text);
const APP = list(`
  onde fica a opção palavra de ativação? | onde que fica a palavra de ativação | cadê o Ei Balu | como ligo a palavra de ativação | em que página fica o modo leve
  onde mudo o microfone | onde eu troco o microfone do Balu | como desligo o som do Balu | não acho a opção de pausar a escuta | onde fica o modo jogo | como ativo o modo jogo
  onde conecto o Linear | como conecto o Notion | onde fica o resumo da manhã | em qual aba ficam as tarefas agendadas | onde mudo o idioma do app | cadê os atalhos do Balu
  onde escolho a voz do ElevenLabs | como abro a janela grande | onde fica a pasta do segundo cérebro | onde coloco no modo ao vivo | onde salvo o diagnóstico
  onde fica o escutar sozinho | qual página tem as habilidades no Balu | where is the wake word | where do I turn on hey Balu | which page has the microphone
  where do I switch to Live | how do I turn on auto-listen | where do I change the app language | where is lite mode | how do I connect Linear | which tab has the wake word
  where do I create a flow in Balu | I can't find the wake word | where is game mode | how do I change the voice provider | where are the backup AI settings
  how do I open the big window | where is the morning briefing`);
const TALK = list(`
  bom dia, tudo bem com você? | onde fica o Rio de Janeiro | onde fica a farmácia mais perto | cadê o arquivo do contrato | cadê meu arquivo | onde eu coloquei a chave do carro
  cadê a chave | como eu ligo para a minha mãe | como ligo a televisão | como faço bolo de cenoura | onde está o meu fone | onde a gente se conheceu
  em que página do livro eu parei | qual parte da conversa você não entendeu | como mudo a senha do Gmail | onde fica o botão de exportar no Photoshop
  onde mudo o idioma do Windows | como troco o microfone no Zoom | onde fica a página de configurações do WhatsApp | como abro o Excel | onde salvo esse documento
  me ensina a fazer uma planilha | abre a lista de compras | qual é a previsão do tempo | que horas são | lembra de ligar para o João amanhã | eu pausei a escuta ontem e esqueci
  gostei da voz nova | a palavra de ativação funcionou bem | o microfone estava ruim na reunião | muda a voz para uma mais grave | desliga o som da música
  como eu mudo de emprego | onde eu mudo de vida | como ligo os pontos | onde eu troco dinheiro | onde você aprendeu isso | como você está | qual o modelo do carro dele
  onde comprar um microfone bom | como escolho um bom nome para o cachorro | onde fica a memória do computador | como se escreve conexão | onde foi parar a minha conta de luz
  como crio uma conta no Instagram | onde fica a agenda da semana | cadê a lista | onde está a conversa com o cliente | what time is it | where is the nearest pharmacy
  where did I put my keys | where is my file | how do I change a tire | how do I open a jar | where is the meeting tomorrow | which page of the report has the chart
  how do I turn on the TV | where do I change my Windows password | how do I connect to the wifi | I can't find my phone | the wake word worked great yesterday
  I like the new voice | where are my reports from last month | how do you set the table | where is the light mode in Photoshop | what part of the conversation did you like
  remind me to call Ana | how do I create a formula in Excel | where can I buy a good microphone | how do I pick a name for my dog | where is the volume of the box
  how do I choose a model for my startup | where do I send the file | onde mando o arquivo | como pauso o vídeo | como salvo a imagem | onde fica o som mais alto da música
  cadê a página que eu abri | onde fica essa aba do navegador | onde encontro ajuda para o imposto | como mudo o tamanho da letra | onde fica a pasta de downloads
  onde a gente vai almoçar hoje | onde ficou o relatório de vendas | como faço para ligar o ar condicionado | onde eu ligo a luz | como abro uma empresa
  como crio um fluxo de caixa | onde vejo as notícias de hoje | como uso a voz para cantar melhor | onde posso falar com o gerente | em que parte do filme ele morre
  como ligo o microfone da câmera | onde coloco a conversa no relatório | onde eu escolho o idioma do filme | como mudo o nome do arquivo | como troco o idioma do teclado
  onde fica o histórico de vendas | onde está o histórico do cliente | onde ficam as rotinas da empresa | qual a rotina de hoje | como conecto o fone bluetooth
  como conecto a impressora | onde acho um tutorial de violão | como abro o painel do carro | onde fica o painel de controle | como mudo a aparência do site
  onde coloco o microfone na mesa | where is the history museum | how do I set a reminder | where is the model of the car | how do I open a flow of water
  how do I create a skill tree | where do I put the microphone | how do I change the voice on my phone | where are the connections at the airport
  how do I use the keyboard shortcuts in Word | where is my memory card | how do I turn on the lights | qual é a página do livro | que parte da memória do computador está cheia
  onde fica a saída | onde está a memória ram | como escolho o tamanho da camisa | onde fica o tamanho da fonte | cadê o tutorial que você me mandou | como pauso a assinatura
  onde fica a conta do cliente | como ativo o cartão`);
assert.ok(APP.length >= 30 && TALK.length >= 60);
for (const q of APP) { const r = one(q); assert.ok(r?.results.found && !r.followUp && r.ask === q, `not noticed: ${q}`); }
// Heard bit by bit: half of "onde mudo o idioma do Windows" is a whole question about the app. It says it isn't sure, so
// nobody acts on it before the sentence ends, and the rest ("do Windows") takes it back.
for (const q of TALK) {
  assert.equal(one(q), null, `ordinary talk: ${q}`);
  const heard = createAppAsk(), ws = q.split(' '); for (let n = 1; n <= ws.length; n++) assert.ok(!heard.check(ws.slice(0, n).join(' '))?.sure, `half said: ${q}`);
  assert.equal(heard.open, false, `nothing stays open: ${q}`);
}
const place = (r) => r?.results.places[0]?.key.split('|').at(-1) ?? null;
for (const [q, k] of [['onde fica a opção palavra de ativação?', 'wakeword'], ['ONDE FICA A OPCAO PALAVRA DE ATIVACAO', 'wakeword'], ['which page has the microphone', 'mic'], ['como conecto o Notion', 'askconnect']]) assert.equal(place(one(q)), k, q);
for (const q of ['onde fica a opção palavra de ativação', 'onde fica o modo jogo no Balu', 'which page has the microphone']) assert.equal(one(q).sure, true, q);
// About the app, and not in it: noticed only through what it does have; nothing is made up.
for (const q of ['onde fica o modo escuro do Balu', 'where is dark mode in the settings']) assert.equal(one(q), null, q);

// ---------- the subject stays open ----------
let t = 0; const a = createAppAsk({ now: () => t }), Q = 'onde fica a opção palavra de ativação?';
const follows = (text, page) => { const r = a.check(text); assert.ok(r?.followUp, `still about it: ${text}`); assert.equal(r.ask, Q); assert.equal(place(r), 'wakeword', text); if (page) assert.equal(r.page, page, text); };
const ask = () => { a.close(); assert.equal(a.check(Q).followUp, false); assert.equal(a.open, true); };
assert.equal(a.check('estou na página de Escuta, vou aonde?'), null, 'no question before: nothing to go on');
ask(); follows('estou na página de Escuta, vou aonde?', 'panel|listening||');
for (const s of ['e agora?', 'não achei', 'cadê?', 'tô na aba Mãos livres e não achei', 'já entrei', 'now what?', "I can't see it", "I'm on the Listening page, now what?"]) follows(s);
assert.equal(a.check('tá bom'), null); assert.equal(a.open, true, 'a short word closes nothing');
const other = a.check('e onde mudo o microfone?'); assert.equal(place(other), 'mic'); assert.equal(other.followUp, false, 'another thing of the app is a new question');
ask(); t += 119_000; follows('e agora?'); t += 119_000; follows('não achei'); t += 121_000; assert.equal(a.check('e agora?'), null, 'two quiet minutes: over'); assert.equal(a.open, false);
for (const s of ['abre o Chrome', 'e agora no Excel, onde eu clico?', 'ontem comprei um carro novo muito bonito', 'what do you think about the football game yesterday']) { ask(); assert.equal(a.check(s), null, s); assert.equal(a.open, false, `the talk went elsewhere: ${s}`); assert.equal(a.check('não achei'), null); }
ask(); a.close(); assert.equal(a.check('e agora?'), null, 'closed');
assert.equal(createAppAsk({ lang: () => 'en' }).check('where is the wake word').results.places[0].path, 'Listening > Hands-free > Wake word');

// ---------- what is on their screen: read for a question about a place only, once while it is said, again at a follow-up ----------
let reads = 0, key = false; t = 0;
const own = createAppAsk({ lang: 'pt-BR', os: 'mac', now: () => t, conds: () => (reads++, { composioKey: key, moreApps: key, on: key ? ['trello', 'more-sum'] : [] }) });
for (const s of TALK) own.check(s);
assert.equal(reads, 0, 'ordinary talk asks nothing of the app');
own.close(); for (const s of ['onde conecto o Trello', 'onde conecto o Trello no', 'onde conecto o Trello no Balu?']) { t += 200; assert.equal(own.check(s).results.places[0].missing.name, 'Trello'); }
assert.equal(reads, 1); key = true; t += 20_000;
const again = own.check('e agora?'); assert.equal(again.followUp, true); assert.equal(reads, 2); assert.match(again.results.places[0].path, /> Mais apps > Trello$/, 'turned on in between');

// ---------- fast enough for every bit heard ----------
const all = [...APP, ...TALK], d = createAppAsk(), from = performance.now(); for (let i = 0; i < 3000; i++) d.check(all[i % all.length]);
const ms = (performance.now() - from) / 3000; assert.ok(ms < 2, `${ms.toFixed(2)} ms each`);
console.log(`appask tests: passed (${APP.length} questions, ${TALK.length} of ordinary talk, 0 false, ${ms.toFixed(2)} ms each)`);
