// The guided tour and "What Balu does" on the panel's side (panel/tour.js, panel.js, index.html), with the real
// i18n/tutorial.js and, where a test needs steps of a fixed shape, a small made-up catalog of three menus that uses the
// real words (ui): which steps and items show on each computer, the counter within a menu, the keys in the text, the
// wordings, the search, Next, Back, Skip this menu, the index, what the sidecar is told, a step whose option goes away,
// Esc, the hand-over to the big window, the panel's page and links, and that every word the tour shows is in the content
// file in English and Portuguese. Where the card goes and what is lit is measured in Chrome (tutorial-layout.test.mjs).
// No browser, no app: tour.js runs in node:vm (with a linkedom page where it draws). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { LANG } from './windowlang.mjs';
import { ALL_STATES, factsOf } from './tourstates.mjs';
import { sizeLabel } from '../voicemodel.mjs';
import { cleanWakeName } from '../wakename.mjs';
import { talkChords, writeChords } from '../platform.mjs';

const PANEL = new URL('../../../panel/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, PANEL), 'utf8');
const tourJs = read('tour.js'), panelJs = read('panel.js'), html = read('index.html');
const tutorialJs = ['app-map.js', 'tutorial.js'].map((f) => fs.readFileSync(new URL(`../../../i18n/${f}`, import.meta.url), 'utf8')).join('\n'); // the map first: the places come from it
const realBox = {}; realBox.globalThis = realBox;
vm.runInNewContext(tutorialJs, realBox);
const REAL = realBox.BALU_TUTORIAL;
assert.ok(REAL?.steps?.length > 0 && REAL.ui, 'the real tutorial.js loads');
// What comes out of the vm is from another realm: compared as plain data.
const eq = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), b, msg);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(f, what) { for (const end = Date.now() + 20000; Date.now() < end; await tick(5)) if (f()) return; assert.fail(`never: ${what}`); }

// ---------- a made-up catalog in the shape of i18n/tutorial.js ----------
const L = (en, pt = `${en} (pt)`) => ({ en, pt });
const ALL = ['mac', 'windows', 'linux'];
const MENUS = [{ id: 'one', title: L('One', 'Um'), window: 'panel', page: 'home' }, { id: 'two', title: L('Two', 'Dois'), window: 'panel', page: 'memory' }, { id: 'big', title: L('Big', 'Grande'), window: 'dashboard', page: 'chat' }];
const step = (id, menu, extra = {}) => { const { window, page } = MENUS.find((m) => m.id === menu); return { id, menu, rev: 1, window, page, target: `#${id}`, open: null, title: L(`Title ${id}`), text: L(`Text ${id}.`), example: null, variants: [], when: [], items: [], ...extra }; };
const steps = [
  step('ask', 'one', { open: L('In this menu: one.', 'Neste menu: um.'), text: L('Hold {key:talk}, speak and let go.', 'Segure {key:talk}, fale e solte.'), example: L('Say: “What is 15% of 230?”'), items: ['ask'],
    variants: [{ when: ['!hotkeys'], text: L('Set the keys in your system settings.', 'Configure as teclas no sistema.') }, { when: ['live'], text: L('Tap {key:talk} to start the call.') }, { when: ['wake'], text: L('Hold {key:talk}, or say "Hey Balu".') }] }),
  step('error', 'one', { when: ['problem'] }), step('quiet', 'one'),
  step('facts', 'two', { open: L('In this menu: two.') }), step('remind', 'two', { items: ['remind'] }), step('draw', 'two', { when: ['notLite'] }), step('area', 'two', { when: ['snap'], platforms: ['mac', 'windows'] }), step('files', 'two', { when: ['hands', 'notLite'], items: ['files'] }),
  step('chat', 'big'), step('talks', 'big'),
];
const item = (id, theme, title, extra = {}) => ({ id, theme, rev: 1, title, text: L(`About ${title.en}.`, `Sobre ${title.pt}.`), where: L('Panel', 'Painel'), say: null, synonyms: { en: [], pt: [] }, platforms: ALL, when: [], off: null, step: null, tryIt: false, covers: [], ...extra });
const CAT = {
  REV: 2,
  themes: [{ id: 'talk', title: L('Talk', 'Falar') }, { id: 'screen', title: L('Screen', 'Tela') }, { id: 'remind', title: L('Reminders', 'Lembretes') }, { id: 'bridge', title: L('OpenBot team', 'Equipe OpenBot') }],
  items: [
    item('ask', 'talk', L('Ask by voice', 'Perguntar por voz'), { tryIt: true, step: 'ask' }),
    item('area', 'screen', L('Ask about an area', 'Marcar uma área'), { platforms: ['mac', 'windows'], when: ['snap'], synonyms: { en: ['screenshot', 'print'], pt: ['print', 'captura'] }, step: 'area' }),
    item('circle', 'screen', L('Circle while talking', 'Circular enquanto fala'), { platforms: ['mac'], when: ['circle'] }),
    item('remind', 'remind', L('Reminders', 'Lembretes'), { tryIt: true, step: 'remind', rev: 2, say: L('Remind me in 10 minutes to stretch.', 'Me lembra em 10 minutos de alongar.') }),
    item('files', 'screen', L('Work with files', 'Mexer em arquivos'), { when: ['notLite'], off: { flag: 'allowActions', where: L('General', 'Geral') }, tryIt: true, step: 'files' }),
    item('team', 'bridge', L('Your OpenBot team', 'Sua equipe OpenBot'), { when: ['bridge'], synonyms: { en: ['team'], pt: ['equipe'] } }),
  ],
  menus: MENUS, steps, ui: REAL.ui,
};
const conds = (o = {}) => ({ snap: true, circle: true, hotkeys: true, wake: false, hands: true, notLite: true, bridge: false, gameMode: false, notch: false, updater: false, live: false, claude: true, problem: false, ...o });
const stateOf = (o = {}, c = {}) => ({ os: 'mac', actions: true, providers: [{ id: 'anthropic', on: true, models: [{ id: 'm' }] }], tour: { active: false, stepId: null, resumeStep: null, seen: [], offer: null, newCount: 0, lang: 'en', conds: conds(c), keys: { talk: '⌃⌥' }, platform: 'mac', hint: false, ...o } });

// ---------- the pure helpers ----------
const box = { BALU_TUTORIAL: CAT, navigator: { onLine: true }, setTimeout, clearTimeout };
box.globalThis = box;
vm.runInNewContext(tourJs, box);
const B = box.BaluTour;
assert.ok(B && typeof B.create === 'function', 'tour.js sets globalThis.BaluTour');
const ctx = (o, c) => B.ctxOf(stateOf(o, c));
const ids = (list) => list.map((s) => s.id);
const shows = (o, c) => ids(B.visibleSteps(CAT, ctx(o, c)));

// Which steps show.
eq(shows(), ['ask', 'quiet', 'facts', 'remind', 'draw', 'area', 'files', 'chat', 'talks'], 'a Mac with everything, and no error to copy');
assert.ok(shows({}, { problem: true }).includes('error'), 'with an error, its step');
assert.ok(!shows({ platform: 'linux' }).includes('area'), 'Mac and Windows only, even if a condition slipped');
eq(shows({ platform: 'linux' }, { snap: false, circle: false, hands: false }), ['ask', 'quiet', 'facts', 'remind', 'draw', 'chat', 'talks'], 'Linux without the helper');
eq(shows({}, { notLite: false }).filter((x) => x === 'draw' || x === 'files'), [], 'Lite: drawings and files hidden');
const win = ctx({ platform: 'windows' }, { circle: false });
eq(ids(B.visibleItems(CAT, win)), ['ask', 'area', 'remind', 'files'], 'Windows: no Mac-only item, no bridge');
assert.ok(ids(B.visibleItems(CAT, ctx({}, { bridge: true }))).includes('team'), 'with the bridge it shows');
// The conditions: the sidecar's, but what the panel draws from its own state goes by that state, so steps match the page.
const cond = (s, c = {}) => B.ctxOf({ ...s, tour: { conds: c } }).conds;
assert.equal(cond({ lite: true }).notLite, false, 'Lite from the panel state');
for (const [name, on, off] of [['problem', { problem: { code: 'E1' } }, { problem: null }], ['actions', { actions: true }, { actions: false }], ['gameMode', { gameMode: false }, { gameMode: null }], ['notch', { notch: 'off' }, { notch: null }],
  ['login', { login: { on: false } }, { login: null }], ['sync', { sync: { dir: '' } }, { sync: null }], ['syncOn', { sync: { dir: '/x' } }, { sync: { dir: '' } }], ['syncPaused', { sync: { paused: true } }, { sync: { paused: false } }],
  ['learnSkills', { learnSkills: false }, { learnSkills: null }], ['updateIdle', { update: { on: true, available: null } }, { update: { on: true, available: '9.9.9' } }],
  // Speaking's: how it talks, what speaks, its key, and VoiceStudio.
  ['account', { providers: [{ id: 'a', on: true }] }, { providers: [{ id: 'a' }] }], ['recent', { recent: [{ id: 'a' }] }, { recent: [] }], ['skills', { skills: [{ id: 'a' }] }, { skills: [] }], ['jobs', { jobs: [{ id: 'a' }] }, { jobs: [] }],
  ['live', { voiceMode: 'live' }, { voiceMode: 'classic' }], ['geminiKey', { geminiKey: true }, { geminiKey: false }], ['speaks', { replies: 'voice' }, { replies: 'text' }],
  ['fish', { tts: 'fish' }, { tts: 'gemini' }], ['gemini', { tts: 'gemini' }, { tts: 'fish' }], ['studio', { tts: 'voicestudio' }, { tts: 'gemini' }],
  ['eleven', { tts: 'elevenlabs' }, { tts: 'fish' }], ['fish', { tts: 'fish' }, { tts: 'elevenlabs' }], ['voiceKey', { tts: 'elevenlabs', elevenlabsKey: true }, { tts: 'elevenlabs', elevenlabsKey: false, fishKey: true, geminiKey: true }],
  ['elevenVoices', { eleven: { voices: [{ id: 'a' }] } }, { eleven: { voices: [] } }], ['elevenVoices', { eleven: { voices: [{ id: 'a' }] } }, { eleven: null }],
  ['voiceKey', { tts: 'fish', fishKey: true }, { tts: 'fish', fishKey: false, geminiKey: true }], ['voiceKey', { tts: 'gemini', geminiKey: true }, { tts: 'gemini', geminiKey: false, fishKey: true }], ['voiceKey', { tts: 'voicestudio' }, { tts: 'fish' }],
  ['voiceShared', { tts: 'gemini', geminiKey: true, geminiShared: true }, { tts: 'gemini', geminiKey: true, geminiShared: false }], ['voiceShared', { tts: 'gemini', geminiKey: true, geminiShared: true }, { tts: 'fish', geminiKey: true, geminiShared: true }],
  ['fishFree', { fishFree: true }, { fishFree: false }], ['studioOk', { studio: { ok: true } }, { studio: { ok: false } }], ['studioOk', { studio: { ok: true } }, { studio: null }],
  ['studioBusy', { tts: 'voicestudio', studio: null }, { tts: 'voicestudio', studio: { ok: false } }], ['studioBusy', { tts: 'voicestudio', studio: { checking: true } }, { tts: 'fish', studio: null }],
  ['studioVoices', { studio: { ok: true, voices: [{ id: 'a' }] } }, { studio: { ok: true, voices: [] } }],
  // The top's, Home's, Memory's, Abilities', Appearance's and Second brain's.
  ...Object.entries({ busy: [{ busy: true }, { busy: false }], canNew: [{ canNew: true }, { canNew: false }], usage: [{ usage: { requests: 1 } }, { usage: null }], teachPerm: [{ teachNeeds: 'screen' }, { teachNeeds: null }],
    statusWorking: [{ status: { state: 'controlling', teaching: true } }, { status: { state: 'ready' } }], statusTeaching: [{ status: { state: 'ready', teaching: true } }, { status: { state: 'controlling', teaching: true } }],
    statusPaused: [{ status: { state: 'paused' } }, { status: { state: 'ready' } }], statusOff: [{ status: { state: 'off' } }, { status: { state: 'paused' } }],
    commits: [{ commitments: [{}] }, { commitments: [] }], connections: [{ connections: [{ state: 'off' }] }, { connections: [] }], connError: [{ connections: [{ state: 'error' }] }, { connections: [{ state: 'connected' }] }],
    briefOn: [{ brief: { on: true } }, { brief: { on: false } }], briefTodo: [{ brief: { on: true, canTodoist: true } }, { brief: { on: false, canTodoist: true } }], hands: [{ focus: {} }, { focus: null }], focusOn: [{ focus: { until: 1 } }, { focus: { until: null } }],
    cursorSize: [{ sizes: [['default', 'Default'], ['cursor', 'Cursor']] }, { sizes: [['default', 'Default']] }],
    brainOn: [{ secondBrain: { using: { root: '/n' } } }, { secondBrain: { using: null, saved: { root: '/n' } } }], brainSaved: [{ secondBrain: { saved: { root: '/n' } } }, { secondBrain: { saved: null } }],
    brainAuto: [{ secondBrain: { saved: { root: '/n', raw: '/r' } } }, { secondBrain: { saved: { root: '/n', raw: null } } }] }).map(([k, [on, off]]) => [k, on, off]),
  // Listening's: voice control and its download, the pause and its key, the microphones, and what is switched on.
  ...[['voiceOn', { on: true }, { on: false }], ['wake', { wake: true }, { wake: false }], ['wakeOn', { wakeWord: true }, { wakeWord: false }], ['listenOn', { autoListen: true }, { autoListen: false }],
    ['paused', { paused: true }, { paused: false }], ['pauseKey', { pauseKeys: '⌃⌥M' }, { pauseKeys: null }], ['mics', { mics: [{ id: 'a' }] }, { mics: [] }],
    ['voiceDownload', { download: { status: 'missing' } }, { download: null }], ['voiceDownload', { download: { status: 'error' } }, { download: { status: 'downloading' } }],
    ['voiceWait', { on: true, download: { status: 'downloading' } }, { on: true, download: null }], ['snoozeOn', { snoozeListen: true }, { snoozeListen: false }],
    ['speechOnline', { lang: 'es-ES', langOnline: true }, { lang: 'es-ES', langOnline: null }], ['speechOnline', { lang: 'ar-SA', langOnline: null }, { lang: 'ar-SA', langOnline: false }],
    ['voiceLoading', { download: { status: 'downloading' } }, { download: { status: 'missing' } }], ['voiceError', { download: { status: 'error' } }, { download: { status: 'missing' } }],
  ].map(([k, on, off]) => [k, { voice: on }, { voice: off }])]) {
  assert.equal(cond(on, { [name]: false })[name], true, `${name}: on by the page's state`);
  assert.equal(cond(off, { [name]: true })[name], false, `${name}: off by the page's state`);
  assert.equal(cond({}, { [name]: true })[name], true, `${name}: the sidecar's when the state says nothing`);
}

// The counter runs within the menu, over the steps that show; the next menu; the nearest step for a name.
const all = B.visibleSteps(CAT, ctx());
eq(B.counter(all, 'ask'), { x: 1, y: 2 });
eq(B.counter(all, 'files'), { x: 5, y: 5 }, 'its menu only');
eq(B.counter(B.visibleSteps(CAT, ctx({}, { notLite: false })), 'area'), { x: 3, y: 3 });
assert.equal(B.nextMenu(all, 'ask').id, 'facts');
assert.equal(B.nextMenu(all, 'remind').id, 'chat');
assert.equal(B.nextMenu(all, 'talks'), null, 'the last menu has none');
assert.equal(B.nearest(CAT, all, 'draw').id, 'draw');
assert.equal(B.nearest(CAT, all, 'error').id, 'quiet', 'one that is off now: the next that shows');
assert.equal(B.nearest(CAT, all, 'error', -1).id, 'ask', 'or the one before, going back');
assert.equal(B.nearest(CAT, all.slice(0, 1), 'talks').id, 'ask', 'nothing after it: the last before');
for (const old of ['no-such', 7, '7', null, undefined]) assert.equal(B.nearest(CAT, all, old), null, `${old} is no step (a number from the old tour neither)`);
assert.equal(B.t('stepOf', 'pt', 9, 21), '9 de 21', 'from the content file, in Portuguese');
assert.equal(B.t('skipPart', 'pt'), 'Pular este menu');
assert.equal(B.t('noSuchKey', 'pt'), 'noSuchKey', 'a key missing from the content shows its own name, never a hidden copy');
REAL.ui.__onlyEn = { en: 'Only English' };
assert.equal(B.t('__onlyEn', 'pt'), 'Only English', 'a key without pt shows its English');
delete REAL.ui.__onlyEn;

