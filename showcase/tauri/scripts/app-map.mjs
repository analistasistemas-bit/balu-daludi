// Writes showcase/i18n/app-map.js: where every page, tab and control of the app is, read off the screens themselves.
//   node showcase/tauri/scripts/app-map.mjs           writes the file (about a minute, needs Google Chrome)
//   node showcase/tauri/scripts/app-map.mjs --check   compares and says what changed
// The panel and the big window open in a real Chrome with their preview data, in every situation below, on the three
// systems and in the two languages; the icon's menu is read from menu() in sidekick.mjs. Only what a person SEES is a
// place: a name only a screen reader says never enters a path (the entry says so in `unseen`).
// tutorial.js takes its places from this file, so nothing here reads its item texts: only the steps' targets.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url)); // showcase/
export const COMMAND = 'node showcase/tauri/scripts/app-map.mjs';

// ---------- the situations ----------
// Each one is a preview address (panel.js and dashboard.js preview()) or a change to its state (PATCH, in the page).
// The words finish "it only shows …"; `on` names the switch by its place in the map, so its name never goes stale.
const PANEL = [
  ['base'],
  ['allow', 'allow=skip', { on: 'panel|general||actions' }],
  ['allowed', 'allow=1', { on: 'panel|general||actions' }],
  ['noai', 'noai=1', ['with no AI connected', 'sem nenhuma IA conectada']],
  ['signedout', 'signedout=1', ["when the AI's account signs out", 'quando a conta da IA sai']],
  ['limit', 'limit=1', ['when the AI reaches its limit', 'quando a IA chega ao limite']],
  ['perms', 'perms=mic,screen', ['when a permission is missing', 'quando falta uma permissão']],
  ['updates', 'updates=on', ['with updates inside the app on', 'com as atualizações pelo app ligadas']],
  ['update', 'updates=on&update=1', ['when there is a new version', 'quando há versão nova']],
  ['gemini', 'tts=gemini', ['with Gemini as the voice', 'com o Gemini como voz']],
  ['shared', 'tts=gemini&shared=1', ['with Gemini as the voice', 'com o Gemini como voz']],
  ['eleven', 'eleven=1', ['with ElevenLabs as the voice', 'com o ElevenLabs como voz']],
  ['elevennokey', 'eleven=nokey', ['with ElevenLabs as the voice', 'com o ElevenLabs como voz']],
  ['studio', 'studio=1', ['with VoiceStudio as the voice', 'com o VoiceStudio como voz']],
  ['studiooff', 'studio=off', ['with VoiceStudio as the voice', 'com o VoiceStudio como voz']],
  ['nofish', '', ['with no Fish Audio key saved', 'sem chave do Fish Audio salva'], 'nofish'],
  ['live', 'live=1', ['with the Live voice mode', 'com o modo de voz Ao vivo']],
  ['notch', 'notch=1', ['on a Mac with a notch', 'num Mac com recorte na tela']],
  ['local', 'local=1', ['with a local model connected', 'com um modelo local conectado']],
  ['problem', 'problem=1', ['after an error', 'depois de um erro']],
  ['voiceoff', 'voiceoff=1', ['with voice control off', 'com o controle por voz desligado']],
  ['paused', 'paused=1', ['while listening is paused', 'com a escuta pausada']],
  ['gone', 'gone=1', ['when the voice part stops', 'quando a parte de voz para']],
  ['listen', 'listen=1', { on: 'panel|listening|tab-handsfree|autolisten' }],
  ['wake', '', { on: 'panel|listening|tab-handsfree|wakeword' }, 'wake'],
  ['voicedl', '', ['until the voice model is downloaded', 'até o modelo de voz ser baixado'], 'voicedl'],
  ['extrasoff', 'extrasoff=1', ['with these extras off', 'com esses extras desligados']],
  ['lite', 'teach=lite', { on: 'panel|model|tab-default|lite' }],
  ['teach', 'teach=screen', ['when a permission is missing', 'quando falta uma permissão']],
  ['noclaude', 'teach=claude', ['with no Claude account connected', 'sem conta Claude conectada']],
  ['crew', '', ['with the ChatGPT account', 'com a conta do ChatGPT'], 'crew'],
  ['folder', '', ['with a second brain folder picked', 'com uma pasta do segundo cérebro escolhida'], 'folder'],
  ['sync', '', ['with Sync memory set up', 'com a sincronização da memória configurada'], 'sync'],
  ['focus', '', ['during a focus block', 'durante um bloco de foco'], 'focus'],
  ['empty', 'empty=1', ['while the list is empty', 'com a lista ainda vazia']],
  ['many', 'many=1', ['with a long list', 'com uma lista longa']],
  ['busy', 'busy=1', ['while I work on a request', 'enquanto faço um pedido']],
  // No words: walked only for what goes missing (they make no place).
  ...['textonly', 'briefoff', 'nomics', 'chatgpt', 'geminiout', 'hybridoff', 'helpersoff', 'backupsoff', 'noeffort', 'noslots', 'connok', 'connin', 'connon'].map((x) => [x, '', , x]),
];
const DASH = [
  ['base'],
  ['nobrain', 'nobrain=1', ['with no AI connected', 'sem nenhuma IA conectada']],
  ['signedout', 'signedout=1', ["when the AI's account signs out", 'quando a conta da IA sai']],
  ['limit', 'limit=1', ['when the AI reaches its limit', 'quando a IA chega ao limite']],
  ['noperm', 'noperm=1', ['when a permission is missing', 'quando falta uma permissão']],
  ['nokey', 'nokey=1', ['until a Composio key is saved', 'até salvar uma chave do Composio']],
  ['nogemini', 'nogemini=1', ['with no Gemini key saved', 'sem chave do Gemini salva']],
  ['bridge', 'bridge=1', ['with the OpenBot team on', 'com a equipe do OpenBot ligada']],
  ['live', 'live=1', ['with the Live voice mode', 'com o modo de voz Ao vivo']],
  ['flowpaused', 'flowpaused=1', ['with a flow paused', 'com um fluxo pausado']],
  ['download', 'download=1', ['until the voice model is downloaded', 'até o modelo de voz ser baixado']],
  ['downloaderror', 'download=error', ['until the voice model is downloaded', 'até o modelo de voz ser baixado']],
  ['reviews', 'reviews=1', ['while a change waits for your click', 'enquanto uma mudança espera seu clique']],
  ['noreviews', 'reviews=0', ['with nothing waiting', 'sem nada esperando']],
  ['voiceoff', 'voiceoff=1', ['with voice control off', 'com o controle por voz desligado']],
  ['paused', 'paused=1', ['while listening is paused', 'com a escuta pausada']],
  ['controlling', 'controlling=1', ['while I act in an app', 'enquanto mexo em um app']],
  ['teaching', 'teaching=1', ['during a lesson', 'durante uma aula']],
  ['empty', 'empty=1', ['while the list is empty', 'com a lista ainda vazia']],
  ...['keylater', 'nomore', 'noneon', 'allon', 'drafts', 'nodrafts', 'noresults'].map((x) => [x, '', , x]),
];
// Each situation as the app knows it, for the search (appmap.mjs) to compare with the person's own.
//   if: the tutorial's conditions (tourConds in sidekick.mjs, more in placeConds there), all of them; '$' is what the control's
//     key ends in; a name the app doesn't give is a thing it doesn't know, and the answer says the condition
//   need: finishes "it only shows …" (greyed out: "it only works …") for what this situation takes away; `on` names a switch, as above
//   at: where that is done, a place there is in this situation; to: where what shows only in this situation is turned on
//   instead: true: "at" serves the same end itself, now, and doesn't bring this place
//   says: words for one of those places that asks for more than the situation; key: only for the places it matches; how: only gone or off
const TTS = 'panel|speaking||tts', ACCOUNTS = 'panel|model|tab-accounts|', KEY = 'dash|connections||key-input', ASK = 'panel|abilities|tab-connections|askconnect', NEW_FLOW = 'dash|flows||flow-text';
const FISH = { need: ['with Fish Audio as the voice', 'com o Fish Audio como voz'], at: TTS }, SERVER = ['while that model is not connected', 'enquanto esse modelo não está conectado'];
const AN_AI = { need: ['with an AI connected', 'com uma IA conectada'], at: ACCOUNTS }, THIS_AI = { if: ['!on:$'], need: ['with that account connected', 'com essa conta conectada'], at: ACCOUNTS };
const REVIEW = ['while a change waits for your click', 'enquanto uma mudança espera seu clique'], FREE = ['when I finish the request', 'quando eu terminar o pedido'];
const extra = (cond, sw) => ({ if: [cond], need: { on: sw }, at: sw });
const [HYBRID, HELPERS, BACKUPS] = [['!hybridOn', 'hybrid'], ['!helpersOn', 'subagents'], ['!backupsOn', 'backups']].map(([c, id]) => extra(c, `panel|model|tab-advanced|${id}`));
const GEMINI = [{ key: 'geminikey-remove$', if: ['gemini', 'voiceKey', '!voiceShared'], says: ['with Gemini as the voice and its own key saved', 'com o Gemini como voz e a chave dele salva'], to: TTS },
  { key: 'gemini(voice|model)$', if: ['gemini', 'voiceKey'], says: ['with Gemini as the voice and its key saved', 'com o Gemini como voz e a chave dele salva'], to: TTS }, { if: ['gemini'], ...FISH, to: TTS }];
