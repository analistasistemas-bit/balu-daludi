// screenask.mjs: questions about the screen in pt-BR and English, Balu's own claims about it, the app a look was
// asked for by name, and what stops the look Balu takes by itself. Run: node test/screenask.test.mjs
import assert from 'node:assert/strict';
import { asksScreen, autoLookBlock, cites, claimsScreen, createAutoLook, sameApp } from '../screenask.mjs';

const list = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
let count = 0;
const each = (f, want, lines) => { const wrong = lines.filter((l) => f(l) !== want); count += lines.length; assert.deepEqual(wrong, [], `${f.name}: should be ${want}`); };

// ---------- asksScreen ----------
const ASKED = list(`
  Consegue ver a tela que eu tô usando?
  Tá, qual é a tela que eu tô usando?
  E agora, você consegue ver o que é que eu tô usando?
  Mudei de tela. Que tela eu tô agora?
  Veja que tela você está olhando agora.
  E agora, qual a tela que você vê?
  o que tem na minha tela
  O que tem na minha tela agora?
  o que é que eu tô usando
  que página é essa
  Que página é essa aqui?
  Que site é esse?
  Qual é esse aplicativo?
  que janela é essa que abriu
  O que está aparecendo na minha tela?
  o que você tá vendo na minha tela
  Balu, o que eu estou vendo agora?
  O que é que eu tô olhando?
  em que aplicativo eu estou?
  Que app eu tô usando?
  Qual o nome do site que eu tô vendo
  qual janela está na frente?
  Que aba tá aberta?
  você consegue ver a minha tela?
  Você não consegue ver a minha tela?
  Tá vendo a minha tela?
  dá uma olhada na minha tela
  Olha essa tela aqui
  olha a minha tela e me diz o que fazer
  me explica essa página
  Resume essa página pra mim
  resume o que tem na tela
  Traduz essa página
  o que está escrito aqui?
  o que tá escrito na tela?
  Que erro é esse?
  O que significa isso na minha tela?
  Que botão é esse?
  Sobre o que é essa página?
  onde eu tô na tela?
  me fala o que tem na tela do meu computador
  what am I looking at
  What am I looking at right now?
  what's on my screen?
  What is on the screen right now
  Can you see my screen?
  can you see what I'm looking at?
  Hey, can you look at this page?
  what app am I using
  Which window am I in?
  What page is this?
  what website is this
  which tab is open?
  Take a look at my screen
  look at this window
  summarize this page
  Describe what's on my screen please
  What does this error mean?
  what's this button?
  Do you see what I'm doing?
  Me diz o que você tá vendo na tela
  Consegue enxergar minha tela?
  Balu, que programa é esse aqui?
  O que eu tenho aberto na tela?
  você sabe em que site eu tô?
  Dá pra você ver a minha tela agora?
  Qual janela eu tô usando agora?
  me ajuda com o que tá na minha tela
  O que diz essa mensagem na minha tela?
  que aplicativo está aberto
  Tô em qual aplicativo?
  olha aqui na minha tela
  analisa essa tela
  Tem algum erro na minha tela?
  o que você vê aí na minha tela?
  Tell me what you see on my screen
  what's this page about?
  Can you read my screen?
  What program am I using right now
  Is there an error on my screen?
  help me with what's on my screen
  what site am I on
  what's in front of me on the screen
`);
const TALK = list(`
  tela do cinema
  a tela do cinema era enorme
  o que tem na tela do cinema hoje
  comprei uma tela nova
  Comprei uma tela nova pro escritório
  que horas são
  Que horas são agora?
  Quebrei a tela do celular
  a tela do meu celular está rachada
  quanto custa uma tela de 27 polegadas
  minha tela quebrou ontem
  Preciso trocar a minha tela
  como eu limpo a minha tela
  Qual a resolução da minha tela?
  diminui o brilho da minha tela
  Não olha a minha tela
  não quero que você veja a minha tela
  para de olhar a minha tela
  Me responde sem olhar a minha tela
  quanto tempo de tela uma criança pode ter
  o que é que eu tô usando de remédio
  o que eu estou lendo de Machado de Assis é bom
  Não sei o que eu tô fazendo da vida
  o que eu tô fazendo de errado na dieta
  Que dia é hoje?
  que música é essa
  Que filme é esse que você falou?
  que site é esse que o Pedro me indicou ontem
  que história é essa
  abre o site do Itaú
  Abre o Chrome
  fecha essa janela
  Fecha a aba
  cria uma página de vendas
  escreve uma página sobre cachorros
  manda mensagem no WhatsApp pra Ana
  resume meu e-mail
  Resume o livro Dom Casmurro
  abre o Figma e cria uma tela de login
  desenha uma tela de cadastro
  a tela de login do meu app precisa de um botão
  qual aplicativo é melhor para editar vídeo?
  Qual é o melhor site de passagens?
  que programa você recomenda
  que app eu devo usar pra treinar
  pinta uma tela a óleo
  Quem pintou essa tela famosa do Louvre?
  a janela do meu quarto está emperrada
  Como tá o tempo?
  o que você acha?
  o que é isso?
  você está me ouvindo?
  Consegue me ouvir?
  Tá vendo como é difícil?
  você viu o jogo ontem?
  o que tem na geladeira
  o que tem na minha agenda hoje
  o que tem na lista de compras
  me lembra de ligar pra minha mãe
  onde eu estava mesmo?
  Onde é que eu deixei a chave
  qual a capital da França
  Conta uma piada
  põe uma música
  Aumenta o volume
  toca o álbum que eu tava ouvindo
  Como é que eu faço para pausar a disputa?
  Eu não tô com a tela do Chrome.
  a tela que eu comprei chegou
  estou lendo um livro ótimo
  tô usando o Mac novo
  Estou vendo um filme
  bloqueia a tela
  what time is it
  I bought a new screen
  my screen is cracked
  how do I clean my screen
  what's the resolution of my screen
  don't look at my screen
  Stop looking at my screen
  Lower my screen brightness
  how much screen time is healthy
  what's on the big screen at the cinema
  what's on TV tonight
  What am I doing wrong with this recipe?
  what am I supposed to do
  what app should I use for notes
  Which website is best for flights?
  what page are we on in the book club
  Open the website
  close this window
  send a message to Ana on WhatsApp
  summarize my email
  Summarize the news
  can you hear me
  can you see the problem with my plan?
  do you see what I mean?
  what's the weather
  what are you looking at me like that for
  look at the bright side
  take a look at my resume tips
  read me a story
  explain this theory
  explain black holes
  Who am I?
  where am I going with this
  write a page about dogs
  design a login screen
  the window in my bedroom is stuck
  set a timer for ten minutes
  what does this word mean: ephemeral
  what's this song
  Eu tô vendo que você não entendeu
  Você já viu a tela de abertura do filme?
  Abre uma janela nova no Chrome
  Tira a tela cheia
  Coloca em tela cheia
  Qual site vende passagem barata?
  Que app é bom pra dormir
  o que tem de novo no site da Globo
  Me explica essa história direito
  Olha essa ideia que eu tive
  Olha só
  Escreve um texto sobre telas de proteção
  o que você tá fazendo?
  Quem é o presidente do Brasil
  que aplicativo você usa pra falar comigo?
  cria um site pra minha padaria
  qual o programa de hoje do teatro
  Ela está vendo uma série
  o que ele tá usando?
  Me conta o que você sabe sobre a janela de transferências
  que janela de horário você tem amanhã
  Me manda o link dessa página depois que você achar
  Can you see if it's going to rain?
  What does this mean for my taxes?
  read my email
  what window seat should I choose
  do you see any problems in this idea
  which app did you recommend yesterday
  I am looking at buying a car
  check my calendar
  What is this about?
  look at the numbers from yesterday
  Você consegue ver se vai chover?
  O que é que eu estou esquecendo?
  vê minha agenda
  Lê essa notícia do G1 pra mim
  qual é a página do livro em que eu parei
  tem algum erro no meu texto?
  qual tela é melhor, OLED ou IPS
`);
assert(ASKED.length >= 40 && TALK.length >= 80);
each(asksScreen, true, ASKED);
each(asksScreen, false, TALK);
// Pieces of a transcript still coming: a question once it's there, never before.
assert.equal(asksScreen('Consegue ver'), false);
assert.equal(asksScreen('E agora, você consegue ver o que é que'), false);
assert.equal(asksScreen(''), false);
assert.equal(asksScreen(null), false);

