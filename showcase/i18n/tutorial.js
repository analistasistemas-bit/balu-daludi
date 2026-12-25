// The guided tour and the "What Balu does" catalog: one content file, in English and Brazilian Portuguese.
// A classic script (no imports or exports): the panel and the dashboard load it with <script src="../i18n/tutorial.js">,
// the sidecar with import '../../i18n/tutorial.js'. Both read globalThis.BALU_TUTORIAL. Plain text only: nothing here
// calls a model or the internet. test/tutorial-coverage.test.mjs (in the sidecar) keeps it in step with the app.
//
// Permanent rule: every new or changed feature adds or updates its item here (both languages) and, when it fits, a step.
// When a version adds items, give them rev = the new REV and raise REV, so "New in the tutorial: N items" can show them.
//
// Conditions (an item's or step's `when`; all must hold, an empty list always shows):
//   snap      Ask about an area exists (platform canSnap: Mac, or Windows with the helper; panel state.snap)
//   circle    circling while you talk exists (platform canCircle: the Mac while it has Highlight keys, or Windows)
//   hotkeys   global keys work (platform hasHotkeys: not Linux Wayland; panel !state.wayland)
//   wake      a wake word is possible on this computer (platform hasWakeWord; panel state.voice.wake)
//   hands     Balu can act in other apps (platform hasHands: Mac, or the helper; panel state.focus != null)
//   notLite   Lite mode is off (config.lite false)
//   bridge    the OpenBot team bridge is on (config openbotBridge true)
//   gameMode  the app reports Game mode (panel state.gameMode != null)
//   notch     the app reports "Where I appear" (panel state.notch != null)
//   updater   in-app updates are on (panel state.update.on)
//   live      the voice mode is Live (voiceModeOf in voicemode.mjs: never off a Mac)
//   claude    Claude is connected (a providers[] entry with id 'anthropic' and .on true)
// and these, for options that come and go in the panel (its state decides, so a step matches what is drawn):
//   actions   Allow file edits and commands is on (state.actions)
//   problem   there was an error to copy (state.problem)
//   login     the system can open Balu at login (state.login)
//   learnSkills  Learn skills is offered (state.learnSkills != null)
//   sync      Sync memory is offered (state.sync); syncOn: it is set up (.dir); syncPaused: it stopped to ask (.paused)
//   updateIdle   in-app updates are on and none is waiting (state.update.on, not .available)
//   notchReal the screen has a real notch (state.notchReal)
//   mac       the computer is a Mac
// and the Speaking page's (state.tts is the voice provider, its key or its app decide what the page draws):
//   geminiKey there is a Gemini key: the voice's own or the Model page's (state.geminiKey)
//   speaks    replies are said aloud too (state.replies 'voice')
//   fish / gemini / studio   the voice provider in use (state.tts)
//   voiceKey  that provider can be used: its key is there (VoiceStudio needs none)
//   voiceShared  Gemini speaks with the Model page's key (state.geminiShared)
//   fishFree  Fish Audio is on its free model, with no credit left (state.fishFree)
//   studioOk  VoiceStudio is open and ready (state.studio.ok); studioBusy: still being looked for (.checking);
//             studioVoices: it has saved voices (.voices)
// and what the lists hold (the sidecar's; facts, the panel's own state too):
//   facts     something is remembered about them (state.facts)
//   chats     the conversation on show has messages
//   flows     there is a flow; flowResult: one of them shows what its last run gave, or why it gave nothing
// platforms: a subset of ['mac', 'windows', 'linux'] (panel state.os 'mac' | 'win' | 'linux').
// off: { flag, where } names the config switch (truthy = on). When it's off, show ui.off with `where` (null: ui.offPlain,
//   for a switch the tour doesn't suggest turning on), and no Try it.
//
// Key placeholders, replaced with the person's real keys from keys() in sidekick.mjs (never the defaults):
//   {key:talk} {key:write} {key:snap} {key:list} {key:pause} {key:highlight} {key:summon}
// A key that is unset (write or pause can be off) or a computer without global keys shows ui.noHotkeysKeys instead.
//
// Steps: one per option, known by a fixed name (id) that saved progress uses: never renamed, never a number. Their order
// is the list's. menu is one of `menus`, whose window ('panel' or 'dashboard') and page a step takes unless it has its own.
// target is a CSS selector of a real element there: '#id' or '[data-k="x"]'; '[data-k^="x:"]' for a group whose choices
// the app names itself (the first one drawn), after '#pane-page ' when another page has the same; `also` lists more
// elements lit with it. title is the option's name on the screen, letter by letter ({name}: my name, as the page writes
// it); open is the menu's opening line, on its first step here and on the first one that shows there.
// variants: [{ when, text }], the first whose conditions hold replaces the text, and the title when it has its own (an
// option whose name follows what is picked), and the example when it has its own (one that suits that state). A key it can't fill in (or no global keys) reads ui.keys and adds ui.noHotkeysKeys. A step whose option isn't on this computer needs the same `when` as it.
// Items have no variants: without global keys the runtime adds ui.noHotkeysKeys.
// tryIt is true only on the four safe items: a question, a reminder, an explanation with a drawing, and Teach me.
(function () {
  const T = (en, pt) => ({ en, pt });
  const ALL = ['mac', 'windows', 'linux'];
  const item = (o) => ({
    rev: 1, say: null, synonyms: { en: [], pt: [] }, platforms: ALL, when: [], off: null, step: null, tryIt: false,
    ...o,
    covers: { pages: [], dash: [], tray: [], tools: [], ...(o.covers || {}) },
  });

  const themes = [
    { id: 'talk', title: T('Talk and write to Balu', 'Falar e escrever com o Balu') },
    { id: 'screen', title: T('See the screen and ask about it', 'Ver a tela e perguntar sobre ela') },
    { id: 'learn', title: T('Learn and understand', 'Aprender e entender') },
    { id: 'reminders', title: T('Reminders, commitments and focus', 'Lembretes, compromissos e foco') },
    { id: 'memory', title: T('Memory', 'Memória') },
    { id: 'computer', title: T('Work on the computer', 'Trabalhar no computador') },
    { id: 'abilities', title: T('Skills and apps (in the panel)', 'Habilidades e apps (no painel)') },
    { id: 'bigwindow', title: T('The big window', 'Janela grande') },
    { id: 'safety', title: T('Control and safety', 'Controle e segurança') },
    { id: 'looks', title: T('Look and preferences', 'Visual e preferências') },
    { id: 'models', title: T('AI models', 'Modelos de IA') },
    { id: 'help', title: T('Help and updates', 'Ajuda e atualização') },
    { id: 'hidden', title: T('OpenBot team', 'Equipe OpenBot') },
  ];

  // The menus the tour goes through, in order. A new one: its line here and its steps below, together and in the order of
  // the screen; the counter, the index and "Skip this menu" follow.
  const menus = [
    { id: 'inicio', title: T('Home', 'Início'), window: 'panel', page: 'home' },
    { id: 'memoria', title: T('Memory', 'Memória'), window: 'panel', page: 'memory' },
    { id: 'recursos', title: T('Abilities', 'Recursos'), window: 'panel', page: 'abilities' },
    { id: 'modelo', title: T('Model', 'Modelo'), window: 'panel', page: 'model' },
    { id: 'fala', title: T('Speaking', 'Fala'), window: 'panel', page: 'speaking' },
    { id: 'geral', title: T('General', 'Geral'), window: 'panel', page: 'general' },
    { id: 'g-conversa', title: T('Conversation', 'Conversa'), window: 'dashboard', page: 'chat' },
    { id: 'g-fluxos', title: T('Flows', 'Fluxos'), window: 'dashboard', page: 'flows' },
  ];
  // Their names in a sentence ("Speaking and General"), for every text that says what the tour shows: a new menu shows up there.
  const names = (lang, and) => menus.map((m) => m.title[lang]).join(', ').replace(/, ([^,]*)$/, ` ${and} $1`);
  const TOURED = T(names('en', 'and'), names('pt', 'e'));

  const items = [
    // 1. Talk and write
    item({
      id: 'tray-icon', theme: 'talk',
      title: T('My icon', 'Meu ícone'),
      text: T('Click my icon in the menu bar (near the clock on Windows and Linux) to open the panel. {key:summon} shows or hides me from anywhere.',
        'Clique no meu ícone na barra de menus (perto do relógio no Windows e no Linux) para abrir o painel. {key:summon} me mostra ou esconde de qualquer lugar.'),
      where: T('Menu bar icon > Open Panel…', 'Ícone na barra de menus > Abrir painel…'),
      synonyms: { en: ['menu', 'tray', 'open', 'show', 'hide'], pt: ['menu', 'bandeja', 'abrir', 'mostrar', 'esconder'] },
      covers: { tray: ['panel', 'show'] },
    }),
    item({
      id: 'talk-hold', theme: 'talk', tryIt: true,
      title: T('Talk by holding the keys', 'Falar segurando as teclas'),
      text: T('Hold {key:talk}, speak, and let go. I answer in a bubble next to your cursor.',
        'Segure {key:talk}, fale e solte. Eu respondo num balão ao lado do cursor.'),
      where: T('Anywhere, with the keys in Shortcuts', 'Em qualquer lugar, com as teclas de Atalhos'),
      say: T('What is 15% of 230?', 'Quanto é 15% de 230?'),
      synonyms: { en: ['voice', 'speak', 'question', 'microphone', 'ask'], pt: ['voz', 'falar', 'pergunta', 'microfone', 'perguntar'] },
      covers: { pages: ['listening'] },
    }),
    item({
      id: 'live-call', theme: 'talk', platforms: ['mac'], step: 'fala-modo',
      title: T('Live call', 'Chamada Ao vivo'),
      text: T('A call where you talk without holding keys and can interrupt me anytime: tap {key:talk} to start and again to hang up. In this call, if I look at your screen, the image goes to Google Gemini.',
        'Uma chamada em que você fala sem segurar teclas e pode me interromper quando quiser: toque em {key:talk} para começar e de novo para desligar. Nessa chamada, se eu olhar sua tela, a imagem vai ao Google Gemini.'),
      where: T('Speaking > Voice mode > Live', 'Fala > Modo de voz > Ao vivo'),
      say: T("Let's plan my week together.", 'Vamos planejar minha semana juntos.'),
      synonyms: { en: ['speaking', 'google gemini', 'access key', 'call', 'conversation', 'interrupt'], pt: ['fala', 'google gemini', 'chave de acesso', 'chamada', 'conversa', 'interromper'] },
      covers: { pages: ['speaking'], tools: ['ask_claude', 'cancel_claude', 'ask_claude_apps'] },
    }),
    item({
      id: 'gemini-quota', theme: 'talk', rev: 3, platforms: ['mac'], step: 'fala-modo',
      title: T('Gemini limit notice', 'Aviso de limite do Gemini'),
      text: T('When Gemini reaches its usage limit or runs out of credit, a notice at the bottom of the screen lets you try again or go on another way. I keep answering in writing.',
        'Quando o Gemini chega ao limite de uso ou fica sem crédito, um aviso no rodapé da tela deixa você tentar de novo ou seguir de outro jeito. Eu continuo respondendo por escrito.'),
      where: T('During a Live call, set in Speaking, Voice mode', 'Durante uma chamada Ao vivo, que fica em Fala, Modo de voz'),
      synonyms: { en: ['quota', 'credit', 'limit', 'gemini', 'stopped'], pt: ['cota', 'crédito', 'limite', 'gemini', 'parou'] },
    }),
    item({
      id: 'wake-word', theme: 'talk', rev: 3, when: ['wake'],
      title: T('Wake word', 'Palavra de ativação'),
      text: T('Say “Hey Balu” and then your request, without touching the keyboard. In Live mode, the call opens right away.',
        'Diga “Ei Balu” e depois o seu pedido, sem tocar no teclado. No modo Ao vivo, a conversa abre na hora.'),
      where: T('Listening > Hands-free > Wake word', 'Escuta > Mãos livres > Palavra de ativação'),
      say: T('Hey Balu, what time is it in Lisbon?', 'Ei Balu, que horas são em Lisboa?'),
      synonyms: { en: ['hey', 'hands-free', 'wake'], pt: ['ei', 'mãos livres', 'ativação'] },
      off: { flag: 'wakeWord', where: T('Listening > Hands-free', 'Escuta > Mãos livres') },
    }),
    item({
      id: 'type-ask', theme: 'talk',
      title: T('Write a question', 'Escrever uma pergunta'),
      text: T('Tap {key:write} anywhere and type, or click Ask on the panel Home. The icon menu has it too.',
        'Toque rápido em {key:write} em qualquer lugar e digite, ou clique em Perguntar no Início do painel. O menu do ícone também tem.'),
      where: T('Home > Ask, or the icon menu', 'Início > Perguntar, ou o menu do ícone'),
      say: T('Summarize this text in 3 lines.', 'Resume este texto em 3 linhas.'),
      synonyms: { en: ['type', 'keyboard', 'text', 'ask'], pt: ['digitar', 'teclado', 'texto', 'perguntar'] },
      covers: { tray: ['ask'] },
    }),
    item({
      id: 'auto-listen', theme: 'talk',
      title: T('Auto-listen', 'Escutar sozinho'),
      text: T('When I end with a question, the microphone opens by itself so you can just answer.',
        'Quando eu termino com uma pergunta, o microfone abre sozinho para você só responder.'),
      where: T('Listening > Hands-free > Auto-listen', 'Escuta > Mãos livres > Escutar sozinho'),
      synonyms: { en: ['microphone', 'answer', 'hands-free'], pt: ['microfone', 'responder', 'mãos livres'] },
      off: { flag: 'autoListen', where: T('Listening > Hands-free', 'Escuta > Mãos livres') },
    }),
    item({
      id: 'spoken-replies', theme: 'talk', step: 'fala-respostas',
      title: T('Spoken replies', 'Respostas faladas'),
      text: T('Choose Text only or Voice and text, and which voice service reads my answers aloud.',
        'Escolha Só texto ou Voz e texto, e qual serviço de voz lê minhas respostas em voz alta.'),
      where: T('Speaking > Spoken replies and Voice provider', 'Fala > Respostas faladas e Serviço de voz'),
      synonyms: { en: ['voice', 'speaking', 'read aloud', 'fish audio', 'gemini', 'voicestudio', 'access key'], pt: ['fala', 'voz', 'ler em voz alta', 'fish audio', 'gemini', 'voicestudio', 'chave de acesso'] },
    }),
    item({
      id: 'new-chat', theme: 'talk',
      title: T('New chat', 'Nova conversa'),
      text: T('Start another subject from scratch. The panel Home also shows what you did last.',
        'Comece outro assunto do zero. O Início do painel também mostra o que você fez por último.'),
      where: T('Home > New chat', 'Início > Nova conversa'),
      synonyms: { en: ['reset', 'start over', 'home'], pt: ['recomeçar', 'do zero', 'início'] },
      covers: { pages: ['home'] },
    }),
    item({
      id: 'mac-voice', theme: 'talk', platforms: ['mac'],
      title: T('Quiet Mac and speech language', 'Mac em silêncio e idioma da fala'),
      text: T('Other sounds go quiet while you talk, and you pick the language you speak in.',
        'Os outros sons ficam baixos enquanto você fala, e você escolhe o idioma em que fala.'),
      where: T('Listening > Talking', 'Escuta > Falar'),
      synonyms: { en: ['mute', 'language', 'dictation'], pt: ['silenciar', 'idioma', 'ditado'] },
    }),
    item({
      id: 'mic-auto', theme: 'talk', rev: 2, platforms: ['mac'],
      title: T('Microphone that switches by itself', 'Microfone que troca sozinho'),
      text: T('If the chosen microphone sends no sound, I try the next one, Bluetooth headsets like AirPods first. When you connect or disconnect a headset, I follow the Mac\'s new default input, even in the middle of a call.',
        'Se o microfone escolhido não manda som, eu tento o próximo, começando pelos fones Bluetooth como os AirPods. Quando você conecta ou desconecta um fone, eu passo a usar a nova entrada padrão do Mac, até no meio de uma chamada.'),
      where: T('Listening > Talking > Microphone', 'Escuta > Falar > Microfone'),
      synonyms: { en: ['airpods', 'headset', 'bluetooth', 'microphone', 'mic'], pt: ['airpods', 'fone', 'bluetooth', 'microfone', 'mic'] },
    }),
    item({
      id: 'mic-silent', theme: 'talk', rev: 2, platforms: ['mac'],
      title: T('No sound from the microphone notice', 'Aviso de microfone sem som'),
      text: T('When no microphone sends sound, I tell you once. Pick another one in Listening > Microphone.',
        'Quando nenhum microfone manda som, eu aviso uma vez. Escolha outro em Escuta > Microfone.'),
      where: T('Listening > Talking > Microphone', 'Escuta > Falar > Microfone'),
      synonyms: { en: ['silent', 'no sound', 'microphone', 'not hearing'], pt: ['mudo', 'sem som', 'microfone', 'não ouve'] },
    }),

    // 2. The screen
    item({
      id: 'snap-area', theme: 'screen', when: ['snap', 'notLite'], platforms: ['mac', 'windows'],
      title: T('Ask about an area', 'Marcar uma área'),
      text: T('Select part of the screen with {key:snap}, Ask about an area on Home or the icon menu, and ask about it. To ask by voice with listening paused, resume it first.',
        'Selecione um pedaço da tela com {key:snap}, com Marcar uma área no Início ou pelo menu do ícone, e pergunte sobre ele. Para perguntar por voz com a escuta pausada, retome antes.'),
      where: T('Home > Ask about an area, or the icon menu', 'Início > Marcar uma área, ou o menu do ícone'),
      say: T('What does this chart mean?', 'O que esse gráfico quer dizer?'),
      synonyms: { en: ['screenshot', 'capture', 'select', 'area', 'print'], pt: ['print', 'captura', 'recorte', 'área', 'tela'] },
      covers: { tray: ['snap'] },
    }),
    item({
      id: 'circle-talk', theme: 'screen', when: ['circle', 'hotkeys', 'notLite'], platforms: ['mac', 'windows'],
      title: T('Circle while you talk', 'Circular enquanto fala'),
      text: T('While you talk, circle something on the screen with the mouse and ask about it. On the Mac it uses the Highlight keys in Shortcuts.',
        'Enquanto fala, circule algo na tela com o mouse e pergunte sobre ele. No Mac, isso usa as teclas de Destacar em Atalhos.'),
      where: T('Anywhere, while you talk', 'Em qualquer lugar, enquanto fala'),
      say: T('What is this button for?', 'Para que serve isto?'),
      synonyms: { en: ['circle', 'highlight', 'point', 'mark'], pt: ['circular', 'destacar', 'apontar', 'marcar'] },
    }),
    item({
      id: 'screen-look', theme: 'screen', when: ['notLite'],
      title: T('What I see on your screen', 'O que estou vendo'),
      text: T('Ask about what is on your screen and I look at it. I can also mark the spot you are looking for.',
        'Pergunte sobre o que está na tela e eu olho. Também marco o lugar que você procura.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Where is the export button here?', 'Onde fica o botão de exportar aqui?'),
      synonyms: { en: ['screen', 'look', 'find', 'where is'], pt: ['tela', 'olhar', 'achar', 'onde fica'] },
      covers: { tools: ['take_screenshot'] },
    }),

    // 3. Learn
    item({
      id: 'explain-draw', theme: 'learn', tryIt: true, when: ['notLite'],
      title: T('Explain with a drawing', 'Explicar com desenho'),
      text: T('When you ask how something works, I draw it on the screen. It can be a chart, timeline, table, map, step-by-step math, molecule, 3D model, labeled photo or a quiz.',
        'Quando você pergunta como algo funciona, eu desenho na tela. Pode ser gráfico, linha do tempo, tabela, mapa, conta passo a passo, molécula, modelo 3D, foto com legendas ou quiz.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Explain compound interest with a chart.', 'Explica juros compostos com um gráfico.'),
      synonyms: { en: ['chart', 'graph', 'diagram', 'quiz', 'test me', 'map', 'photo'], pt: ['gráfico', 'diagrama', 'quiz', 'me testa', 'mapa', 'foto'] },
      covers: { tools: ['draw', 'see_photo'] },
    }),
    item({
      id: 'teach-me', theme: 'learn', rev: 3, step: 'inicio-ensina', tryIt: true, when: ['claude', 'notLite'],
      title: T('Teach me', 'Me ensina'),
      text: T('Click Teach me on Home, or say “teach me”: I mark on the screen where to click, one place at a time, and wait for your “done”, never clicking or typing myself. To leave, say “stop”, press Esc, or wait 10 minutes.',
        'Clique em Me ensina no Início, ou peça “me ensina”: eu marco na tela onde clicar, um lugar por vez, e espero o seu “pronto”, sem nunca clicar ou digitar. Para sair, diga “parar”, aperte Esc ou fique 10 minutos sem responder.'),
      where: T('Home > Teach me, or any spoken or written request (needs Claude connected)', 'Início > Me ensina, ou qualquer pedido falado ou escrito (precisa do Claude conectado)'),
      say: T('Teach me to take a screenshot on this computer.', 'Me ensina a tirar um print neste computador.'),
      synonyms: { en: ['teach', 'learn', 'how to', 'tutorial', 'screenshot', 'print'], pt: ['ensinar', 'aprender', 'como faz', 'passo a passo', 'print'] },
      covers: { tools: ['teach_me', 'teach_done'] },
    }),
    item({
      id: 'web-search', theme: 'learn',
      title: T('Search the internet', 'Pesquisar na internet'),
      text: T('I look things up online and read pages for you.',
        'Eu procuro na internet e leio páginas para você.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T("What's the weather tomorrow in Recife?", 'Qual a previsão do tempo para amanhã em Recife?'),
      synonyms: { en: ['web', 'google', 'search', 'news', 'weather', 'site'], pt: ['web', 'google', 'buscar', 'notícias', 'tempo', 'site'] },
      covers: { tools: ['web_search', 'web_fetch'] },
    }),

    // 4. Reminders, commitments and focus
    item({
      id: 'reminders', theme: 'reminders', tryIt: true,
      title: T('Reminders', 'Lembretes'),
      text: T('Ask me to remind you of something and I tell you on time. The list opens with {key:list}, split into Today and Later, and you mark things done there.',
        'Me peça para lembrar de algo e eu aviso na hora. A lista abre com {key:list}, separada em Hoje e Depois, e você marca como feito ali.'),
      where: T('Home > Show list', 'Início > Ver lista'),
      say: T('Remind me to stretch in 10 minutes.', 'Me lembra em 10 minutos de alongar.'),
      synonyms: { en: ['reminder', 'alarm', 'list', 'todo', 'remember'], pt: ['lembrete', 'alarme', 'lista', 'tarefa', 'lembrar'] },
      covers: { tools: ['remember_commitment', 'show_list'] },
    }),
    item({
      id: 'snooze', theme: 'reminders',
      title: T('Snooze a reminder', 'Adiar lembrete'),
      text: T('When a reminder goes off, I listen for a moment so you can just say to push it back.',
        'Quando um lembrete toca, eu escuto um pouco para você só dizer que quer adiar.'),
      where: T('Listening > Hands-free > Listen after reminders', 'Escuta > Mãos livres > Ouvir depois dos lembretes'),
      say: T('Snooze 10 minutes.', 'Adia 10 minutos.'),
      synonyms: { en: ['snooze', 'later', 'postpone'], pt: ['adiar', 'depois', 'soneca'] },
      off: { flag: 'snoozeListen', where: T('Listening > Hands-free', 'Escuta > Mãos livres') },
      covers: { tools: ['snooze_reminder'] },
    }),
    item({
      id: 'commitments', theme: 'reminders',
      title: T('Commitments', 'Compromissos'),
      text: T('When you promise something, I keep it as a commitment. Mark it Done or Drop it in Memory.',
        'Quando você promete algo, eu guardo como compromisso. Marque como Feito ou Descartar na Memória.'),
      where: T('Memory > Commitments', 'Memória > Compromissos'),
      say: T("I'll send the proposal by Friday.", 'Vou mandar a proposta até sexta.'),
      synonyms: { en: ['promise', 'deadline', 'due'], pt: ['promessa', 'prazo', 'vencimento'] },
      covers: { tools: ['update_commitment', 'list_commitments'] },
    }),
    item({
      id: 'morning-brief', theme: 'reminders',
      title: T('Morning briefing', 'Resumo da manhã'),
      text: T('In the first chat of the day, I start with what is due today. It can include your Todoist too.',
        'Na primeira conversa do dia, eu começo pelo que vence hoje. Pode incluir o seu Todoist também.'),
      where: T('Abilities > Routines > Morning briefing', 'Recursos > Rotinas > Resumo da manhã'),
      synonyms: { en: ['morning', 'daily', 'todoist', 'agenda'], pt: ['manhã', 'diário', 'todoist', 'agenda'] },
      off: { flag: 'morningBrief', where: T('Abilities > Routines', 'Recursos > Rotinas') },
    }),
    item({
      id: 'focus', theme: 'reminders', when: ['hands'],
      title: T('Focus block', 'Bloco de foco'),
      text: T('Ask for a focus block and I warn you if you drift to YouTube or another distraction. You choose the distractions in Routines.',
        'Peça um bloco de foco e eu aviso se você for para o YouTube ou outra distração. Você escolhe as distrações em Rotinas.'),
      where: T('Abilities > Routines > Focus distractions', 'Recursos > Rotinas > Distrações do foco'),
      say: T('Start a 25-minute focus on the report.', 'Começa um foco de 25 minutos no relatório.'),
      synonyms: { en: ['focus', 'pomodoro', 'distraction', 'concentrate'], pt: ['foco', 'pomodoro', 'distração', 'concentrar'] },
      covers: { tools: ['start_focus', 'stop_focus'] },
    }),

    // 5. Memory
    item({
      id: 'memory-facts', theme: 'memory', rev: 3, step: 'memoria-guardar',
      title: T('What I remember', 'O que lembro'),
      text: T('Say “remember that…” or write it in Memory, and I keep it right away, with Undo for 10 minutes. You can forget one item or everything, and I do not keep passwords, cards or codes.',
        'Diga “guarda que…” ou escreva em Memória, e eu guardo na hora, com Desfazer por 10 minutos. Dá para esquecer um item ou tudo, e senha, cartão e código eu não guardo.'),
      where: T('Memory > What I remember > Save a memory', 'Memória > O que lembro > Guardar uma lembrança'),
      say: T('Remember that I prefer morning meetings.', 'Guarda que eu prefiro reuniões de manhã.'),
      synonyms: { en: ['remember', 'forget', 'facts', 'about me', 'save', 'keep', 'remember that'], pt: ['lembrar', 'esquecer', 'fatos', 'sobre mim', 'guardar', 'anotar sobre mim', 'guarda que'] },
      covers: { pages: ['memory'], tools: ['memory_saved', 'forget_fact'] },
    }),
    item({
      id: 'forget-undo', theme: 'memory',
      title: T('Undo a forget', 'Desfazer um esquecimento'),
      text: T('Asked me to forget something by mistake? Undo shows up for 10 minutes. If I am the one suggesting it, I ask first.',
        'Pediu para eu esquecer algo sem querer? O botão Desfazer aparece por 10 minutos. Se a ideia for minha, eu pergunto antes.'),
      where: T('In the chat, right after I forget', 'Na conversa, logo depois de eu esquecer'),
      synonyms: { en: ['undo', 'forget', 'bring back', 'by mistake'], pt: ['desfazer', 'esquecer', 'voltar atrás', 'sem querer'] },
      covers: { tools: ['forget_fact'] },
    }),
    item({
      id: 'know-me', theme: 'memory',
      title: T('Get to know me', 'Me conhecer'),
      text: T('I ask you 4 questions to understand who you are and what you want to achieve.',
        'Eu faço 4 perguntas para entender quem você é e qual é o seu objetivo.'),
      where: T('Memory > Get to know me', 'Memória > Me conhecer'),
      synonyms: { en: ['intro', 'questions', 'profile', 'goal'], pt: ['apresentação', 'perguntas', 'perfil', 'objetivo'] },
    }),
    item({
      id: 'sync-memory', theme: 'memory', step: 'geral-sincronizar',
      title: T('Sync memory', 'Sincronizar memória'),
      text: T('Keep the same memory and reminders on two computers through a synced folder. If the exchange would delete a lot, it stops and I ask first.',
        'Tenha a mesma memória e os mesmos lembretes em dois computadores por uma pasta sincronizada. Se a troca for apagar muita coisa, ela para e eu pergunto antes.'),
      where: T('General > Sync memory', 'Geral > Sincronizar memória'),
      synonyms: { en: ['sync', 'two computers', 'dropbox', 'icloud'], pt: ['sincronizar', 'dois computadores', 'dropbox', 'icloud'] },
    }),
    item({
      id: 'second-brain', theme: 'memory',
      title: T('Second brain', 'Segundo cérebro'),
      text: T('Point me at your notes folder, or let me create one, and I search and save notes there.',
        'Aponte a sua pasta de notas, ou deixe eu criar uma, e eu procuro e salvo notas nela.'),
      where: T('Second brain', 'Segundo cérebro'),
      say: T('Search my notes for what I decided about project X.', 'Procura nas minhas notas o que eu decidi sobre o projeto X.'),
      synonyms: { en: ['notes', 'obsidian', 'vault', 'folder'], pt: ['notas', 'obsidian', 'cofre', 'pasta'] },
      covers: { pages: ['secondbrain'] },
    }),

    // 6. Work on the computer
    item({
      id: 'open-things', theme: 'computer',
      title: T('Open apps, sites and files', 'Abrir apps, sites e arquivos'),
      text: T('Ask me to open an app, a website or a file.',
        'Me peça para abrir um app, um site ou um arquivo.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Open Calendar.', 'Abre o Calendário.'),
      synonyms: { en: ['open', 'launch', 'app', 'website'], pt: ['abrir', 'app', 'site', 'programa'] },
      covers: { tools: ['open'] },
    }),
    item({
      id: 'read-files', theme: 'computer', when: ['notLite'],
      title: T('Read and find files', 'Ler e procurar arquivos'),
      text: T('I look through your folders, find files and read them for you.',
        'Eu olho suas pastas, acho arquivos e leio para você.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Find the contract PDF in Downloads.', 'Acha o PDF do contrato na pasta Downloads.'),
      synonyms: { en: ['file', 'folder', 'pdf', 'find', 'document'], pt: ['arquivo', 'pasta', 'pdf', 'achar', 'documento'] },
      covers: { tools: ['read_file', 'list_files', 'search_files'] },
    }),
    item({
      id: 'files-commands', theme: 'computer', step: 'geral-permitir', when: ['notLite'],
      title: T('Change files and run commands', 'Mexer em arquivos e rodar comandos'),
      text: T('With this on, I can change files and run commands for you. It starts off.',
        'Com isso ligado, eu posso mudar arquivos e rodar comandos para você. Começa desligado.'),
      where: T('General > Allow file edits and commands', 'Geral > Permitir arquivos e comandos'),
      say: T('Rename the photos in this folder with their date.', 'Renomeia as fotos desta pasta com a data.'),
      synonyms: { en: ['rename', 'command', 'terminal', 'edit', 'permission'], pt: ['renomear', 'comando', 'terminal', 'editar', 'permissão'] },
      off: { flag: 'allowActions', where: T('General > Allow file edits and commands', 'Geral > Permitir arquivos e comandos') },
      covers: { pages: ['general'], tools: ['write_file', 'run_command'] },
    }),
    item({
      id: 'act-in-apps', theme: 'computer', step: 'geral-permitir', when: ['hands', 'notLite'],
      title: T('Act in other apps', 'Agir em outros apps'),
      text: T('I fill in forms, click and type in other apps for you (on the Mac, it also needs the Accessibility permission). Before sending, deleting or paying, a review card shows up, and on a screen about money I ask before every click; if you decline a send, the text already typed stays as a draft, and in a chat whose name I can\'t see I never press Send.',
        'Eu preencho formulários, clico e digito em outros apps para você (no Mac, também precisa da permissão de Acessibilidade). Antes de enviar, apagar ou pagar, aparece o cartão de revisão, e em tela de dinheiro eu pergunto antes de cada clique; se você recusar um envio, o texto já escrito fica como rascunho, e numa conversa sem nome visível eu nunca aperto Enviar.'),
      where: T('General > Allow file edits and commands', 'Geral > Permitir arquivos e comandos'),
      say: T('Fill in this form with my details.', 'Preenche este formulário com os meus dados.'),
      synonyms: { en: ['click', 'type', 'form', 'control', 'automate'], pt: ['clicar', 'digitar', 'formulário', 'controlar', 'automatizar'] },
      off: { flag: 'allowActions', where: T('General > Allow file edits and commands', 'Geral > Permitir arquivos e comandos') },
      covers: { tools: ['act_in_app', 'read_window', 'list_windows', 'plan_steps'] },
    }),
    item({
      id: 'agents', theme: 'computer', when: ['notLite'],
      title: T('Background agents', 'Agentes em segundo plano'),
      text: T('Send an agent to work on a long task while you do something else. Its progress shows in a corner of the screen and in Memory.',
        'Mande um agente trabalhar numa tarefa longa enquanto você faz outra coisa. O andamento aparece num canto da tela e na Memória.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Send an agent to research the 5 best laptops under $1,000.', 'Manda um agente pesquisar os 5 melhores notebooks até R$ 5 mil.'),
      synonyms: { en: ['agent', 'research', 'background', 'task'], pt: ['agente', 'pesquisa', 'segundo plano', 'tarefa'] },
      covers: { tools: ['send_agent', 'tell_agent', 'stop_agent', 'answer_agent', 'agent_report'] },
    }),
    item({
      id: 'subagents', theme: 'computer', step: 'modelo-subagentes', when: ['notLite'],
      title: T('Helpers', 'Ajudantes'),
      text: T('A team of five specialists that splits long tasks between them. It starts off.',
        'Uma equipe de cinco especialistas que divide as tarefas longas. Começa desligado.'),
      where: T('Model > Advanced > Helpers', 'Modelo > Avançado > Ajudantes'),
      synonyms: { en: ['subagents', 'team', 'crew', 'specialists'], pt: ['subagentes', 'equipe', 'time', 'especialistas'] },
      off: { flag: 'subagents', where: T('Model > Advanced > Helpers', 'Modelo > Avançado > Ajudantes') },
    }),

    // 7. Skills and apps (panel)
    item({
      id: 'skills', theme: 'abilities', step: 'geral-aprender',
      title: T('Skills', 'Habilidades'),
      text: T('Skills are step-by-step tasks I learn after something works. See or remove them in Skills, and turn Learn skills on or off in General.',
        'Habilidades são passo a passos que eu aprendo depois que algo dá certo. Veja ou remova em Habilidades, e ligue ou desligue Aprender habilidades em Geral.'),
      where: T('Abilities > Skills', 'Recursos > Habilidades'),
      say: T('Remember how to do this.', 'Lembra como fazer isso.'),
      synonyms: { en: ['skill', 'how-to', 'learn', 'recipe'], pt: ['habilidade', 'passo a passo', 'aprender', 'receita'] },
      off: { flag: 'learnSkills', where: T('General > Learn skills', 'Geral > Aprender habilidades') },
      covers: { pages: ['abilities'], tools: ['use_skill', 'save_skill', 'forget_skill'] },
    }),
    item({
      id: 'install-skill', theme: 'abilities',
      title: T('Install a skill', 'Instalar habilidade'),
      text: T('Send me a link or a name and I install the skill. I ask you first.',
        'Me mande um link ou um nome e eu instalo a habilidade. Eu pergunto antes.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Install the skill from this link.', 'Instala a habilidade deste link.'),
      synonyms: { en: ['install', 'add skill', 'link'], pt: ['instalar', 'adicionar habilidade', 'link'] },
      covers: { tools: ['install_skill'] },
    }),
    item({
      id: 'connect-app', theme: 'abilities',
      title: T('Connect an app by asking', 'Conectar um app por pedido'),
      text: T('Ask me to connect an app and I ask first, then request its key in a text field.',
        'Peça para eu conectar um app e eu pergunto antes, depois peço a chave no campo de texto.'),
      where: T('Abilities > Connections > Connect an app', 'Recursos > Conexões > Conectar um app'),
      say: T('Connect my Notion.', 'Conecta meu Notion.'),
      synonyms: { en: ['connect', 'notion', 'integration', 'key'], pt: ['conectar', 'notion', 'integração', 'chave'] },
      covers: { tools: ['add_connection', 'remove_connection', 'connection_tools', 'use_connection'] },
    }),
    item({
      id: 'scheduled-jobs', theme: 'abilities', step: 'recursos-agendadas',
      title: T('Scheduled jobs', 'Tarefas agendadas'),
      text: T('Ask for something to run on a schedule and I do it on time. Run now, Pause or Remove it in Routines.',
        'Peça algo para rodar num horário e eu faço na hora certa. Use Rodar, Pausar ou Remover em Rotinas.'),
      where: T('Abilities > Routines > Scheduled jobs', 'Recursos > Rotinas > Tarefas agendadas'),
      say: T('Every Monday at 9, look up news from my field and summarize it.', 'Toda segunda às 9, pesquisa notícias do meu setor e me faz um resumo.'),
      synonyms: { en: ['schedule', 'every', 'repeat', 'cron', 'routine'], pt: ['agendar', 'toda', 'repetir', 'rotina', 'horário'] },
      covers: { tools: ['schedule_job', 'update_job', 'list_jobs'] },
    }),

    // 8. The big window
    item({
      id: 'expand', theme: 'bigwindow',
      title: T('Expand and Collapse', 'Expandir e Recolher'),
      text: T('Expand at the top of the panel opens the big window, and Collapse in its menu brings the panel back. Closing the window does not turn me off.',
        'Expandir no topo do painel abre a janela grande, e Recolher no menu dela volta ao painel. Fechar a janela não me desliga.'),
      where: T('Panel header > Expand', 'Topo do painel > Expandir'),
      synonyms: { en: ['big window', 'dashboard', 'expand', 'collapse'], pt: ['janela grande', 'expandir', 'recolher', 'tela cheia'] },
    }),
    item({
      id: 'dash-home', theme: 'bigwindow',
      title: T('Home in the big window', 'Início da janela grande'),
      text: T('Your chats, messages and approved actions, with a 14-day chart by voice and text. Everything is counted only on this computer, and Reset clears it.',
        'Suas conversas, mensagens e ações aprovadas, com um gráfico de 14 dias por voz e texto. Tudo é contado só neste computador, e Zerar limpa.'),
      where: T('Big window > Home', 'Janela grande > Início'),
      synonyms: { en: ['stats', 'numbers', 'chart', 'usage'], pt: ['estatísticas', 'números', 'gráfico', 'uso'] },
      covers: { dash: ['home'] },
    }),
    item({
      id: 'dash-chat', theme: 'bigwindow', rev: 3, step: 'grande-mensagens',
      title: T('Conversation', 'Conversa'),
      text: T('Everything we said, with bold text, lists and a card for each action, and what your flows find too. Enter sends and Shift+Enter starts a new line.',
        'Tudo o que foi dito e respondido, com negrito, listas e um cartão para cada ação, e também o resultado dos fluxos. Enter envia e Shift+Enter quebra a linha.'),
      where: T('Big window > Conversation > Messages', 'Janela grande > Conversa > Mensagens'),
      synonyms: { en: ['chat', 'messages', 'transcript'], pt: ['chat', 'mensagens', 'conversa'] },
      covers: { dash: ['chat'] },
    }),
    item({
      id: 'live-column', theme: 'bigwindow',
      title: T('Live column', 'Coluna Ao vivo'),
      text: T('The right column shows if I am listening, paused, controlling the computer or with voice off. It also has Now, Waiting for you and What just happened.',
        'A coluna da direita mostra se estou ouvindo, pausado, controlando o computador ou com a voz desligada. Ela também tem Agora, Aguardando você e O que aconteceu agora.'),
      where: T('Big window > right column', 'Janela grande > coluna da direita'),
      synonyms: { en: ['status', 'log', 'now', 'waiting'], pt: ['estado', 'log', 'agora', 'aguardando'] },
      covers: { dash: ['live'] },
    }),
    item({
      id: 'history', theme: 'bigwindow',
      title: T('History', 'Histórico'),
      text: T('Search your old chats, open and continue them, or delete them. They are kept only here. You choose 30 days, 90 days or always. If a shorter time would delete any, I ask first.',
        'Busque conversas antigas, abra e continue, ou apague. Elas ficam só aqui. Você escolhe guardar por 30 dias, 90 dias ou sempre. Se um prazo menor for apagar conversas, eu pergunto antes.'),
      where: T('Big window > History', 'Janela grande > Histórico'),
      synonyms: { en: ['history', 'old chats', 'search', 'delete'], pt: ['histórico', 'conversas antigas', 'buscar', 'apagar'] },
      covers: { dash: ['history'] },
    }),
    item({
      id: 'flows', theme: 'bigwindow', rev: 3, step: 'grande-fluxo-resultado',
      title: T('Flows', 'Fluxos'),
      text: T('Describe a task of a few steps and I build the plan with Claude, show the estimated cost and only turn it on with your click. Steps that change something ask with a card, and the Last result shows on the flow card and in the Conversation.',
        'Descreva uma tarefa de alguns passos e eu monto o plano com o Claude, mostro o custo estimado e só ligo com o seu clique. Passos que alteram algo pedem cartão, e o Último resultado aparece no cartão do fluxo e na Conversa.'),
      where: T('Big window > Flows > New flow', 'Janela grande > Fluxos > Novo fluxo'),
      say: T('Read my unread emails and send me a summary, every Monday at 8.', 'Lê meus e-mails não lidos e me manda um resumo, toda segunda às 8.'),
      synonyms: { en: ['flow', 'automation', 'workflow', 'every week', 'result', 'automatic summary'], pt: ['fluxo', 'automação', 'toda semana', 'rotina', 'resultado', 'resumo automático'] },
      covers: { dash: ['flows'], tools: ['flow_create', 'flow_list', 'flow_run'] },
    }),
    item({
      id: 'files-ask', theme: 'bigwindow',
      title: T('Files', 'Arquivos'),
      text: T('Add a file of up to 50 MB and ask about it. The file stays on this computer and the questions go only to Claude.',
        'Adicione um arquivo de até 50 MB e pergunte sobre ele. O arquivo fica neste computador e as perguntas vão só ao Claude.'),
      where: T('Big window > Files > Add a file', 'Janela grande > Arquivos > Adicionar arquivo'),
      say: T('What are the main points?', 'Quais são os pontos principais?'),
      synonyms: { en: ['pdf', 'document', 'upload', 'file'], pt: ['pdf', 'documento', 'enviar', 'arquivo'] },
      covers: { dash: ['files'], tools: ['file_list', 'ask_about_file'] },
    }),
    item({
      id: 'composio', theme: 'bigwindow',
      title: T('Connections with Composio', 'Conexões com Composio'),
      text: T('Paste your own Composio key to connect Gmail, Google Calendar, Drive, Docs, Sheets, YouTube, GitHub and More apps, each with its own switch. Changes in your apps always ask with a card. Removing the key asks first.',
        'Cole a sua própria chave do Composio para conectar Gmail, Google Agenda, Drive, Docs, Sheets, YouTube, GitHub e Mais apps, cada um com sua chave de liga e desliga. Mudanças nos seus apps sempre pedem cartão. Remover a chave pergunta antes.'),
      where: T('Big window > Connections', 'Janela grande > Conexões'),
      say: T('What do I have on my calendar tomorrow?', 'O que tenho na agenda amanhã?'),
      synonyms: { en: ['gmail', 'calendar', 'drive', 'email', 'composio', 'github'], pt: ['gmail', 'agenda', 'drive', 'e-mail', 'composio', 'github'] },
      covers: { dash: ['connections'] },
    }),
    item({
      id: 'assistant', theme: 'bigwindow',
      title: T('Assistant', 'Assistente'),
      text: T('Choose the language I speak, my personality and whether I say hi when the app opens.',
        'Escolha o idioma em que eu falo, minha personalidade e se eu digo oi ao abrir.'),
      where: T('Big window > Assistant', 'Janela grande > Assistente'),
      synonyms: { en: ['personality', 'greeting', 'language'], pt: ['personalidade', 'saudação', 'idioma'] },
      covers: { dash: ['assistant'] },
    }),
    item({
      id: 'assistant-voice', theme: 'bigwindow', platforms: ['mac'],
      title: T('Voice for the Live call', 'Voz da chamada Ao vivo'),
      text: T('Choose the voice I use in the Live call. Listen plays it first, with your Gemini key, and may be charged.',
        'Escolha a voz que eu uso na chamada Ao vivo. Ouvir toca essa voz antes, com a sua chave do Gemini, e pode ser cobrado.'),
      where: T('Big window > Assistant > Voice', 'Janela grande > Assistente > Voz'),
      synonyms: { en: ['google', 'access key', 'sound'], pt: ['google', 'chave de acesso', 'som'] },
      covers: { dash: ['assistant'] },
    }),

    // 9. Control and safety
    item({
      id: 'review-card', theme: 'safety',
      title: T('Review card', 'Cartão de revisão'),
      text: T('Sending, deleting, paying and changes in your apps show the exact text or target first, and only a click on Approve counts. Esc, Decline, saying "yes", typing or 2 minutes without an answer count as no.',
        'Enviar, apagar, pagar e mudanças nos apps mostram antes o texto ou o alvo exato, e só o clique em Aprovar vale. Esc, Recusar, falar "sim", digitar ou 2 minutos sem resposta contam como não.'),
      where: T('Big window > Waiting for you, or next to me', 'Janela grande > Aguardando você, ou ao meu lado'),
      synonyms: { en: ['approve', 'confirm', 'card', 'safety'], pt: ['aprovar', 'confirmar', 'cartão', 'segurança'] },
    }),
    item({
      id: 'pause-listening', theme: 'safety',
      title: T('Pause listening', 'Pausar a escuta'),
      text: T('{key:pause} or Pause listening in the big window stops me from hearing you. I also pause by myself after a quiet while (Never, 5, 10 or 30 minutes).',
        '{key:pause} ou Pausar a escuta na janela grande faz eu parar de ouvir. Eu também pauso sozinho depois de um tempo em silêncio (Nunca, 5, 10 ou 30 minutos).'),
      where: T('Big window > Pause listening, and Listening > Talking', 'Janela grande > Pausar a escuta, e Escuta > Falar'),
      synonyms: { en: ['pause', 'mute', 'privacy', 'stop listening'], pt: ['pausar', 'mudo', 'privacidade', 'parar de ouvir'] },
    }),
    item({
      id: 'paused-notice', theme: 'safety', rev: 2,
      title: T('Listening is paused notice', 'Aviso de escuta pausada'),
      text: T('While listening is paused, using the talk keys or the wake word makes me say so once, aloud and in the bubble, or only in the bubble after an open card. Press {key:pause} or click Resume to turn listening back on.',
        'Com a escuta pausada, ao usar as teclas de falar ou a palavra de ativação, eu aviso uma vez, em voz e no balão, ou só no balão depois de um cartão aberto. Aperte {key:pause} ou clique em Retomar para ligar a escuta de novo.'),
      where: T('Big window > Resume listening', 'Janela grande > Retomar a escuta'),
      synonyms: { en: ['paused', 'resume', 'not listening', 'notice'], pt: ['pausado', 'retomar', 'não ouve', 'aviso'] },
    }),
    item({
      id: 'stop-all', theme: 'safety',
      title: T('Stop everything', 'Parar tudo'),
      text: T('Press Esc twice, click Stop everything, or pick Stop in the icon menu.',
        'Aperte Esc duas vezes, clique em Parar tudo ou escolha Parar no menu do ícone.'),
      where: T('Big window > Stop everything, or the icon menu', 'Janela grande > Parar tudo, ou o menu do ícone'),
      synonyms: { en: ['stop', 'cancel', 'esc', 'halt'], pt: ['parar', 'cancelar', 'esc', 'interromper'] },
      covers: { tray: ['stop'] },
    }),
    item({
      id: 'take-back', theme: 'safety', when: ['hands'],
      title: T('Take back control', 'Devolver o controle'),
      text: T('If you move the mouse or type while I control the computer, I stop at once. The control is yours.',
        'Se você mexer no mouse ou no teclado enquanto eu controlo o computador, eu paro na hora. O controle é seu.'),
      where: T('Anywhere, while I act in an app', 'Em qualquer lugar, enquanto eu ajo num app'),
      synonyms: { en: ['mouse', 'control', 'interrupt'], pt: ['mouse', 'controle', 'interromper'] },
    }),
    item({
      id: 'skip-allow', theme: 'safety', step: 'geral-pular-pedidos', when: ['notLite'],
      title: T('Skip Allow prompts', 'Pular pedidos de permissão'),
      text: T('I do simple steps without asking. Sending, paying and deleting still need your click.',
        'Faço passos simples sem perguntar. Enviar, pagar e apagar continuam pedindo o seu clique.'),
      where: T('General, with Allow file edits and commands on', 'Geral, com Permitir arquivos e comandos ligado'),
      synonyms: { en: ['allow', 'permission', 'skip', 'ask'], pt: ['permitir', 'permissão', 'pular', 'perguntar'] },
      off: { flag: 'skipAllow', where: null }, // told, never suggested
    }),

    // 10. Look and preferences
    item({
      id: 'mascot', theme: 'looks',
      title: T('Mascot and size', 'Mascote e tamanho'),
      text: T('Pick one of the 8 Daludi mascots, each with its own voice. Size can be Default, Small or Cursor.',
        'Escolha um dos 8 mascotes Daludi, cada um com sua voz. O tamanho pode ser Padrão, Pequeno ou Cursor.'),
      where: T('Appearance > Look and Size', 'Aparência > Visual e Tamanho'),
      synonyms: { en: ['mascot', 'character', 'avatar', 'size', 'look'], pt: ['mascote', 'personagem', 'avatar', 'tamanho', 'visual'] },
      covers: { pages: ['appearance'] },
    }),
    item({
      id: 'where-appear', theme: 'looks', step: 'geral-onde-apareco', when: ['notch'],
      title: T('Where I appear', 'Onde eu apareço'),
      text: T('Show me beside the cursor, in a capsule at the top of the screen, or in the notch if your Mac has one.',
        'Me mostre ao lado do cursor, numa cápsula no topo da tela, ou no notch se o seu Mac tiver.'),
      where: T('General > Where I appear', 'Geral > Onde eu apareço'),
      synonyms: { en: ['notch', 'capsule', 'cursor', 'position'], pt: ['notch', 'cápsula', 'cursor', 'posição'] },
    }),
    item({
      id: 'game-mode', theme: 'looks', step: 'geral-modo-jogo', when: ['gameMode'],
      title: T('Game mode', 'Modo jogo'),
      text: T('In a fullscreen game, I move to a panel at the edge of the screen.',
        'Num jogo em tela cheia, eu vou para um painel na borda da tela.'),
      where: T('General > Game mode', 'Geral > Modo jogo'),
      synonyms: { en: ['game', 'fullscreen', 'play'], pt: ['jogo', 'tela cheia', 'jogar'] },
      off: { flag: 'gameSidebar', where: T('General > Game mode', 'Geral > Modo jogo') },
    }),
    item({
      id: 'app-language', theme: 'looks', step: 'geral-idioma',
      title: T('App language', 'Idioma do app'),
      text: T('Switch the app between Português (Brasil) and English.',
        'Troque o app entre Português (Brasil) e English.'),
      where: T('General > App language', 'Geral > Idioma do app'),
      synonyms: { en: ['language', 'portuguese', 'english', 'translate'], pt: ['idioma', 'português', 'inglês', 'língua'] },
    }),
    item({
      id: 'sounds-login', theme: 'looks', step: 'geral-sons',
      title: T('Sound effects and Open at login', 'Efeitos sonoros e Abrir ao iniciar sessão'),
      text: T('Turn my little sounds on or off, and choose whether I open when you log in.',
        'Ligue ou desligue meus sons, e escolha se eu abro quando você inicia a sessão.'),
      where: T('General', 'Geral'),
      synonyms: { en: ['sound', 'startup', 'login', 'boot'], pt: ['som', 'iniciar', 'login', 'ligar o computador'] },
    }),
    item({
      id: 'shortcuts', theme: 'looks',
      title: T('Shortcuts', 'Atalhos'),
      text: T('Change the keys for talking, writing, highlighting and the other shortcuts.',
        'Troque as teclas de falar, escrever, destacar e os outros atalhos.'),
      where: T('Shortcuts', 'Atalhos'),
      synonyms: { en: ['keys', 'hotkey', 'keyboard', 'shortcut'], pt: ['teclas', 'atalho', 'teclado'] },
      covers: { pages: ['shortcuts'] },
    }),

    // 11. AI models
    item({
      id: 'models-accounts', theme: 'models', rev: 3, step: 'modelo-contas',
      title: T('Pick the AI and sign in', 'Escolher a IA e entrar com a conta'),
      text: T('Pick which AI answers you, in Main AI, and sign in with your account, in Accounts.',
        'Escolha qual IA responde a você, em IA principal, e entre com a sua conta, em Contas.'),
      where: T('Model > Main AI and Model > Accounts', 'Modelo > IA principal e Modelo > Contas'),
      synonyms: { en: ['ai', 'model', 'claude', 'chatgpt', 'gemini', 'account', 'sign in'], pt: ['ia', 'modelo', 'claude', 'chatgpt', 'gemini', 'conta', 'entrar'] },
      covers: { pages: ['model'] },
    }),
    item({
      id: 'hybrid', theme: 'models', step: 'modelo-hibrido',
      title: T('AI per task', 'IA por tarefa'),
      text: T('A fast AI to chat and another for each heavy job.', 'Uma IA rápida para conversar e outra para cada trabalho pesado.'),
      where: T('Model > Advanced > AI per task', 'Modelo > Avançado > IA por tarefa'),
      synonyms: { en: ['hybrid', 'fast', 'heavy', 'mix'], pt: ['híbrido', 'rápido', 'pesado', 'misturar'] },
      off: { flag: 'hybrid', where: T('Model > Advanced > AI per task', 'Modelo > Avançado > IA por tarefa') },
    }),
    item({
      id: 'backups', theme: 'models', step: 'modelo-reservas',
      title: T('Backup AI', 'IA reserva'),
      text: T('When the main AI hits its limit, I switch to the next one and tell you.',
        'Quando a IA principal chega ao limite, eu passo para a próxima e aviso.'),
      where: T('Model > Advanced > Backup AI', 'Modelo > Avançado > IA reserva'),
      synonyms: { en: ['limit', 'fallback', 'backup models'], pt: ['limite', 'modelos reserva', 'trocar'] },
      off: { flag: 'backups', where: T('Model > Advanced > Backup AI', 'Modelo > Avançado > IA reserva') },
    }),
    item({
      id: 'effort', theme: 'models', step: 'modelo-esforco',
      title: T('Effort', 'Esforço'),
      text: T('A slider under each model sets how hard it thinks before answering.',
        'Uma régua embaixo de cada modelo define o quanto ele pensa antes de responder.'),
      where: T('Model, under each model', 'Modelo, embaixo de cada modelo'),
      synonyms: { en: ['think', 'reasoning', 'slider'], pt: ['pensar', 'raciocínio', 'régua'] },
    }),
    item({
      id: 'local-models', theme: 'models', step: 'modelo-contas-locais',
      title: T('Models on your own computer', 'Modelos no próprio computador'),
      text: T('Use a model that runs on your computer with Ollama, LM Studio or another server.',
        'Use um modelo que roda no seu computador com Ollama, LM Studio ou outro servidor.'),
      where: T('Model > Accounts', 'Modelo > Contas'),
      synonyms: { en: ['ollama', 'lm studio', 'local', 'offline'], pt: ['ollama', 'lm studio', 'local', 'sem internet'] },
    }),
    item({
      id: 'lite-mode', theme: 'models', rev: 3, step: 'modelo-leve',
      title: T('Lite mode', 'Modo leve'),
      text: T('For small AIs: just chat, reminders, memory, opening things and web search. The screen, apps, files, commands, drawings, Teach me and helpers stay off.',
        'Para IAs pequenas: só conversa, lembretes, memória, abrir coisas e pesquisar. Tela, apps, arquivos, comandos, desenhos, Me ensina e ajudantes ficam desligados.'),
      where: T('Model > Main AI > Lite mode', 'Modelo > IA principal > Modo leve'),
      synonyms: { en: ['lite', 'small model', 'simple'], pt: ['leve', 'modelo pequeno', 'simples'] },
    }),

    // 12. Help and updates
    item({
      id: 'help-links', theme: 'help', step: 'geral-ajuda-guia',
      title: T('Help tools', 'Ferramentas de ajuda'),
      text: T('Setup guide, Open support files, Save diagnostics, Source code and Copy last error are in Help. Save diagnostics is also in the icon menu.',
        'Guia de configuração, Abrir arquivos de suporte, Salvar diagnóstico, Código-fonte e Copiar último erro ficam em Ajuda. Salvar diagnóstico também está no menu do ícone.'),
      where: T('General > Help', 'Geral > Ajuda'),
      synonyms: { en: ['logs', 'diagnostics', 'error', 'setup', 'support'], pt: ['registros', 'diagnóstico', 'erro', 'configuração', 'suporte'] },
      covers: { tray: ['diagnostics'] },
    }),
    item({
      id: 'update-click', theme: 'help', rev: 3, step: 'topo-atualizar', when: ['updater'],
      title: T('Update with your click', 'Atualização com seu clique'),
      text: T('I look for a new signed version when I open and when you click Check for updates, below the menu or in General > Help. It only downloads and installs when you click, never on its own.',
        'Eu procuro uma versão nova assinada quando abro e quando você clica em Buscar atualização, embaixo do menu ou em Geral > Ajuda. Só baixa e instala com o seu clique, nunca sozinho.'),
      where: T('Below the panel menu, General > Help, or the icon menu', 'Embaixo do menu do painel, Geral > Ajuda, ou o menu do ícone'),
      synonyms: { en: ['update', 'new version', 'upgrade', 'install'], pt: ['atualizar', 'versão nova', 'atualização', 'instalar'] },
      covers: { tray: ['install_update'] },
    }),
    item({
      id: 'whats-new', theme: 'help',
      title: T("What's new", 'Novidades'),
      text: T('See what changed in each version. It opens by itself after an update.',
        'Veja o que mudou em cada versão. Abre sozinha depois de atualizar.'),
      where: T("What's new", 'Novidades'),
      synonyms: { en: ['changes', 'release notes', 'version'], pt: ['mudanças', 'notas da versão', 'versão'] },
      covers: { pages: ['whatsnew'] },
    }),
    item({
      id: 'quit', theme: 'help',
      title: T('Quit', 'Encerrar'),
      text: T('Quit at the top of the panel asks first, and the icon menu has it too.',
        'Encerrar no topo do painel pede confirmação, e o menu do ícone também tem.'),
      where: T('Panel header > Quit, or the icon menu', 'Topo do painel > Encerrar, ou o menu do ícone'),
      synonyms: { en: ['quit', 'close', 'exit', 'turn off'], pt: ['encerrar', 'fechar', 'sair', 'desligar'] },
      covers: { tray: ['quit'] },
    }),
    item({
      id: 'tour', theme: 'help', step: 'geral-ajuda-tutorial',
      title: T('Guided tour and What Balu does', 'Tutorial guiado e O que o Balu faz'),
      text: T(`Take the tour of the ${TOURED.en} menus again whenever you want, or search everything I do in "What Balu does". The icon menu has Guided tour too.`,
        `Refaça quando quiser o tutorial dos menus ${TOURED.pt}, ou busque tudo o que eu faço em "O que o Balu faz". O menu do ícone também tem o Tutorial guiado.`),
      where: T('General > Help > Guided tour', 'Geral > Ajuda > Tutorial guiado'),
      synonyms: { en: ['tutorial', 'tour', 'help', 'features', 'what can you do'], pt: ['tutorial', 'tour', 'ajuda', 'recursos', 'o que você faz'] },
      covers: { pages: ['catalog'], tray: ['tour'] },
    }),
    item({
      id: 'ask-about-app', theme: 'help',
      title: T('Ask me about myself', 'Pergunte sobre mim'),
      text: T('Ask what I can do or where a setting is, and I answer from what I know about this app.',
        'Pergunte o que eu sei fazer ou onde fica um ajuste, e eu respondo pelo que sei deste app.'),
      where: T('Any spoken or written request', 'Qualquer pedido falado ou escrito'),
      say: T('Can you read my emails?', 'Você consegue ler meus e-mails?'),
      synonyms: { en: ['help', 'what can you do', 'settings', 'how'], pt: ['ajuda', 'o que você faz', 'ajustes', 'como'] },
      covers: { tools: ['about_jarvis'] },
    }),

    // 13. Hidden unless the bridge is on
    item({
      id: 'bridge', theme: 'hidden', when: ['bridge'],
      title: T('OpenBot team', 'Equipe OpenBot'),
      text: T('Send a dictated request to the OpenBot team. It shows a card and only goes with your click.',
        'Envie um pedido ditado para a Equipe OpenBot. Aparece um cartão e só vai com o seu clique.'),
      where: T('Big window > Connections > OpenBot team', 'Janela grande > Conexões > Equipe OpenBot'),
      synonyms: { en: ['openbot', 'team', 'bridge'], pt: ['openbot', 'equipe', 'ponte'] },
      covers: { tools: ['send_to_team'] },
    }),
  ];

  const step = (o) => {
    const { window, page } = menus.find((m) => m.id === o.menu);
    return { window, page, target: null, open: null, example: null, variants: [], when: [], items: [], ...o };
  };

  // The Voice provider step's words, outside Live and on it, and its example with VoiceStudio picked.
  const PROVIDERS = T('Who makes my voice. Fish Audio: a voice with feeling, billed to your account there. Gemini: 30 Google voices, with a limited free plan, then billed to your account there. VoiceStudio: a free app that runs on this computer and is slower. It comes set to Fish Audio.',
    'Quem faz a minha voz. Fish Audio: voz com emoção, cobrada na sua conta de lá. Gemini: 30 vozes do Google, com plano grátis limitado; depois, cobradas na sua conta de lá. VoiceStudio: app grátis que roda neste computador e é mais lento. Vem em Fish Audio.');
  const PROVIDERS_LIVE = T('Who makes my voice outside Live, where it is always Gemini. Fish Audio: a voice with feeling, billed to your account there. Gemini: 30 Google voices, with a limited free plan, then billed to your account there. VoiceStudio: a free app that runs here, slower.',
    'Quem faz a minha voz fora do Ao vivo, que usa sempre o Gemini. Fish Audio: voz com emoção, cobrada na sua conta de lá. Gemini: 30 vozes do Google, com plano grátis limitado; depois, cobradas na sua conta de lá. VoiceStudio: app grátis que roda aqui, mais lento.');
  const OTHER_VOICE = T('Example: for a voice with more feeling, use Fish Audio.', 'Exemplo: para uma voz com mais emoção, use Fish Audio.');

  // The button below the menu, in its two names.
  const UPDATE = T('Looks online for a new version of the app. It is always here, below the menu, on any page. When there is one, the button becomes Update, with the number beside it. It downloads and installs only when you click, and the app restarts at the end.',
    'Procura uma versão nova do app na internet. Fica sempre aqui, embaixo do menu, em qualquer página. Quando existe uma, o botão vira Atualizar, com o número ao lado. Só baixa e instala quando você clica, e o app reinicia no fim.');

  const steps = [
    // Home, and the button below the menu
    step({
      id: 'inicio-conectar', menu: 'inicio', rev: 3, target: '#home-strip', when: ['strip'],
      title: T('Connect an AI', 'Falta conectar uma IA'),
      open: T('In this menu: ask for something and see what I did.', 'Neste menu: pedir algo e ver o que eu fiz.'),
      text: T('This strip shows up while I have no AI to think up the answers. Connect opens the Accounts tab, where you sign in with your account. After that, the strip goes away by itself.',
        'Esta faixa aparece enquanto eu não tenho uma IA para pensar as respostas. Conectar abre a aba Contas, onde você entra com a sua conta. Depois disso, a faixa some sozinha.'),
      example: T('Example: do you have a Claude account? Start with Connect.', 'Exemplo: tem uma conta do Claude? Comece por Conectar.'),
      variants: [
        { when: ['signedOut'], title: T('Your account signed out', 'Sua conta saiu'), text: T('Your AI account signed out, so I cannot answer. Sign in opens the page for you to sign in again. After that, the strip goes away by itself.',
          'A sua conta de IA saiu, então eu não consigo responder. Entrar abre a página para você entrar de novo. Depois disso, a faixa some sozinha.'),
          example: T('Example: changed your password? This is where you sign in again.', 'Exemplo: trocou a senha? Entre de novo por aqui.') },
        { when: ['account'], title: T('A permission is missing', 'Falta uma permissão'), text: T('A computer permission is missing, such as the microphone one. Fix shows where to turn it on. Without it, everything else still works. Once it is on, the strip goes away by itself.',
          'Falta uma permissão do computador, como a do microfone. Resolver mostra onde ligar. Mesmo sem ela, o resto continua funcionando. Depois de ligada, a faixa some sozinha.'),
          example: T('Example: without the microphone, I cannot hear you.', 'Exemplo: sem o microfone, eu não ouço você.') },
      ],
    }),
    step({
      id: 'inicio-ensina', menu: 'inicio', rev: 3, target: '[data-k="teach"]',
      title: T('Teach me', 'Me ensina'),
      text: T('Opens the text box with “Teach me to” already written. Finish it with what you want to learn and send it. I mark where to click, one place at a time, and you do the clicking. Say “done” to move on. To leave, say “stop” or press Esc.',
        'Abre a caixa de texto com “Me ensina a” já escrito. Complete com o que quer aprender e envie. Eu marco na tela onde clicar, um lugar por vez, e quem clica é você. Diga “pronto” para avançar. Para sair, diga “parar” ou aperte Esc.'),
      example: T('Write: “Teach me to take a screenshot on this computer.”', 'Escreva: “Me ensina a tirar um print neste computador.”'),
      variants: [
        { when: ['!claude'], text: T('Here I mark on the screen where to click, one place at a time, so you learn by doing. You cannot use it yet: I need a Claude account, which you connect in Model, in the Accounts tab.',
            'Aqui eu marco na tela onde clicar, um lugar por vez, para você aprender fazendo. Ainda não dá para usar: preciso de uma conta do Claude, que você conecta em Modelo, na aba Contas.') },
        { when: ['!notLite'], text: T('Here I mark on the screen where to click, one place at a time, so you learn by doing. You cannot use it yet: Lite mode is on. To teach, I need it off, in Model.',
            'Aqui eu marco na tela onde clicar, um lugar por vez, para você aprender fazendo. Ainda não dá para usar: o Modo leve está ligado. Para ensinar, eu preciso dele desligado, em Modelo.') },
      ],
      items: ['teach-me'],
    }),
    step({
      id: 'inicio-recentes', menu: 'inicio', rev: 3, target: '#pane-home .group.paged',
      title: T('Recent', 'Recentes'),
      text: T('What you asked and what I did lately, with the time. Two bars mean you asked, a green square means I did it and coral means it did not work. When there are many items, the arrows at the bottom turn the pages.',
        'O que você pediu e o que eu fiz há pouco, com o horário. Duas barras são o que você pediu, quadrado verde é o que eu fiz e coral é o que não deu certo. Quando há muitos itens, as setas embaixo passam as páginas.'),
      example: T('Example: check here if I saved that reminder.', 'Exemplo: confira aqui se eu salvei aquele lembrete.'),
      variants: [
        { when: ['!recent', 'account'], text: T('What you ask and what I do shows up here, with the time. It is still empty. The examples are buttons. One click puts the text in the box, and you decide whether to send it.',
          'Aqui aparece o que você pediu e o que eu fiz, com o horário. Ainda está vazio. Os exemplos são botões. Um clique põe o texto na caixa, e você decide se envia.') },
        { when: ['!recent'], text: T('What you ask and what I do shows up here, with the time. It is still empty.',
          'Aqui aparece o que você pediu e o que eu fiz, com o horário. Ainda está vazio.') },
      ],
    }),
    step({
      id: 'topo-atualizar', menu: 'inicio', rev: 3, page: null, target: '#side-update', when: ['updater'],
      title: T('Check for updates', 'Buscar atualização'),
      text: UPDATE,
      example: T('Example: use it when you want to know if something new is out.', 'Exemplo: use quando quiser saber se saiu algo novo.'),
      variants: [{ when: ['!updateIdle'], title: T('Update', 'Atualizar'), text: UPDATE }],
      items: ['update-click'],
    }),

    // Memory
    step({
      id: 'memoria-guardar', menu: 'memoria', rev: 3, target: '#remember-box',
      title: T('Save a memory', 'Guardar uma lembrança'),
      open: T('In this menu: what I keep about you and what you promised.', 'Neste menu: o que eu guardo sobre você e o que você prometeu.'),
      text: T('Write something for me to remember and use Save. It is kept right away and shows up in the list below. Made a mistake? The Undo button stays on the screen for 10 minutes. By voice or in the chat, start with “remember that”.',
        'Escreva algo para eu lembrar e use Guardar. Fica salvo na hora e aparece na lista embaixo. Errou? O botão Desfazer fica na tela por 10 minutos. Falando ou na conversa, comece com “guarda que”.'),
      example: T('Say: “Remember that my meeting is every Tuesday.”', 'Diga: “Guarda que a minha reunião é toda terça.”'),
      items: ['memory-facts'],
    }),
    step({
      id: 'memoria-lembro', menu: 'memoria', rev: 3, target: '#facts-box',
      title: T('What I remember', 'O que lembro'),
      text: T('What you told me and I kept so I can help better. The bin beside each line forgets just that one, after Confirm. Is a line cut short? Click it to read it all. With many items, a search box shows up.',
        'O que você me contou e eu guardei para ajudar melhor. A lixeira ao lado de cada linha esquece só aquela, depois de Confirmar. Linha cortada? Clique nela para ler inteira. Com muitos itens, aparece uma busca.'),
      example: T('Example: did your schedule change? First forget the old line, then save the new one.',
        'Exemplo: mudou de horário? Esqueça a linha antiga e guarde a nova.'),
      variants: [
        { when: ['!facts', 'account'], text: T('What I keep about you goes here. It is still empty. The examples are buttons. One click puts the text in the field above, and you decide whether to save it.',
          'Aqui fica o que eu guardo sobre você. Ainda está vazio. Os exemplos são botões. Um clique põe o texto no campo de cima, e você decide se guarda.'),
          example: T('Example: save how you like to be called.', 'Exemplo: guarde como você gosta de ser chamado.') },
        { when: ['!facts'], text: T('What I keep about you goes here. It is still empty.', 'Aqui fica o que eu guardo sobre você. Ainda está vazio.'),
          example: T('Example: save how you like to be called.', 'Exemplo: guarde como você gosta de ser chamado.') },
      ],
      items: ['memory-facts'],
    }),

    // Abilities
    step({
      id: 'recursos-habilidades', menu: 'recursos', rev: 3, page: 'abilities:skills', target: '#ab-panel .blank, #ab-panel:not(:has(.blank))',
      title: T('Skills', 'Habilidades'),
      open: T('In this menu: what I learned, the apps I use and my routines.', 'Neste menu: o que eu aprendi, os apps que uso e minhas rotinas.'),
      text: T('Tasks I learned to repeat your way. View opens the written steps. Remove deletes the skill, after Confirm. I can also install one from a link, and I ask first.',
        'Tarefas que eu aprendi a repetir do seu jeito. Ver abre o passo a passo escrito. Remover apaga a habilidade, depois de Confirmar. Também posso instalar uma por um link, e pergunto antes.'),
      example: T('Say, after something works: “Remember how to do this.”', 'Diga, depois que algo der certo: “Lembra como fazer isso.”'),
      variants: [
        { when: ['!skills', 'account'], text: T('Tasks I learn to repeat your way go here. It is still empty. The example is a button: it puts the text in the box, and you decide whether to send it. Each task will have View, to read the steps, and Remove.',
          'Aqui ficam as tarefas que eu aprendo a repetir do seu jeito. Ainda está vazio. O exemplo é um botão: ele põe o texto na caixa, e você decide se envia. Cada tarefa terá Ver, para ler os passos, e Remover.') },
        { when: ['!skills'], text: T('Tasks I learn to repeat your way go here. It is still empty. Each task will have View, to read the steps, and Remove.',
          'Aqui ficam as tarefas que eu aprendo a repetir do seu jeito. Ainda está vazio. Cada tarefa terá Ver, para ler os passos, e Remover.') },
      ],
    }),
    step({
      id: 'recursos-agendadas', menu: 'recursos', rev: 3, page: 'abilities:routines', target: '#ab-panel > .group:last-child',
      title: T('Scheduled jobs', 'Tarefas agendadas'),
      text: T('Work I do by myself at set times, with this computer on. Run now does it now, Pause holds it and Remove deletes it. The line shows the next time and how the last one went.',
        'Trabalhos que eu faço sozinho na hora marcada, neste computador ligado. Rodar faz agora, Pausar suspende e Remover apaga. A linha mostra a próxima vez e como foi a última.'),
      example: T('Say: “Every Monday at 9, look up news in my field.”', 'Diga: “Toda segunda às 9, pesquisa notícias do meu setor.”'),
      variants: [
        { when: ['!jobs', 'account'], text: T('Work I do by myself at set times, with this computer on. There is none yet. The examples are buttons. One click puts the text in the box, and you decide whether to send it. Each will have Run now, Pause and Remove.',
          'Trabalhos que eu faço sozinho na hora marcada, com este computador ligado. Ainda não há nenhum. Os exemplos são botões. Um clique põe o texto na caixa, e você decide se envia. Cada um terá Rodar, Pausar e Remover.') },
        { when: ['!jobs'], text: T('Work I do by myself at set times, with this computer on. There is none yet. Each will have Run now, Pause and Remove.',
          'Trabalhos que eu faço sozinho na hora marcada, com este computador ligado. Ainda não há nenhum. Cada um terá Rodar, Pausar e Remover.') },
      ],
      items: ['scheduled-jobs'],
    }),

    // Model: what a switch opens comes right after it, and only while it's on
    step({
      id: 'modelo-padrao', menu: 'modelo', rev: 3, page: 'model:default', target: '[data-k="model"], #model-panel .strip',
      title: T('Main AI', 'IA principal'),
      open: T('In this menu: which artificial intelligence answers you.', 'Neste menu: qual inteligência artificial responde a você.'),
      text: T('The intelligence that thinks up my answers. Pick from the list which one to use day to day. Only those from accounts you connected, in the Accounts tab, show up.',
        'A inteligência que pensa as minhas respostas. Escolha na lista qual usar no dia a dia. Só aparecem as das contas que você conectou, na aba Contas.'),
      example: T('Example: pick the best one from the account you already pay for.', 'Exemplo: escolha a melhor da conta que você já paga.'),
      variants: [
        { when: ['!account'], text: T('The intelligence that thinks up my answers. The list shows up here once you connect an account. You do that in the Accounts tab, right beside this one.',
          'A inteligência que pensa as minhas respostas. A lista aparece aqui depois que você conectar uma conta. Isso se faz na aba Contas, logo aqui do lado.') },
      ],
      items: ['models-accounts'],
    }),
    step({
      id: 'modelo-esforco', menu: 'modelo', rev: 3, page: 'model:default', target: '[data-k="effort_default"]', when: ['effort'],
      title: T('Effort', 'Esforço'),
      text: T('How much I think before I answer. Higher thinks better, but takes longer and uses more of your account limit. Drag the dot. This same bar shows up for other AIs.',
        'Quanto eu penso antes de responder. Mais alto pensa melhor, mas demora mais e gasta mais do limite da sua conta. Arraste a bolinha. Esta mesma barra aparece em outras IAs.'),
      example: T('Example: use High for a contract and Low for a quick question.', 'Exemplo: use Alto para um contrato e Baixo para uma dúvida rápida.'),
      items: ['effort'],
    }),
    step({
      id: 'modelo-leve', menu: 'modelo', rev: 3, page: 'model:default', target: '[data-k="lite"]',
      title: T('Lite mode', 'Modo leve'),
      text: T('Good for small AIs, like the ones that run on your computer. I only talk, keep your list, open things and search the web. I do not see the screen, change files, draw or teach. It starts off.',
        'Bom para IAs pequenas, como as que rodam no seu computador. Eu só converso, cuido da sua lista, abro coisas e pesquiso na internet. Não vejo a tela, não mexo em arquivos, não desenho e não ensino. Vem desligado.'),
      example: T('Example: turn it on if the AI on your computer is a small one.', 'Exemplo: ligue se a IA do seu computador for pequena.'),
      items: ['lite-mode'],
    }),
    step({
      id: 'modelo-contas', menu: 'modelo', rev: 3, page: 'model:accounts', target: '#model-panel .group',
      title: T('Accounts', 'Contas'),
      text: T('These are the AI companies I can use. Sign in opens the company page, so you can use your account. Add key is for people with an access code, which may be billed by use. Change key, Remove and Sign out change that later.',
        'Estas são as empresas de IA que eu posso usar. Entrar abre a página da empresa, para você usar a sua conta. Adicionar chave é para quem tem um código de acesso, que pode ser cobrado por uso. Trocar chave, Remover e Sair mudam isso depois.'),
      example: T('Example: with a Claude account, sign in at Anthropic.', 'Exemplo: com uma conta do Claude, entre em Anthropic.'),
      items: ['models-accounts'],
    }),
    step({
      id: 'modelo-contas-locais', menu: 'modelo', rev: 3, page: 'model:accounts:ollama', target: '[data-k="local:connect:ollama"], [data-k="local:remove:ollama"]',
      title: T('Ollama', 'Ollama'),
      text: T('A free program that runs the AI on your own computer, without sending the chat out. Install and open Ollama first. Then Connect shows its models in the Main AI tab.',
        'Programa gratuito que roda a IA no seu próprio computador, sem mandar a conversa para fora. Instale e abra o Ollama antes. Depois, Conectar mostra os modelos dele na aba IA principal.'),
      example: T('Example: good for texts that must not leave the computer.', 'Exemplo: bom para textos que não podem sair do computador.'),
      items: ['local-models'],
    }),
    step({
      id: 'modelo-contas-lmstudio', menu: 'modelo', rev: 3, page: 'model:accounts:lmstudio', target: '[data-k="local:connect:lmstudio"], [data-k="local:remove:lmstudio"]',
      title: T('LM Studio', 'LM Studio'),
      text: T('Another program that runs the AI on your computer, with a screen to download models. Open LM Studio first. Then use Connect.',
        'Outro programa que roda a IA no seu computador, com uma tela para baixar modelos. Abra o LM Studio antes. Depois, use Conectar.'),
      example: T('Example: use it if you prefer to pick models on a screen.', 'Exemplo: use se preferir escolher modelos em uma tela.'),
      items: ['local-models'],
    }),
    step({
      id: 'modelo-contas-servidor', menu: 'modelo', rev: 3, page: 'model:accounts:local-add', target: '[data-k="addkey:local-add"]',
      title: T('Another server', 'Outro servidor'),
      text: T('For people with an AI on another computer. Add server asks for a name, the address and a password, if there is one. The switch about images is for an AI that understands photos. If this means nothing to you, feel free to skip it.',
        'Para quem tem uma IA em outro computador. Adicionar servidor pede um nome, o endereço e uma senha, se houver. A chavinha das imagens é para IA que entende fotos. Se isso não diz nada para você, pode pular.'),
      example: T('Example: your company tech team gives you the address.', 'Exemplo: a equipe de tecnologia da empresa passa o endereço.'),
      items: ['local-models'],
    }),
    step({
      id: 'modelo-avancado', menu: 'modelo', rev: 3, page: 'model:advanced', target: '#tab-advanced',
      title: T('Advanced', 'Avançado'),
      text: T('Three options for those who want to adjust more: AI per task, Helpers and Backup AI. They all start off, and I work fine without them.',
        'Três opções para quem quer ajustar mais: IA por tarefa, Ajudantes e IA reserva. Todas vêm desligadas, e eu funciono bem sem elas.'),
      example: T('Example: just starting? Feel free to skip this tab.', 'Exemplo: está começando? Pode pular esta aba.'),
      variants: [
        { when: ['!account'], text: T('Three options for those who want to adjust more: AI per task, Helpers and Backup AI. They are greyed out because no AI is connected yet. I work fine without them.',
          'Três opções para quem quer ajustar mais: IA por tarefa, Ajudantes e IA reserva. Estão apagadas porque ainda não há uma IA conectada. Eu funciono bem sem elas.') },
      ],
    }),
    step({
      id: 'modelo-hibrido', menu: 'modelo', rev: 3, page: 'model:advanced', target: '[data-k="hybrid"]', when: ['account'],
      title: T('AI per task', 'IA por tarefa'),
      text: T('Uses a fast AI to chat and another for each heavy job. It starts off. When you turn it on, Adjust shows up and opens the choices by kind of job.',
        'Usa uma IA rápida para conversar e outra para cada trabalho pesado. Vem desligada. Ao ligar, aparece Ajustar, que abre as escolhas por tipo de tarefa.'),
      example: T('Say, for one request only: “Use Opus for this.”', 'Diga, em um pedido só: “Usa o Opus para isto.”'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-hibrido-todas', menu: 'modelo', rev: 3, page: 'model:hybrid', target: '[data-k="heavyall"]', when: ['hybridOn'],
      title: T('Set all jobs to', 'Definir todas como'),
      text: T('Puts the same AI on all heavy jobs at once. Then, if you like, change one or another in the lines below.',
        'Põe a mesma IA em todas as tarefas pesadas de uma vez. Depois, se quiser, troque uma ou outra nas linhas de baixo.'),
      example: T('Example: pick the strongest here and adjust only Web research.', 'Exemplo: escolha o mais forte aqui e ajuste só Pesquisa na web.'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-hibrido-codigo', menu: 'modelo', rev: 3, page: 'model:hybrid', target: '[data-k="heavy_code"]', when: ['hybridOn'],
      title: T('Coding and commands', 'Código e comandos'),
      text: T('Which AI handles programming and running commands on the computer.', 'Qual IA cuida de programar e de rodar comandos no computador.'),
      example: T('Say: “Make a simple page with my menu.”', 'Diga: “Cria uma página simples com o meu cardápio.”'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-hibrido-computador', menu: 'modelo', rev: 3, page: 'model:hybrid', target: '[data-k="heavy_computer"]', when: ['hybridOn'],
      title: T('Computer use', 'Uso do computador'),
      text: T('Which AI handles working in other apps for you, such as filling in screens.',
        'Qual IA cuida de mexer nos outros apps por você, como preencher telas.'),
      example: T('Say: “Fill in this form with my details.”', 'Diga: “Preenche este formulário com os meus dados.”'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-hibrido-web', menu: 'modelo', rev: 3, page: 'model:hybrid', target: '[data-k="heavy_web"]', when: ['hybridOn'],
      title: T('Web research', 'Pesquisa na web'),
      text: T('Which AI handles searching the internet and reading the pages.', 'Qual IA cuida de procurar na internet e ler as páginas.'),
      example: T('Say: “Compare three hotels in Recife.”', 'Diga: “Compara três hotéis em Recife.”'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-hibrido-desenho', menu: 'modelo', rev: 3, page: 'model:hybrid', target: '[data-k="heavy_draw"]', when: ['hybridOn'],
      title: T('Drawing', 'Desenho'),
      text: T('Which AI handles the explanations drawn on the screen.', 'Qual IA cuida de fazer as explicações desenhadas na tela.'),
      example: T('Say: “Draw how an engine works.”', 'Diga: “Desenha como funciona um motor.”'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-hibrido-agentes', menu: 'modelo', rev: 3, page: 'model:hybrid', target: '[data-k="heavy_agents"]', when: ['hybridOn'],
      title: T('Background agents', 'Agentes em segundo plano'),
      text: T('Which AI handles the long jobs I do while you get on with something else.',
        'Qual IA cuida de fazer os trabalhos longos enquanto você segue com outra coisa.'),
      example: T('Say: “Send an agent to research the 5 best laptops.”', 'Diga: “Manda um agente pesquisar os 5 melhores notebooks.”'),
      items: ['hybrid'],
    }),
    step({
      id: 'modelo-subagentes', menu: 'modelo', rev: 3, page: 'model:advanced', target: '[data-k="subagents"]', when: ['account'],
      title: T('Helpers', 'Ajudantes'),
      text: T('They do long jobs in the background, up to three at once, and report back. They start off. When you turn them on, Adjust shows up and opens the options for each.',
        'Fazem trabalhos longos em segundo plano, até três ao mesmo tempo, e avisam ao terminar. Vêm desligados. Ao ligar, aparece Ajustar, que abre as opções de cada um.'),
      example: T('Example: one does research while another writes.', 'Exemplo: um pesquisa enquanto outro escreve.'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-delegar', menu: 'modelo', rev: 3, page: 'model:crew', target: '[data-k="delegate:ask"]', when: ['helpersOn'],
      title: T('Hand off', 'Delegar'),
      text: T('When I call the helpers. When I ask: only when you say so. On its own too: I pass on long jobs by myself, which uses more of your limit.',
        'Quando eu chamo os ajudantes. Se eu pedir: só quando você mandar. Sozinho também: eu passo tarefas longas por conta própria, o que gasta mais do seu limite.'),
      example: T('Example: start with When I ask.', 'Exemplo: comece com Se eu pedir.'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-explorador', menu: 'modelo', rev: 3, page: 'model:crew', target: '[data-k="crew_scout"]', when: ['helpersOn'],
      title: T('Scout', 'Explorador'),
      text: T('The helper that searches the internet. Pick which AI it uses from the list.',
        'O ajudante que pesquisa na internet. Na lista, escolha qual IA ele usa.'),
      example: T('Say: “Ask Scout for competitor prices.”', 'Diga: “Pede ao Explorador os preços dos concorrentes.”'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-construtor', menu: 'modelo', rev: 3, page: 'model:crew', target: '[data-k="crew_builder"]', when: ['helpersOn'],
      title: T('Builder', 'Construtor'),
      text: T('The helper that makes programs, pages and automations. Pick which AI it uses from the list.',
        'O ajudante que faz programas, páginas e automações. Na lista, escolha qual IA ele usa.'),
      example: T('Say: “Ask Builder for a contact page.”', 'Diga: “Pede ao Construtor uma página de contato.”'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-redator', menu: 'modelo', rev: 3, page: 'model:crew', target: '[data-k="crew_writer"]', when: ['helpersOn'],
      title: T('Writer', 'Redator'),
      text: T('The helper that writes documents, slides and copy. Pick which AI it uses from the list.',
        'O ajudante que escreve documentos, apresentações e textos. Na lista, escolha qual IA ele usa.'),
      example: T('Say: “Ask Writer for a one page proposal.”', 'Diga: “Pede ao Redator uma proposta de uma página.”'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-revisor', menu: 'modelo', rev: 3, page: 'model:crew', target: '[data-k="crew_reviewer"]', when: ['helpersOn', 'reviewer'],
      title: T('Reviewer', 'Revisor'),
      text: T('The helper that checks work and points out mistakes. Pick which AI it uses from the list.',
        'O ajudante que confere o trabalho e aponta erros. Na lista, escolha qual IA ele usa.'),
      example: T('Say: “Ask Reviewer to check this text.”', 'Diga: “Pede ao Revisor para conferir este texto.”'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-organizador', menu: 'modelo', rev: 3, page: 'model:crew', target: '[data-k="crew_tidier"]', when: ['helpersOn', 'tidier'],
      title: T('Tidier', 'Organizador'),
      text: T('The helper that cleans up and puts things in order. Pick which AI it uses from the list.',
        'O ajudante que arruma e põe em ordem. Na lista, escolha qual IA ele usa.'),
      example: T('Say: “Ask Tidier to sort this folder.”', 'Diga: “Pede ao Organizador para arrumar esta pasta.”'),
      items: ['subagents'],
    }),
    step({
      id: 'modelo-reservas', menu: 'modelo', rev: 3, page: 'model:advanced', target: '[data-k="backups"]', when: ['account'],
      title: T('Backup AI', 'IA reserva'),
      text: T('When the main AI reaches its usage limit, I move to the next one and tell you. When the limit resets, I go back. It starts off. When you turn it on, Adjust shows up, where you pick up to two.',
        'Quando a IA principal chega ao limite de uso, eu passo para a próxima e aviso. Quando o limite volta, eu volto também. Vem desligada. Ao ligar, aparece Ajustar, onde você escolhe até duas.'),
      example: T('Example: Claude hit its limit and I carry on with Gemini.', 'Exemplo: o Claude chegou ao limite e eu sigo com o Gemini.'),
      items: ['backups'],
    }),
    step({
      id: 'modelo-primeira-reserva', menu: 'modelo', rev: 3, page: 'model:backups', target: '[data-k="fallback_1"]', when: ['backupsOn'],
      title: T('First backup', 'Primeira reserva'),
      text: T('The AI I try first when the main one stops. Pick one from another account, because the limit is often for the whole account.',
        'A IA que eu tento primeiro quando a principal para. Escolha uma de outra conta, porque o limite costuma ser da conta inteira.'),
      example: T('Example: main one Claude, first backup Gemini.', 'Exemplo: principal Claude, primeira reserva Gemini.'),
      items: ['backups'],
    }),
    step({
      id: 'modelo-segunda-reserva', menu: 'modelo', rev: 3, page: 'model:backups', target: '[data-k="fallback_2"]', when: ['backupsOn'],
      title: T('Second backup', 'Segunda reserva'),
      text: T('The AI I try if the first one stops too. It can be left empty.', 'A IA que eu tento se a primeira também parar. Pode ficar sem nenhuma.'),
      example: T('Example: keep the simplest one here, just so you always get an answer.', 'Exemplo: deixe aqui a mais simples, só para não ficar sem resposta.'),
      items: ['backups'],
    }),

    // Speaking
    step({
      id: 'fala-modo', menu: 'fala', rev: 2, platforms: ['mac'], target: '[data-k="voicemode:classic"]',
      title: T('Voice mode', 'Modo de voz'),
      open: T('In this menu: how I talk, and in which voice.', 'Neste menu: como eu converso e com qual voz.'),
      text: T('It comes set to Classic: I listen, think and answer. Live: we talk in real time with your Google key. It may be charged, and what you say goes to Google.',
        'Vem em Clássico: eu ouço, penso e respondo. Ao vivo: conversa em tempo real com a sua chave do Google. Pode ser cobrado, e a sua fala vai para o Google.'),
      example: T('Example: use Live to plan your week by talking.', 'Exemplo: use Ao vivo para planejar a semana conversando.'),
      variants: [
        { when: ['live', '!geminiKey'], text: T('It is on Live, but the Gemini key is missing. It goes on the Model page, or here, with Gemini as the Voice provider. It may be charged to your Google account.',
            'Está em Ao vivo, mas falta a chave do Gemini. Ela vai na página Modelo ou aqui, com Gemini em Serviço de voz. Pode ser cobrado na sua conta do Google.'),
          example: T('Example: with the key, plan your week by talking.', 'Exemplo: com a chave, planeje a semana conversando.') },
        { when: ['live'], text: T('It is on Live, through Gemini. Google gets what you say and, if I look, your screen, and may use that on the free plan. It may be charged to your Google account.',
            'Está em Ao vivo, pelo Gemini. O Google recebe a sua fala e, se eu olhar, a sua tela, e pode usar isso no plano grátis. Pode ser cobrado na sua conta do Google.') },
      ],
      items: ['live-call', 'gemini-quota'],
    }),
    step({
      id: 'fala-respostas', menu: 'fala', rev: 2, target: '[data-k="replies:text"]',
      title: T('Spoken replies', 'Respostas faladas'),
      text: T('Text only: I answer in writing. Voice and text: I also say it out loud. It comes set to Text only. To speak, I need a voice provider, which is the next option.',
        'Só texto: eu respondo escrevendo. Voz e texto: eu também falo em voz alta. Vem em Só texto. Para falar, eu preciso de um serviço de voz, que é a próxima opção.'),
      example: T('Example: use Voice and text while you cook.', 'Exemplo: use Voz e texto quando estiver cozinhando.'),
      variants: [
        { when: ['speaks', 'studio', '!studioOk', '!studioBusy'], text: T('It is on Voice and text, but VoiceStudio is not ready: for now I only write. See how to fix it under VoiceStudio, further down.',
            'Está em Voz e texto, mas o VoiceStudio não está pronto: por enquanto eu só escrevo. Veja como resolver em VoiceStudio, mais abaixo.'),
          example: T('Example: with VoiceStudio ready, listen to me while you cook.', 'Exemplo: com o VoiceStudio pronto, me ouça enquanto cozinha.') },
        { when: ['speaks'], text: T('It is on Voice and text: I write the answer and say it out loud. Text only: I just write. The voice comes from the voice provider, which is the next option.',
            'Está em Voz e texto: eu escrevo a resposta e também falo em voz alta. Só texto: eu só escrevo. A voz vem do serviço de voz, que é a próxima opção.') },
        { when: ['voiceKey'], text: T('It is on Text only: I answer in writing. Voice and text: I also say it out loud, in the voice of the provider picked in the next option.',
            'Está em Só texto: eu respondo escrevendo. Voz e texto: eu também falo em voz alta, com a voz do serviço marcado na próxima opção.') },
      ],
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-servico', menu: 'fala', rev: 2, target: '[data-k="tts:fish"]',
      title: T('Voice provider', 'Serviço de voz'),
      text: PROVIDERS,
      example: T('Example: to pay nothing, install VoiceStudio.', 'Exemplo: para não pagar, instale o VoiceStudio.'),
      variants: [
        // On VoiceStudio already: nothing to tell anyone to install.
        { when: ['live', 'studio'], text: PROVIDERS_LIVE, example: OTHER_VOICE },
        { when: ['live'], text: PROVIDERS_LIVE },
        { when: ['studio'], text: PROVIDERS, example: OTHER_VOICE },
      ],
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-studio', menu: 'fala', rev: 2, target: '[data-k="voicestudio_check"]', when: ['studio'],
      title: T('VoiceStudio', 'VoiceStudio'),
      text: T('The VoiceStudio app is not ready on this computer, and this line says why. If you do not have it yet, install it. Then open it and use Check again. Until then, I answer in writing.',
        'O app VoiceStudio não está pronto neste computador, e esta linha diz o motivo. Se você ainda não tem o app, instale. Depois, abra o app e use Tentar de novo. Até lá, eu respondo por escrito.'),
      example: T('Example: did I lose my voice? See the note on this line.', 'Exemplo: fiquei sem voz? Veja o aviso desta linha.'),
      variants: [
        { when: ['studioOk'], text: T('Says if the VoiceStudio app is open and ready on this computer. It is ready now. If I stop speaking one day, open the app and use Check again.',
            'Diz se o app VoiceStudio está aberto e pronto neste computador. Agora está pronto. Se um dia eu parar de falar, abra o app e use Tentar de novo.') },
        { when: ['studioBusy'], text: T('Says if the VoiceStudio app is open and ready on this computer. I am checking that now. If it is not, open the app and use Check again.',
            'Diz se o app VoiceStudio está aberto e pronto neste computador. Estou verificando isso agora. Se não estiver, abra o app e use Tentar de novo.') },
      ],
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-studio-voz', menu: 'fala', rev: 2, target: '[data-k="studiovoice"]', when: ['studio', 'studioOk'],
      title: T('Voice for {name}', 'Voz do {name}'),
      text: T('Pick one of the voices you saved in VoiceStudio. It comes set to Engine default, the voice that is already in the app. Each of my looks can have its own.',
        'Escolha uma das vozes que você salvou no VoiceStudio. Vem em Padrão do motor, a voz que já existe no app. Cada visual meu pode ter a sua.'),
      example: T('Example: record a voice there and pick it here.', 'Exemplo: grave uma voz lá e escolha aqui.'),
      variants: [
        { when: ['!studioVoices'], text: T('You have no saved voices in VoiceStudio yet, so I use Engine default, the voice that is already in the app. Save one there and use Check again: it shows up here. Each of my looks can have its own.',
            'Você ainda não tem vozes salvas no VoiceStudio, então eu uso Padrão do motor, a voz que já existe no app. Salve uma lá e use Tentar de novo: ela aparece aqui. Cada visual meu pode ter a sua.') },
      ],
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-studio-quanto', menu: 'fala', rev: 2, target: '[data-k="studiospeak:short"]', when: ['studio'],
      title: T('How much it speaks', 'Quanto falar'),
      text: T('VoiceStudio takes a while to make the voice: pick how much I say. Short: just the beginning. Medium: a little more. Everything: the whole answer. It comes set to Short.',
        'O VoiceStudio demora para criar a voz: escolha quanto eu falo. Curto: só o começo. Médio: um pouco mais. Tudo: a resposta inteira. Vem em Curto.'),
      example: T('Example: use Everything to hear a long answer away from the screen.', 'Exemplo: use Tudo para ouvir uma resposta longa longe da tela.'),
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-gemini-voz', menu: 'fala', rev: 2, target: '[data-k="geminivoice"]', when: ['gemini', 'voiceKey'],
      title: T('Voice for {name}', 'Voz do {name}'),
      text: T('Pick one of the 30 Google voices. The word beside the name says what it is like. Each of my looks comes with a voice and keeps the one you pick for it.',
        'Escolha uma das 30 vozes do Google. A palavra ao lado do nome, em inglês, diz o jeito dela. Cada visual meu já vem com uma voz e guarda a que você escolher.'),
      example: T('Example: change the voice and ask me for a joke.', 'Exemplo: troque a voz e me peça para contar uma piada.'),
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-gemini-modelo', menu: 'fala', rev: 2, target: '[data-k^="geminimodel:"]', when: ['gemini', 'voiceKey'],
      title: T('Voice model', 'Modelo de voz'),
      text: T('The engine that makes the voice. Flash Lite answers faster and costs less. Flash sounds better and costs more. It comes set to Flash Lite. The charge goes to your Google account.',
        'É o motor que cria a voz. Flash Lite responde mais rápido e custa menos. Flash tem qualidade melhor e custa mais. Vem em Flash Lite. A cobrança vai para a sua conta do Google.'),
      example: T('Example: for day to day, Flash Lite is enough.', 'Exemplo: para o dia a dia, Flash Lite basta.'),
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-fish-modelo', menu: 'fala', rev: 2, target: '[data-k^="fishmodel:"]', when: ['fish', 'speaks'],
      title: T('Voice model', 'Modelo de voz'),
      text: T('The engine that makes the voice. Drama 3 speaks with more feeling, slower, and costs more. S2.1 Pro is quicker, with light feeling, and costs less. It comes set to Drama 3. The charge goes to your Fish Audio account.',
        'É o motor que cria a voz. Drama 3 fala com mais emoção, mais devagar, e custa mais. S2.1 Pro é mais rápido, com emoção leve, e custa menos. Vem em Drama 3. A cobrança vai para a sua conta da Fish Audio.'),
      example: T('Example: for short answers, use S2.1 Pro.', 'Exemplo: para respostas curtas, use S2.1 Pro.'),
      variants: [
        { when: ['fishFree'], text: T('You have no credit at Fish Audio, so I speak with their free model. After you add credit, open this page again: your pick comes back. Drama 3: more feeling, costs more. S2.1 Pro: quicker, costs less.',
            'Você está sem créditos na Fish Audio, então eu falo com o modelo grátis de lá. Depois de pôr créditos, abra esta página de novo: volta a sua escolha. Drama 3: mais emoção, mais caro. S2.1 Pro: mais rápido, mais barato.'),
          example: T('Example: pick now, for when there is credit.', 'Exemplo: escolha já, para quando houver créditos.') },
      ],
      items: ['spoken-replies'],
    }),
    step({
      id: 'fala-chave', menu: 'fala', rev: 2, target: '#pane-speaking [data-k^="addkey:"]', when: ['!studio'],
      title: T('Fish Audio key', 'Chave Fish Audio'),
      text: T('The access key is a code you create on the Fish Audio site. It links my voice to your account there and is kept safely on this computer. Use Add to paste yours: once it is saved, I start speaking out loud.',
        'A chave de acesso é um código que você cria no site da Fish Audio. Ela liga a minha voz à sua conta de lá e fica guardada com segurança neste computador. Use Adicionar para colar a sua: depois de salva, eu passo a falar em voz alta.'),
      example: T('Example: with no key, I still answer in text.', 'Exemplo: sem chave, eu continuo respondendo por texto.'),
      variants: [
        { when: ['gemini', 'voiceShared'], title: T('Gemini key', 'Chave Gemini'),
          text: T('The access key is a code that links my voice to your Google account. Here I use the same one as the Model page, so there is nothing to do. If you want another just for the voice, it is in Use another.',
            'A chave de acesso é um código que liga a minha voz à sua conta do Google. Aqui eu uso a mesma da página Modelo, então não falta nada. Se quiser outra só para a voz, ela fica em Usar outra.') },
        { when: ['live', 'gemini', 'voiceKey'], title: T('Gemini key', 'Chave Gemini'),
          text: T('The access key is a code that links my voice to your Google account. Yours is already kept safely on this computer. Change puts another in its place. Remove deletes it from here, after you press Confirm. Then I use the Model page’s key or, if there is none, I only write, and Live stops.',
            'A chave de acesso é um código que liga a minha voz à sua conta do Google. A sua já está guardada com segurança neste computador. Trocar põe outra no lugar. Remover apaga a chave daqui, depois de Confirmar. Aí eu uso a chave da página Modelo ou, se não houver, só escrevo, e o Ao vivo para.') },
        { when: ['gemini', 'voiceKey'], title: T('Gemini key', 'Chave Gemini'),
          text: T('The access key is a code that links my voice to your Google account. Yours is already kept safely on this computer. Change puts another in its place. Remove deletes it from here, after you press Confirm. Then I use the Model page’s key or, if there is none, I only write.',
            'A chave de acesso é um código que liga a minha voz à sua conta do Google. A sua já está guardada com segurança neste computador. Trocar põe outra no lugar. Remover apaga a chave daqui, depois de Confirmar. Aí eu uso a chave da página Modelo ou, se não houver, só escrevo.') },
        { when: ['gemini'], title: T('Gemini key', 'Chave Gemini'),
          text: T('The access key is a code you create on the Google AI Studio site. It links my voice to your Google account and is kept safely on this computer. Use Add to paste yours: once it is saved, I start speaking out loud.',
            'A chave de acesso é um código que você cria no site Google AI Studio. Ela liga a minha voz à sua conta do Google e fica guardada com segurança neste computador. Use Adicionar para colar a sua: depois de salva, eu passo a falar em voz alta.') },
        { when: ['voiceKey'], text: T('The access key is a code that links my voice to your Fish Audio account. Yours is already kept safely on this computer. Change puts another in its place. Remove deletes it from here, after you press Confirm. Then I only answer in writing.',
            'A chave de acesso é um código que liga a minha voz à sua conta da Fish Audio. A sua já está guardada com segurança neste computador. Trocar põe outra no lugar. Remover apaga a chave daqui, depois de Confirmar. Aí eu respondo só por escrito.') },
      ],
      items: ['spoken-replies'],
    }),

    // General
    step({
      id: 'geral-idioma', menu: 'geral', rev: 2, target: '[data-k="applang:pt-BR"]',
      title: T('App language', 'Idioma do app'),
      open: T('In this menu: what I may do, and when I start.', 'Neste menu: o que eu posso fazer e quando eu começo.'),
      text: T('The language of my texts, my voice and my answers. To change it, pick Português (Brasil) or English: the whole app switches right away.',
        'É a língua dos meus textos, da minha voz e das minhas respostas. Para mudar, escolha Português (Brasil) ou English: o app inteiro troca na hora.'),
      example: T('Example: in Português (Brasil), this tour switches to Portuguese too.',
        'Exemplo: em English, este tutorial também passa para o inglês.'),
      items: ['app-language'],
    }),
    step({
      id: 'geral-sons', menu: 'geral', rev: 2, target: '[data-k="sound"]',
      title: T('Sound effects', 'Efeitos sonoros'),
      text: T('The short sounds I make, such as alerts. It comes on. Turn the switch off to stop those sounds. My voice stays the same: that is in the Speaking menu.',
        'São os sons curtos que eu faço, como avisos. Vem ligado. Desligue a chavinha para eu ficar sem esses sons. Minha voz não muda: ela fica no menu Fala.'),
      example: T('Example: turn it off before a meeting.', 'Exemplo: desligue antes de uma reunião.'),
      items: ['sounds-login'],
    }),
    step({
      id: 'geral-onde-apareco', menu: 'geral', rev: 2, target: '[data-k="notch:off"]', when: ['notch'],
      title: T('Where I appear', 'Onde eu apareço'),
      text: T('Pick where on the screen I show my answers. Beside the cursor: near the mouse. Capsule: in a strip at the top of the screen. It comes set to Beside the cursor.',
        'Escolha o lugar da tela onde eu mostro as respostas. Ao lado do cursor: perto do mouse. Cápsula: em uma faixa no topo da tela. Vem em Ao lado do cursor.'),
      example: T('Example: pick Capsule if I get in the way near the mouse.',
        'Exemplo: escolha Cápsula se eu atrapalho perto do mouse.'),
      variants: [
        { when: ['notchReal'], text: T('Pick where on the screen I show my answers. Beside the cursor: near the mouse. Capsule: in a strip that drops from the notch, the camera cutout. Notch: inside it, widening sideways. It comes set to Beside the cursor.',
            'Escolha o lugar da tela onde eu mostro as respostas. Ao lado do cursor: perto do mouse. Cápsula: em uma faixa que desce do notch, o recorte da câmera. Notch: dentro dele, abrindo para os lados. Vem em Ao lado do cursor.') },
      ],
      items: ['where-appear'],
    }),
    step({
      id: 'geral-modo-jogo', menu: 'geral', rev: 2, target: '[data-k="gamemode"]', when: ['gameMode'],
      title: T('Game mode', 'Modo jogo'),
      text: T('When a game fills the whole screen, I move to a panel at the edge, out of the way. It comes on and works by itself. Turn the switch off if you would rather I stay put.',
        'Quando um jogo ocupa a tela inteira, eu vou para um painel na borda, sem ficar na frente. Vem ligado e funciona sozinho. Desligue a chavinha se preferir que eu não mude de lugar.'),
      example: T('Example: you open a fullscreen game and I move to the edge.',
        'Exemplo: você abre um jogo em tela cheia e eu passo para a borda.'),
      items: ['game-mode'],
    }),
    step({
      id: 'geral-permitir', menu: 'geral', rev: 2, target: '[data-k="actions"]',
      title: T('Allow file edits and commands', 'Permitir arquivos e comandos'),
      text: T('Lets me change files, run commands and use other apps for you. It comes off: use the switch to turn it on. Once on, Skip Allow prompts shows up right below. Before I delete, send or pay, I ask for your approval, and on a screen about money, at every click.',
        'Deixa eu mexer em arquivos, rodar comandos e usar outros apps por você. Vem desligada: para ligar, use a chavinha. Ligada, mostra logo abaixo a opção Pular pedidos de permissão. Antes de apagar, enviar ou pagar, eu peço a sua aprovação, e em tela de dinheiro, a cada clique.'),
      example: T('Say: “Put the PDFs from Downloads in one folder.”', 'Diga: “Junta os PDFs de Downloads em uma pasta.”'),
      variants: [
        { when: ['actions'], text: T('Lets me change files, run commands and use other apps for you. It is on: use the switch if you want it off. Before I delete, send or pay, I ask for your approval, and on a screen about money, at every click.',
            'Deixa eu mexer em arquivos, rodar comandos e usar outros apps por você. Está ligada: use a chavinha se quiser desligar. Antes de apagar, enviar ou pagar, eu peço a sua aprovação, e em tela de dinheiro, a cada clique.') },
        { when: ['mac'], text: T('Lets me change files, run commands and use other apps for you. It comes off: use the switch to turn it on. Once on, Skip Allow prompts shows up right below. Before I delete, send or pay, I ask for your approval, and on a screen about money, at every click. On a Mac, using other apps also needs the Accessibility permission.',
            'Deixa eu mexer em arquivos, rodar comandos e usar outros apps por você. Vem desligada: para ligar, use a chavinha. Ligada, mostra logo abaixo a opção Pular pedidos de permissão. Antes de apagar, enviar ou pagar, eu peço a sua aprovação, e em tela de dinheiro, a cada clique. No Mac, usar outros apps também pede a permissão de Acessibilidade.') },
      ],
      items: ['files-commands', 'act-in-apps'],
    }),
    step({
      id: 'geral-pular-pedidos', menu: 'geral', rev: 2, target: '[data-k="skipallow"]', when: ['actions'],
      title: T('Skip Allow prompts', 'Pular pedidos de permissão'),
      text: T('I do simple steps without asking. Sending, paying and deleting still need your click. What I always refuse stays refused. It comes off, and I check with you when you turn it on. If in doubt, leave it that way.',
        'Faço passos simples sem perguntar. Enviar, pagar e apagar continuam pedindo o seu clique. O que eu sempre recuso continua recusado. Vem desligada, e eu confirmo com você ao ligar. Na dúvida, deixe assim.'),
      example: T('Example: turn it on if you already know me well and want fewer questions.',
        'Exemplo: ligue se você já me conhece bem e quer menos perguntas.'),
      items: ['skip-allow'],
    }),
    step({
      id: 'geral-aprender', menu: 'geral', rev: 2, target: '[data-k="learnskills"]', when: ['learnSkills'],
      title: T('Learn skills', 'Aprender habilidades'),
      text: T('After a long task that worked, I keep the steps so I can do it better next time. It comes on. What I learn goes to Abilities, in the Skills tab, where you can view or remove it.',
        'Depois de uma tarefa longa que deu certo, eu guardo o passo a passo para repetir melhor na próxima vez. Vem ligada. O que eu aprendo fica em Recursos, na aba Habilidades, e lá você pode ver ou remover.'),
      example: T('Example: I learn how you put together the weekly report.',
        'Exemplo: aprendo como você monta o relatório da semana.'),
      items: ['skills'],
    }),
    step({
      id: 'geral-iniciar-sessao', menu: 'geral', rev: 2, target: '[data-k="login"]', when: ['login'],
      title: T('Open at login', 'Abrir ao iniciar sessão'),
      text: T('I open by myself when you start the computer and sign in. It comes on. Turn the switch off if you would rather open me only when you need me.',
        'Eu abro sozinho quando você liga o computador e entra na sua conta. Vem ligado. Desligue a chavinha se preferir me abrir só quando precisar.'),
      example: T('Example: with it on, I am ready to listen in the morning.',
        'Exemplo: ligado, de manhã eu já estou pronto para ouvir.'),
      items: ['sounds-login'],
    }),
    step({
      id: 'geral-sincronizar', menu: 'geral', rev: 2, target: '[data-k="syncrow"]', when: ['sync'],
      title: T('Sync memory', 'Sincronizar memória'),
      text: T('Takes your reminders and what I remember to another computer of yours. It comes not set up. The Set up button asks for a folder both computers use, such as iCloud Drive, and a passphrase you make up, the same on both computers. Everything there is protected by it.',
        'Leva seus lembretes e o que eu lembro para outro computador seu. Vem sem configurar. O botão Configurar pede uma pasta que os dois usam, como a do iCloud Drive, e uma senha que você inventa, a mesma nos dois computadores. Tudo vai protegido por ela.'),
      example: T('Example: a reminder made at work shows up at home.', 'Exemplo: o lembrete criado no trabalho aparece em casa.'),
      variants: [
        { when: ['syncPaused'], text: T('The exchange with the other computer stopped because a lot would disappear at once. Sync anyway says how many reminders and memories leave every computer, and asks first. Stop ends it and keeps everything here.',
            'A troca com o outro computador parou porque muita coisa sumiria de uma vez. Sincronizar mesmo assim diz quantos lembretes e memórias saem de todos os computadores e pergunta antes. Parar encerra a troca e mantém tudo aqui.') },
        { when: ['syncOn'], text: T('Your reminders and what I remember already go to another computer through the folder shown here. The Stop button ends it: your reminders and memories stay here, and only the folder passphrase is erased from this computer.',
            'Seus lembretes e o que eu lembro já vão para outro computador pela pasta que aparece aqui. O botão Parar encerra a troca: seus lembretes e memórias continuam aqui, e só a senha da pasta é apagada deste computador.') },
      ],
      items: ['sync-memory'],
    }),
    step({
      id: 'geral-ajuda-guia', menu: 'geral', rev: 3, target: '[data-k="setup"]',
      title: T('Setup guide', 'Guia de configuração'),
      text: T('Opens the first-run screens again: language, computer permissions, AI account and voice. At the end, you choose if you also want to see the look, the shortcuts and the second brain. Use it when something is not working or when you change accounts.',
        'Abre de novo as telas do primeiro uso: idioma, permissões do computador, conta de IA e voz. No fim, você escolhe se quer ver também o visual, os atalhos e o segundo cérebro. Use quando algo não funcionar ou quando trocar de conta.'),
      example: T('Example: is the microphone not working? Check the permissions here.',
        'Exemplo: o microfone não funciona? Reveja as permissões aqui.'),
      items: ['help-links'],
    }),
    step({
      id: 'geral-ajuda-tutorial', menu: 'geral', rev: 2, target: '[data-k="tour"]',
      title: T('Guided tour', 'Tutorial guiado'),
      text: T(`This is the tour you are taking now, of the ${TOURED.en} menus; the rest is in "What Balu does". Come back to it here any time: you can go on from where you stopped or pick a single menu from the index.`,
        `É este passeio que você está vendo, pelos menus ${TOURED.pt}; o resto está em "O que o Balu faz". Quando quiser, volte por aqui: dá para continuar de onde parou ou escolher só um menu no índice.`),
      example: T('Example: forgot what an option does? See just its menu again.',
        'Exemplo: esqueceu para que serve uma opção? Reveja só o menu dela.'),
      items: ['tour'],
    }),
    step({
      id: 'geral-ajuda-catalogo', menu: 'geral', rev: 2, target: '[data-k="catalog"]',
      title: T('What Balu does', 'O que o Balu faz'),
      text: T('Opens a list of everything you can ask me, with search. Each item says where it is and, when you can ask by voice, what to say. Good for finding ideas and clearing up doubts after the tour.',
        'Abre uma lista de tudo o que você pode me pedir, com busca. Cada item diz onde fica e, quando dá para pedir por voz, o que dizer. Serve para descobrir ideias e tirar dúvidas depois do tutorial.'),
      example: T('Example: search “email” to see what I can do with it.',
        'Exemplo: procure “e-mail” para ver o que eu faço com ele.'),
    }),
    step({
      id: 'geral-ajuda-atualizacao', menu: 'geral', rev: 3, target: '[data-k="update"]', when: ['updateIdle'],
      title: T('Check for updates', 'Buscar atualização'),
      text: T('Looks online for a new version of the app and answers right here. It is the same as the button below the menu. If there is a new version, Update shows up there, for you to install when you want. Nothing installs by itself.',
        'Procura na internet uma versão nova do app e responde aqui mesmo. É igual ao botão que fica embaixo do menu. Se houver versão nova, Atualizar aparece lá, para você instalar quando quiser. Nada é instalado sozinho.'),
      example: T('Example: want to know if there is something new? Check here.',
        'Exemplo: quer saber se já saiu novidade? Procure por aqui.'),
    }),
    step({
      id: 'geral-ajuda-registros', menu: 'geral', rev: 2, target: '[data-k="logs"]',
      title: T('Open support files', 'Abrir arquivos de suporte'),
      text: T('Opens the folder with the technical history of what I did on this computer. You do not need it day to day. It helps when someone is fixing a problem with you.',
        'Abre a pasta com o histórico técnico do que eu fiz neste computador. No dia a dia você não precisa dela. Serve quando alguém está ajudando você a resolver um problema.'),
      example: T('Example: support asks for “the logs”: they are here.', 'Exemplo: o suporte pede “os registros”: eles estão aqui.'),
      items: ['help-links'],
    }),
    step({
      id: 'geral-ajuda-diagnostico', menu: 'geral', rev: 2, target: '[data-k="diagnostics"]',
      title: T('Save diagnostics', 'Salvar diagnóstico'),
      text: T('Creates a file with details about the app and the computer, for you to send to whoever helps you. It includes the history of what I did, with the passwords saved in the app erased. It leaves only if you send it. If an error happens, Copy last error shows up here too.',
        'Cria um arquivo com informações do app e do computador, para você enviar a quem ajuda. Inclui o histórico do que eu fiz, com as senhas salvas no app apagadas. Só sai daqui se você enviar. Se der um erro, surge aqui também Copiar último erro.'),
      example: T('Example: something failed? Save it and send it to support.', 'Exemplo: algo falhou? Salve e mande para o suporte.'),
      variants: [
        { when: ['problem'], text: T('Creates a file with details about the app and the computer, for you to send to whoever helps you. It includes the history of what I did, with the passwords saved in the app erased. It leaves only if you send it.',
            'Cria um arquivo com informações do app e do computador, para você enviar a quem ajuda. Inclui o histórico do que eu fiz, com as senhas salvas no app apagadas. Só sai daqui se você enviar.') },
      ],
      items: ['help-links'],
    }),
    step({
      id: 'geral-ajuda-codigo', menu: 'geral', rev: 2, target: '[data-k="source"]',
      title: T('Source code', 'Código-fonte'),
      text: T('Opens in the browser the public page with the code of this app, which is open. It is for people who program and want to see how I was made. If that is not you, feel free to ignore it.',
        'Abre no navegador a página pública com o código deste app, que é aberto. É para quem programa e quer ver como eu fui feito. Se não é o seu caso, pode ignorar.'),
      example: T('Example: send the address to a friend who programs.', 'Exemplo: mande o endereço a um amigo que programa.'),
      items: ['help-links'],
    }),
    step({
      id: 'geral-ajuda-copiar-erro', menu: 'geral', rev: 2, target: '[data-k="copy-problem"]', when: ['problem'],
      title: T('Copy last error', 'Copiar último erro'),
      text: T('Copies the full message of the last error, for you to paste in an email or chat when asking for help. It only shows up after an error happens.',
        'Copia a mensagem completa do último erro, para você colar em um e-mail ou conversa pedindo ajuda. Só aparece depois que algum erro acontece.'),
      example: T('Example: paste the text in your chat with support.', 'Exemplo: cole o texto na conversa com o suporte.'),
    }),

    // The big window: Conversation
    step({
      id: 'grande-mensagens', menu: 'g-conversa', rev: 3, target: '#chat-scroll',
      title: T('Messages', 'Mensagens'),
      open: T('On this page: all that was said and done, in order.', 'Nesta página: tudo o que foi dito e feito, em ordem.'),
      text: T('Each bubble shows who spoke and the time. What you say by voice and what your flows find show up written here too. Scroll up to see the start. The New messages button goes back to the end.',
        'Cada balão mostra quem falou e a hora. O que você fala por voz e o resultado dos fluxos também aparecem escritos aqui. Role para cima para ver o começo. O botão Mensagens novas volta para o fim.'),
      example: T('Example: copy from here a text I wrote for you.', 'Exemplo: copie daqui um texto que eu escrevi para você.'),
      variants: [
        // Nothing said yet: the examples, or, with no AI to answer, the notice that takes you to sign in or to connect one
        // (the page asks for the sign in first).
        { when: ['!chats', 'signedOut'], text: T('Messages show up here, with who spoke and the time. To start, the account of the AI you picked needs you to sign in again: the Sign in button on this page takes you to it.',
            'Aqui aparecem as mensagens, com quem falou e a hora. Para começar, a conta da IA que você escolheu precisa que você entre de novo: o botão Entrar desta página leva até lá.'),
          example: T('Example: sign in and come back here to talk to me.', 'Exemplo: entre na conta e volte aqui para falar comigo.') },
        { when: ['!chats', '!account'], text: T('Messages show up here, with who spoke and the time. To start, I need an AI: the Connect button on this page takes you to it.',
            'Aqui aparecem as mensagens, com quem falou e a hora. Para começar, eu preciso de uma IA: o botão Conectar desta página leva até lá.'),
          example: T('Example: connect one and come back here to talk to me.', 'Exemplo: conecte uma e volte aqui para falar comigo.') },
        { when: ['!chats'], text: T('Messages show up here, with who spoke and the time. What you say by voice shows up written too. One click on an example puts its text in the field, and you decide whether to send it.',
            'Aqui aparecem as mensagens, com quem falou e a hora. O que você fala por voz também aparece escrito. Um clique num exemplo põe o texto no campo, e você decide se envia.'),
          example: T('Example: click one, change a word and send it.', 'Exemplo: clique em um, troque uma palavra e envie.') },
      ],
      items: ['dash-chat'],
    }),

    // The big window: Flows
    step({
      id: 'grande-fluxo-lista', menu: 'g-fluxos', rev: 3, target: '[data-k="flow-list"]',
      title: T('Your flows', 'Seus fluxos'),
      open: T('On this page: tasks with several steps that I repeat for you.', 'Nesta página: tarefas de vários passos que eu repito para você.'),
      text: T('Each flow shows its name, when it runs and if it is a Draft, Active or Paused. The steps come below. Those that change something say “asks for approval”.',
        'Cada fluxo mostra o nome, quando roda e se é Rascunho, Ativo ou Pausado. Embaixo vêm os passos. Os que mudam algo dizem “pede aprovação”.'),
      example: T('Example: a draft does nothing until you approve it.', 'Exemplo: um rascunho não faz nada até você aprovar.'),
      variants: [
        { when: ['!flows'], text: T('The flows you create show up here, with name, day and steps. There are none yet. Each starts as a Draft and only runs after you approve it.',
            'Os fluxos que você criar aparecem aqui, com nome, dia e passos. Ainda não há nenhum. Cada um nasce como Rascunho e só roda depois do seu Aprovar.') },
      ],
      items: ['flows'],
    }),
    step({
      id: 'grande-fluxo-resultado', menu: 'g-fluxos', rev: 3, target: '[data-k^="flow-result:"]', when: ['flowResult'],
      title: T('Last result', 'Último resultado'),
      text: T('What the flow found or wrote last time. The first lines show, and See all shows the rest. Open in Conversation takes you to the full message. If it did not work, the reason is here.',
        'O que o fluxo encontrou ou escreveu na última vez. Aparecem as primeiras linhas, e Ver tudo mostra o resto. Abrir na Conversa leva à mensagem inteira. Se não deu certo, o motivo fica aqui.'),
      example: T('Example: read today’s email summary here.', 'Exemplo: leia aqui o resumo dos e-mails de hoje.'),
      items: ['flows'],
    }),
  ];

  // Pages, menu items and tools that need no catalog item, with the reason.
  const exceptions = [
    { kind: 'tray', id: 'status', why: { en: 'A disabled line that only shows what Balu is doing; nothing to do with it.' } },
    { kind: 'tools', id: 'plan', why: { en: "A background agent's internal step list, never asked for by the person." } },
    { kind: 'tools', id: 'finish', why: { en: "A background agent's internal final report; the person sees it as part of Background agents." } },
  ];

  const ui = {
    start: T('Start', 'Começar'),
    notNow: T('Not now', 'Agora não'),
    skipPart: T('Skip this menu', 'Pular este menu'),
    next: T('Next', 'Próximo'),
    nextMenu: T('Next: {0}', 'Próximo: {0}'),
    back: T('Back', 'Voltar'),
    finish: T('Finish', 'Concluir'),
    close: T('Close', 'Fechar'),
    stepOf: T('{0} of {1}', '{0} de {1}'), // after the menu's name
    resume: T('Continue at {2}, {0} of {1}', 'Continuar em {2}, {0} de {1}'),
    menus: T('Menus', 'Menus'),
    menuSteps: T('{0} steps', '{0} passos'),
    menuOneStep: T('1 step', '1 passo'),
    seen: T('seen', 'visto'),
    restart: T('Start from the beginning', 'Começar do início'),
    seeAll: T('See the tour', 'Ver o tutorial'),
    onlyNew: T("Only what's new", 'Ver só o que é novo'),
    skip: T('Skip', 'Pular'),
    later: T('See later', 'Ver depois'),
    hint: T('General > Help has the Guided tour, and the rest is in "What Balu does".',
      'O Tutorial guiado está em Geral > Ajuda, e o resto em "O que o Balu faz".'),
    welcome: T(`Want a tour of the ${TOURED.en} menus? Stop whenever you like; the rest is in "What Balu does".`,
      `Quer um passeio pelos menus ${TOURED.pt}? Pare quando quiser; o resto está em "O que o Balu faz".`),
    searchPlaceholder: T('Search, like "reminder" or "screenshot"', 'Buscar, como "lembrete" ou "print"'),
    noResults: T('Not found. Try another word or ask Balu: "can you…?"', 'Não achei. Tente outra palavra ou pergunte ao Balu: "você consegue…?"'),
    seeInTour: T('See in tutorial', 'Ver no tutorial'),
    openCatalog: T('See the rest in What Balu does', 'Ver o resto em O que o Balu faz'),
    tryIt: T('Try it (uses your AI model)', 'Experimentar (usa seu modelo de IA)'),
    tryNoModel: T('Connect an AI model in Model to try this.', 'Conecte um modelo de IA em Modelo para experimentar.'),
    tryOffline: T("There's no internet right now, so this can't be tried.", 'Sem internet agora, então não dá para experimentar.'),
    off: T("It's off. Turn it on in {0}.", 'Está desligado. Ligue em {0}.'),
    offPlain: T("It's off.", 'Está desligado.'),
    lite: T('With Lite mode on, some things are turned off.', 'Com o Modo leve, algumas coisas ficam desligadas.'),
    noHotkeysKeys: T('Set the keys in your system settings (see Shortcuts).', 'Configure as teclas nas preferências do sistema (veja Atalhos).'),
    whereLabel: T('Where', 'Onde fica'),
    sayLabel: T('Say: {0}', 'Diga: {0}'),
    catalogTitle: T('What Balu does', 'O que o Balu faz'),
    tourTitle: T('Guided tour', 'Tutorial guiado'),
    newItems: T('New in the tutorial: {0} items', 'Novo no tutorial: {0} itens'),
    newOneItem: T('New in the tutorial: 1 item', 'Novo no tutorial: 1 item'),
    // Read by panel/tour.js too (its UI_KEYS).
    onlyShowing: T("I'm only showing you around. To change an option, close with the X, then pick up where you left off.",
      'Aqui eu só mostro. Para mudar uma opção, feche no X e depois continue de onde parou.'),
    litPress: T('Nothing changes during the tour. Close with the X to use this option.', 'Durante o tutorial nada muda. Feche no X para usar esta opção.'),
    closeTour: T('Close the tutorial', 'Fechar o tutorial'),
    updated: T(`Balu was updated. Want a tour of the ${TOURED.en} menus (the rest is in "What Balu does")?`,
      `O Balu foi atualizado. Quer um passeio pelos menus ${TOURED.pt} (o resto está em "O que o Balu faz")?`),
    searchLabel: T('Search what Balu does', 'Buscar no que o Balu faz'),
    tryNoClaude: T('Connect Claude in Model to try this.', 'Conecte o Claude em Modelo para experimentar.'),
    keys: T('your keys', 'suas teclas'),
  };

  // The condition and key placeholder names documented at the top, for the runtime and the test.
  const conditions = ['snap', 'circle', 'hotkeys', 'wake', 'hands', 'notLite', 'bridge', 'gameMode', 'notch', 'updater', 'live', 'claude',
    'actions', 'problem', 'login', 'learnSkills', 'sync', 'syncOn', 'syncPaused', 'updateIdle', 'notchReal', 'mac',
    'geminiKey', 'speaks', 'fish', 'gemini', 'studio', 'voiceKey', 'voiceShared', 'fishFree', 'studioOk', 'studioBusy', 'studioVoices',
    'facts', 'chats', 'flows', 'flowResult',
    'account', 'signedOut', 'strip', 'recent', 'skills', 'jobs', 'effort', 'hybridOn', 'helpersOn', 'backupsOn', 'reviewer', 'tidier'];
  const keys = ['talk', 'write', 'snap', 'list', 'pause', 'highlight', 'summon'];

  globalThis.BALU_TUTORIAL = { REV: 3, conditions, keys, themes, items, menus, steps, exceptions, ui };
})();