const ELEVEN = [{ key: 'elevenvoice$', if: ['eleven', 'elevenVoices'], says: ['with ElevenLabs as the voice and its key saved', 'com o ElevenLabs como voz e a chave dele salva'], to: TTS },
  { key: 'elevenlabskey-remove$', if: ['eleven', 'voiceKey'], says: ['with ElevenLabs as the voice and its key saved', 'com o ElevenLabs como voz e a chave dele salva'], to: TTS },
  { if: ['eleven'], ...FISH, to: TTS }];
const STUDIO = [{ key: 'studiovoice$', if: ['studio', 'studioOk'], says: ['with VoiceStudio as the voice and open', 'com o VoiceStudio como voz e aberto'], to: TTS }, { if: ['studio'], ...FISH, to: TTS }];
// An app other than the main ones is listed only once used there, key or no key; what connects any app is asked for elsewhere.
const OTHER_APPS = [{ key: 'more-sum$', how: 'gone', if: ['!on:$'], need: ['when other apps were already used here, besides the ones above', 'quando há outros apps já usados aqui, além dos de cima'], at: ASK, instead: true },
  { key: 'app:', how: 'gone', if: ['!on:$'], need: ['in the list after you use that app here', 'na lista depois de usar esse app aqui'], at: ASK, instead: true }];