// ---------- claimsScreen ----------
const CLAIMED = list(`
  Você está usando o Google Chrome, naquela página de vendas.
  Consigo sim, tô de olho na sua tela do Chrome.
  Agora você está na janela do OpenBot.
  Agora você está na janela do Tailscale.
  Estou vendo a janela do aplicativo Handy.
  Agora estou vendo a tela inteira, com o aplicativo Handy.
  você está no Chrome
  Você tá no YouTube.
  você está vendo o Gmail
  Você está com o Figma aberto.
  Você está com a página do Google aberta
  você está em uma página do Instagram
  Você continua no Safari.
  Estou vendo na sua tela um gráfico
  estou vendo que você está no Notion
  Tô vendo aqui a sua tela
  Vejo que você está no Slack.
  Vejo a página do LinkedIn.
  Na sua tela tem um documento aberto.
  na sua tela aparece um erro
  Tem um aviso aberto na sua tela.
  Está aparecendo um botão azul na sua tela.
  A sua tela mostra um calendário.
  A janela da frente é o Finder.
  A janela aberta é a do Terminal.
  Essa é a página inicial do GitHub.
  Você abriu o Spotify.
  Parece que você está olhando o site da Amazon.
  you're on YouTube
  You're in Google Chrome right now.
  You are using Safari.
  You're looking at the Gmail inbox page.
  Looks like you're looking at a pricing page
  I can see your screen.
  I see you're in Figma.
  I see the Tailscale window.
  I'm looking at your screen now.
  On your screen there's a spreadsheet.
  There's an error message on your screen.
  Your screen shows a chart.
  You have Chrome open on your screen
  It looks like you're reading a Wikipedia article page.
  Você está agora no site da Folha.
  Estou vendo que você está com o Chrome aberto.
  Isso, essa é a tela de configurações do Zoom.
  Pelo que vejo, você está no LinkedIn.
  Agora você tá usando o Photoshop.
  Dá pra ver que você está no Excel.
  Vejo aqui um documento do Word aberto na sua tela.
  Looks like you're on GitHub.
  I can see you're on the Stripe dashboard page.
  You're currently viewing the Settings page.
  Right now your screen shows the Finder.
  You've got Safari open.
`);
const SPOKEN = list(`
  Você está certo.
  você está no caminho certo
  Você está em dúvida?
  Você está bem?
  você está na reunião das três
  Você está com fome?
  Você está livre amanhã à tarde.
  você está com três tarefas para hoje
  São três e meia.
  Claro, já vou.
  Um segundo, vou olhar.
  Vou olhar a sua tela.
  Deixa eu ver a sua tela.
  Posso olhar a sua tela, se você quiser.
  Não consigo ver a sua tela agora.
  Não sei o que está na sua tela.
  Ainda não estou vendo a sua tela.
  Quer que eu olhe a sua tela?
  Se você estiver no Chrome, clica no menu.
  Quando você está no Gmail, aperta C.
  Preciso olhar a sua tela primeiro.
  Abre o Chrome e entra no site.
  O Chrome é um navegador do Google.
  O YouTube tem dois bilhões de usuários.
  Mandei a mensagem no WhatsApp.
  Pronto, abri o Figma.
  Anotei no Notion.
  A página tem que ter um título bom.
  Um site bom carrega rápido.
  Estou vendo as notícias de hoje.
  Estou olhando a sua agenda.
  Vejo três reuniões na sua agenda.
  Vejo duas opções.
  Tô aqui.
  Tô ouvindo.
  Estou lendo o arquivo.
  Consigo sim, pode falar.
  Essa é a melhor opção.
  Este é o plano.
  Você tem duas mensagens da Ana.
  Você tem uma reunião no Zoom às dez.
  Você está quase lá!
  você está falando comigo
  Você está no Brasil.
  você está em São Paulo
  Você está devendo uma resposta para o Pedro.
  Agora são duas horas.
  Isso mesmo.
  Hoje vai chover.
  Tá, me conta mais.
  Que legal!
  Lembrete criado.
  You're right.
  You're welcome.
  you're on the right track
  You're on fire today
  You are in luck
  you're in a hurry
  You're looking great.
  You're using too much salt.
  I can't see your screen.
  I don't know what's on your screen.
  Let me look at your screen.
  I can look at your screen if you want.
  Want me to look at your screen?
  If you're in Chrome, press Command L.
  When you're on YouTube, press K.
  I see what you mean.
  I see.
  I see two options.
  I'm looking at the weather.
  I'm reading the file now.
  You have three meetings today.
  You have two tasks open.
  You have a call on Zoom at ten.
  Chrome is a browser made by Google.
  I sent the message on WhatsApp.
  I opened Figma for you.
  It's half past three.
  Sure, one second.
  Your meeting is at ten.
  The page needs a better title.
  A good website loads fast.
  This is the best option.
  You should try Safari.
  Paris is the capital of France.
  Reminder set.
  That's great!
  Você está numa boa fase.
  Você está no meio de um projeto grande.
  Você está usando bem o seu tempo.
  Estou vendo aqui os seus compromissos.
  O site está fora do ar.
  A página três fala de vendas.
  Quer que eu abra o site?
  Vou abrir o YouTube.
  Essa é a hora certa.
  Você está com o app atualizado.
  Tem um evento novo na sua agenda.
  You're all set.
  You're in good shape.
  You are on the free plan.
  You're in the lead.
  You're on the list.
  I see your point.
  You have an email from Ana.
  You're using the latest version.
  You're on the Pro plan of the app.
  Tem certeza?
`);
assert(CLAIMED.length >= 40 && SPOKEN.length >= 80);
each(claimsScreen, true, CLAIMED);
each(claimsScreen, false, SPOKEN);