// The words of a step: the person's keys, and the first wording whose conditions hold.
const [ask] = steps, text = (s, o, c) => B.stepText(s, ctx(o, c)).text;
assert.equal(text(ask), 'Hold ⌃⌥, speak and let go.', 'the person\'s keys');
assert.equal(text(ask, { lang: 'pt' }), 'Segure ⌃⌥, fale e solte.', 'in Portuguese');
assert.equal(text(ask, {}, { hotkeys: false, live: true }), 'Set the keys in your system settings.', 'no global keys, the first of the list');
assert.equal(text(ask, {}, { live: true, wake: true }), 'Tap ⌃⌥ to start the call.', 'Live before the wake word');
assert.equal(text(ask, {}, { wake: true }), 'Hold ⌃⌥, or say "Hey Balu".');
const plain = { ...ask, variants: [] };
assert.equal(text(plain, {}, { hotkeys: false }), 'Hold your keys, speak and let go. Set the keys in your system settings (see Shortcuts).', 'no wording and no keys: ui.keys in place and ui.noHotkeysKeys after');
assert.equal(text(plain, { lang: 'pt', keys: {} }), 'Segure suas teclas, fale e solte. Configure as teclas nas preferências do sistema (veja Atalhos).', 'a key not set, the same');
// A wording can have a title of its own, and a title the name on the page.
const named = { ...ask, title: L('Voice for {name}', 'Voz do {name}'), variants: [{ when: ['live'], title: L('The other key', 'A outra chave'), text: L('Other.') }, { when: ['wake'], text: L('Same title.') }] };
const titled = (s, c) => B.stepText(named, B.ctxOf({ ...stateOf({}, c), ...s })).title;
assert.equal(titled({ name: 'Bit' }), 'Voice for Bit'); assert.equal(titled({}), 'Voice for Balu', 'before the state names it');
assert.equal(titled({ name: 'Bit' }, { live: true }), 'The other key', 'the wording\'s title'); assert.equal(titled({ name: 'Bit' }, { wake: true }), 'Voice for Bit', 'a wording with none: the step\'s');
assert.equal(B.stepText({ ...named, variants: [{ when: ['live'], text: L('x'), example: L('Say hi.') }] }, ctx({}, { live: true })).example, 'Say hi.', 'an example of its own');
// The name that wakes me and the size of the download, anywhere in a step, as the page writes them.
const mine = B.stepText({ ...ask, title: L('Get ({size})'), text: L('Say “Hey {wake}”.'), example: L('{name}, {wake}, {size}'), variants: [] }, B.ctxOf({ ...stateOf(), name: 'Bit', voice: { wakeName: 'Sol', download: { size: '640 MB' } } }));
eq([mine.title, mine.text, mine.example], ['Get (640 MB)', 'Say “Hey Sol”.', 'Bit, Sol, 640 MB']);
eq(B.stepText(ask, ctx()), { title: 'Title ask', text: 'Hold ⌃⌥, speak and let go.', example: 'Say: “What is 15% of 230?”' });

// A menu's opening line is written on its first step, and goes on the first one that shows.
eq([ask, steps[1], steps.find((s) => s.id === 'facts')].map((s) => B.menuOpen(CAT, s, ctx())), ['In this menu: one.', 'In this menu: one.', 'In this menu: two.']);
assert.equal(B.menuOpen({ steps: [{ menu: 'x', open: L('With {key:talk}.', 'Com {key:talk}.') }] }, { menu: 'x' }, ctx({ lang: 'pt' })), 'Com ⌃⌥.', 'the person\'s keys there too');

// Search: no accents, no case, synonyms, never the bridge.
const pt = ctx({ lang: 'pt' });
const find = (q, c = pt) => ids(B.search(B.visibleItems(CAT, c), q, c.lang, c));
eq(find('lembrete'), ['remind'], '"lembrete" finds Lembretes');
eq(find('AREA'), ['area'], 'without the accent and in capitals');
eq(find('print'), ['area'], 'by synonym');
eq(find('screenshot', ctx()), ['area'], 'English synonyms in English');
eq(find('equipe'), [], 'the bridge item is not found without the bridge');
eq(find('equipe', ctx({ lang: 'pt' }, { bridge: true })), ['team']);
eq(find('xyzzy'), []);
// Hyphens don't count either, on either side.
const words = (q, ...synonyms) => B.search([item('mail', 'talk', L('Inbox', 'Caixa de entrada'), { synonyms: { en: synonyms, pt: synonyms } })], q, 'pt').length === 1;
for (const [q, w] of [['email', 'e-mail'], ['e-mail', 'email'], ['E‑Mail', 'e-mail'], ['e mail', 'e-mail'], ['passo-a-passo', 'passo a passo'], ['codigo fonte', 'código-fonte'], ['sessao', 'sessão']]) assert.ok(words(q, w), `"${q}" finds "${w}"`);
assert.ok(!words('email', 'mail'), 'and still not another word');

// Off and Try it.
const files = CAT.items.find((i) => i.id === 'files');
assert.equal(B.isOff(files, B.ctxOf({ ...stateOf(), actions: false })), true, 'Allow file edits off: the item says so');
assert.equal(B.isOff(files, ctx()), false);
assert.ok(B.tryBlock(CAT.items[0], B.ctxOf({ tour: { conds: conds({ claude: false }) }, providers: [] })), 'no model: Try it is off with a reason');
assert.equal(B.tryBlock(CAT.items[0], ctx()), null);
assert.equal(B.stepText({ ...ask, variants: [{ when: ['live'], text: L('Not yet.'), noTry: true }] }, ctx({}, { live: true })).noTry, true, 'a wording for when it can\'t be used says so');