const TELLS = {
  panel: {
    base: { if: ['!typed'], need: ['after you write something', 'depois de escrever algo'], at: 'panel|memory|tab-facts|remember' },
    allow: { if: ['actions'] }, allowed: { if: ['actions'] }, perms: [{ key: 'home-strip-fix$', if: ['strip'] }, { if: ['noMic'] }],
    noai: [{ key: 'login:', if: ['!on:$'] }, { key: 'signout:', ...THIS_AI }, { key: 'helpers|crew|delegate|sub(agents|_)', if: ['!account', '!codex'], ...AN_AI }, { if: ['!account'], ...AN_AI }],
    signedout: [{ key: 'login:', if: ['!on:$'] }, { key: 'signout:', ...THIS_AI }, { if: ['signedOut'] }],
    limit: { if: ['limit'], need: { on: 'panel|model|tab-advanced|backups' }, at: 'panel|model|tab-advanced|backups' },
    updates: [{ key: 'update$', if: ['updateIdle'] }, { if: ['updater'] }], update: { if: ['updater', '!updateIdle'] },
    gemini: GEMINI, shared: GEMINI, eleven: ELEVEN, elevennokey: ELEVEN, studio: STUDIO, studiooff: STUDIO,
    nofish: { if: ['fish', '!voiceKey'], need: ['after a Fish Audio key is saved', 'depois de salvar uma chave do Fish Audio'], at: 'panel|speaking||addkey:fish' },
    local: [{ key: 'connect:ollama$', if: ['on:$'], need: SERVER, at: `${ACCOUNTS}local:remove:ollama` }, { key: 'connect:', if: ['on:$'], need: SERVER, at: `${ACCOUNTS}local:remove:lmstudio` },
      { key: 'ollama$', if: ['on:$'], to: `${ACCOUNTS}local:connect:ollama` }, { if: ['on:$'], to: `${ACCOUNTS}local:connect:lmstudio` }],
    problem: { if: ['problem'] }, paused: { if: ['statusPaused'] }, gone: { if: ['statusOff'] }, listen: { if: ['listenOn'] }, voicedl: { if: ['voiceDownload'] },
    voiceoff: [{ key: 'head-fix$', if: ['statusOff'] }, extra('!voiceOn', 'panel|listening|tab-talking|voice')],
    extrasoff: [{ key: 'hybrid|heavy|ai-per-task|effort_computer', ...HYBRID }, { key: 'crew|helpers|delegate|_sub_', ...HELPERS }, { key: 'backup|fallback', ...BACKUPS }, { if: ['!hybridOn', '!helpersOn', '!backupsOn'], need: ['with these extras on', 'com esses extras ligados'], at: 'panel|model|tab-advanced|' }],
    lite: { if: ['!notLite'], need: ['with Lite mode off', 'com o Modo leve desligado'], at: 'panel|model|tab-default|lite' },
    teach: { if: ['teachPerm'], need: ['once I have the permission that is missing', 'depois de me dar a permissão que falta'], at: 'panel|home||teach-fix' },
    noclaude: { if: ['!claude'], need: ['with a Claude account connected', 'com uma conta Claude conectada'], at: ACCOUNTS },
    crew: { if: ['helpersOn', 'on:$'], to: 'panel|model|tab-advanced|subagents' },
    folder: [{ key: 'sbauto:', if: ['on:$'], says: ['with a folder picked on that line', 'com uma pasta escolhida nessa linha'], to: 'panel|secondbrain||' }, { if: ['brainSaved'], to: 'panel|secondbrain||sbpick:root' }],
    sync: { if: ['syncOn'], need: ['until the memory sync is set up', 'até configurar a sincronização da memória'], at: 'panel|general||syncstop' },
    focus: { if: ['focusOn'], need: ['with no focus block running', 'sem um bloco de foco em andamento'], at: 'panel|abilities|tab-routines|focusstop' },
    empty: [{ key: 'tab-facts', if: ['!facts'], need: ['after I remember something', 'depois que eu guardar alguma memória'], at: 'panel|memory|tab-facts|remember' },
      { key: 'tab-commits', if: ['!commits'], need: ['while you have a commitment open', 'enquanto você tem um compromisso aberto'] }, { key: 'tab-skills', if: ['!skills'], need: ['after I learn a skill', 'depois que eu aprender uma habilidade'] },
      { key: 'tab-connections', if: ['!connections'], need: ['after you connect an app', 'depois de conectar um app'], at: 'panel|abilities|tab-connections|askconnect' },
      { key: 'job:', if: ['!jobs'], need: ['after you schedule a task', 'depois de agendar uma tarefa'] }],
    many: { if: ['manyFacts'] }, busy: { if: ['busy'], need: FREE, at: 'panel|home||stop' }, nokeys: { if: ['!hotkeys'] },
    textonly: { if: ['!speaks'], need: ['when I answer out loud', 'quando eu respondo em voz'], at: 'panel|speaking||replies' },
    briefoff: extra('!briefTodo', 'panel|abilities|tab-routines|morningbrief'),
    nomics: { if: ['!mics'], need: ['when I find a microphone', 'quando eu encontro um microfone'] },
    chatgpt: { if: ['on:$'], need: ['while that account is not connected', 'enquanto essa conta não está conectada'], at: ACCOUNTS }, geminiout: THIS_AI,
    hybridoff: HYBRID, helpersoff: HELPERS, backupsoff: BACKUPS,
    noeffort: { if: ['!effort'], need: ['with an AI that lets you pick it', 'com uma IA que deixa escolher isso'], at: 'panel|model|tab-default|model' },
    noslots: { if: ['noSlot'], need: ['with an AI picked on that line', 'com uma IA escolhida nessa linha'], at: 'panel|model|tab-advanced|' },
    connok: { if: ['!connError'], need: ['when a connection fails', 'quando uma conexão falha'] }, connin: { if: ['!connLogin'], need: ['when an app asks you to sign in', 'quando um app pede para entrar'] },
    connon: { if: ['!connStuck'], need: ['while a connection is on and not working', 'com uma conexão ligada e sem funcionar'] },
  },
  dash: {
    base: [{ key: 'as-', if: ['!edited'], need: ['after you change something there', 'depois de mudar algo ali'] }, { if: [], need: ['with it always on, in this version', 'sempre ligado, nesta versão'] }],
    nobrain: { if: ['strip'] }, signedout: { if: ['signedOut'] }, limit: { if: ['aiLimit'] }, bridge: { if: ['bridge'], need: ['with the address and the key saved', 'com o endereço e a chave salvos'] },
    nokey: [...OTHER_APPS, { if: ['!composioKey'], need: ['after a Composio key is saved', 'depois de salvar uma chave do Composio'], at: KEY }],
    keylater: { if: ['!composioKey'], need: ['after a Composio key is saved', 'depois de salvar uma chave do Composio'], at: KEY },
    nomore: OTHER_APPS,
    noneon: { if: ['!appOn'], need: ['on an app already connected', 'num app já conectado'], at: 'dash|connections||connect-*' }, allon: { if: ['!appOff'], need: ['on an app not connected yet', 'num app ainda não conectado'] },
    flowpaused: [{ key: 'flow-resume$', if: ['flowStopped'] }, { if: ['!flowRuns'], need: ['with a flow running', 'com um fluxo ligado'], at: 'dash|flows||flow-resume' }],
    reviews: { if: ['waiting', 'roomForNow'] }, noreviews: { if: ['!waiting'], need: REVIEW }, voiceoff: { if: ['showsOff'], need: ['while I can listen', 'enquanto eu posso ouvir'], at: 'dash|side||voice-fix' },
    empty: [{ key: 'side', if: ['!waiting'], need: REVIEW }, { key: 'home', if: ['!homeNumbers'], need: ['after you use me a little', 'depois de me usar um pouco'] }, { key: 'history', if: ['!history'], need: ['after a conversation is saved', 'depois de uma conversa guardada'] },
      { key: 'flows', if: ['!flows'], need: ['after you create a flow', 'depois de criar um fluxo'], at: NEW_FLOW }, { key: 'files', if: ['!files'], need: ['after you add a file', 'depois de adicionar um arquivo'], at: 'dash|files||file-choose' }],
    drafts: { if: ['!flowOn'], need: ['after you approve a flow', 'depois de aprovar um fluxo'], at: 'dash|flows||flow-approve' }, nodrafts: { if: ['!flowDraft'], need: ['with a flow waiting for your approval', 'com um fluxo esperando a sua aprovação'], at: NEW_FLOW },
    noresults: { if: ['!flowResult'], need: ['after a flow has run', 'depois que um fluxo rodar'] },
  },
  menu: { update: { if: ['updater', '!updateIdle'] } },
};
/** What TELLS says of a situation, for that place. */
export const tellOf = (tells, sit, key, how) => [tells[key.split('|')[0]]?.[sit] ?? []].flat().find((x) => (!x.key || new RegExp(x.key).test(key)) && (!x.how || x.how === how));
const SYSTEMS = ['mac', 'win', 'linux'];
const WAYLAND = ['nokeys', '', ['on Linux with Wayland, where the shortcuts are set by the system', 'no Linux com Wayland, onde os atalhos são do sistema']];
// On Windows and Linux only which places exist is asked (the situations are the Mac's): several situations at once.
const ELSEWHERE = {
  panel: [
    ['base'],
    ['w1', 'allow=skip&updates=on&update=1&local=1&problem=1&perms=mic,screen&listen=1&eleven=1', , 'wake,crew,folder,sync,focus'],
    ['w2', 'noai=1&allow=1&tts=gemini', , 'voicedl'], ['w3', 'studio=1&voiceoff=1&extrasoff=1'], ['w4', 'studio=off&paused=1&empty=1'], ['w5', 'fishfree=1&signedout=1&many=1'],
    ['w6', 'limit=1&gone=1&eleven=nokey&busy=1&teach=lite'], ['w7', 'teach=screen&tts=gemini&shared=1&updates=on', , 'nofish'], ['w8', 'teach=claude'], ['nokeys', 'nokeys=1'],
  ],
  dash: [['base'], ['w1', 'bridge=1&flowpaused=1&noperm=1&reviews=1'], ['w2', 'nobrain=1&nokey=1&nogemini=1&voiceoff=1'], ['w3', 'signedout=1&paused=1&download=1&reviews=0'], ['w4', 'limit=1&teaching=1&download=error'], ['w5', 'controlling=1'], ['w6', 'empty=1']],
};
// What opens more controls without changing anything: clicked one by one, in the ordinary situation.
const OPENERS = {
  panel: /^(adjust:|addkey:|sbmode:create|skill:view:)/,
  dash: /^(more-sum|hist-del|file-ask|file-del|fb-(see|edit|run|del|chat)-|home-reset|key-change|key-remove|keep:(?!90)\d+)/,
};
// Rows of the person's own things: one place for all of them.
const ROWS = /^((?:done|drop|forget|job:\w+|skill:\w+|mcp:\w+|flow-result):|(?:fb-\w+|fe-step|connect)-).+$/;
const PROVIDER = /^(key-|save:).+$/; // Model's Accounts: the same key field under each provider
const VOICES = /^(studiovoice|elevenvoice)/;
const NOT_PLACES = /:(prev|next)$|^(start-ask$|example:|fact-try:)|gpu-box/; // a long list's arrows, things to say, a made-up server
const ZONES = {
  dash: ['Big window', 'Janela grande'], nav: ['Big window', 'Janela grande'], head: ['Panel header', 'Topo do painel'], foot: ['Below the panel menu', 'Embaixo do menu do painel'],
  side: ['right column', 'coluna da direita'], menu: ['Menu bar icon', 'Ícone na barra de menus'],
};