// Under 1 ms each, on a long transcript too.
const long = `${TALK.join('. ')} `.repeat(3);
for (const f of [asksScreen, claimsScreen]) {
  for (let i = 0; i < 200; i++) f(long);
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) f(i % 2 ? ASKED[i % ASKED.length] : TALK[i % TALK.length]);
  assert((performance.now() - t0) / 200 < 1, `${f.name}: a phrase takes under 1 ms`);
  const t1 = performance.now();
  for (let i = 0; i < 100; i++) f(long);
  assert((performance.now() - t1) / 100 < 1, `${f.name}: a long transcript takes under 1 ms (${((performance.now() - t1) / 100).toFixed(2)})`);
}

// ---------- the app, its kind or its title, said in this request ----------
for (const [words, names, titles] of [
  ['manda mensagem no WhatsApp pra Ana', ['WhatsApp']],
  ['manda um zap pra Ana', ['WhatsApp']],
  ['responde a Ana no whats app', ['WhatsApp']],
  ['abre o Figma e me diz o que tem lá', ['Figma']],
  ['resume meu e-mail', ['Mail']],
  ['resume meu e-mail', ['browser']],
  ['Resume meu email', ['Microsoft Outlook']],
  ['o que diz o navegador?', ['browser']],
  ['o que diz o navegador?', ['Google Chrome']],
  ['lê esse site pra mim', ['Safari']],
  ['que página é essa', ['browser']],
  ['olha no Chrome', ['Google Chrome']],
  ['olha no chrome', ['browser', 'Google Chrome']],
  ['read the page in my browser', ['Arc']],
  ['what do my tasks say', ['Todoist']],
  ['o que tem no Todoist hoje', ['Todoist']],
  ['o que tem na minha agenda', ['Calendar']],
  ['confere a planilha', ['Microsoft Excel']],
  ['o que fala o contrato da Avenida', ['Preview'], ['Contrato Avenida.pdf']],
  ['não estou achando o botão no navegador', ['browser']],
  ['Não consigo clicar em nada no Chrome', ['Google Chrome']],
  ['não estou no Safari, estou no Chrome', ['Google Chrome']],
]) assert.equal(cites(words, names, titles), true, `${words} → ${names}`);
for (const [words, names, titles] of [
  ['Como é que eu faço para pausar a disputa?', ['browser'], ['Antigravity Browser Control']],
  ['não estou no navegador', ['browser']],
  ['Eu não tô com a tela do Chrome.', ['Google Chrome']],
  ['eu não tô no Chrome', ['browser', 'Google Chrome']],
  ["I'm not in the browser", ['browser']],
  ["it's not Chrome", ['Google Chrome']],
  ['não estou no Safari, estou no Chrome', ['Safari']],
  ['o que tem na minha tela', ['Tailscale'], ['Tailscale']],
  ['que horas são', ['WhatsApp']],
  ['E agora, você consegue ver o que é que eu tô usando?', ['Google Chrome'], ['Página inicial — Loja']],
  ['', ['browser']],
]) assert.equal(cites(words, names, titles), false, `${words} ✗ ${names}`);