// ---------- the real catalog ----------
// Speaking as the panel draws it with each voice: the state, and the steps after the three that are always there.
const STUDIO = { ok: true, engine: 'OmniVoice', voices: [{ id: 'a', name: 'Ben' }], voice: null };
const FRESH = { name: 'Balu', voiceMode: 'classic', replies: 'text', tts: 'fish', fishKey: false, fishFree: false, geminiKey: false, geminiShared: false, elevenlabsKey: false, eleven: null, studio: null };
const ELEVEN = { voices: [{ id: 'a', name: 'Clara' }], voice: 'a', why: null, note: '' };
const VOICES = [
  [{}, ['fala-chave'], 'a fresh install'],
  [{ replies: 'voice', fishKey: true }, ['fala-fish-modelo', 'fala-chave'], 'Fish Audio speaking'],
  [{ fishKey: true }, ['fala-chave'], 'Fish Audio with its key, only writing'],
  [{ replies: 'voice', fishKey: true, fishFree: true, voiceMode: 'live' }, ['fala-fish-modelo', 'fala-chave'], 'Fish Audio with no credit, Live with no key'],
  [{ tts: 'gemini' }, ['fala-chave'], 'Gemini with no key'],
  [{ tts: 'gemini', geminiKey: true, voiceMode: 'live' }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave'], 'Gemini with its key, Live'],
  [{ tts: 'gemini', geminiKey: true }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave'], 'Gemini with its key'],
  [{ tts: 'gemini', geminiKey: true, geminiShared: true, replies: 'voice' }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave'], 'Gemini with the Model page\'s key'],
  [{ tts: 'elevenlabs' }, ['fala-chave'], 'ElevenLabs with no key'],
  [{ tts: 'elevenlabs', elevenlabsKey: true, eleven: ELEVEN, replies: 'voice' }, ['fala-eleven-voz', 'fala-chave'], 'ElevenLabs with its key'],
  [{ tts: 'elevenlabs', elevenlabsKey: true, eleven: ELEVEN, voiceMode: 'live' }, ['fala-eleven-voz', 'fala-chave'], 'ElevenLabs with its key, Live'],
  [{ tts: 'elevenlabs', elevenlabsKey: true, eleven: { voices: [], why: 'network', note: 'x' } }, ['fala-eleven-voz', 'fala-chave'], 'ElevenLabs with no list of voices'],
  [{ tts: 'voicestudio', studio: STUDIO, replies: 'voice' }, ['fala-studio', 'fala-studio-voz', 'fala-studio-quanto'], 'VoiceStudio ready'],
  [{ tts: 'voicestudio', studio: { ...STUDIO, voices: [] } }, ['fala-studio', 'fala-studio-voz', 'fala-studio-quanto'], 'VoiceStudio with no saved voices'],
  [{ tts: 'voicestudio', studio: { ok: false, reason: 'offline' } }, ['fala-studio', 'fala-studio-quanto'], 'VoiceStudio closed'],
  [{ tts: 'voicestudio', replies: 'voice', studio: { ok: false, reason: 'offline' } }, ['fala-studio', 'fala-studio-quanto'], 'VoiceStudio closed, on Voice and text'],
  [{ tts: 'voicestudio', studio: null }, ['fala-studio', 'fala-studio-quanto'], 'VoiceStudio being looked for'],
].map(([s, more, what]) => [{ ...FRESH, ...s }, ['fala-modo', 'fala-respostas', 'fala-servico', ...more], what]);
// What goes before Speaking and after General, with nothing conditional on.
const MODEL = ['modelo-padrao', 'modelo-leve', 'modelo-contas', 'modelo-contas-locais', 'modelo-contas-lmstudio', 'modelo-contas-servidor', 'modelo-avancado'], SWITCHES = ['modelo-hibrido', 'modelo-subagentes', 'modelo-reservas'];
const TOP = ['balu', 'estado', 'expandir', 'daludi', 'encerrar'].map((x) => `topo-${x}`);
const HOME = (platform = 'mac', snap = true) => ['perguntar', 'explicar', 'ensina', 'lista', ...(snap ? ['area'] : []), 'nova', ...(platform === 'mac' ? [] : ['mostrar']), 'recentes'].map((x) => `inicio-${x}`); // on a Mac I'm always in the notch: no Show me
const LOOKS = ['aparencia-visual', 'aparencia-visual-2', 'aparencia-visual-3', 'aparencia-tamanho'];
const before = (platform, snap) => [...TOP, ...HOME(platform, snap), 'memoria-guardar', 'memoria-lembro', 'memoria-conhecer', 'memoria-compromissos', 'recursos-habilidades', 'recursos-conexoes', 'recursos-conectar', 'recursos-resumo', 'recursos-distracoes', 'recursos-agendadas', ...MODEL, ...SWITCHES, ...LOOKS];
const BEFORE = before();
const BRAIN = ['em-uso', 'como', 'raiz', 'provas', 'contexto', 'pesquisa', 'projetos', 'agentes', 'salvar'].map((x) => `cerebro-${x}`);
// And what goes after General: Second brain, What's new and the big window's, one line a menu, with nothing on its pages yet. Off a Mac there is no Live, so none of its two steps.
const BIG = { 'g-inicio': ['numeros', 'grafico', 'zerar'], 'g-conversa': ['mensagens', 'falar', 'escrever', 'enviar'], 'g-historico': ['buscar', 'guardar', 'abrir'], 'g-fluxos': ['fluxo-descrever', 'fluxo-quando', 'fluxo-montar', 'fluxo-lista'],
  'g-arquivos': ['arquivo-aviso', 'arquivo-escolher', 'arquivo-espaco', 'arquivo-perguntar'], 'g-conexoes': ['conexoes-aviso', 'chave', 'perguntar-antes', 'app-lista', 'app-atualizar'],
  'g-assistente': ['voz', 'ouvir', 'idioma', 'personalidade', 'saudacao', 'descartar', 'salvar'], live: ['estado', 'pausar', 'agora', 'aguardando', 'log', 'parar'], 'g-fim': ['recolher'] };
const AFTER = (platform = 'mac') => [...BRAIN, 'novidades-lista', 'novidades-versao', 'expandir-agora', ...Object.values(BIG).flat().filter((x) => platform === 'mac' || !['voz', 'ouvir'].includes(x)).map((x) => `grande-${x}`)];
// Listening as the panel draws it, on a Mac, on Windows and on Linux with no global keys: the state, the steps, the computer.
const HEAR = { on: true, paused: false, autoPause: 10, autoPauseChoices: [0, 5, 10, 30], pauseKeys: '⌃⌥M', keys: '⌃⌥', ready: true, mac: true, mute: true, autoListen: false, listenEvery: false, listenSecs: 8, listenChoices: [3, 5, 8, 10, 15], snoozeListen: false, wake: true, wakeWord: false, wakeName: 'Balu', mics: [{ id: 'a', name: 'Built-in' }], mic: '', micAuto: 'Built-in', download: null };
const PC = { mac: false }, NOKEYS = { ...PC, keys: null, pauseKeys: null }, DOWN = (status) => ({ ...PC, ready: false, download: { status, pct: 40, size: '640 MB' } });
const T1 = ['controle', 'pausar', 'pausar-sozinho', 'microfone'], MAC1 = [...T1, 'silenciar', 'idioma'], T2 = ['sozinho', 'lembretes', 'palavra', 'nome'], T2ON = ['sozinho', 'cada-resposta', 'espera', 'lembretes', 'palavra', 'nome'], GET = ['controle', 'baixar', ...T1.slice(1)];
const HEARS = [
  [{}, [...MAC1, ...T2], 'a fresh Mac'],
  [{ on: false }, [...MAC1.slice(0, -1), ...T2], 'voice control off on a Mac'],
  [{ paused: true, autoListen: true, wakeWord: true, snoozeListen: true }, [...MAC1, ...T2ON], 'paused, with the hands-free ones on'],
  [{ paused: true, pauseKeys: null }, [...MAC1, ...T2], 'paused, with no key for it'],
  [{}, [...MAC1, ...T2], 'Live', 'mac', { voiceMode: 'live', geminiKey: true }],
  [{ on: false, wakeWord: true, pauseKeys: null }, [...MAC1.slice(0, -1), ...T2], 'Live with voice control off and the wake word on', 'mac', { voiceMode: 'live', geminiKey: true }],
  [{ autoListen: true, wakeWord: true, snoozeListen: true }, [...MAC1, ...T2ON], 'all the hands-free ones on'],
  [{ mics: [] }, [...MAC1.filter((x) => x !== 'microfone'), ...T2], 'no microphone to pick'],
  [DOWN('missing'), [...GET, ...T2], 'Windows, the voice model to download', 'windows'],
  [DOWN('downloading'), [...T1, ...T2], 'Windows, downloading', 'windows'],
  [DOWN('error'), [...GET, ...T2], 'Windows, the download failed', 'windows'],
  [PC, [...T1, ...T2], 'Windows, ready', 'windows'],
  [{ ...PC, on: false, autoListen: true }, [...T1, ...T2ON], 'Windows, voice control off', 'windows'],
  [PC, [...T1, ...T2], 'Windows set to Live, where the keys work as in Classic', 'windows', { voiceMode: 'live' }],
  [NOKEYS, [...T1, ...T2], 'Linux with no global keys', 'linux'],
  [{ ...DOWN('missing'), ...NOKEYS, wake: false }, [...GET, 'sozinho', 'lembretes'], 'a computer with no wake word or global keys, to download', 'linux'],
  [{}, [...MAC1, ...T2], 'Live with no Gemini key', 'mac', { voiceMode: 'live' }],
  [{ paused: true }, [...MAC1, ...T2], 'Live, paused', 'mac', { voiceMode: 'live', geminiKey: true }],
  [{ lang: 'ar-SA' }, [...MAC1, ...T2], 'a language Apple understands online', 'mac'],
  [{ lang: 'es-ES', langOnline: true, autoListen: true }, [...MAC1, ...T2ON], 'and the same on Live, with auto-listen on', 'mac', { voiceMode: 'live', geminiKey: true }],
].map(([v, want, what, platform = 'mac', more]) => [{ ...FRESH, ...more, voice: { ...HEAR, ...v } }, want.map((x) => `escuta-${x}`), what, { platform }, { hotkeys: !('keys' in v) }]);
// Shortcuts as the panel draws it on each system, with the keys it comes with; and the commands to bind where no app may hold any.
const KEYS = { talk: 'Control + Option', write: 'Option + Command', highlight: 'Control + Command', summon: 'Control + Option + S', snap: 'Control + Option + A', list: 'Control + Option + L', pause: 'Control + Option + M' };
const PAIRS = { bind: null, shortcuts: { talk: { value: 'control+option', pairs: [] }, keys: [], highlight: { value: 'control+command', words: 'Control + Command', note: '' } }, writeKeys: { value: 'option+command', pairs: [] } };
const PC_KEYS = { ...PAIRS, shortcuts: { ...PAIRS.shortcuts, highlight: null }, voice: { ...HEAR, ...PC } }, BIND = { ...PC_KEYS, shortcuts: null, writeKeys: null, bind: { talk: 'balu --talk' }, voice: { ...HEAR, ...NOKEYS } };
const K = ['falar', 'escrever', 'mostrar', 'area', 'lista', 'pausar'], MAC_K = ['falar', 'destacar', ...K.slice(1)], COPY = ['falar', 'mostrar', 'perguntar', 'lista', 'painel'].map((x) => `comando-${x}`);
const keySteps = (platform, hotkeys = true) => (!hotkeys ? COPY : platform === 'mac' ? MAC_K : K).map((x) => `atalhos-${x}`);
const PRESSED = [
  [PAIRS, MAC_K, 'the keys a Mac comes with'],
  [{ ...PAIRS, shortcuts: { ...PAIRS.shortcuts, highlight: { value: null, words: null, note: '' } }, writeKeys: { value: 'off', pairs: [] }, voice: { ...HEAR, pauseKeys: null } }, MAC_K, 'no keys for circling, writing or pausing'],
  [{ ...PAIRS, voiceMode: 'live', geminiKey: true }, MAC_K, 'the keys on Live'],
  [PC_KEYS, K, 'the keys on Windows', 'windows'],
  [PC_KEYS, K.filter((x) => x !== 'area'), 'the keys on Linux, with no area to pick', 'linux', { snap: false, circle: false }],
  [BIND, COPY, 'the commands on Linux', 'linux', { hotkeys: false, snap: false, circle: false }],
  [{ ...BIND, voice: { ...BIND.voice, on: false } }, COPY, 'the commands, voice control off', 'linux', { hotkeys: false, snap: false, circle: false }],
].map(([s, want, what, platform = 'mac', c]) => [{ ...FRESH, ...s }, want.map((x) => `atalhos-${x}`), what, { platform, keys: KEYS }, c]);
// General as the panel draws it: 14 options, or up to 17 with the ones that come and go. And Listening and Shortcuts on a fresh Mac.
const GENERAL = { ...PAIRS, voice: HEAR, notch: 'off', gameMode: true, learnSkills: true, login: { on: true }, sync: { dir: '' }, actions: false, problem: null, update: { on: false, available: null } };
{
  const real = (s = {}, o = {}, c = {}) => B.ctxOf({ ...stateOf(o, c), ...GENERAL, ...s });
  const whole = (s, o, c) => ids(B.visibleSteps(REAL, real(s, o, c))), run = (...a) => whole(...a).filter((id) => id.startsWith('geral-'));
  const base = run();
  const listen = (platform) => HEARS[platform === 'mac' ? 0 : 11][1], speak = (want, platform) => (platform === 'mac' ? want : want.slice(1));
  eq(REAL.menus.map((m) => m.id), ['topo', 'inicio', 'memoria', 'recursos', 'modelo', 'aparencia', 'fala', 'escuta', 'atalhos', 'geral', 'segundo-cerebro', 'novidades', ...Object.keys(BIG)], 'the menus, in the sidebar\'s order, then the big window\'s');
  for (const [s, want, what] of VOICES) for (const platform of ALL) eq(whole(s, { platform }), [...before(platform), ...speak(want, platform), ...listen(platform), ...keySteps(platform), ...run({}, { platform }), ...AFTER(platform)], `${what}: exactly its options, between Model's and Listening's (${platform})`);
  for (const [s, want, what, o, c] of HEARS) eq(whole({ ...s, ...(c.hotkeys ? {} : { bind: BIND.bind }) }, o, c), [...before(o.platform), ...speak(VOICES[0][1], o.platform), ...want, ...keySteps(o.platform, c.hotkeys), ...run({}, o, c), ...AFTER(o.platform)], `${what}: exactly its options, between Speaking's and Shortcuts'`);
  for (const [s, want, what, o, c] of PRESSED) eq(whole(s, o, c).filter((id) => id.startsWith('atalhos-')), want, `${what}: exactly its options`);
  // Circling is a step of its own on a Mac; elsewhere it is in Talk, and only where it works. A page with no keys says how to make them.
  assert.equal(base.length, 14);
  // This version's: Check for updates only in a build that updates, waiting or not; a flow's result once there is one.
  for (const available of [null, '9.9.9']) eq(whole({ update: { on: true, available } }, {}, { updater: true }).slice(0, 7), [...TOP, 'topo-atualizar', 'inicio-perguntar'], `the menu's update button (waiting: ${available})`);
  eq(whole({}, {}, { flowResult: true }).filter((id) => id.startsWith('grande-fluxo-')).slice(-2), ['grande-fluxo-lista', 'grande-fluxo-resultado']);
  // The big window's others that come and go, each by what is on its page: what it adds, and what it takes away.
  for (const [c, more, less = []] of [[{ flowResult: true }, ['fluxo-resultado']], [{ actionCard: true }, ['acao']], [{ flows: true }, ['fluxo-editar', 'fluxo-apagar']], [{ flows: true, flowDraft: true }, ['fluxo-custo', 'fluxo-aprovar', 'fluxo-editar', 'fluxo-apagar']],
    [{ flows: true, flowOn: true }, ['fluxo-rodar', 'fluxo-pausar', 'fluxo-editar', 'fluxo-apagar']], [{ files: true }, ['arquivo-apagar']], [{ moreApps: true }, ['app-mais']], [{ bridge: true }, ['equipe']], [{ showsOff: true }, [], ['pausar']], [{ chats: true, history: true, homeUse: true, homeNumbers: true, composioKey: true, busy: true, waiting: true, logged: true }, []]]) {
    const mine = AFTER().filter((id) => id.startsWith('grande-')), got = whole({}, {}, c).filter((id) => id.startsWith('grande-')), big = (x) => `grande-${x}`;
    eq([got.filter((id) => !mine.includes(id)), mine.filter((id) => !got.includes(id))], [more.map(big), less.map(big)], `${Object.keys(c).join(', ')}: exactly its options`);
  }
  assert.ok(whole({ lite: true }).includes('inicio-ensina') && whole({}, {}, { claude: false }).includes('inicio-ensina'), 'Teach me shows its step where it can\'t be used yet, as its button does');
  eq([run({ update: { on: true, available: null } }), run({ actions: true }), run({ problem: { code: 'E1' } })].map((x) => x.filter((id) => !base.includes(id))),
    [['geral-ajuda-atualizacao'], ['geral-pular-pedidos'], ['geral-ajuda-copiar-erro']], 'the three that come and go, each with its own state');
  assert.equal(run({ update: { on: true, available: '9.9.9' } }).length, 14, 'an update waiting: the link is gone, and its step');
  assert.equal(run({ notch: null, gameMode: null, login: null, sync: null, learnSkills: null }).length, 9, 'and what this computer has no option for');
  eq(base.slice(0, 2), ['geral-idioma', 'geral-sons']);
  // The strip over Home, and Model: what shows with no account, with one that went out, with a permission off, and with each
  // of Advanced's three on (its own page then, with a step per row).
  const CLAUDE = { id: 'anthropic', on: true, models: [{ id: 'm', levels: ['low', 'high'] }] }, WITH = { providers: [CLAUDE], model: { provider: 'anthropic', id: 'm' } }, OUT = { ...WITH, providers: [{ ...CLAUDE, on: false }] };
  const model = (s, c) => whole(s, {}, c).filter((id) => id.startsWith('modelo-')), strip = (s, c) => whole(s, {}, c)[TOP.length] === 'inicio-conectar';
  eq([{ providers: [] }, OUT, WITH, { ...WITH, permsMissing: [] }, { ...WITH, permsMissing: ['mic'] }, { ...WITH, permsMissing: ['mic'], atLimit: true }, { ...WITH, permsMissing: ['mic'], atLimit: true, fallbacks: { on: true } }].map((s) => strip(s)), [true, true, false, false, true, true, true], 'the strip\'s step only while there is a strip');
  eq(model({ providers: [] }), MODEL, 'no account: none of the switches that need one');
  eq(model(WITH), ['modelo-padrao', 'modelo-esforco', ...MODEL.slice(1), ...SWITCHES], 'a model with levels: its Effort too');
  const ON = { hybrid: [{ on: true }, ['modelo-hibrido-todas', 'modelo-hibrido-codigo', 'modelo-hibrido-computador', 'modelo-hibrido-web', 'modelo-hibrido-desenho', 'modelo-hibrido-agentes']],
    subagents: [{ on: true, crew: [{ id: 'reviewer' }, { id: 'tidier' }] }, ['modelo-delegar', 'modelo-explorador', 'modelo-construtor', 'modelo-redator', 'modelo-revisor', 'modelo-organizador']],
    fallbacks: [{ on: true }, ['modelo-primeira-reserva', 'modelo-segunda-reserva']] };
  for (const [k, [on, own]] of Object.entries(ON)) {
    const got = model({ ...WITH, [k]: on }), at = SWITCHES[Object.keys(ON).indexOf(k)];
    eq(got.filter((id) => !model(WITH).includes(id)), own, `${k} on: its own rows`);
    assert.equal(got[got.indexOf(at) + 1], own[0], `${k}: right after its switch`);
    eq(model({ ...WITH, [k]: { ...on, on: false } }), [...model(WITH)], `${k} off: none of them`);
  }
  // The key's step is named after the service that speaks, as its row is.
  const key = (s, lang) => B.stepText(REAL.steps.find((st) => st.id === 'fala-chave'), real({ ...FRESH, ...s }, { lang })).title;
  for (const s of [{}, { fishKey: true }]) eq([key(s, 'en'), key(s, 'pt')], ['Fish Audio key', 'Chave Fish Audio']);
  for (const s of [{}, { geminiKey: true }, { geminiKey: true, geminiShared: true }]) eq([key({ tts: 'gemini', ...s }, 'en'), key({ tts: 'gemini', ...s }, 'pt')], ['Gemini key', 'Chave Gemini']);
  for (const s of [{}, { elevenlabsKey: true, eleven: ELEVEN }]) eq([key({ tts: 'elevenlabs', ...s }, 'en'), key({ tts: 'elevenlabs', ...s }, 'pt')], ['ElevenLabs key', 'Chave ElevenLabs']);
  // The download's step is named after its button, which says the size, or that it failed.
  const get = (s, lang) => B.stepText(REAL.steps.find((st) => st.id === 'escuta-baixar'), real(s, { lang })).title;
  eq(['en', 'pt'].map((l) => get(HEARS[8][0], l)), ['Download (640 MB)', 'Baixar (640 MB)']); eq(['en', 'pt'].map((l) => get(HEARS[10][0], l)), ['Retry the download', 'Tentar baixar de novo']);
  // Every wording is one some state shows, and none shows a raw key.
  const LIVE = { voiceMode: 'live', geminiKey: true }, MORE_KEYS = [...[PC_KEYS, BIND].flatMap((s) => [{ on: false }, { paused: true }, DOWN('missing'), DOWN('downloading')].map((v) => ({ ...s, voice: { ...s.voice, ...v } }))), ...[{ voiceMode: 'live' }, { voiceMode: 'live', geminiKey: true, voice: { ...HEAR, paused: true } }, { voice: { ...HEAR, on: false } }, { voice: { ...HEAR, paused: true } }].map((s) => ({ ...FRESH, ...PAIRS, ...s })),
    ...[{}, { pauseKeys: null }].flatMap((k) => [{ paused: true }, {}].flatMap((p) => [[{}], [{ on: false }], [DOWN('missing')], [{}, LIVE]].map(([v, live]) => ({ ...FRESH, ...PAIRS, ...live, voice: { ...HEAR, ...k, ...p, ...v } }))))]; // Pause listening: with its keys or not, on or not, with a voice that hears or not, and on Live
  // What the top, Home, Memory, Abilities, Appearance and Second brain go by.
  const APP = (state, more) => ({ connections: [{ name: 'Notion', state, ...more }] }), SIZES = [['default', 'Default'], ['small', 'Small'], ['cursor', 'Cursor']], NOTES = { root: '/home/eu/Notas', raw: '/home/eu/Notas/_raw' };
  const PLACES = [...['ready', 'paused', 'off', 'controlling'].map((x) => ({ status: { state: x } })), { status: { state: 'ready', teaching: true } }, { busy: true }, { canNew: false }, { canNew: true }, { teachNeeds: 'screen' }, { ...WITH, atLimit: true }, { ...WITH, recent: [] },
    { commitments: [] }, { commitments: [{ id: 'a' }] }, { connections: [] }, APP('connected'), APP('error'), { brief: { on: false, canTodoist: true } }, { brief: { on: true, canTodoist: true } }, { brief: { on: true, canTodoist: false } }, { brief: { on: false, canTodoist: false }, focus: null },
    { focus: { until: null } }, { focus: { until: 1 } }, { sizes: SIZES }, { sizes: SIZES.slice(0, 2) }, { secondBrain: { saved: null, using: null } }, { secondBrain: { saved: NOTES, using: null, missing: true } }, { secondBrain: { saved: NOTES, using: NOTES } }];
  const states = [...PLACES, ...PLACES.map((x) => ({ ...WITH, ...x })), {}, { actions: true }, { notchReal: true, notch: 'spread' }, { sync: { dir: '/x' } }, { sync: { dir: '/x', paused: true } }, { problem: { code: 'E1' } }, { lite: true }, { facts: [] }, { facts: [{ id: 'a' }] }, { update: { on: true, available: null } }, { update: { on: true, available: '9.9.9' } }, { providers: [], recent: [], skills: [], jobs: [], facts: [] }, OUT, { ...WITH, permsMissing: ['mic'], recent: [{ id: 'a' }], skills: [{ id: 'a' }], jobs: [{ id: 'a' }] }, ...Object.entries(ON).map(([k, [on]]) => ({ ...WITH, [k]: on })), ...VOICES.map(([s]) => s), ...HEARS.map(([s]) => s), ...PRESSED.map(([s]) => s), ...MORE_KEYS], said = new Set();
  for (const s of states) for (const c of [{}, { hands: false }, { hotkeys: false }, { claude: false }, { updater: true, chats: true, flows: true, flowResult: true }]) for (const platform of ALL) { const x = real(s, { platform }, c); for (const st of B.visibleSteps(REAL, x)) said.add(B.stepText(st, x).text); }
  // The big window's, in each of its states (tourstates.mjs), as the sidecar tells it.
  for (const [, , query] of ALL_STATES) {
    const f = factsOf(query), is = (k) => f.has(k), told = stateOf({ platform: is('mac') ? 'mac' : 'windows' }, { claude: false, ...Object.fromEntries([...f].map((k) => [k, true])) }).tour;
    const x = B.ctxOf({ tour: told, voice: { ...HEAR, on: is('voiceOn'), paused: is('paused'), download: is('voiceWait') ? { status: is('voiceLoading') ? 'downloading' : 'missing', pct: 40, size: '640 MB' } : null } });
    for (const st of B.visibleSteps(REAL, x)) if (st.window === 'dashboard') said.add(B.stepText(st, x).text);
  }
  for (const st of REAL.steps) for (const [i, v] of st.variants.entries()) assert.ok(said.has(B.stepText({ ...st, text: v.text, variants: [] }, real({ voice: { ...HEAR, ...DOWN('missing') } })).text), `real: ${st.id} shows its wording ${i} in some state`);
  const none = real({}, { keys: {} }, { hotkeys: false });
  for (const x of [...REAL.steps.map((st) => B.stepText(st, none)), ...REAL.items.map((it) => B.itemText(it, none))]) assert.ok(!/\{key:/.test(JSON.stringify(x)), 'real: never a raw key placeholder');
  // Speaking, state by state: what each wording has to say there, and what it must not. [state, step, has, hasn't, example]
  const OFF = { ok: false, reason: 'offline' }, SAYS = [
    // The top: how I am now, and what brings me back.
    [{ status: { state: 'ready' } }, 'topo-estado', ['Listening: ready to hear you.', 'Ouvindo: pronto para escutar você.']],
    [{ status: { state: 'paused' } }, 'topo-estado', ['Resume, beside it, turns listening back on', 'Retomar, ao lado, liga a escuta de novo'], /Turn on|Ligar/],
    [{ status: { state: 'off' } }, 'topo-estado', ['Turn on, which makes me listen, or See why', 'Ligar, que me faz ouvir, ou Ver por quê'], /Resume|Retomar/],
    // The strip over Home says what is missing, and its button's own name.
    [{ providers: [] }, 'inicio-conectar', ['Connect opens the Accounts tab', 'Conectar abre a aba Contas']],
    [OUT, 'inicio-conectar', ['Sign in opens the page', 'Entrar abre a página'], /Connect |Conectar /],
    [{ ...WITH, atLimit: true }, 'inicio-conectar', ['Change AI opens Model', 'Trocar IA abre Modelo'], /permission|permissão/],
    [{ ...WITH, permsMissing: ['mic'] }, 'inicio-conectar', ['Fix shows where to turn it on', 'Resolver mostra onde ligar'], /Change AI|Trocar IA/],
    // Teach me: where it can't work, that it can't, why, and never what to write.
    [WITH, 'inicio-ensina', ['Finish it with what you want to learn', 'Complete com o que quer aprender'], null, ['Write: “Teach me to', 'Escreva: “Me ensina a']],
    ...[[{ ...WITH, lite: true }, ['Lite mode is on', 'o Modo leve está ligado']], [{ ...WITH, teachNeeds: 'screen' }, ['a computer permission is missing', 'falta uma permissão do computador']]].map(([x, why]) => [x, 'inicio-ensina', why, /Finish it|Complete com|already written|já escrito/]),
    // With no AI, or one that went out: asking can't be used yet, and no example says to write.
    ...[{ providers: [] }, OUT].flatMap((x) => ['inicio-perguntar', 'inicio-explicar', 'memoria-conhecer', 'recursos-conectar'].map((id) => [x, id, ['You cannot use it yet', 'Ainda não dá para usar'], null, ['with an AI connected', 'com uma IA conectada']])),
    // Memory, Abilities: empty, the examples to press only with an AI; a list, its buttons.
    [{ providers: [], facts: [] }, 'memoria-lembro', ['It is still empty.', 'Ainda está vazio.'], /The examples|Os exemplos/],
    [{ ...WITH, facts: [] }, 'memoria-lembro', ['The examples are buttons', 'Os exemplos são botões']],
    [{ commitments: [] }, 'memoria-compromissos', ['It is still empty.', 'Ainda está vazio.']],
    [{ commitments: [{ id: 'a' }] }, 'memoria-compromissos', ['Both ask you to Confirm.', 'Os dois pedem Confirmar.'], /empty|vazio/],
    [{ connections: [] }, 'recursos-conexoes', ['There are none yet.', 'Ainda não há nenhum.']],
    [APP('needs-login'), 'recursos-conexoes', ['Connect opens the account or links it again', 'Conectar abre a conta ou liga de novo'], /Sign in|Entrar/],
    [APP('error'), 'recursos-conexoes', ['Try again makes the link again. Copy details', 'Tentar de novo refaz a ligação. Copiar detalhes']],
    [{ brief: { on: false, canTodoist: true } }, 'recursos-resumo', ['It is off at first', 'Vem desligado'], /It is on|Está ligado/],
    [{ brief: { on: true, canTodoist: true } }, 'recursos-resumo', ['It is on: use the switch if you want it off', 'Está ligado: use a chavinha se quiser desligar'], /off at first|Vem desligado/],
    // Appearance: Cursor only where there is one. Second brain: none yet, in use, and one that can't be found.
    [{ sizes: SIZES }, 'aparencia-tamanho', ['Cursor: I become', 'Cursor: viro']], [{ sizes: SIZES.slice(0, 2) }, 'aparencia-tamanho', ['Small: half', 'Pequeno: metade'], /Cursor/],
    [{ secondBrain: { saved: null, using: null } }, 'cerebro-em-uso', ['There is none yet', 'Ainda não há nenhuma']],
    [{ secondBrain: { saved: NOTES, using: NOTES } }, 'cerebro-em-uso', ['deletes nothing in it', 'não apaga nada dela'], /none yet|Ainda não há/],
    [{ secondBrain: { saved: NOTES, using: null, missing: true } }, 'cerebro-em-uso', ['I cannot find the folder you saved', 'Eu não encontro a pasta que você salvou']],
    // Before Live is picked: whose key, that it may cost, and where the voice goes. On Live too.
    [{}, 'fala-modo', ['with your Google key. It may be charged, and what you say goes to Google.', 'com a sua chave do Google. Pode ser cobrado, e a sua fala vai para o Google.']],
    [{ voiceMode: 'live' }, 'fala-modo', ['the Gemini key is missing', 'falta a chave do Gemini'], null, ['with the key', 'com a chave']],
    [{ voiceMode: 'live' }, 'fala-modo', ['It may be charged to your Google account.', 'Pode ser cobrado na sua conta do Google.']],
    [{ voiceMode: 'live', geminiKey: true }, 'fala-modo', ['It may be charged to your Google account.', 'Pode ser cobrado na sua conta do Google.']],
    [{ voiceMode: 'live', geminiKey: true }, 'fala-modo', ['Google gets what you say and, if I look, your screen, and may use that on the free plan.', 'O Google recebe a sua fala e, se eu olhar, a sua tela, e pode usar isso no plano grátis.']],
    // On Voice and text with VoiceStudio closed: only writing, said right there; not while it's being looked for, or ready.
    [{ tts: 'voicestudio', replies: 'voice', studio: OFF }, 'fala-respostas', ['VoiceStudio is not ready: for now I only write. See how to fix it under VoiceStudio, further down.', 'o VoiceStudio não está pronto: por enquanto eu só escrevo. Veja como resolver em VoiceStudio, mais abaixo.'], /say it out loud|também falo/, ['with VoiceStudio ready', 'com o VoiceStudio pronto']],
    ...[null, { ok: false, checking: true }, STUDIO].map((studio) => [{ tts: 'voicestudio', replies: 'voice', studio }, 'fala-respostas', ['say it out loud', 'também falo em voz alta'], /not ready|não está pronto/]),
    [{ tts: 'voicestudio', studio: OFF }, 'fala-respostas', ['It is on Text only', 'Está em Só texto'], /not ready|não está pronto/],
    // Who is paid, on the person's own account there; Gemini and ElevenLabs have a free share, with a limit.
    ...['classic', 'live'].flatMap((voiceMode) => ['fish', 'gemini', 'elevenlabs'].map((tts) => [{ voiceMode, tts }, 'fala-servico', ['ElevenLabs: natural voices. All three are billed to your account there; Gemini and ElevenLabs have a limited free share.', 'ElevenLabs: vozes naturais. Os três são cobrados na sua conta de lá; Gemini e ElevenLabs têm uma parte grátis limitada.']])),
    // ElevenLabs: the account's voices, or why there are none; its key is the person's own, and what Balu says is charged there.
    [{ tts: 'elevenlabs', elevenlabsKey: true, eleven: ELEVEN }, 'fala-eleven-voz', ['Pick one and I start speaking with it. Some only work on their paid plan', 'Escolha uma e eu passo a falar com ela. Algumas só funcionam no plano pago de lá'], /none yet|não há nenhuma/],
    ...[null, { voices: [], why: 'key', note: 'x' }].map((eleven) => [{ tts: 'elevenlabs', elevenlabsKey: true, eleven }, 'fala-eleven-voz', ['There are none yet, and this line says why.', 'Por enquanto não há nenhuma, e esta linha diz o motivo.'], /start speaking with it|passo a falar/]),
    [{ tts: 'elevenlabs' }, 'fala-chave', ['your account there, which charges for what I say after the free share. It is kept safely on this computer.', 'sua conta, que cobra pelo que eu falo depois da parte grátis. Fica guardada com segurança aqui.'], /Fish|Gemini|Remov/],
    [{ tts: 'elevenlabs', elevenlabsKey: true, eleven: ELEVEN }, 'fala-chave', ['your ElevenLabs account, which charges for what I say. Yours is already kept safely', 'sua conta do ElevenLabs, que cobra pelo que eu falo. A sua já está guardada com segurança'], /Fish|Gemini/],
    // Its example says to install VoiceStudio only to who isn't on it (ready or not), on Live too.
    ...['classic', 'live'].flatMap((voiceMode) => [
      ...['fish', 'gemini'].map((tts) => [{ voiceMode, tts }, 'fala-servico', [voiceMode === 'live' ? 'outside Live' : 'It comes set to Fish Audio.', voiceMode === 'live' ? 'fora do Ao vivo' : 'Vem em Fish Audio.'], null, ['install VoiceStudio', 'instale o VoiceStudio']]),
      ...[null, OFF, STUDIO].map((studio) => [{ voiceMode, tts: 'voicestudio', studio }, 'fala-servico', [voiceMode === 'live' ? 'outside Live' : 'It comes set to Fish Audio.', voiceMode === 'live' ? 'fora do Ao vivo' : 'Vem em Fish Audio.'], /install|instale/, ['for a voice with more feeling, use Fish Audio', 'para uma voz com mais emoção, use Fish Audio']]),
    ]),
    // No credit at Fish Audio: never "ran out" (there may never have been any), and what the app does once there is some.
    [{ replies: 'voice', fishKey: true, fishFree: true }, 'fala-fish-modelo', ['You have no credit at Fish Audio, so I speak with their free model. After you add credit, open this page again: your pick comes back.', 'Você está sem créditos na Fish Audio, então eu falo com o modelo grátis de lá. Depois de pôr créditos, abra esta página de novo: volta a sua escolha.'], /acabaram|ran out|use S2\.1 Pro/, ['for when there is credit', 'para quando houver créditos']],
    [{ replies: 'voice', fishKey: true }, 'fala-fish-modelo', ['It comes set to Drama 3.', 'Vem em Drama 3.'], /free model|modelo grátis/, ['use S2.1 Pro', 'use S2.1 Pro']],
    // Without the Gemini key Live stops too, when it's Live that is on.
    [{ tts: 'gemini', geminiKey: true, voiceMode: 'live' }, 'fala-chave', ['if there is none, I only write, and Live stops.', 'se não houver, só escrevo, e o Ao vivo para.']],
    [{ tts: 'gemini', geminiKey: true }, 'fala-chave', ['if there is none, I only write.', 'se não houver, só escrevo.'], /\bLive\b|Ao vivo/],
  ];
  for (const [s, id, has, not, example] of SAYS) for (const [i, lang] of ['en', 'pt'].entries()) {
    const w = B.stepText(REAL.steps.find((st) => st.id === id), real({ ...FRESH, ...s }, { lang })), what = `real: ${id}, ${JSON.stringify(s)}, ${lang}`;
    assert.ok(w.text.includes(has[i]), `${what}: "${has[i]}" in "${w.text}"`);
    if (not) assert.doesNotMatch(JSON.stringify(w), not, what);
    if (example) assert.ok(w.example.includes(example[i]), `${what}: ${w.example}`);
  }
  // Listening the same way, on each computer: [state, computer, step, has, hasn't, example]. What it costs and where the voice
  // goes are said before the switch; what is on and can't work yet says why; an example is one they can use now.
  const FREE = { autoListen: true, wakeWord: true, snoozeListen: true }, NO_LIVE = /\bLive\b|Ao vivo/, NOT_MAC = /\bMac\b|Apple|\bLive\b|Ao vivo/;
  const HANDS = ['escuta-sozinho', 'escuta-lembretes', 'escuta-palavra'], size = sizeLabel();
  const HEARD = [
    [{}, 'mac', 'escuta-controle', ['text on this Mac or, in some languages, on Apple’s computers', 'texto neste Mac ou, em alguns idiomas, nos computadores da Apple'], NO_LIVE],
    [PC, 'windows', 'escuta-controle', ['right here, and only the text goes to the AI', 'aqui mesmo, e só o texto vai para a IA'], NOT_MAC],
    [NOKEYS, 'linux', 'escuta-controle', ['the Shortcuts menu shows how', 'o menu Atalhos mostra como'], NOT_MAC],
    [{ ...PC, on: false }, 'windows', 'escuta-controle', [`starts the download of a ${size} file`, `começa a baixar um arquivo de ${size}`], NOT_MAC, ['With it on', 'Com ele ligado']],
    [{ on: false }, 'mac', 'escuta-controle', ['It is off', 'Está desligado'], /download|baixar/, ['With it on', 'Com ele ligado']],
    [{}, 'mac', 'escuta-controle', ['your voice goes to Google', 'a sua voz vai para o Google'], null, ['In the call', 'Na chamada'], LIVE],
    [{ on: false }, 'mac', 'escuta-controle', ['with it on or off', 'com ela ligada ou não'], null, null, LIVE],
    [{}, 'mac', 'escuta-controle', ['The Gemini key is missing, so the call does not start', 'Falta a chave do Gemini, então a chamada não começa'], null, ['pick Classic', 'escolha Clássico'], { voiceMode: 'live' }],
    [{ paused: true }, 'mac', 'escuta-controle', ['no call starts now', 'nenhuma chamada começa'], null, ['Once you resume', 'Depois de retomar'], LIVE],
    [{ paused: true }, 'mac', 'escuta-controle', ['I am not hearing you now', 'agora eu não ouço você'], NO_LIVE, ['Once you resume', 'Depois de retomar']],
    ...['missing', 'error', 'downloading'].flatMap((x) => [
      [DOWN(x), 'windows', 'escuta-controle', ['Until then, write to me', 'Até lá, escreva para mim'], NOT_MAC, ['After the download', 'Depois do download']],
      ...HANDS.map((id) => [{ ...DOWN(x), ...FREE }, 'windows', id, ['only works after the download on the Talking tab is done', 'Só funciona depois que o download da aba Falar terminar'], NOT_MAC])]),
    [DOWN('missing'), 'windows', 'escuta-baixar', ['a file of 640 MB, just once. It costs nothing.', 'um arquivo de 640 MB, uma única vez. Não custa nada.']],
    [DOWN('error'), 'windows', 'escuta-baixar', ['the internet and the free space on the disk', 'a internet e o espaço livre no disco']],
    [{ paused: true }, 'mac', 'escuta-pausar', ['It is on', 'Está ligada'], /Good for meetings|Serve para reuniões/, ['is the meeting over?', 'a reunião acabou?']],
    [{}, 'mac', 'escuta-pausar-sozinho', ['it stays on until you turn it off', 'ela fica ligada até você desligar']],
    [{ ...PC, on: false }, 'windows', 'escuta-pausar-sozinho', ['only works with Voice control on', 'Só funciona com o Controle por voz ligado'], NOT_MAC],
    // Silence pauses nothing with the Wake word on, whatever the computer or the mode; with it off, the step says so too.
    ...[[{}, 'mac'], [{}, 'mac', LIVE], [PC, 'windows']].map(([v, os, more]) => [v, os, 'escuta-pausar-sozinho', ['only counts with the Wake word off', 'Só vale com a Palavra de ativação desligada'], /it is on now|está ligada agora/, null, more]),
    ...[[{}, 'mac'], [{}, 'mac', LIVE], [PC, 'windows'], [{ ...PC, on: false }, 'windows']].map(([v, os, more]) => [{ ...v, wakeWord: true }, os, 'escuta-pausar-sozinho', ['it is on now: silence does not pause me', 'ela está ligada agora: o silêncio não me pausa'], null, null, more]),
    [PC, 'windows', 'escuta-microfone', ['the computer’s default microphone', 'o microfone padrão do computador'], NOT_MAC],
    [{}, 'mac', 'escuta-silenciar', ['through the same headset, they keep playing', 'pelo mesmo fone, eles continuam'], NO_LIVE],
    [{}, 'mac', 'escuta-silenciar', ['It is for Classic mode', 'Vale para o modo Clássico'], null, null, LIVE],
    [{ lang: 'ar-SA' }, 'mac', 'escuta-idioma', ['In this one, your voice goes to Apple.', 'Neste, a sua voz vai para a Apple.'], NO_LIVE],
    [{ lang: 'ar-SA' }, 'mac', 'escuta-idioma', ['to Google on Live and to Apple on Classic', 'para o Google em Ao vivo e para a Apple no Clássico'], null, null, LIVE],
    [{}, 'mac', 'escuta-idioma', ['your voice goes to Google in any language', 'a sua voz vai para o Google em qualquer idioma'], null, null, LIVE],
    // The microphone opens by itself only after what was asked aloud, and never on Live (a reminder's neither).
    [{}, 'mac', 'escuta-sozinho', ['When you talk to me and I end with a question', 'Quando você fala comigo e eu termino com uma pergunta'], NO_LIVE],
    [FREE, 'mac', 'escuta-cada-resposta', ['When you talk to me', 'Quando você fala comigo'], NO_LIVE],
    ...['escuta-cada-resposta', 'escuta-espera'].map((id) => [FREE, 'mac', id, ['This is for Classic mode', 'Vale para o modo Clássico'], null, null, LIVE]),
    ...['escuta-sozinho', 'escuta-lembretes'].flatMap((id) => [{}, { on: false }].map((v) => [v, 'mac', id, ['This is for Classic mode', 'Vale para o modo Clássico'], /Voice control|Controle por voz/, null, LIVE])),
    [{}, 'mac', 'escuta-lembretes', ['it does not open by itself', 'ele não abre sozinho'], null, ['start the call', 'comece a chamada'], LIVE],
    ...HANDS.flatMap((id) => [
      [{ ...PC, on: false }, 'windows', id, ['It needs Voice control, which is off now, on the Talking tab', 'Precisa do Controle por voz, que está desligado agora, na aba Falar'], NOT_MAC],
      [{ ...FREE, paused: true }, 'mac', id, ['but Pause listening is on too', 'mas Pausar a escuta também está'], NO_LIVE],
      [FREE, 'mac', id, ['It is on', 'Está ligad'], /comes off|Vem desligad/]]),
    // The name alone never wakes me: it is said with "Hey". What is heard while waiting stays here; a Live call goes to Google.
    ...[[{}, 'mac'], [PC, 'windows'], [NOKEYS, 'linux'], [{ wakeWord: true }, 'mac']].map(([v, os]) => [v, os, 'escuta-palavra', ['What it hears while it waits does not leave this computer', 'O que ele ouve na espera não sai deste computador'], NO_LIVE, ['“Hey Balu, ', '“Ei Balu, ']]),
    [{ wakeName: 'Nina' }, 'mac', 'escuta-palavra', ['Say “Hey Nina” and', 'Diga “Ei Nina” e'], /Balu/, ['“Hey Nina, ', '“Ei Nina, ']],
    ...[{}, { wakeWord: true }].map((v) => [v, 'mac', 'escuta-palavra', ['the Gemini key is missing, so the call does not start', 'falta a chave do Gemini, então a chamada não começa'], null, ['With the key and this one on', 'Com a chave e esta opção ligada'], { voiceMode: 'live' }]),
    [{ wakeWord: true }, 'mac', 'escuta-palavra', ['only the call goes to Google', 'só a chamada vai para o Google'], null, null, LIVE],
    [{}, 'mac', 'escuta-nome', ['only works with the Wake word on', 'Só funciona com a Palavra de ativação ligada']],
    [{ wakeWord: true }, 'mac', 'escuta-nome', ['with 4 letters or more', 'de 4 letras ou mais'], /only works|Só funciona/],
  ];
  for (const [v, platform, id, has, not, example, more] of HEARD) for (const [i, lang] of ['en', 'pt'].entries()) {
    const c = real({ ...FRESH, ...more, voice: { ...HEAR, ...v }, ...(v.keys === null ? { bind: BIND.bind } : {}) }, { platform, lang }, { hotkeys: v.keys !== null }), w = B.stepText(REAL.steps.find((st) => st.id === id), c), what = `real: ${id}, ${platform}, ${JSON.stringify({ ...v, ...more })}, ${lang}`;
    assert.ok(w.text.includes(has[i]), `${what}: "${has[i]}" in "${w.text}"`);
    if (not) assert.doesNotMatch(JSON.stringify(w), not, what);
    if (example) assert.ok(w.example.includes(example[i]), `${what}: ${w.example}`);
  }
  // Shortcuts the same way: [state, computer, step, has, hasn't, example]. Keys that do nothing now say why, where the picture and
  // the voice go is said, and the pair it comes with is the app's own (platform.mjs).
  const words = (platform, [a, b]) => [a, b].map((m) => (platform === 'mac' ? { control: 'Control', option: 'Option', command: 'Command' } : { control: 'Ctrl', option: 'Alt', shift: 'Shift' })[m]).join(' + '), DEFAULTS = { mac: 'darwin', windows: 'win32', linux: 'linux' };
  const v = (s, x) => ({ ...s, voice: { ...(s.voice ?? HEAR), ...x } }), LIVE_K = { ...PAIRS, ...LIVE }, IN_LISTENING = ['in the Listening menu', 'no menu Escuta'], PICTURE = ['The picture goes to the AI you use', 'A imagem vai para a IA que você usa'];
  const NO_WAIT = /few seconds|alguns segundos/, NO_PICK = ['These keys cannot be picked here', 'Estas teclas não podem ser escolhidas aqui'], YOU_MAKE = ['On this system, you create the shortcuts', 'Neste sistema, quem cria os atalhos é você'];
  const PRESS = [
    ...['mac', 'windows', 'linux'].flatMap((os) => { const s = os === 'mac' ? PAIRS : PC_KEYS; return [
      [s, os, 'atalhos-falar', [`It comes set to ${words(os, talkChords(DEFAULTS[os])[0])}.`, `Vem em ${words(os, talkChords(DEFAULTS[os])[0])}.`], NO_LIVE],
      [s, os, 'atalhos-escrever', [`It comes set to ${words(os, writeChords(DEFAULTS[os])[0])}.`, `Vem em ${words(os, writeChords(DEFAULTS[os])[0])}.`], NO_LIVE]]; }),
    [v(PAIRS, { on: false }), 'mac', 'atalhos-falar', ['nothing happens, because Voice control is off', 'nada acontece, porque o Controle por voz está desligado'], NO_LIVE, ['With Voice control on', 'Com o Controle por voz ligado']],
    [v(PAIRS, { paused: true }), 'mac', 'atalhos-falar', ['Pause listening is on', 'Pausar a escuta está ligada'], NO_LIVE, ['Once you resume', 'Depois de retomar']],
    ...['missing', 'error', 'downloading'].map((x) => [v(PC_KEYS, DOWN(x)), 'windows', 'atalhos-falar', ['only works once the file that understands your voice is here', 'só funciona depois que o arquivo que entende a sua voz chegar'], NOT_MAC, ['After the download', 'Depois do download']]),
    [LIVE_K, 'mac', 'atalhos-falar', ['your voice goes to Google', 'a sua voz vai para o Google'], null, ['In the call', 'Na chamada']],
    [{ ...LIVE_K, geminiKey: false }, 'mac', 'atalhos-falar', ['the Gemini key is missing, so it does not start', 'Falta a chave do Gemini, então ela não começa']],
    [v(LIVE_K, { paused: true }), 'mac', 'atalhos-falar', ['no call starts now', 'agora nenhuma chamada começa']],
    // Circling: on Windows in Talk, on Linux nowhere.
    [PC_KEYS, 'windows', 'atalhos-falar', ['circle something with the mouse and its picture goes along to the AI', 'circule algo com o mouse, e a imagem vai junto para a IA'], NOT_MAC],
    [PC_KEYS, 'linux', 'atalhos-falar', ['Hold', 'Segure'], /circle|circul/, null, { circle: false }],
    [PAIRS, 'mac', 'atalhos-destacar', PICTURE], [PAIRS, 'mac', 'atalhos-destacar', NO_PICK, NO_LIVE],
    [{ ...PAIRS, shortcuts: { ...PAIRS.shortcuts, highlight: { value: null } } }, 'mac', 'atalhos-destacar', ['It is off, because', 'Está desligado, porque'], /Hold|Segure/],
    [v(PAIRS, { on: false }), 'mac', 'atalhos-destacar', ['nothing happens, because Voice control is off', 'nada acontece, porque o Controle por voz está desligado']],
    ...[PAIRS, LIVE_K].map((s) => [v(s, { paused: true }), 'mac', 'atalhos-destacar', ['nothing happens, because Pause listening is on', 'nada acontece, porque Pausar a escuta está ligada']]),
    [LIVE_K, 'mac', 'atalhos-destacar', ['what you marked goes to Google, with your voice', 'o que você marcou vai para o Google, com a sua voz']],
    [{ ...PAIRS, writeKeys: { value: 'off', pairs: [] } }, 'mac', 'atalhos-escrever', ['It is off', 'Está desligado'], /Vem em|comes set/],
    // With no AI to answer, never connected or signed out: the words stay in the box, and nothing says Enter sends them.
    ...[[PAIRS, 'mac', 'Option + Command'], [PC_KEYS, 'windows', 'Ctrl + Shift']].flatMap(([k, os, pair]) => [{ providers: [], model: null }, { providers: [{ id: 'openai', on: true }, { id: 'anthropic', on: false }], model: { provider: 'anthropic', id: 'claude' } }]
      .map((x) => [{ ...k, ...x }, os, 'atalhos-escrever', [`what you write stays in the box, and a notice has the button that fixes it. It comes set to ${pair}.`, `o que você escrever fica na caixa, e um aviso traz o botão que resolve. Vem em ${pair}.`], /Enter (sends|envia)/])),
    [PAIRS, 'mac', 'atalhos-area', PICTURE, NO_LIVE], [LIVE_K, 'mac', 'atalhos-area', ['The picture and your voice go to Google', 'A imagem e a sua voz vão para o Google']],
    [{ ...LIVE_K, geminiKey: false }, 'mac', 'atalhos-area', ['does not start without the Gemini key', 'não começa sem a chave do Gemini']],
    [v(PC_KEYS, { on: false }), 'windows', 'atalhos-area', ['a box opens for you to write', 'uma caixa abre para você escrever'], NOT_MAC],
    // Paused, there is no wait: on Classic the box opens at once, on Live nothing is selected. Only a voice that isn't ready yet takes its seconds.
    ...[[PAIRS, 'mac', NO_WAIT], [PC_KEYS, 'windows', NO_WAIT], [PC_KEYS, 'windows', NOT_MAC]].map(([k, os, not]) => [v(k, { paused: true }), os, 'atalhos-area', ['a box opens right away', 'uma caixa abre na hora'], not]),
    ...[{}, { on: false }].map((x) => [v(LIVE_K, { ...x, paused: true }), 'mac', 'atalhos-area', ['a notice with the Resume button shows up instead', 'em vez disso, aparece um aviso com o botão Retomar'], NO_WAIT, ['Once you resume', 'Depois de retomar']]),
    ...['missing', 'error', 'downloading'].map((x) => [v(PC_KEYS, DOWN(x)), 'windows', 'atalhos-area', ['after a few seconds a box opens', 'depois de alguns segundos abre uma caixa'], NOT_MAC]),
    ...[PAIRS, LIVE_K, v(PAIRS, { on: false })].map((k) => [k, 'mac', 'atalhos-area', ['you select a piece of the screen', 'você seleciona um pedaço da tela'], NO_WAIT]),
    [v(PAIRS, { pauseKeys: null }), 'mac', 'atalhos-pausar', ['It has no keys now', 'Está sem teclas agora']],
    [v(PAIRS, { paused: true }), 'mac', 'atalhos-pausar', ['I am not listening now', 'Eu não estou ouvindo agora']],
    [LIVE_K, 'mac', 'atalhos-pausar', ['ends the Live call', 'encerra a chamada Ao vivo']],
    [BIND, 'linux', 'atalhos-comando-falar', YOU_MAKE, NOT_MAC], [v(BIND, { on: false }), 'linux', 'atalhos-comando-falar', ['which is off now', 'que está desligado agora'], NOT_MAC],
    [v(BIND, DOWN('missing')), 'linux', 'atalhos-comando-falar', ['The first use of this one downloads the file that understands your voice, 640 MB', 'No primeiro uso, este baixa o arquivo que entende a sua voz, de 640 MB']],
    [v(BIND, DOWN('downloading')), 'linux', 'atalhos-comando-falar', ['once the download in the Listening menu is done', 'quando o download do menu Escuta terminar']],
    [v(BIND, { paused: true }), 'linux', 'atalhos-comando-falar', ['Pause listening is on', 'Pausar a escuta está ligada']],
  ];
  for (const [s, platform, id, has, not, example, cond] of PRESS) for (const [i, lang] of ['en', 'pt'].entries()) {
    const w = B.stepText(REAL.steps.find((st) => st.id === id), real({ ...FRESH, ...s }, { platform, lang, keys: KEYS }, { hotkeys: !s.bind, circle: platform !== 'linux', ...cond })), what = `real: ${id}, ${platform}, ${JSON.stringify(s.voice)}, ${lang}`;
    assert.ok(w.text.includes(has[i]), `${what}: "${has[i]}" in "${w.text}"`);
    if (not) assert.doesNotMatch(JSON.stringify(w), not, what);
    if (example) assert.ok(w.example.includes(example[i]), `${what}: ${w.example}`);
  }
  // The names the examples suggest are ones the app takes.
  for (const lang of ['en', 'pt']) { const n = REAL.steps.find((st) => st.id === 'escuta-nome').example[lang].match(/“(?:Hey|Ei) (\p{L}+)”/u)[1]; eq(cleanWakeName(n), { ok: true, name: n }); }
  // Items by computer, and the search.
  const items = (o, c) => B.visibleItems(REAL, real({}, o, c));
  assert.ok(!items({ platform: 'linux' }, { snap: false, circle: false }).some((i) => !i.platforms.includes('linux')), 'real Linux: no Mac or Windows-only item');
  // Live is a Mac's: elsewhere no step, no item and no word of it. Gemini's limit is everyone's: its voice speaks the answers too.
  for (const platform of ALL) {
    const x = { ...FRESH, voiceMode: platform === 'mac' ? 'live' : 'classic' }, here = B.visibleItems(REAL, real(x, { platform })), mac = platform === 'mac';
    eq(['live-call', 'gemini-quota', 'assistant-voice'].map((id) => ids(here).includes(id)), [mac, true, mac], `real: the items of Live (${platform})`);
    assert.ok(!/\bvoz\b|\bvoice\b/i.test(JSON.stringify({ ...here.find((i) => i.id === 'assistant'), step: null })), `real: the Assistant item has no voice in it (${platform})`);
    for (const lang of ['pt', 'en']) { const c = real({ ...x, voice: HEAR }, { platform, lang }), w = B.itemText(REAL.items.find((i) => i.id === 'wake-word'), c).text; assert.equal(/Live mode|modo Ao vivo/.test(w), mac, `real: "Hey Balu" opens the Live call only where there is one (${platform}, ${lang}): ${w}`); }
    if (!mac) for (const lang of ['pt', 'en']) for (const [s] of [...VOICES, ...[...HEARS, ...PRESSED].filter(([, , , o]) => o.platform !== 'mac')]) {
      const c = real({ ...s, voiceMode: 'classic' }, { platform, lang }), said = JSON.stringify([...B.visibleSteps(REAL, c).map((st) => [B.stepText(st, c), B.menuOpen(REAL, st, c)]), ...B.visibleItems(REAL, c).map((it) => B.itemText(it, c))]);
      assert.doesNotMatch(said.replace(/Live column|[Cc]oluna Ao vivo|right column > Live|coluna da direita > Ao vivo/g, ''), /\bLive\b|Ao vivo/, `real: nothing of Live (${platform}, ${lang})`);
    }
  }
  assert.ok(!ids(items()).includes('bridge') && ids(items({}, { bridge: true })).includes('bridge'), 'real: the bridge item only with the bridge');
  const pc = real({}, { lang: 'pt' }), q = (s, c = pc) => ids(B.search(B.visibleItems(REAL, c), s, c.lang, c));
  assert.ok(q('lembrete').includes('reminders') && q('LEMBRETE').includes('reminders') && q('area').includes('snap-area'), 'real: no case, no accent');
  assert.ok(q('print').includes('snap-area') && q('screenshot', real()).includes('snap-area'), 'real: synonyms in both languages');
  for (const c of [pc, real()]) { eq(q('email', c), [...q('e-mail', c)], 'real: with the hyphen or without'); assert.ok(q('email', c).includes('composio'), `real: "email" finds the apps in ${c.lang}`); }
  // The Speaking items: by the provider's whole name, the menu's name and the key.
  for (const [c, words] of [[pc, ['fish audio', 'fala', 'chave']], [real(), ['fish audio', 'speaking', 'key']]]) for (const w of words) assert.ok(q(w, c).includes('spoken-replies'), `real: "${w}" finds Spoken replies in ${c.lang}`);
  for (const [c, words] of [[pc, ['elevenlabs', 'voz', 'chave']], [real(), ['elevenlabs', 'voice', 'key']]]) for (const w of words) assert.ok(q(w, c).includes('elevenlabs-voice'), `real: "${w}" finds the ElevenLabs voice in ${c.lang}`);
  for (const [c, words] of [[pc, ['fala', 'chave', 'google']], [real(), ['speaking', 'key', 'google']]]) for (const w of words) assert.ok(q(w, c).includes('live-call'), `real: "${w}" finds the Live call in ${c.lang}`);
  // Listening's: by the menu's name, and the option's words.
  for (const [c, words] of [[pc, ['escuta', 'voz']], [real(), ['listening', 'voice']]]) for (const w of words) for (const id of ['talk-hold', 'wake-word', 'auto-listen', 'mac-voice', 'mic-auto', 'mic-silent', 'pause-listening']) assert.ok(q(w, c).includes(id), `real: "${w}" finds ${id} in ${c.lang}`);
  assert.ok(q('escuta').includes('snooze') && q('listening', real()).includes('snooze'));
  eq(q('xyzzyq'), [], 'real: nothing found');
}

// ---------- every word the tour shows comes from the content file ----------
{
  const used = new Set([...tourJs.matchAll(/\b[Tt]\('([\w]+)'/g), ...panelJs.matchAll(/\btourT\('([\w]+)'/g)].map((m) => m[1]));
  for (const k of used) assert.ok(B.UI_KEYS.includes(k), `tour.js or panel.js reads ui.${k}, which UI_KEYS doesn't list`);
  for (const k of B.UI_KEYS) {
    const v = REAL.ui[k];
    assert.ok(v && typeof v.en === 'string' && v.en.trim() && typeof v.pt === 'string' && v.pt.trim(), `ui.${k} is in tutorial.js with en and pt`);
    assert.ok(!/—/.test(v.en + v.pt), `ui.${k}: no em dash`);
  }
  assert.ok(!/FALLBACK/.test(tourJs), 'tour.js keeps no copy of the words');
}

// ---------- the engine on a page ----------
function page(bodyHtml) {
  const w = parseHTML(`<!doctype html><html><body>${bodyHtml}</body></html>`);
  w.window.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 10, top: 10, right: 60, bottom: 30, width: 50, height: 20 }; };
  const doc = w.document;
  w.window.HTMLElement.prototype.focus = function () { doc.__focus = this; };
  Object.defineProperty(doc, 'activeElement', { configurable: true, get: () => (doc.__focus?.isConnected ? doc.__focus : doc.body) });
  const listeners = [];
  const view = { innerWidth: 560, innerHeight: 560, addEventListener: (type, f, cap) => listeners.push({ type, f, cap }), removeEventListener() {}, requestAnimationFrame: (f) => setTimeout(f, 0) };
  return { doc, view, listeners };
}
const divs = (list) => list.map((s) => `<div id="${s.id}">x</div>`).join('');
// The tour in a window, with what it sent (sent), the pages it opened (pages) and presses on its buttons by name.
function mount({ win = 'panel', html = divs(steps), st = stateOf(), ...opts } = {}) {
  const p = page(html), sent = [], pages = [];
  const tour = B.create({ win, doc: p.doc, view: p.view, send: (m) => sent.push(m), goPage: (x) => pages.push(x), openCatalog: () => pages.push('catalog'), state: () => st, ...opts });
  tour.update(st);
  const $ = (q) => p.doc.querySelector(q), btn = (k) => $(`.bt-card [data-tour="${k}"]`), fire = (n) => n.dispatchEvent(new p.doc.defaultView.Event('click'));
  return { ...p, tour, sent, pages, $, btn, press: (k) => fire(btn(k)), fire,
    at: () => { const c = $('.bt-count'); return c && $('.bt-step') ? `${c.querySelector('b').textContent} ${c.querySelector('span').textContent}: ${$('.bt-title').textContent}` : null; },
    on: (id) => until(() => tour.step === id && tour.pane === 'step', `step ${id}`), up: () => !$('.bt-root').hidden };
}
const start = (stepId, mode = 'all') => ({ type: 'tour', action: 'start', mode, stepId }), told = (stepId) => ({ type: 'tour', action: 'step', stepId }), saw = (menu) => ({ type: 'tour', action: 'seen', menu });
const shut = (reason, more = {}) => ({ type: 'tour', action: 'close', reason, ...more });
const EXPAND = { type: 'dashboard', action: 'expand' }, COLLAPSE = { type: 'dashboard', action: 'collapse' };

// Through the menus with Next: the counter starts again in each, the opening line is on its first step only, Back is off
// on the very first one, the last step of a menu names the next, and each menu is told as seen on its last step.
{
  const m = mount();
  m.tour.begin(); await m.on('ask');
  assert.equal(m.at(), 'One 1 of 2: Title ask');
  assert.equal(m.$('.bt-open').textContent, 'In this menu: one.');
  assert.ok(m.btn('back').disabled && !m.btn('next').disabled, 'Back is off on the first step');
  eq([...m.doc.querySelectorAll('.bt-foot button')].map((b) => b.textContent), ['Skip this menu', 'Back', 'Next']);
  assert.equal(m.doc.activeElement, m.btn('next'));
  assert.equal(m.$('.bt-bar i').style.width, '50%');
  m.press('next'); await m.on('quiet');
  assert.equal(m.at(), 'One 2 of 2: Title quiet', 'the error step, with no error, is passed over and not counted');
  assert.ok(!m.$('.bt-open') && !m.btn('back').disabled);
  assert.equal(m.btn('next').textContent, 'Next: Two');
  m.press('next'); await m.on('facts');
  assert.equal(m.at(), 'Two 1 of 5: Title facts');
  m.press('back'); await m.on('quiet');
  m.press('next'); await m.on('facts');
  eq(m.sent, [start('ask'), told('quiet'), saw('one'), told('facts'), told('quiet'), told('facts')], 'told by name, and seen once');
  eq([...new Set(m.pages)], ['home', 'memory'], 'each menu\'s page is opened');
  // Skip this menu: the next menu's first step, with this one not seen.
  m.sent.length = 0; m.press('skippart');
  eq(m.sent, [told('chat'), EXPAND], 'the next menu is in the big window: told, and handed over');
  assert.ok(!m.up(), 'the panel steps aside');
  // The sidecar says so too: no second hand-over. The big window collapsed: closed here, nothing sent.
  m.sent.length = 0;
  m.tour.update(stateOf({ active: true, stepId: 'chat' })); m.tour.update(stateOf({ resumeStep: 'chat' }));
  eq(m.sent, []); assert.equal(m.tour.open, false);
  m.tour.destroy();
}

// The last menu: Skip goes to the index, at the same step still and with nothing seen; the last step has Finish and
// "What Balu does" and no Skip. In the big window, picked up from the state; Back from its first step collapses.
{
  const m = mount({ win: 'dashboard', st: stateOf({ active: true, stepId: 'chat', seen: ['one'] }) });
  await m.on('chat');
  eq(m.sent, [], 'following the state, nothing is sent back');
  assert.equal(m.at(), 'Big 1 of 2: Title chat');
  m.press('skippart');
  assert.equal(m.tour.pane, 'menus');
  eq([...m.doc.querySelectorAll('.bt-menu')].map((b) => [...b.children].map((x) => x.textContent)), [['One', 'seen', '2 steps'], ['Two', '5 steps'], ['Big', '2 steps']], 'every menu, how many steps, and the ones seen');
  assert.equal(m.btn('resume').textContent, 'Continue at Big, 1 of 2');
  eq(m.sent, [], 'nothing told: the step is the same');
  m.press('resume'); await m.on('chat');
  m.press('next'); await m.on('talks');
  eq([...m.doc.querySelectorAll('.bt-foot button')].map((b) => b.textContent), ['Back', 'Finish'], 'the last step: Skip\'s place is empty');
  eq(m.sent.splice(0), [told('chat'), told('talks'), saw('big')]);
  m.press('catalog');
  eq(m.sent.splice(0), [shut('done')]); eq(m.pages.slice(-1), ['catalog'], 'Open What Balu does closes the tour and opens it');
  m.tour.startAt('talks'); await m.on('talks'); m.press('next');
  eq(m.sent.splice(0), [start('talks'), shut('done')], 'Finish');
  m.tour.startAt('chat'); await m.on('chat'); m.sent.length = 0; m.press('back');
  eq(m.sent, [told('files'), COLLAPSE], 'back to the panel\'s last step');
  m.tour.destroy();
}
// The index opens by its button, and a menu there goes to its first step.
{
  const m = mount();
  m.tour.startAt('quiet'); await m.on('quiet');
  m.press('menus'); m.sent.length = 0;
  assert.equal(m.btn('resume').textContent, 'Continue at One, 2 of 2');
  m.fire(m.$('[data-tour="menu:two"]')); await m.on('facts');
  eq(m.sent, [told('facts')]);
  m.press('menus'); m.sent.length = 0; m.press('x');
  eq(m.sent, [shut('x')], 'the index has its ×');
  m.tour.destroy();
}

// An option that comes or goes under a step: the count is made again on the same step, with the focus where it was; the
// step's own option gone, the nearest one that shows.
{
  const m = mount();
  m.tour.startAt('quiet'); await m.on('quiet');
  const state = (c, stepId) => m.tour.update(stateOf({ active: true, stepId }, c));
  for (const k of ['next', 'back']) { m.btn(k).focus(); state({ problem: true }, 'quiet'); assert.equal(m.at(), 'One 3 of 3: Title quiet'); assert.equal(m.doc.activeElement?.dataset?.tour, k, `the focus stays on ${k}`); }
  eq(m.sent.splice(0), [start('quiet'), saw('one')], 'nothing else to tell');
  m.press('back'); await m.on('error');
  assert.equal(m.at(), 'One 2 of 3: Title error');
  m.sent.length = 0; state({}, 'error'); await m.on('quiet');
  assert.equal(m.at(), 'One 2 of 2: Title quiet');
  eq(m.sent, [told('quiet')]);
  // Its own language, at once.
  m.tour.update(stateOf({ active: true, stepId: 'quiet', lang: 'pt' }));
  assert.equal(m.at(), 'Um 2 de 2: Title quiet (pt)');
  m.tour.destroy();
}

// Where it was left: "Continue at Two, 2 of 5" or from the beginning. A number of the old tour: from the beginning.
{
  const m = mount({ st: stateOf({ resumeStep: 'remind' }) });
  m.tour.begin();
  assert.equal(m.btn('resume').textContent, 'Continue at Two, 2 of 5');
  m.press('resume'); await m.on('remind');
  eq(m.sent.splice(0), [start('remind')]);
  m.tour.close('x'); m.tour.begin(); m.sent.length = 0; m.press('restart'); await m.on('ask');
  eq(m.sent, [start('ask')]);
  m.tour.destroy();
  for (const resumeStep of [7, '7', 'gone', 'ask', null]) {
    const o = mount({ st: stateOf({ resumeStep }) });
    o.tour.begin(); await o.on('ask');
    eq(o.sent, [start('ask')], `${resumeStep}: nothing to go back to`);
    o.tour.destroy();
  }
  const old = mount({ st: stateOf({ active: true, step: 14 }) }); // a sidecar that still says a number
  assert.ok(!old.tour.open && !old.sent.length, 'a state without a name opens nothing');
  old.tour.destroy();
}

// Esc closes the tour only (nothing else hears it), with the hint; a step whose place is missing is passed over, both ways.
{
  const m = mount({ html: divs(steps.filter((s) => !['draw', 'ask'].includes(s.id))) });
  const esc = m.listeners.find((l) => l.type === 'keydown');
  assert.ok(esc && esc.cap === true, 'Esc is caught in the capture phase');
  m.tour.startAt('remind'); await m.on('remind'); m.sent.length = 0;
  let stopped = 0, prevented = 0;
  esc.f({ key: 'Escape', preventDefault: () => prevented++, stopPropagation: () => stopped++, stopImmediatePropagation: () => stopped++ });
  assert.ok(prevented && stopped, 'Esc goes no further');
  eq(m.sent.splice(0), [shut('esc')]);
  assert.ok(m.$('.bt-hint') && !m.$('.bt-hint').hidden, 'the hint about where to find it again');
  esc.f({ key: 'Escape', preventDefault() { assert.fail('Esc with the tour closed is left alone'); }, stopPropagation() {} });
  m.tour.startAt('remind'); await m.on('remind'); m.press('next'); await m.on('area');
  m.press('back'); await m.on('remind');
  eq(m.sent.splice(0), [start('remind'), told('draw'), told('area'), told('draw'), told('remind')]);
  m.tour.startAt('quiet'); await m.on('quiet'); m.press('back'); await m.on('quiet');
  eq(m.sent.filter((x) => x.action === 'step'), [told('ask'), told('quiet')], 'nothing before it: forward again, never round and round');
  // Try it, on a step whose item has it, only says so.
  m.tour.startAt('remind'); await m.on('remind'); m.sent.length = 0; m.press('try');
  eq(m.sent, [{ type: 'tour', action: 'try', item: 'remind' }]);
  m.tour.destroy();
}

// The hint of a closed tour sits where the card's buttons go: gone as soon as the tour is on again, here or in the other
// window, whatever its first card; and never shown over one.
for (const win of ['panel', 'dashboard']) {
  const id = win === 'panel' ? 'quiet' : 'talks', other = win === 'panel' ? 'chat' : 'files';
  const m = mount({ win, st: stateOf({ resumeStep: id }) }), hint = () => !!m.$('.bt-hint') && !m.$('.bt-hint').hidden;
  const shutIt = () => { m.tour.close('x'); assert.ok(hint() && !m.tour.open, `${win}: closed, the hint is there`); };
  for (const [what, open] of [['a step', () => m.tour.startAt(id)], ['the offer to go on', () => m.tour.begin()], ['a step in the other window', () => m.tour.startAt(other)],
    ['the sidecar\'s step', () => { m.tour.update(stateOf()); m.tour.update(stateOf({ active: true, stepId: id })); }]]) {
    shutIt(); open();
    assert.ok(!hint(), `${win}: ${what}: the hint is gone at once`);
    await tick(30); assert.ok(!hint(), `${win}: ${what}: and stays so`);
  }
  if (win === 'panel') { shutIt(); m.tour.update(stateOf()); m.tour.update(stateOf({ offer: 'welcome' })); assert.ok(m.btn('start') && !hint(), 'the welcome card: the hint is gone'); }
  m.tour.destroy();
  // Told to show it by the sidecar while a step is up: not over it.
  const o = mount({ win, st: stateOf({ active: true, stepId: id }) }); await o.on(id);
  o.tour.update(stateOf({ active: true, stepId: id, hint: true }));
  assert.ok(!o.$('.bt-hint') || o.$('.bt-hint').hidden, `${win}: no hint over a card`);
  o.tour.destroy();
  const late = mount({ win, st: stateOf({ hint: true }) });
  assert.ok(late.$('.bt-hint') && !late.$('.bt-hint').hidden, `${win}: with no card up, the sidecar's hint shows`);
  late.tour.destroy();
}

// The opening cards: welcome, and after an update.
{
  const m = mount(), offer = (o) => { m.tour.update(stateOf({ offer: null })); m.sent.length = 0; m.tour.update(stateOf(o)); };
  offer({ offer: 'welcome' });
  assert.ok(m.btn('start') && m.btn('notnow'), 'welcome: Start and Not now');
  m.press('notnow'); eq(m.sent, [shut('notnow')]);
  m.tour.update(stateOf({ offer: 'welcome' }));
  assert.ok(!m.up(), 'not asked twice while the sidecar catches up');
  offer({ offer: 'update', newItems: [] });
  eq(['all', 'new', 'skip', 'later'].map((k) => !!m.btn(k)), [true, false, true, true], 'update: no "Only what\'s new" with nothing new');
  offer({ offer: 'update', newCount: 1, newItems: ['remind'] });
  assert.ok(m.btn('new'), 'with something new, in part of the tour');
  m.press('later'); eq(m.sent, [shut('later')]);
  // Only what's new: a run of its own, counted on its own.
  offer({ offer: 'update', newCount: 1, newItems: ['remind'] });
  m.press('new'); await m.on('remind');
  eq(m.sent, [start('remind', 'new')]);
  assert.equal(m.at(), 'Two 1 of 1: Title remind');
  m.press('next'); eq(m.sent.slice(1), [shut('done')], 'and the menu isn\'t seen by it');
  // New items no step here has: the whole tour, never one that ends before it starts.
  m.tour.update(stateOf({ newCount: 1, newItems: ['no-such-item'] })); m.sent.length = 0;
  m.tour.begin('new'); await m.on('ask');
  eq(m.sent, [start('ask')]);
  assert.equal(m.at(), 'One 1 of 2: Title ask');
  m.tour.destroy();
  // When everything is new, "Only what's new" would be the whole tour: not offered.
  box.BALU_TUTORIAL = { ...CAT, steps: steps.map((s) => ({ ...s, rev: 2 })) };
  const n = mount({ st: stateOf({ offer: 'update', newCount: 1, newItems: ['remind'] }) });
  assert.ok(n.btn('all') && !n.btn('new'));
  n.tour.destroy();
  // Told to follow a step with nothing to light anywhere, before drawing anything: closed, marked blank (kept unseen).
  box.BALU_TUTORIAL = { ...CAT, steps: [steps[0]] };
  const f = mount({ html: '', st: stateOf({ active: true, stepId: 'ask' }) });
  await until(() => f.sent.length, 'the close');
  eq(f.sent, [shut('done', { blank: true })]);
  f.tour.destroy();
  box.BALU_TUTORIAL = CAT;
}

// The catalog: themes, the Lite line, Off, See in tutorial, the search; and the banner on Home.
{
  const off = { ...stateOf(), actions: false }, m = mount({ st: off }), cat = m.tour.catalog();
  m.doc.body.append(cat);
  assert.ok(!cat.querySelector('.bt-lite'), 'no Lite line with Lite off');
  assert.ok(!cat.textContent.includes('OpenBot'), 'nothing about the bridge');
  const row = cat.querySelector('[data-item="files"]');
  assert.match(row.textContent, /It's off\. Turn it on in General\./);
  assert.ok(!row.querySelector('[data-tour^="try"]'), 'off: no Try it');
  m.fire(cat.querySelector('[data-tour="see:remind"]')); await m.on('remind');
  eq(m.sent, [start('remind')], 'See in tutorial starts at the item\'s step');
  m.tour.close('x');
  const input = cat.querySelector('input');
  input.value = 'zzz'; input.dispatchEvent(new m.doc.defaultView.Event('input'));
  assert.equal(cat.querySelector('.bt-empty').textContent, REAL.ui.noResults.en);
  m.tour.update({ ...off, tour: { ...off.tour, conds: conds({ notLite: false }) } });
  assert.ok(m.tour.catalog().querySelector('.bt-lite'), 'Lite on: the Lite line');
  m.tour.update(stateOf({ newCount: 2 }));
  assert.match(m.tour.banner().textContent, /New in the tutorial: 2 items/);
  for (const [lang, one] of [['en', 'New in the tutorial: 1 item'], ['pt', 'Novo no tutorial: 1 item']]) {
    m.tour.update(stateOf({ newCount: 1, lang }));
    assert.equal(m.tour.banner().querySelector('span').textContent, one, 'one is not "1 items"');
  }
  m.tour.update(stateOf({ newCount: 2, offer: 'update' }));
  assert.equal(m.tour.banner(), null, 'not with the opening card');
  m.tour.destroy();
}

// The real catalog: Skills goes to its step; Skip Allow prompts, off, only says so, where another item says where to turn it on.
{
  box.BALU_TUTORIAL = REAL;
  for (const lang of ['en', 'pt']) {
    const m = mount({ html: '<div id="ab-panel">x</div>', st: { ...stateOf({ lang }), ...GENERAL, actions: false, skipAllow: false } }), cat = m.tour.catalog(), off = (id) => cat.querySelector(`[data-item="${id}"] .bt-off`)?.textContent;
    assert.equal(off('skip-allow'), REAL.ui.offPlain[lang]);
    assert.equal(off('files-commands'), B.t('off', lang, REAL.items.find((i) => i.id === 'files-commands').off.where[lang]));
    m.fire(cat.querySelector('[data-tour="see:skills"]')); await m.on('recursos-habilidades');
    m.tour.destroy();
  }
  box.BALU_TUTORIAL = CAT;
}

// Nothing on the page changes while a step is up: the first card of every run says so, and a press on what is lit, with
// the mouse, a key or a screen reader, is stopped and answered in the card, by a live region that was there before.
{
  const m = mount(), ev = (type, more) => Object.assign(new m.doc.defaultView.Event(type, { bubbles: true, cancelable: true }), more);
  const intro = () => m.$('.bt-intro')?.textContent ?? null, noted = () => m.$('.bt-line').classList.contains('noted'), live = m.doc.querySelectorAll('[aria-live]'), says = (x, why) => until(() => region.textContent === x, why);
  m.tour.begin(); await m.on('ask');
  const region = m.$('.bt-card [aria-live="polite"]');
  assert.equal(live.length, 0, 'made with the card'); assert.equal(region.textContent, '');
  assert.equal(intro(), REAL.ui.onlyShowing.en, 'the first card'); assert.equal(m.$('.bt-say').textContent, 'Say: “What is 15% of 230?”', 'with its example');
  m.tour.update(stateOf({ active: true, stepId: 'ask', lang: 'pt' })); assert.equal(intro(), REAL.ui.onlyShowing.pt, 'drawn again, still');
  m.tour.update(stateOf({ active: true, stepId: 'ask' }));
  m.press('next'); await m.on('quiet'); assert.equal(intro(), null, 'not on the others');
  m.sent.length = 0;
  // With the mouse: on the lit place (10,10 to 60,30), and beside it.
  m.fire = (n, more) => n.dispatchEvent(ev('click', more));
  m.fire(m.$('.bt-veil'), { clientX: 300, clientY: 300 }); assert.ok(!noted(), 'a press beside it says nothing');
  for (let i = 0; i < 2; i++) {
    m.fire(m.$('.bt-veil'), { clientX: 20, clientY: 20 });
    assert.ok(noted() && region.textContent === '', 'the card says it at once; the region is emptied, so the same words are read again');
    await says(REAL.ui.litPress.en, 'the region says it');
  }
  assert.equal(m.$('.bt-note').textContent, REAL.ui.litPress.en); assert.equal(m.$('.bt-note').getAttribute('aria-hidden'), 'true', 'read once');
  m.tour.update(stateOf({ active: true, stepId: 'quiet' })); assert.ok(noted() && m.$('.bt-card [aria-live]') === region && region.textContent, 'a state that comes takes nothing away');
  m.press('back'); await m.on('ask'); assert.ok(!noted() && region.textContent === '', 'gone with the step');
  // With the focus on the option, by any way: the key goes nowhere. On another place of the page: nowhere, and nothing said.
  const key = (k, more) => { const e = { key: k, target: m.doc.activeElement, preventDefault() { this.stopped = true; }, stopPropagation() {}, stopImmediatePropagation() {}, ...more }; for (const l of m.listeners) if (l.type === 'keydown') l.f(e); return !!e.stopped; };
  for (const k of ['Enter', ' ', 'ArrowDown']) { m.$('#ask').focus(); assert.ok(key(k) && noted(), `"${k}" on the lit option`); m.press('next'); await m.on('quiet'); m.press('back'); await m.on('ask'); }
  m.$('#ask').focus(); assert.ok(key('a') && !noted(), 'nor any other key'); assert.ok(!key('q', { metaKey: true }), 'the system\'s own go on');
  m.$('#facts').getBoundingClientRect = () => ({ left: 200, top: 200, right: 210, bottom: 210, width: 10, height: 10 });
  m.$('#facts').focus(); assert.ok(key('Enter') && !noted(), 'an option that is not lit');
  m.btn('next').focus(); assert.ok(!key('Enter'), 'the card\'s buttons work');
  // A press that a screen reader sends straight to the option.
  const e = ev('click', { detail: 0 }); Object.defineProperty(e, 'target', { value: m.$('#ask') });
  for (const l of m.listeners) if (l.type === 'click') l.f(e);
  assert.ok(e.defaultPrevented && noted(), 'stopped, and answered');
  eq(m.sent.filter((x) => x.action !== 'step'), [], 'nothing went out');
  // Every run: closed and taken up again, from the start, or from the icon menu (the sidecar says so).
  m.tour.close('x'); m.tour.startAt('remind'); await m.on('remind'); assert.ok(intro(), 'taken up again');
  m.press('back'); await m.on('facts'); assert.equal(intro(), null);
  m.tour.close('x'); m.tour.update(stateOf()); m.tour.update(stateOf({ active: true, stepId: 'quiet' })); await m.on('quiet'); assert.ok(intro(), 'from the sidecar');
  m.tour.update(stateOf({ active: true, stepId: 'facts' })); await m.on('facts'); assert.equal(intro(), null, 'moved on from elsewhere: the same run');
  m.tour.destroy();
}

// A press on the lit button that switches windows does what Next does there, once: Expand, and Collapse. A lit place of
// any other step takes no press.
{
  assert.match(panelJs, /\$\('head-expand'\)\.addEventListener\('click', \(\) => send\(\{ type: 'dashboard', action: 'expand' \}\)\)/, 'the same message as the Expand button');
  for (const [w, target, id, to, msg] of [['panel', '#head-expand', 'files', 'chat', EXPAND], ['dashboard', '#collapse', 'chat', 'files', COLLAPSE]]) {
    const turn = w === 'panel' ? steps : [steps[8], steps[7]]; // for Collapse, a panel step after a big-window one
    box.BALU_TUTORIAL = { ...CAT, steps: [...(w === 'panel' ? [] : [steps[9]]), ...turn].map((s) => (s.id === id ? { ...s, target } : s)) };
    const m = mount({ win: w, html: `${divs(steps)}<button id="${target.slice(1)}">x</button>` }), hole = () => m.$('.bt-hole');
    const other = w === 'panel' ? 'area' : 'talks';
    m.tour.startAt(other); await m.on(other); m.sent.length = 0;
    m.fire(hole()); eq(m.sent, [], `${w}: a press on any other lit place does nothing`);
    assert.ok(!hole().classList.contains('press'));
    m.tour.startAt(id); await m.on(id); m.sent.length = 0;
    assert.ok(hole().classList.contains('press'), `${w}: the lit ${target} takes a press`);
    m.fire(hole()); m.fire(hole());
    eq(m.sent, [told(to), msg], `${w}: on to ${to} in the other window, once`);
    m.tour.destroy();
  }
  box.BALU_TUTORIAL = CAT;
}

// The page with every place a real step lights, wherever it is, drawn from its selector (the first, when it names two): "#place",
// [data-k="x"] or one that starts so (^=), .class, and one inside another.
const realPage = () => REAL.steps.map((s) => s.target.split(', ')[0].split(/ (?:> )?/).reduceRight((inside, part) => {
  const [, id, k, any, value, cls, rest] = part.match(/^(?:#([\w-]+))?(\[data-k(\^?)="([^"]+)"\])?((?:\.[\w-]+)*)(:last-child)?$/) ?? []; assert.ok(id || k || cls, `a target this test can draw: ${s.target}`);
  return `<div${id ? ` id="${id}"` : ''}${k ? ` data-k="${value}${any ? 'x' : ''}"` : ''}${cls ? ` class="${cls.slice(1).replaceAll('.', ' ')}"` : ''}>${inside}</div>`;
}, 'x')).join('');
// Every real step's card in each language, as the sidecar sends the state: its own words, nothing missing in them. General
// with all its options, Speaking with each voice and Listening on each computer. Try it is only where one of the safe items is.
{
  box.BALU_TUTORIAL = REAL;
  const html = realPage(), done = new Set(), all = { ...GENERAL, actions: true, problem: { code: 'E1' }, update: { on: true, available: null }, permsMissing: ['mic'], model: { provider: 'anthropic', id: 'm' },
    providers: [{ id: 'anthropic', on: true, models: [{ id: 'm', levels: ['low', 'high'] }] }], hybrid: { on: true }, fallbacks: { on: true }, subagents: { on: true, crew: [{ id: 'reviewer' }, { id: 'tidier' }] },
    facts: [{ id: 'a' }], usage: { requests: 3 }, brief: { on: true, canTodoist: true }, focus: { until: null }, secondBrain: { saved: { root: '/n', raw: '/r' }, using: { root: '/n' } } };
  const plenty = Object.fromEntries(REAL.menus.filter((x) => !['fala', 'escuta', 'atalhos'].includes(x.id)).map((menu) => [menu.id, REAL.steps.filter((x) => x.menu === menu.id && x.id !== 'inicio-mostrar').map((x) => x.id)])); // the other menus are the same with any voice: once
  const PC_HOME = [[FRESH, { inicio: ['inicio-conectar', ...HOME('windows'), 'inicio-uso'] }, { platform: 'windows' }]]; // and Home where I have a Show me button
  for (const lang of ['pt', 'en']) for (const [s, drawn, o, k] of [...PC_HOME, ...VOICES.map(([s, talk], i) => [s, { fala: talk, ...(i ? {} : plenty) }]), ...HEARS.map(([s, hear, , o, k]) => [s, { escuta: hear }, o, k]), ...PRESSED.map(([s, ids, , o, k]) => [s, { atalhos: ids }, o, k])]) {
    const st = { ...stateOf({ lang, newItems: [], ...o }, { updater: true, actionCard: true, flows: true, flowResult: true, flowDraft: true, flowOn: true, files: true, moreApps: true, bridge: true, ...k }), ...all, ...s }, c = B.ctxOf(st), wins = { panel: mount({ html, st }), dashboard: mount({ win: 'dashboard', html, st }) };
    for (const menu of REAL.menus) {
      const mine = drawn[menu.id] ?? [], m = wins[menu.window];
      for (const [i, id] of mine.entries()) {
        const real = REAL.steps.find((x) => x.id === id), words = B.stepText(real, c); done.add(id);
        m.tour.startAt(id); await m.on(id);
        assert.equal(m.at(), `${menu.title[lang]} ${B.t('stepOf', lang, i + 1, mine.length)}: ${words.title}`);
        assert.equal(m.$('.bt-text').textContent, words.text);
        assert.equal(m.$('.bt-say').textContent, words.example);
        assert.ok(!/null|undefined|\{/.test(m.$('.bt-card').textContent), `${id} (${lang}): no word missing`);
        assert.equal(!!m.btn('try'), ['inicio-explicar', 'inicio-ensina', 'inicio-lista', 'escuta-controle'].includes(id), `Try it only for a drawing, Teach me, a reminder and with Voice control (${id})`);
      }
    }
    for (const m of Object.values(wins)) m.tour.destroy();
  }
  eq([...done].sort(), [...REAL.steps].map((x) => x.id).sort(), 'every step was drawn');
  // Teach me where it can't work: nothing to try, in Lite or with a permission off or no Claude.
  for (const [s, k, on] of [[{}, {}, true], [{ lite: true }, { notLite: false }, null], [{ teachNeeds: 'screen' }, {}, null], [{}, { claude: false }, null]]) {
    const m = mount({ html, st: { ...stateOf({}, k), ...all, permsMissing: [], ...s } }); m.tour.startAt('inicio-ensina'); await m.on('inicio-ensina');
    const b = m.btn('try'); assert.equal(b ? !b.disabled : null, on, `Teach me with ${JSON.stringify({ ...s, ...k })}`); m.tour.destroy();
  }
  box.BALU_TUTORIAL = CAT;
}

// The real menus, one after the other: from Home to Speaking in one go; then a menu's last step names the next one and marks its own as seen; Back from a menu's
// first step is the last of the one before; Skip goes to the next menu with nothing seen. And each menu taken up again in the
// middle and at its longest step.
{
  box.BALU_TUTORIAL = REAL;
  const html = realPage(), NEXT = { aparencia: { pt: 'Próximo: Fala', en: 'Next: Speaking' }, fala: { pt: 'Próximo: Escuta', en: 'Next: Listening' }, escuta: { pt: 'Próximo: Atalhos', en: 'Next: Shortcuts' }, atalhos: { pt: 'Próximo: Geral', en: 'Next: General' } };
  const PAGES = { fala: ['speaking'], escuta: ['listening:talking', 'listening:handsfree'], atalhos: ['shortcuts'], geral: ['general'] };
  // One menu (`now`) in one state, from its first step into the next one: mine are its steps.
  const walk = async (now, st, mine, what, lang) => {
    const c = B.ctxOf(st), list = B.visibleSteps(REAL, c), at = REAL.menus.findIndex((x) => x.id === now), [menu, then] = [REAL.menus[at], REAL.menus[at + 1]];
    const after = list.filter((x) => x.menu === then.id), before = list[list.findIndex((x) => x.id === mine[0]) - 1], end = mine.at(-1), n = mine.length;
    const m = mount({ html, st }), of = (x, y) => B.t('stepOf', lang, x, y), count = (x, o) => m.at().startsWith(`${x.title[lang]} ${o}: `) || assert.fail(`${what} (${lang}): "${m.at()}", not ${x.title[lang]} ${o}`);
    m.tour.startAt(mine[0]); await m.on(mine[0]); count(menu, of(1, n));
    assert.equal(m.btn('back').disabled, false); assert.equal(m.$('.bt-open').textContent, REAL.steps.find((x) => x.menu === now && x.open).open[lang]);
    for (const id of mine.slice(1)) { assert.equal(m.btn('next').textContent, B.t('next', lang)); m.press('next'); await m.on(id); assert.ok(!m.$('.bt-open')); }
    count(menu, of(n, n));
    assert.equal(m.btn('next').textContent, NEXT[now][lang]);
    assert.equal(m.btn('skippart').textContent, B.t('skipPart', lang));
    eq(m.sent.splice(0), [start(mine[0]), ...mine.slice(1).map(told), saw(now)], `${what}: each step told, and the menu seen at its last`);
    m.press('next'); await m.on(after[0].id); count(then, of(1, after.length));
    assert.ok(!m.btn('back').disabled && m.$('.bt-open'), 'the next menu opens with its own line, and Back goes to the menu before');
    m.press('back'); await m.on(end); count(menu, of(n, n));
    eq(m.sent.splice(0), [told(after[0].id), told(end)], 'seen once');
    eq([...new Set(m.pages)], [...PAGES[now], PAGES[then.id][0]], 'each menu\'s page is opened, and each of its tabs');
    m.tour.destroy();
    if (before) { // Back from its first step: the last of the menu before, with the button that comes here
      const o = mount({ html, st }); o.tour.startAt(mine[0]); await o.on(mine[0]); o.press('back'); await o.on(before.id);
      assert.equal(o.btn('next').textContent, NEXT[before.menu][lang]); o.tour.destroy();
    }
    // Skip this menu, from the first step and from the middle.
    for (const from of [mine[0], mine[2]]) {
      const o = mount({ html, st }); o.tour.startAt(from); await o.on(from); o.press('skippart'); await o.on(after[0].id);
      eq(o.sent, [start(from), told(after[0].id)], `${what}: skipped from ${from}, not seen`);
      o.press('menus'); assert.equal(o.doc.querySelectorAll('.bt-seen').length, 0);
      o.tour.destroy();
    }
  };
  // Closed, and taken up again from what the sidecar kept.
  const resumed = async (now, st, what, lang) => {
    const c = B.ctxOf(st), menu = REAL.menus.find((x) => x.id === now), mine = B.visibleSteps(REAL, c).filter((x) => x.menu === now);
    const size = (x) => B.stepText(x, c).text.length, longest = mine.reduce((a, b) => (size(b) > size(a) ? b : a));
    for (const x of new Set([mine[Math.ceil(mine.length / 2) - 1], longest])) {
      const o = mount({ html, st }), at = mine.indexOf(x) + 1;
      o.tour.startAt(x.id); await o.on(x.id); o.press('x');
      eq(o.sent.filter((y) => y.action !== 'seen'), [start(x.id), shut('x')]);
      o.sent.length = 0; o.tour.update({ ...st, tour: { ...st.tour, resumeStep: x.id, seen: at === mine.length ? [now] : [] } }); o.tour.begin();
      assert.equal(o.btn('resume').textContent, B.t('resume', lang, at, mine.length, menu.title[lang]), `${what} (${lang}): the offer at ${x.id}`);
      o.press('resume'); await o.on(x.id);
      eq(o.sent.slice(0, 1), [start(x.id)]); assert.equal(o.at(), `${menu.title[lang]} ${B.t('stepOf', lang, at, mine.length)}: ${B.stepText(x, c).title}`);
      o.tour.destroy();
    }
  };
  for (const lang of ['pt', 'en']) {
    for (const [s, talk, what] of VOICES) {
      const st = { ...stateOf({ lang }), ...GENERAL, ...s };
      // From the start: the top, Home, Memory, Abilities, Model and Appearance, each seen at its last step, then Speaking.
      const m = mount({ html, st }), menuOf = (id) => REAL.steps.find((x) => x.id === id)?.menu;
      m.tour.begin(); await m.on(BEFORE[0]);
      assert.ok(m.btn('back').disabled); assert.equal(m.$('.bt-open').textContent, REAL.steps[0].open[lang]);
      for (const id of [...BEFORE.slice(1), 'fala-modo']) { m.press('next'); await m.on(id); }
      eq(m.sent.splice(0), [...BEFORE.flatMap((id, i) => [i ? told(id) : start(id), ...(menuOf(BEFORE[i + 1]) !== menuOf(id) ? [saw(menuOf(id))] : [])]), told('fala-modo')], `${what}: each menu before Speaking, seen at its last`);
      assert.ok(!m.btn('back').disabled); assert.equal(m.$('.bt-open').textContent, REAL.steps.find((x) => x.id === 'fala-modo').open[lang]);
      eq([...new Set(m.pages)], ['home', 'memory', 'memory:commits', 'abilities:skills', 'abilities:connections', 'abilities:routines', 'model:default', 'model:accounts', 'model:accounts:ollama', 'model:accounts:lmstudio', 'model:accounts:local-add', 'model:advanced', 'appearance:look', 'appearance:size', 'speaking'], 'each menu\'s page is opened, its tab, and the account it is about');
      m.tour.destroy();
      assert.equal(B.visibleSteps(REAL, B.ctxOf(st)).filter((x) => x.menu === 'geral').length, 14);
      await walk('fala', st, talk, what, lang);
      for (const menu of REAL.menus.filter((x) => x.window === 'panel')) await resumed(menu.id, st, what, lang);
      // Stopped in the big window: the panel offers it, and hands it over.
      const o = mount({ html, st: { ...st, tour: { ...st.tour, resumeStep: 'grande-mensagens' } } });
      o.tour.begin(); assert.equal(o.btn('resume').textContent, B.t('resume', lang, 1, BIG['g-conversa'].length, lang === 'pt' ? 'Conversa' : 'Conversation'));
      o.press('resume'); await until(() => o.sent.length === 2, 'handed over'); eq(o.sent, [start('grande-mensagens'), EXPAND]);
      o.tour.destroy();
    }
    for (const [menu, states] of [['escuta', HEARS], ['atalhos', PRESSED]]) for (const [s, mine, what, o, c] of states) {
      const st = { ...stateOf({ lang, ...o }, c), ...GENERAL, ...s };
      await walk(menu, st, mine, what, lang); await resumed(menu, st, what, lang);
    }
  }
  // Off a Mac there is no Voice mode: the menu opens at Spoken replies, with the menu's line there and only there, and so
  // does a tour that had stopped at Voice mode (a config from a Mac).
  for (const platform of ['windows', 'linux']) for (const lang of ['pt', 'en']) {
    const st = { ...stateOf({ lang, platform }), ...GENERAL, ...FRESH }, m = mount({ html, st }), of = (id) => REAL.steps.find((x) => x.id === id), line = of('fala-modo').open[lang];
    m.tour.startAt(LOOKS.at(-1)); await m.on(LOOKS.at(-1)); m.press('next'); await m.on('fala-respostas');
    assert.equal(m.at(), `${lang === 'pt' ? 'Fala' : 'Speaking'} ${B.t('stepOf', lang, 1, 3)}: ${B.stepText(of('fala-respostas'), B.ctxOf(st)).title}`);
    assert.equal(m.$('.bt-open').textContent, line, `${platform} (${lang}): the menu's line on the first step that shows`);
    m.press('next'); await m.on('fala-servico'); assert.equal(m.$('.bt-open'), null, 'and on no other');
    m.tour.destroy();
    const o = mount({ html, st: { ...st, tour: { ...st.tour, resumeStep: 'fala-modo' } } });
    o.tour.begin(); o.press('resume'); await o.on('fala-respostas'); assert.ok(o.at().includes(B.t('stepOf', lang, 1, 3)), 'the first step there is in that menu');
    o.tour.destroy();
  }
  // A voice changed under a step (a key removed, another service picked): the same step with its new words, or the next that shows.
  const st = (s) => ({ ...stateOf({ active: true, stepId: s.at }), ...GENERAL, ...FRESH, ...s }), m = mount({ html, st: st({ at: 'fala-chave', replies: 'voice', fishKey: true }) });
  await m.on('fala-chave'); assert.equal(m.at(), 'Speaking 5 of 5: Fish Audio key');
  m.tour.update(st({ at: 'fala-chave', tts: 'gemini' })); assert.equal(m.at(), 'Speaking 4 of 4: Gemini key');
  m.tour.update(st({ at: 'fala-chave', tts: 'voicestudio', studio: STUDIO })); await m.on('escuta-controle');
  // The same in Listening: the download comes to its end under its step, and auto-listen is switched off under one of its two.
  const hear = (at, v) => ({ ...st({ at }), voice: { ...HEAR, ...v } });
  m.tour.update({ ...hear('escuta-baixar', DOWN('missing')), tour: { ...stateOf({ active: true, stepId: 'escuta-baixar', platform: 'windows' }).tour } }); await m.on('escuta-baixar');
  assert.equal(m.at(), 'Listening 2 of 9: Download (640 MB)');
  m.tour.update({ ...hear('escuta-baixar', PC), tour: { ...stateOf({ active: true, stepId: 'escuta-baixar', platform: 'windows' }).tour } }); await m.on('escuta-pausar');
  m.tour.update(hear('escuta-espera', { autoListen: true })); await m.on('escuta-espera'); assert.equal(m.at(), 'Listening 9 of 12: Mic waits for you');
  m.tour.update(hear('escuta-espera', {})); await m.on('escuta-lembretes');
  m.tour.destroy();
  // "What Balu does": the items of Speaking and Listening go to their step.
  const o = mount({ html, st: { ...stateOf(), ...GENERAL, ...FRESH } }), cat = o.tour.catalog();
  for (const [item, id] of [['live-call', 'fala-modo'], ['gemini-quota', 'fala-modo'], ['spoken-replies', 'fala-respostas'], ['elevenlabs-voice', 'fala-servico'], ['talk-hold', 'escuta-controle'], ['wake-word', 'escuta-palavra'], ['auto-listen', 'escuta-sozinho'],
    ['mac-voice', 'escuta-silenciar'], ['mic-auto', 'escuta-microfone'], ['mic-silent', 'escuta-microfone'], ['snooze', 'escuta-lembretes'], ['pause-listening', 'escuta-pausar'], ['shortcuts', 'atalhos-falar'], ['circle-talk', 'atalhos-destacar']]) { o.fire(cat.querySelector(`[data-tour="see:${item}"]`)); await o.on(id); o.tour.close('x'); }
  o.tour.destroy();
  // ElevenLabs's, with it on and its key saved: its voices. (With no key, above: where it is picked.)
  { const p = mount({ html, st: { ...stateOf(), ...GENERAL, ...FRESH, tts: 'elevenlabs', elevenlabsKey: true, eleven: ELEVEN } }); p.fire(p.tour.catalog().querySelector('[data-tour="see:elevenlabs-voice"]')); await p.on('fala-eleven-voz'); p.tour.destroy(); }
  // One whose own step isn't on this computer goes to the one there that shows it.
  for (const [s, item, id] of [[PRESSED[3], 'circle-talk', 'atalhos-falar'], [PRESSED[5], 'shortcuts', 'atalhos-comando-falar']]) {
    const [x, , , y, c] = s, p = mount({ html, st: { ...stateOf(y, c), ...GENERAL, ...x } }); p.fire(p.tour.catalog().querySelector(`[data-tour="see:${item}"]`)); await p.on(id); p.tour.destroy();
  }
  // On a page with tabs, the card says which one is open, by the name on it; with another one open, or none, only the page.
  const tabs = (on) => `<div>${['Talking', 'Hands-free'].map((x, i) => `<button role="tab" id="tab-${['talking', 'handsfree'][i]}" aria-selected="${on === i}">${x}</button>`).join('')}</div>${html}`;
  for (const [page, id, want] of [[tabs(0), 'escuta-controle', 'Listening › Talking 1 of 10'], [tabs(1), 'escuta-nome', 'Listening › Hands-free 10 of 10'], [tabs(1), 'escuta-controle', 'Listening 1 of 10'], [tabs(0), 'geral-idioma', 'General 1 of 14']]) {
    const t = mount({ html: page, st: { ...stateOf(), ...GENERAL, ...FRESH } }); t.tour.startAt(id); await t.on(id); assert.ok(t.at().startsWith(`${want}: `), t.at()); t.tour.destroy();
  }
  box.BALU_TUTORIAL = CAT;
}
// Never a field called from (main.rs owns it).
assert.ok(!/send\(\{[^}]*\bfrom\b/.test(tourJs));

// ---------- the panel: page, links, scripts ----------
const at = (s) => html.indexOf(s);
assert.ok(at('<script src="../i18n/pt-BR.js"></script>') < at('<script src="../i18n/tutorial.js"></script>') && at('<script src="../i18n/tutorial.js"></script>') > 0, 'tutorial.js after pt-BR.js');
assert.ok(at('<script src="tour.js"></script>') > 0 && at('<script src="tour.js"></script>') < at('<script src="panel.js"></script>'), 'tour.js before panel.js');
assert.ok(html.includes('<link rel="stylesheet" href="tour.css">'));
assert.match(html, /<section class="pane" id="pane-catalog" hidden><\/section>/);
assert.ok(!/nav-catalog/.test(html), 'no sidebar button for it');
const help = panelJs.slice(panelJs.indexOf("group($t('Help'), null, null,"), panelJs.indexOf('// ---------------------------------------------------------------- Second brain'));
assert.match(help, /link\(tourT\('tourTitle'\), \(\) => tour\.begin\('all'\)/, 'General > Help > Guided tour');
assert.match(help, /link\(tourT\('catalogTitle'\), \(\) => show\('catalog'\)/, 'General > Help > What Balu does');
assert.match(panelJs, /if \(name === 'catalog' && changed\) send\(\{ type: 'tour', action: 'catalog' \}\)/, 'opening the page tells the sidecar');
assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket/.test(tourJs), 'the tour calls no service');

// The real panel with the engine: the catalog page draws, Help has its links, the Home banner shows.
{
  const w = parseHTML(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : noop), apply: () => noop, construct: () => noop });
  const sent = [];
  const capture = (...a) => { const m = a.map(String).join(' ').match(/^\[preview\] would send (.*)$/); if (m) sent.push(JSON.parse(m[1])); };
  const win = {
    ...LANG, BALU_TUTORIAL: REAL,
    matchMedia: () => ({ matches: true, addEventListener() {} }), innerWidth: 420, innerHeight: 560, devicePixelRatio: 1, Jarvis: noop,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance, Date, Math, JSON, Promise, Map, Set, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    location: { search: '?tab=catalog&tournew' }, navigator: { platform: 'MacIntel', userAgent: 'Macintosh', onLine: true },
    console: { log: capture, info() {}, warn() {}, error() {}, debug() {} },
    fetch: () => Promise.resolve({ json: () => ({ updates: [] }) }), CSS: { escape: (s) => String(s).replace(/["\\]/g, '\\$&') },
    getComputedStyle: () => ({ rowGap: '0', getPropertyValue: () => '' }), document: w.document,
  };
  for (const k of ['Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'Node', 'HTMLElement']) if (k in w.window) win[k] = w.window[k];
  win.window = win; win.self = win; win.globalThis = win;
  win.addEventListener = () => {}; win.removeEventListener = () => {};
  w.window.HTMLCanvasElement.prototype.getContext = () => noop;
  w.window.HTMLElement.prototype.focus = function () {};
  w.window.HTMLElement.prototype.getClientRects = () => [];
  w.window.HTMLElement.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, width: 10, height: 10, right: 10, bottom: 10 });
  w.window.HTMLElement.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} });
  const c = vm.createContext(win);
  vm.runInContext(tourJs, c);
  vm.runInContext(panelJs, c);
  let last = null;
  const real = win.__panel;
  win.__panel = (m) => { if (m.kind === 'state') last = m.state; return real(m); };
  await tick(30);
  const $ = (q) => w.document.querySelector(q);
  assert.ok(!$('#pane-catalog').hidden, 'the catalog page opens by its tab');
  assert.ok($('#pane-catalog .bt-cat [data-item="reminders"]'), 'with the real items');
  assert.ok(sent.some((m) => m.type === 'tour' && m.action === 'catalog'), 'and says it opened');
  win.__panel({ kind: 'state', state: { ...last, tab: 'general' } });
  await tick(5);
  assert.ok($('#pane-general [data-k="tour"]') && $('#pane-general [data-k="catalog"]'), 'General > Help has both links');
  win.__panel({ kind: 'state', state: { ...last, tab: 'home' } });
  await tick(5);
  assert.match($('#pane-home .bt-banner')?.textContent ?? '', last.tour.lang === 'en' ? /New in the tutorial: \d+ items/ : /Novo no tutorial: \d+ itens/, 'the Home banner, in the app\'s language');
}

console.log('tutorial panel tests: passed');
process.exit(0); // the panel's own timers would keep it running