// ---------- in the page ----------
// Runs before the page's own scripts: a fixed clock, waits 40 times shorter (in the same order) and drawings that cost nothing.
function setup() {
  const asked = new URLSearchParams(location.search), os = asked.get('os') === 'windows' ? 'win' : asked.get('os'), patch = asked.get('patch');
  const later = window.setTimeout.bind(window), NOW = 1793000000000, t0 = performance.now();
  window.__later = later;
  window.setTimeout = (f, ms, ...a) => later(f, (ms || 0) / 40, ...a);
  Date.now = () => NOW + (performance.now() - t0);
  const D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now()); } };
  const flat = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'data' ? new Uint8ClampedArray(4) : flat), set: () => true, apply: () => flat });
  HTMLCanvasElement.prototype.getContext = () => flat;
  // No place depends on scrolling, and a scroll can be told after its page is gone (dashboard.js onChatScroll): not listened to.
  const listen = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (type, ...a) { return type === 'scroll' ? undefined : listen.call(this, type, ...a); };
  const PATCH = {
    nofish: (s) => { s.fishKey = false; }, wake: (s) => { s.voice.wakeWord = true; },
    voicedl: (s) => { s.voice.download = { status: 'none', size: '1 GB' }; },
    crew: (s) => { s.subagents.codex = { ready: true, reason: '', models: [] }; for (const [id, label] of [['reviewer', 'Reviewer'], ['tidier', 'Tidier']]) s.subagents.crew.push({ id, label: window.$t(label), hint: '', value: '', via: '', uses: '' }); },
    folder: (s) => { const b = { root: '/Users/you/Notes', raw: '/Users/you/Notes/a', context: '/Users/you/Notes/b', research: '/Users/you/Notes/c', projects: '/Users/you/Notes/d', agents: '/Users/you/Notes/e' }; s.secondBrain = { saved: b, using: b, missing: false, found: [], home: '/Users/you' }; },
    sync: (s) => { s.sync = { dir: '/Users/you/Sync', at: NOW, error: null, paused: false, ask: { key: 'k', reminders: 2, memories: 3 } }; },
    focus: (s) => { s.focus.until = NOW + 6e5; s.focus.task = 'x'; },
  };
  Object.assign(PATCH, {
    textonly: (s) => { s.replies = 'text'; }, briefoff: (s) => { s.brief.on = false; }, nomics: (s) => { s.voice.mics = []; }, noeffort: (s) => { for (const p of s.providers) for (const m of p.models ?? []) m.levels = []; },
    chatgpt: (s) => { const p = s.providers.find((x) => x.id === 'openai'); Object.assign(p, { on: true, signedIn: true, models: p.models ?? [] }); }, geminiout: (s) => { const p = s.providers.find((x) => x.id === 'gemini'); Object.assign(p, { on: false, keySaved: false }); },
    hybridoff: (s) => { s.hybrid.on = false; }, helpersoff: (s) => { s.subagents.on = false; }, backupsoff: (s) => { s.fallbacks.on = false; },
    noslots: (s) => { for (const x of [...s.hybrid.jobs, ...s.subagents.crew]) x.value = ''; s.fallbacks.slots = ['', '']; },
    connok: (s) => { s.connections = s.connections.filter((x) => x.state !== 'error'); }, connin: (s) => { s.connections = s.connections.filter((x) => x.state !== 'needs-login'); }, connon: (s) => { s.connections = s.connections.filter((x) => ['connected', 'off'].includes(x.state)); },
  });
  const apps = (f) => (m) => { if (m.kind === 'connections') f(m); }, flows = (f) => (m) => { if (m.type === 'flows') f(m); };
  const BIG = {
    keylater: apps((m) => { m.key = { set: false, masked: null }; for (const a of m.apps) a.state = 'not_connected'; }), nomore: apps((m) => { m.apps = m.apps.filter((a) => a.featured); }),
    noneon: apps((m) => { for (const a of m.apps) a.state = 'not_connected'; }), allon: apps((m) => { for (const a of m.apps) a.state = 'connected'; }),
    drafts: flows((m) => { m.flows = m.flows.filter((f) => f.state === 'draft'); }), nodrafts: flows((m) => { m.flows = m.flows.filter((f) => f.state !== 'draft'); }), noresults: flows((m) => { for (const f of m.flows) { f.lastResult = null; delete f.lastRun; f.runs = []; } }),
  };
  const tidy = (s) => {
    s.os = os;
    if (os !== 'mac') { // platform.mjs: what each system has
      const pc = os === 'win'; s.voice.mac = false; s.snap = pc; s.notch = 'off'; s.notchReal = false;
      if (s.shortcuts) s.shortcuts.highlight = null;
      if (asked.has('nokeys')) { s.shortcuts = s.writeKeys = null; s.bind = { talk: 'a', summon: 'b', ask: 'c', list: 'd', panel: 'e' }; }
      if (!pc) { s.focus = null; s.gameMode = null; s.brief.canTodoist = false; }
      s.tour.platform = pc ? 'windows' : 'linux';
    }
    for (const p of patch?.split(',') ?? []) if (s.focus || p !== 'focus') PATCH[p](s);
    return s;
  };
  const said = window.__said = {}; // the last of each kind of message the page got: what the app would know then
  let real; // the panel's inbox: each state it gets is made this system's and this situation's
  Object.defineProperty(window, '__panel', { configurable: true, get: () => real && ((m) => { if (m?.kind === 'state') m = said.state = { ...m, state: tidy(structuredClone(m.state)) }; real(m); }), set: (f) => { real = f; } });
  Object.defineProperty(window, '__dashboard', { configurable: true, get: () => real && ((m) => { const x = structuredClone(m); BIG[patch]?.(x); said[x.kind ?? x.type] = x; real(x); }), set: (f) => { real = f; } });
}

/** Walks one window in one situation. steps: [id, target selector, page]; openers: the source of OPENERS, or null;
 * look: what else to open at the end, only to see what is there (`extra`: it makes no place); quiet: all of it only for that; had: the screens the ordinary situation already gave (their marks), not read again. */