assert(sameApp('browser', 'Google Chrome') && sameApp('Chrome', 'Google Chrome') && sameApp('meu navegador', 'Safari') && sameApp('whatsapp', 'WhatsApp') && sameApp('Whats App', 'WhatsApp'));
assert(!sameApp('Safari', 'Google Chrome') && !sameApp('browser', 'Tailscale') && !sameApp('Code', 'Codex') && !sameApp('', 'Safari'));

// ---------- the look Balu takes by itself ----------
const ok = { canLook: true, theirs: true };
assert.equal(autoLookBlock(ok), '');
const STOPS = { theirs: false, hasImage: true, canLook: false, lite: true, paused: true, micGone: true, busyElsewhere: true, teaching: true, google: true };
for (const [k, v] of Object.entries(STOPS)) {
  assert(autoLookBlock({ ...ok, [k]: v }), `${k} stops it`);
  let looks = 0;
  const auto = createAutoLook({ state: () => ({ ...ok, [k]: v }), glance: async () => { looks++; return { text: 'x' }; } });
  assert.equal(await auto('o que tem na minha tela?'), null);
  assert.equal(looks, 0, `${k}: nothing is captured`);
}
assert.equal(autoLookBlock({ ...ok, google: true, googleNoticeSeen: true }), '', 'told about Google: it may look');
{
  const asked = [];
  let state = { ...ok }, glance = async (o) => { asked.push(o); return { text: 'seen', image: { type: 'image' } }; };
  const auto = createAutoLook({ state: () => state, glance: (o) => glance(o), ms: 60 });
  assert.equal(await auto('que horas são?'), null);
  assert.equal(asked.length, 0, 'ordinary talk: no look');
  assert.equal((await auto('o que tem na minha tela?')).text, 'seen');
  assert.deepEqual(asked.pop(), { text: false });
  state = { ...ok, vision: false };
  await auto('o que tem na minha tela?');
  assert.deepEqual(asked.pop(), { text: true }, 'a model without pictures gets the text');
  assert.equal((await auto('', { asked: true })).text, 'seen', 'the call already ran the detector');
  state = { ...ok };
  glance = async () => { throw new Error('no'); };
  assert.equal(await auto('o que tem na minha tela?'), null, 'a failure: the request goes on');
  glance = () => new Promise(() => {});
  assert.equal(await auto('o que tem na minha tela?'), null, 'too slow: the request goes on');
  glance = async () => { state = { ...ok, paused: true }; return { text: 'seen' }; };
  assert.equal(await auto('o que tem na minha tela?'), null, 'paused while it looked: dropped');
}
console.log(`screenask: ${count} phrases, names, titles and the look by itself passed`);