async function walk({ win, steps, openers, look, quiet, had }) {
  const vis = (e) => !!e && !e.closest('[hidden]') && !e.closest('.sr-only') && e.getClientRects().length > 0;
  const own = (e) => {
    if (!e) return '';
    const no = e.querySelector(':scope > .no'); if (no) return no.textContent.trim();
    const c = e.cloneNode(true);
    c.querySelectorAll('small,svg,.dot,.led,.sr-only,select,input,button,.switch,.tag,.yes,.count,.n,.chip,[aria-hidden=true]').forEach((x) => x.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  const wait = (ms) => new Promise((r) => window.__later(r, ms));
  let moved = 0; new MutationObserver(() => { moved = performance.now(); }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  const settle = async () => { const from = performance.now(); moved = Math.max(moved, from); do await wait(4); while (performance.now() - moved < 10 && performance.now() - from < 500); };
  const near = (e) => { // the line of text over a group of controls
    let x = e;
    while (x && !x.matches('.group,.pane,main,.setting')) {
      for (let s = x.previousElementSibling; s; s = s.previousElementSibling) { if (s.matches('p.sub') && vis(s)) return own(s); if (s.matches('.setting,.group,select,[role=radiogroup]')) return ''; }
      x = x.parentElement;
    }
    return '';
  };
  // The name a person reads for it: [name, unseen]. unseen: 'icon' (only a drawing) or 'field' (only the grey hint in it).
  const nameOf = (e) => {
    if (e.matches('button') && own(e)) return [own(e)];
    const by = (e.getAttribute('aria-labelledby') ?? '').split(' ').map((i) => document.getElementById(i)).filter(vis).map(own).join(' ').trim(); if (by) return [by];
    const lab = [...(e.labels ?? [])].find(vis); if (lab && own(lab)) return own(lab).length < 60 ? [own(lab)] : [e.getAttribute('aria-label') || own(lab), 'label']; // a whole sentence isn't its name
    const s = e.matches('button') ? '' : near(e); if (s && s.length < 60) return [s.replace(/:$/, '')];
    const line = !e.matches('button:not(.switch)') && e.closest('.setting')?.querySelector(':scope > span'); if (line && vis(line) && own(line)) return [own(line)];
    if (e.matches('summary')) return [own(e)];
    return [e.getAttribute('aria-label') || document.getElementById(e.getAttribute('aria-labelledby'))?.textContent.trim() || e.placeholder || e.title || '', e.matches('input,textarea') ? 'field' : e.matches('button') ? 'icon' : 'label'];
  };
  // Greyed out: no click does anything there. A row or a group is when everything in it is.
  const dead = (e) => { const all = e.matches('.app-row,[role=radiogroup],fieldset') ? [...e.querySelectorAll('button,input,select')].filter(vis) : [e]; return all.length > 0 && all.every((x) => x.disabled || x.getAttribute('aria-disabled') === 'true'); };
  const here = () => (win === 'panel' ? document.querySelector('.navi[aria-current=page]') : document.querySelector('.menu [aria-current=page]'));
  const views = [], seen = new Set();
  function collect() {
    const at = here(), page = at?.id.replace('nav-', '') ?? 'catalog';
    const S = steps.flatMap(([id, t, pg]) => { let els = []; try { els = [...document.querySelectorAll(t)].filter(vis); } catch { /* not for this window */ } if (els.length) seen.add(id); return els.length && (!pg || pg === page) ? [[id, els]] : []; });
    const stepsOf = (e) => { const set = e.closest('.setting,.slot'); return S.filter(([, els]) => els.some((t) => t === e || (t.contains(e) && t.matches('.setting,[role=radiogroup],.keyform,#remember-box,.app-row')) || e.contains(t) || (set && set.contains(t)))).map(([id]) => id); };
    const rows = [];
    for (const e of document.querySelectorAll('h2,h3,.navi,.tab,.app-row[data-app],button,input,select,textarea,summary,fieldset,[role=radiogroup],[role=switch],a[href]')) {
      if (!vis(e) || e.closest('.tour,.bt-card,[role=dialog]')) continue;
      const group = e.closest('[role=radiogroup],fieldset'); if (group && group !== e) continue;
      if (e.matches('fieldset') && !e.querySelector('[type=radio]')) continue;
      if (page === 'catalog' && win === 'panel' && e.closest('.pane') && !e.matches('input')) continue; // What Balu does lists the tutorial, not places
      const nav = e.matches('.navi'), tabb = e.matches('.tab'), head = e.matches('h2,h3'), row = e.matches('.app-row');
      const pane = e.closest('.pane, main'), side = e.closest('aside');
      const zone = nav ? 'page' : pane ? 'page' : side ? 'side' : e.closest('.side-foot') ? 'foot' : e.closest('header') ? 'head' : win === 'dash' ? 'nav' : 'other';
      const tab = pane && !tabb ? [...pane.querySelectorAll('.tab[aria-selected=true]')].find(vis) : null;
      const heads = [];
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const h = [...p.querySelectorAll(':scope > :is(.ghead,.viewhead,.chead,header,.apps-head,.card-head,.mhead,.ask-text) > :is(h2,h3), :scope > :is(h2,h3)')].find((x) => vis(x) && (x.contains(e) || x.compareDocumentPosition(e) & 4)); // one that comes before it
        if (h && h !== e && own(h) && !heads.includes(own(h))) heads.unshift(own(h));
        if (p.matches('details') && !e.matches('summary')) heads.unshift(own(p.querySelector('summary')));
        if (p === pane || p === side) break;
      }
      const [name, unseen] = head ? [own(e)] : e.matches('fieldset') ? [own(e.querySelector('legend'))] : row ? [e.querySelector('.app-name').textContent] : nav || tabb ? [own(e)] : nameOf(e);
      const rg = e.matches('[role=radiogroup],fieldset'), li = e.closest('.app-row');
      const line = e.matches('button:not(.switch)') && e.closest('.setting') ? own(e.closest('.setting').querySelector(':scope > span')) : '';
      const k = head ? `h:${e.id || ''}` : row ? `app:${e.dataset.app}` : nav ? '' : tabb ? e.id : (rg ? null : e.dataset.k) ?? (!rg && e.id || (rg ? (e.querySelector('[data-k]')?.dataset.k ?? '').replace(/:[^:]*$/, '') : (e.className.match(/balu-review-\w+/) ?? [''])[0]));
      rows.push({ zone, page: nav ? e.id.replace('nav-', '') : zone === 'page' ? page : '', pageName: nav ? own(e) : zone === 'page' ? own(at) : '', tab: tab?.id ?? '', tabName: own(tab), heads, name, unseen, k, line: li && !row ? '*' : line,
        aria: e.getAttribute('aria-label') ?? '', dead: dead(e), steps: nav || head ? [] : stepsOf(e),
        kind: head ? 'section' : row ? 'app' : nav ? 'page' : tabb ? 'tab' : rg ? 'choice' : e.matches('[role=switch],[type=checkbox]') ? 'switch' : e.matches('select') ? 'list' : e.matches('[type=range]') ? 'slider' : e.matches('input,textarea') ? 'field' : 'button',
        values: rg ? [...e.querySelectorAll('[role=radio],button,[type=radio]')].map((x) => [x.dataset.k ?? '', own(x.labels?.[0] ?? x) || x.getAttribute('aria-label')]) : e.matches('select') ? [...e.options].map((o) => [o.value, o.textContent.trim()]) : undefined });
    }
    return rows;
  }
  const drawn = new Set(had), met = new Set(), extra = []; let into = quiet ? extra : views, known = quiet ? new Set() : drawn;
  const grab = () => {
    let a = 5381, b = 52711; for (const c of `${document.documentElement.className} ${document.body.className} ${document.body.innerHTML}`) { const n = c.charCodeAt(0); a = (a * 33) ^ n; b = (b * 31) ^ n; }
    const mark = `${a >>> 0}.${b >>> 0}`; met.add(mark); if (drawn.has(mark) || known.has(mark)) return;
    known.add(mark); into.push(collect());
  };
  const click = async (e) => { e.click(); await settle(); };
  const pages = async () => { // the page now, and the rest of its long lists
    grab();
    for (let i = 0; i < 6; i++) { const b = [...document.querySelectorAll('[data-k$=":next"]')].find((e) => vis(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true'); if (!b) break; await click(b); grab(); }
  };
  const keyOf = (e) => e.dataset.k ?? e.id ?? '';
  const navs = [...document.querySelectorAll(win === 'panel' ? '.navi' : '.menu .navi')].map((e) => e.id);
  const re = openers && new RegExp(openers), too = look && new RegExp(look), opened = new Set(), later = [];
  const go = async (n, t) => { // to that page and tab, when it isn't there yet
    const nav = document.getElementById(n), tab = () => t && document.getElementById(t);
    if (nav.getAttribute('aria-current') !== 'page') await click(nav);
    if (tab() && tab().getAttribute('aria-selected') !== 'true') await click(tab());
  };
  const openOne = async (n, t, k) => {
    const sort = k.replace(/^(fb-\w+|see|skill:view).*/, '$1'); if (opened.has(sort)) return; opened.add(sort);
    await go(n, t);
    const b = [...document.querySelectorAll('[data-k],[id]')].find((e) => vis(e) && keyOf(e) === k); if (!b) return;
    await click(b); await pages();
    const back = [...document.querySelectorAll('[data-k=back],.hist-cancel,.file-cancel,[id^=fe-cancel],[id^=fb-cancel]')].find(vis); if (back) await click(back);
    const shut = [...document.querySelectorAll(`[data-k="${CSS.escape(k)}"][aria-pressed=true],#pane-catalog:not([hidden]) [data-k="${CSS.escape(k)}"]`)].find(vis); if (shut) await click(shut);
  };
  await settle();
  for (const n of navs) {
    await go(n);
    const tabs = [...document.querySelectorAll('.tab')].filter(vis).map((e) => e.id).filter(Boolean);
    for (const t of tabs.length ? tabs : [null]) {
      if (t) await go(n, t);
      await pages();
      const keys = [...document.querySelectorAll('[data-k],[id]')].filter(vis).map(keyOf), mine = (k) => (re ? re.test(k) : k.startsWith('adjust:'));
      for (const k of keys.filter(mine)) await openOne(n, t, k);
      if (too) later.push(...keys.filter((k) => !mine(k) && too.test(k)).map((k) => [n, t, k]));
    }
  }
  const saw = quiet ? [] : [...seen]; into = extra; known = new Set();
  for (const x of later) await openOne(...x);
  return { views, extra, seen: saw, drawn: [...drawn], met: [...met], said: window.__said };
}

// ---------- the walk ----------
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
async function data(root) {
  for (const f of ['i18n/pt-BR.js', 'i18n/tutorial.js']) (0, eval)(read(root, f)); // eslint-disable-line no-eval -- the app's own classic scripts, read again from this root
  return { pt: globalThis.JARVIS_PT_BR, T: globalThis.BALU_TUTORIAL };
}
const stepRows = (T, win) => T.steps.filter((s) => typeof s.target === 'string' && (/dash|big/.test(s.window ?? '') ? 'dash' : 'panel') === win).map((s) => [s.id, s.target, (s.page ?? '').split(':')[0]]);

/** Reads the app off the screen. light: only the ordinary situation, on the Mac. launch: opens a Chrome. only: just these
 * situations ({ win, sit, params, patch }), on the Mac and in English → for each one, on: the places there are (true: greyed
 * out) and said: the messages its page was drawn from. */
export async function build(root = ROOT, { launch, light = false, workers = 2, only, log = () => {} } = {}) {
  const { pt, T } = await data(root), first = [], elsewhere = [];
  const job = (win, os, lang) => ([sit, params, words, patch]) => ({ win, os, lang, sit, params, patch, quiet: sit !== 'base' && !words && os === 'mac', openers: light ? null : sit === 'base' ? OPENERS[win].source : { nofish: '^addkey:', allowed: '^skipallow$', folder: '^sbmode:create', flowpaused: '^fb-(see|run)-', nokey: '^more-sum', w2: '^skipallow$' }[sit] ?? null,
    look: !light && os === 'mac' && lang === 'en' && sit !== 'base' ? OPENERS[win].source : null });
  if (only) first.push(...only.map(({ win, sit, params, patch }) => ({ ...job(win, 'mac', 'en')([sit, params, , patch]), quiet: true })));
  else for (const [win, sits] of [['panel', PANEL], ['dash', DASH]]) {
    first.push(...(light ? sits.slice(0, 1) : sits).map(job(win, 'mac', 'en')));
    if (!light) for (const os of ['win', 'linux']) elsewhere.push(...ELSEWHERE[win].filter(([, p]) => os === 'linux' || !/nokeys/.test(p ?? '')).map(job(win, os, 'en')));
  }
  // Portuguese goes only through the situations that, together, showed everything: each one that adds something new.
  const inPortuguese = (ran) => {
    const had = new Set(), out = [];
    for (const r of ran) { let more = false; for (const x of r.views.flat()) { const k = `${r.win}|${x.page || x.zone}|${x.tab}|${x.k.replace(ROWS, '$1')}|${x.kind}`; if (!had.has(k)) { had.add(k); more = true; } } if (more) out.push(r); }
    return out;
  };
  const jobs = [], done = [], errors = [], ordinary = new Map();
  const queue = [...first, ...elsewhere]; jobs.push(...queue); jobs.forEach((j, n) => { j.n = n; });
  let left = queue.length, open1, english = new Promise((r) => { open1 = r; });
  const next = async () => {
    if (!queue.length && english) { await english; }
    return queue.shift();
  };
  await Promise.all(Array.from({ length: light ? 1 : workers }, async () => {
    const b = await launch(), open = new Map();
    // One tab for each window and language, kept: the next situation is only another address.
    const tabFor = async (win, lang) => {
      if (!open.has(win + lang)) {
        const ctx = await b.newContext({ viewport: win === 'panel' ? { width: 560, height: 560 } : { width: 1200, height: 900 }, reducedMotion: 'reduce', timezoneId: 'America/Sao_Paulo', locale: lang });
        await ctx.route(/^https?:|\/jarvis\/(core|jarvis|people|10-dither)\.js|\.(png|woff2?)$/, (r) => r.abort()); // nothing off this computer, no mascot
        const pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push(`${win}: ${(e.stack ?? e.message).split('\n').slice(0, 3).join(' ')}`));
        await pg.addInitScript(setup); open.set(win + lang, pg);
      }
      return open.get(win + lang);
    };
    try {
      for (let j; (j = await next());) {
        const t0 = Date.now(), pg = await tabFor(j.win, j.lang);
        const url = pathToFileURL(path.join(root, j.win === 'panel' ? 'panel' : 'dashboard', 'index.html')).href;
        await pg.goto(`${url}?lang=${j.lang}&os=${j.os === 'win' ? 'windows' : j.os}${j.params ? `&${j.params}` : ''}${j.patch ? `&patch=${j.patch}` : ''}`, { waitUntil: 'domcontentloaded' });
        await pg.waitForSelector(j.win === 'panel' ? '#nav-general' : '#nav-history', { timeout: 60000 });
        done[j.n] = { ...j, ...(await pg.evaluate(walk, { win: j.win, steps: stepRows(T, j.win), openers: j.openers, look: j.look, quiet: j.quiet, had: ordinary.get(j.win + j.os + j.lang) })) };
        if (j.sit === 'base') ordinary.set(j.win + j.os + j.lang, done[j.n].drawn);
        if (!--left) { const more = only ? [] : inPortuguese(done.slice()); for (const { views, extra, seen, drawn, met, look, ...p } of more) queue.push(jobs[jobs.push({ ...p, lang: 'pt-BR', n: jobs.length }) - 1]); english = null; open1(); }
        log(`${j.win} ${j.os} ${j.lang} ${j.sit}: ${done[j.n].views.length} views, ${Date.now() - t0} ms`);
      }
    } finally { await b.close(); }
  }));
  if (errors.length) throw new Error(`the page failed while it was read: ${[...new Set(errors)].join(' | ')}`);
  if (only) return done.map((j) => { const on = new Map(); for (const r of j.extra.flat()) { const id = idOf(r, j); if (id) on.set(id, (on.get(id) ?? true) && r.dead); } return { win: j.win, sit: j.sit, on, said: j.said }; });
  return assemble({ root, pt, T, done, light });
}

// ---------- putting it together ----------
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The key of the place a control is, or undefined when it is none. */
function idOf(r, j, v = 0, odd) {
  if (NOT_PLACES.test(r.k)) return undefined;
  let k = r.k; r.own = false;
  if (r.kind !== 'section' && ROWS.test(k)) { r.own = true; k = k.replace(ROWS, '$1*'); } else if (r.page === 'model' && PROVIDER.test(k)) { r.own = true; k = k.replace(PROVIDER, '$1*'); }
  if (r.own && r.line) r.line = /^mcp:/.test(k) ? '*' : '';
  if (r.kind === 'section') { if (!r.name) return undefined; k = `h:${r.k.slice(2).replace(/^h-/, '') || slug(r.name)}`; if (j.lang !== 'en' && !r.k.slice(2)) k = `h?${v}:${r.name}`; if (/[-:](f\d|c\d|fl_)/.test(k)) return undefined; }
  if (r.kind === 'page' && !r.page) return undefined;
  if (!k && r.kind !== 'page') { odd?.add(`${j.win} ${r.page || r.zone}: ${r.name}`); return undefined; }
  return [j.win, r.zone === 'page' ? r.page : r.zone, r.kind === 'tab' ? k : r.tab, r.kind === 'tab' ? '' : k].join('|');
}
function assemble({ root, pt, T, done, light }) {
  const words = new Set([...Object.keys(pt).map((k) => k.replace(/§.*/, '')), ...Object.values(T.ui ?? {}).map((x) => x?.en ?? x).flat().filter((x) => typeof x === 'string')]);
  const holes = [...words].filter((k) => /\{\d\}/.test(k) && k.replace(/\{\d\}/g, '').trim().length > 2).map((k) => [k, new RegExp(`^${k.split(/\{\d\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`)]);
  const known = (x) => words.has(x) || holes.some(([, re]) => re.test(x));
  const strip = (k) => k.replace(/ (?:\p{L}{1,4} )?["“”]?\{\d\}.*$/u, '').replace(/[:,\s]+$/, '').trim();
  const bare = (x) => { const h = !words.has(x) && holes.find(([, re]) => re.test(x)); return h ? strip(h[0]) : x; }; // the words without what is in the holes
  const M = new Map(), seen = new Set(), odd = new Set();
  for (const j of done) {
    j.seen.forEach((x) => seen.add(x));
    // Section titles are named by their English text: a Portuguese walk meets them at the same place in the same view.
    for (const [v, rows] of [...j.views, ...j.extra].entries()) for (const r of rows) {
      const id = r.id = idOf(r, j, v, odd), own = r.own; if (!id || v >= j.views.length) continue; // the extra ones: only asked whether it is there
      const m = M.get(id) ?? { id, kind: r.kind, os: new Set(), sits: new Set(), base: new Set(), steps: new Set(), alts: new Set(), values: new Map() };
      M.set(id, m);
      const L = j.lang === 'en' ? 'en' : 'pt';
      m[L] ??= { ...r, own }; m.os.add(j.os); m.sits.add(j.sit); if (j.sit === 'base') m.base.add(j.os);
      r.steps.forEach((x) => m.steps.add(x));
      if (L === 'en' && r.name !== m.en.name && !own) m.alts.add(r.name);
      for (const [vk, name] of r.values ?? []) { const x = m.values.get(vk) ?? {}; x[L] ??= name; m.values.set(vk, x); }
    }
  }
  // The titles met in Portuguese: found through the dictionary, never guessed.
  for (const [id, m] of M) if (id.includes('|h?')) M.delete(id);
  const say = (x) => { const k = Object.keys(pt).find((y) => y === x || y.startsWith(`${x}§`)); if (k) return pt[k]; const t = Object.values(T.ui ?? {}).find((y) => y?.en === x); return t?.pt ?? null; };
  const order = (sits, all) => [...all, WAYLAND].map(([s]) => s).filter((s) => sits.has(s));
  const bare2 = (x) => { const h = holes.find(([, re]) => re.test(x)), t = h && say(h[0]); return t && strip(t); };
  const out = [];
  for (const m of M.values()) {
    const win = m.id.split('|')[0], all = win === 'panel' ? PANEL : DASH;
    // A row that shows the person's own words (a conversation's title) is named by what it does.
    if (m.en && m.kind === 'button' && !known(m.en.name) && m.en.aria && known(m.en.aria)) for (const r of [m.en, m.pt]) if (r) Object.assign(r, { name: r.aria, unseen: 'icon' });
    if (!m.en) { odd.add(`${m.id}: only in Portuguese`); continue; }
    if (m.kind === 'section') m.pt = { ...m.en, name: say(m.en.name) ?? m.en.name, heads: m.en.heads.map((h) => say(h) ?? h), pageName: null, tabName: null };
    if (!m.pt) { odd.add(`${m.id}: only in English`); continue; }
    if (!['page', 'tab', 'app'].includes(m.kind) && !known(m.en.name)) { odd.add(`${m.id}: sample words "${m.en.name}"`); continue; }
    if (m.kind === 'section') { // its page and tab in Portuguese, off their own entries
      const pg = [...M.values()].find((x) => x.kind === 'page' && x.id === `${win}|${m.en.page}||`), tb = m.en.tab && M.get(`${win}|${m.en.page}|${m.en.tab}|`);
      m.pt.pageName = pg?.pt?.name ?? ''; m.pt.tabName = tb?.pt?.name ?? '';
    }
    const path = (r, i) => {
      const start = win === 'dash' ? [ZONES.dash[i], r.zone === 'side' ? ZONES.side[i] : null] : r.zone === 'page' ? [] : [ZONES[r.zone]?.[i] ?? r.zone];
      const mine = ['page', 'tab'].includes(m.kind) ? [r.pageName, m.kind === 'tab' ? r.name : null] : [r.pageName, r.tabName, ...r.heads, r.line === '*' ? ["the app's row", 'linha do app'][i] : r.line, r.unseen ? null : r.name];
      return [...start, ...mine].filter(Boolean).filter((x, n, a) => a.indexOf(x) === n).join(' > ');
    };
    const e = { key: m.id, kind: m.kind, en: path(m.en, 0), pt: path(m.pt, 1) };
    if (m.kind === 'section' && e.en === m.en.pageName) continue; // the page's own title
    if (m.en.unseen && !e.en.endsWith(` > ${m.en.name}`)) { const en = bare(m.en.name); Object.assign(e, { unseen: m.en.unseen, name: en === m.en.name ? [en, m.pt.name] : [en, bare2(m.en.name) ?? en] }); }
    const values = VOICES.test(m.id.split('|')[3]) ? [] : [...m.values].filter(([, x]) => x.en && x.pt && (m.kind === 'choice' || known(x.en))).map(([k, x]) => [k, x.en, x.pt]);
    if (values.length) e.values = values;
    const alts = [...m.alts].filter((x) => x !== 'Cancel' && words.has(x) && say(x)).map((x) => [x, say(x)]); if (alts.length && !m.en.own) e.alts = alts;
    if (!light && m.os.size < 3) e.os = SYSTEMS.filter((x) => m.os.has(x));
    if (!m.base.size && !light) e.when = order(m.sits, all);
    if (m.steps.size) e.steps = T.steps.map((s) => s.id).filter((x) => m.steps.has(x));
    out.push(e);
  }
  out.push(...iconMenu(root, pt));
  if (!light) compare(out, done, M);
  return { places: out, seen: T.steps.map((s) => s.id).filter((x) => seen.has(x)), odd: [...odd].sort(), pages: done.reduce((n, j) => n + j.views.length, 0) };
}

/** What each of the Mac's situations takes away from the ordinary one (`gone`) or leaves greyed out (`off`), put in the places. */
function compare(places, done, M) {
  const jobs = done.filter((j) => j.os === 'mac' && j.lang === 'en'), wrong = [];
  for (const win of ['panel', 'dash']) {
    const base = jobs.find((j) => j.win === win && j.sit === 'base'), read = new Map(base.drawn.map((x, i) => [x, base.views[i]]));
    const rowsOf = (j) => { // id → no way to click it there; a screen the ordinary situation had already given is read from it
      const on = new Map(), skipped = j === base ? [] : j.met.map((x) => read.get(x)).filter(Boolean);
      for (const r of [...j.views, ...j.extra, ...skipped].flat()) if (r.id) on.set(r.id, (on.get(r.id) ?? true) && r.dead);
      return on;
    };
    const usual = rowsOf(base), there = new Map(jobs.filter((j) => j.win === win).map((j) => [j.sit, rowsOf(j)]));
    for (const p of places.filter((x) => x.key.startsWith(`${win}|`))) {
      const add = (f, sit) => { (p[f] ??= []).push(sit); const st = tellOf(TELLS, sit, p.key, f); if (!st?.if || !st.need) wrong.push(`${win} ${sit} ${f}: ${p.key}`); };
      for (const [sit, on] of there) {
        if (usual.has(p.key) && !on.has(p.key)) add('gone', sit);
        else if (on.get(p.key) && (sit === 'base' || !usual.get(p.key))) add('off', sit);
      }
      for (const sit of p.when ?? []) if (!tellOf(TELLS, sit, p.key)?.if) wrong.push(`${win} ${sit} when: ${p.key}`);
    }
    for (const [sit, st] of Object.entries(TELLS[win])) for (const x of [st].flat().filter(() => there.has(sit))) {
      const at = x.at; if (at?.startsWith(`${win}|`) && (!there.get(sit)?.has(at) || there.get(sit).get(at))) wrong.push(`${win} ${sit}: the way out ${at} is not there`);
      for (const k of [x.at, x.to, x.need?.on]) if (k && !M.has(k)) wrong.push(`${win} ${sit}: no place ${k}`);
    }
  }
  if (wrong.length) throw new Error(`a situation hides, dims or shows something and TELLS (app-map.mjs) does not say when it is (if), what brings it back (need) or a place that is there:\n  ${wrong.join('\n  ')}`);
}

// The icon's menu: menu() in sidekick.mjs, by its source (nothing runs).
const menuSource = (root) => /\nfunction menu\(\) \{\n[\s\S]*?\n\}\n/.exec(read(root, 'tauri/sidecar/sidekick.mjs'))?.[0] ?? '';
function iconMenu(root, pt) {
  const src = menuSource(root), out = [];
  for (const line of src.split('\n')) {
    const id = /id: '(\w+)', label: (.*)/.exec(line); if (!id || id[1] === 'status') continue;
    const said = [...id[2].matchAll(/\$t(?:\('([^']+)'\)|`([^`]+)`)/g)].at(-1); let n = 0;
    const key = said[1] ?? said[2].replace(/\$\{[^}]*\}/g, () => `{${n++}}`), fill = (x) => x.replace(/ \{0\}/g, /lookName|APP_NAME/.test(said[2] ?? '') ? ' Balu' : '');
    const row = { key: `menu|||${id[1]}`, kind: 'button', en: `${ZONES.menu[0]} > ${fill(key)}`, pt: `${ZONES.menu[1]} > ${fill(pt[key] ?? key)}` };
    if (/SNAP_OK/.test(line)) row.os = ['mac', 'win'];
    if (/update\.available/.test(line)) row.when = ['update'];
    out.push(row);
  }
  if (!out.length) throw new Error('menu() was not found in sidekick.mjs: update iconMenu() in app-map.mjs');
  return out;
}

// ---------- the file ----------
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
/** The fingerprint of everything the map is read from. Of tutorial.js only what the walk uses, so a place it takes from the map never comes back here. */
export async function sources(root = ROOT) {
  const { T } = await data(root), out = {};
  const pages = ['panel/index.html', 'dashboard/index.html'];
  const loaded = pages.flatMap((p) => [...read(root, p).matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => path.posix.join(path.posix.dirname(p), m[1])));
  const drawing = /^jarvis\/(core|jarvis|people|10-dither|markdown)\.js$/; // the mascot and the reply's text: no control in them
  for (const f of new Set([...pages, ...loaded, 'tauri/scripts/app-map.mjs'])) if (!drawing.test(f) && !/^i18n\/(app-map|tutorial)\.js$/.test(f)) out[f] = sha(read(root, f));
  out['i18n/tutorial.js (steps)'] = sha(JSON.stringify([T.ui, T.steps.map((s) => [s.id, s.target, s.window, s.page])]));
  out['tauri/sidecar/sidekick.mjs (menu)'] = sha(menuSource(root));
  return out;
}
const oneLine = (x) => JSON.stringify(x);
export function text(map, from) {
  const when = {};
  for (const [win, sits] of [['panel', [...PANEL, WAYLAND]], ['dash', DASH], ['menu', PANEL]]) for (const [id, , words] of sits) if (words && map.places.some((p) => p.key.startsWith(win) && p.when?.includes(id))) (when[win] ??= {})[id] = words;
  return `// GENERATED from the app's own screens. Do not edit: change the screen, then run
//   ${COMMAND}
// (showcase/tauri/scripts/app-map.mjs says how it is read). It loads before tutorial.js, which takes its places from it.
// key: window|page|tab|control. en, pt: the path as the person reads it. unseen: the control shows only a drawing (icon),
// a grey hint (field) or no title of its own (label), so the path stops where it is and \`name\` is what it does. os: only on these systems (all when
// absent). when: it shows only in these situations (always when absent). gone, off: situations that take it away or leave it
// greyed out (\`tells\`: when each one is, and what brings it back; TELLS in app-map.mjs says how to read it). steps: the guided tour's steps that point at it.
globalThis.BALU_APP_MAP = {
"sources": {
${Object.entries(from).map(([k, v]) => `${oneLine(k)}: ${oneLine(v)}`).join(',\n')}
},
"when": {
${Object.entries(when).flatMap(([w, s]) => [`${oneLine(w)}: {\n${Object.entries(s).map(([k, v]) => `${oneLine(k)}: ${oneLine(v)}`).join(',\n')}\n}`]).join(',\n')}
},
"tells": {
${Object.entries(TELLS).map(([w, s]) => `${oneLine(w)}: {\n${Object.entries(s).map(([k, v]) => `${oneLine(k)}: ${oneLine(v)}`).join(',\n')}\n}`).join(',\n')}
},
"seen": ${oneLine(map.seen)},
"places": [
${map.places.map(oneLine).join(',\n')}
]
};
`;
}

/** What differs between two maps, in lines a person can read. */
export function diff(a, b, max = 30) {
  const A = new Map(a.places.map((p) => [p.key, p])), B = new Map(b.places.map((p) => [p.key, p])), out = [];
  for (const [k, p] of A) if (!B.has(k)) out.push(`gone: ${k} (${p.en})`);
  for (const [k, p] of B) { const o = A.get(k); if (!o) out.push(`new: ${k} (${p.en})`); else for (const f of new Set([...Object.keys(o), ...Object.keys(p)])) if (JSON.stringify(o[f]) !== JSON.stringify(p[f])) out.push(`${k} ${f}: ${JSON.stringify(o[f])} -> ${JSON.stringify(p[f])}`); }
  return out.length > max ? [...out.slice(0, max), `and ${out.length - max} more`] : out;
}
export const saved = (root = ROOT) => { const g = { }; new Function('globalThis', read(root, 'i18n/app-map.js'))(g); return g.BALU_APP_MAP; };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { chrome } = await import('../sidecar/test/chromewindow.mjs');
  const t0 = Date.now(), light = process.argv.includes('--light');
  const map = await build(ROOT, { light, launch: async () => (await chrome()) ?? process.exit(1), log: process.argv.includes('--log') ? console.log : undefined });
  const file = path.join(ROOT, 'i18n/app-map.js'), made = text(map, await sources());
  const how = `${map.places.length} places, ${map.pages} views, ${Math.round((Date.now() - t0) / 1000)} s`;
  if (process.argv.includes('--odd')) console.log(map.odd.join('\n'));
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(file) && read(ROOT, 'i18n/app-map.js') === made;
    console.log(same ? `app-map.js matches the screens (${how})` : `app-map.js does not match the screens. Run: ${COMMAND}\n${diff(saved(), map).join('\n')}`);
    process.exitCode = same ? 0 : 1;
  } else { fs.writeFileSync(file, made); console.log(`wrote ${file} (${how})`); }
}
