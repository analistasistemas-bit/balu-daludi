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

const PANEL = new URL('../../../panel/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, PANEL), 'utf8');
const tourJs = read('tour.js'), panelJs = read('panel.js'), html = read('index.html');
const tutorialJs = fs.readFileSync(new URL('../../../i18n/tutorial.js', import.meta.url), 'utf8');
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
  ['voiceKey', { tts: 'fish', fishKey: true }, { tts: 'fish', fishKey: false, geminiKey: true }], ['voiceKey', { tts: 'gemini', geminiKey: true }, { tts: 'gemini', geminiKey: false, fishKey: true }], ['voiceKey', { tts: 'voicestudio' }, { tts: 'fish' }],
  ['voiceShared', { tts: 'gemini', geminiKey: true, geminiShared: true }, { tts: 'gemini', geminiKey: true, geminiShared: false }], ['voiceShared', { tts: 'gemini', geminiKey: true, geminiShared: true }, { tts: 'fish', geminiKey: true, geminiShared: true }],
  ['fishFree', { fishFree: true }, { fishFree: false }], ['studioOk', { studio: { ok: true } }, { studio: { ok: false } }], ['studioOk', { studio: { ok: true } }, { studio: null }],
  ['studioBusy', { tts: 'voicestudio', studio: null }, { tts: 'voicestudio', studio: { ok: false } }], ['studioBusy', { tts: 'voicestudio', studio: { checking: true } }, { tts: 'fish', studio: null }],
  ['studioVoices', { studio: { ok: true, voices: [{ id: 'a' }] } }, { studio: { ok: true, voices: [] } }]]) {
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

// ---------- the real catalog ----------
// Speaking as the panel draws it with each voice: the state, and the steps after the three that are always there.
const STUDIO = { ok: true, engine: 'OmniVoice', voices: [{ id: 'a', name: 'Ben' }], voice: null };
const FRESH = { name: 'Balu', voiceMode: 'classic', replies: 'text', tts: 'fish', fishKey: false, fishFree: false, geminiKey: false, geminiShared: false, studio: null };
const VOICES = [
  [{}, ['fala-chave'], 'a fresh install'],
  [{ replies: 'voice', fishKey: true }, ['fala-fish-modelo', 'fala-chave'], 'Fish Audio speaking'],
  [{ fishKey: true }, ['fala-chave'], 'Fish Audio with its key, only writing'],
  [{ replies: 'voice', fishKey: true, fishFree: true, voiceMode: 'live' }, ['fala-fish-modelo', 'fala-chave'], 'Fish Audio with no credit, Live with no key'],
  [{ tts: 'gemini' }, ['fala-chave'], 'Gemini with no key'],
  [{ tts: 'gemini', geminiKey: true, voiceMode: 'live' }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave'], 'Gemini with its key, Live'],
  [{ tts: 'gemini', geminiKey: true }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave'], 'Gemini with its key'],
  [{ tts: 'gemini', geminiKey: true, geminiShared: true, replies: 'voice' }, ['fala-gemini-voz', 'fala-gemini-modelo', 'fala-chave'], 'Gemini with the Model page\'s key'],
  [{ tts: 'voicestudio', studio: STUDIO, replies: 'voice' }, ['fala-studio', 'fala-studio-voz', 'fala-studio-quanto'], 'VoiceStudio ready'],
  [{ tts: 'voicestudio', studio: { ...STUDIO, voices: [] } }, ['fala-studio', 'fala-studio-voz', 'fala-studio-quanto'], 'VoiceStudio with no saved voices'],
  [{ tts: 'voicestudio', studio: { ok: false, reason: 'offline' } }, ['fala-studio', 'fala-studio-quanto'], 'VoiceStudio closed'],
  [{ tts: 'voicestudio', replies: 'voice', studio: { ok: false, reason: 'offline' } }, ['fala-studio', 'fala-studio-quanto'], 'VoiceStudio closed, on Voice and text'],
  [{ tts: 'voicestudio', studio: null }, ['fala-studio', 'fala-studio-quanto'], 'VoiceStudio being looked for'],
].map(([s, more, what]) => [{ ...FRESH, ...s }, ['fala-modo', 'fala-respostas', 'fala-servico', ...more], what]);
// What goes before Speaking and after General, with nothing conditional on.
const MODEL = ['modelo-padrao', 'modelo-leve', 'modelo-contas', 'modelo-contas-locais', 'modelo-contas-lmstudio', 'modelo-contas-servidor', 'modelo-avancado'], SWITCHES = ['modelo-hibrido', 'modelo-subagentes', 'modelo-reservas'];
const BEFORE = ['inicio-ensina', 'inicio-recentes', 'memoria-guardar', 'memoria-lembro', 'recursos-habilidades', 'recursos-agendadas', ...MODEL, ...SWITCHES], AFTER = ['grande-mensagens', 'grande-fluxo-lista'];
// General as the panel draws it: 14 options, or up to 17 with the ones that come and go.
const GENERAL = { notch: 'off', gameMode: true, learnSkills: true, login: { on: true }, sync: { dir: '' }, actions: false, problem: null, update: { on: false, available: null } };
{
  const real = (s = {}, o = {}, c = {}) => B.ctxOf({ ...stateOf(o, c), ...GENERAL, ...s });
  const whole = (s, o, c) => ids(B.visibleSteps(REAL, real(s, o, c))), run = (...a) => whole(...a).filter((id) => id.startsWith('geral-'));
  const base = run();
  eq(REAL.menus.map((m) => m.id), ['inicio', 'memoria', 'recursos', 'modelo', 'fala', 'geral', 'g-conversa', 'g-fluxos'], 'the menus, in the sidebar\'s order, then the big window\'s');
  for (const [s, want, what] of VOICES) for (const platform of ALL) eq(whole(s, { platform }), [...BEFORE, ...(platform === 'mac' ? want : want.slice(1)), ...run({}, { platform }), ...AFTER], `${what}: exactly its options, between Model's and General's (${platform})`);
  assert.equal(base.length, 14);
  // This version's: Check for updates only in a build that updates, waiting or not; a flow's result once there is one.
  for (const available of [null, '9.9.9']) eq(whole({ update: { on: true, available } }, {}, { updater: true }).slice(0, 3), ['inicio-ensina', 'inicio-recentes', 'topo-atualizar'], `the menu's update button (waiting: ${available})`);
  eq(whole({}, {}, { flowResult: true }).slice(-2), ['grande-fluxo-lista', 'grande-fluxo-resultado']);
  assert.ok(whole({ lite: true }).includes('inicio-ensina') && whole({}, {}, { claude: false }).includes('inicio-ensina'), 'Teach me shows its step where it can\'t be used yet, as its button does');
  eq([run({ update: { on: true, available: null } }), run({ actions: true }), run({ problem: { code: 'E1' } })].map((x) => x.filter((id) => !base.includes(id))),
    [['geral-ajuda-atualizacao'], ['geral-pular-pedidos'], ['geral-ajuda-copiar-erro']], 'the three that come and go, each with its own state');
  assert.equal(run({ update: { on: true, available: '9.9.9' } }).length, 14, 'an update waiting: the link is gone, and its step');
  assert.equal(run({ notch: null, gameMode: null, login: null, sync: null, learnSkills: null }).length, 9, 'and what this computer has no option for');
  eq(base.slice(0, 2), ['geral-idioma', 'geral-sons']);
  // The strip over Home, and Model: what shows with no account, with one that went out, with a permission off, and with each
  // of Advanced's three on (its own page then, with a step per row).
  const CLAUDE = { id: 'anthropic', on: true, models: [{ id: 'm', levels: ['low', 'high'] }] }, WITH = { providers: [CLAUDE], model: { provider: 'anthropic', id: 'm' } }, OUT = { ...WITH, providers: [{ ...CLAUDE, on: false }] };
  const model = (s, c) => whole(s, {}, c).filter((id) => id.startsWith('modelo-')), strip = (s, c) => whole(s, {}, c)[0] === 'inicio-conectar';
  eq([{ providers: [] }, OUT, WITH, { ...WITH, permsMissing: [] }, { ...WITH, permsMissing: ['mic'] }, { ...WITH, permsMissing: ['mic'], atLimit: true }, { ...WITH, permsMissing: ['mic'], atLimit: true, fallbacks: { on: true } }].map((s) => strip(s)), [true, true, false, false, true, false, true], 'the strip\'s step only while there is a strip');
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
  // Every wording is one some state shows, and none shows a raw key.
  const states = [{}, { actions: true }, { notchReal: true, notch: 'spread' }, { sync: { dir: '/x' } }, { sync: { dir: '/x', paused: true } }, { problem: { code: 'E1' } }, { lite: true }, { facts: [] }, { facts: [{ id: 'a' }] }, { update: { on: true, available: null } }, { update: { on: true, available: '9.9.9' } }, { providers: [], recent: [], skills: [], jobs: [], facts: [] }, OUT, { ...WITH, permsMissing: ['mic'], recent: [{ id: 'a' }], skills: [{ id: 'a' }], jobs: [{ id: 'a' }] }, ...Object.entries(ON).map(([k, [on]]) => ({ ...WITH, [k]: on })), ...VOICES.map(([s]) => s)], said = new Set();
  for (const s of states) for (const st of REAL.steps) for (const c of [{}, { hands: false }, { claude: false }, { account: true }, { account: true, signedOut: true }, { updater: true, chats: true, flows: true, flowResult: true }]) for (const platform of ALL) { const x = real(s, { platform }, c); if (B.visibleSteps(REAL, x).includes(st)) said.add(B.stepText(st, x).text); }
  for (const st of REAL.steps) for (const [i, v] of st.variants.entries()) assert.ok(said.has(v.text.en), `real: ${st.id} shows its wording ${i} in some state`);
  const none = real({}, { keys: {} }, { hotkeys: false });
  for (const x of [...REAL.steps.map((st) => B.stepText(st, none)), ...REAL.items.map((it) => B.itemText(it, none))]) assert.ok(!/\{key:/.test(JSON.stringify(x)), 'real: never a raw key placeholder');
  // Speaking, state by state: what each wording has to say there, and what it must not. [state, step, has, hasn't, example]
  const OFF = { ok: false, reason: 'offline' }, SAYS = [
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
    // Gemini has a free plan, with a limit.
    ...['classic', 'live'].map((voiceMode) => [{ voiceMode }, 'fala-servico', ['Gemini: 30 Google voices, with a limited free plan, then billed to your account there.', 'Gemini: 30 vozes do Google, com plano grátis limitado; depois, cobradas na sua conta de lá.']]),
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
  // Items by computer, and the search.
  const items = (o, c) => B.visibleItems(REAL, real({}, o, c));
  assert.ok(!items({ platform: 'linux' }, { snap: false, circle: false }).some((i) => !i.platforms.includes('linux')), 'real Linux: no Mac or Windows-only item');
  // Live is a Mac's: elsewhere no step, no item and no word of it.
  for (const platform of ALL) {
    const x = { ...FRESH, voiceMode: platform === 'mac' ? 'live' : 'classic' }, here = B.visibleItems(REAL, real(x, { platform })), mac = platform === 'mac';
    eq(['live-call', 'gemini-quota', 'assistant-voice'].map((id) => ids(here).includes(id)), [mac, mac, mac], `real: the items of Live (${platform})`);
    assert.ok(!/\bvoz\b|\bvoice\b/i.test(JSON.stringify(here.find((i) => i.id === 'assistant'))), `real: the Assistant item has no voice in it (${platform})`);
    if (!mac) for (const lang of ['pt', 'en']) for (const [s] of VOICES) {
      const c = real({ ...s, voiceMode: 'classic' }, { platform, lang }), said = JSON.stringify([...B.visibleSteps(REAL, c).map((st) => [B.stepText(st, c), B.menuOpen(REAL, st, c)]), ...B.visibleItems(REAL, c).map((it) => B.itemText(it, c))]);
      assert.doesNotMatch(said.replace(/Live column|Coluna Ao vivo/g, ''), /\bLive\b|Ao vivo/, `real: nothing of Live (${platform}, ${lang})`);
    }
  }
  assert.ok(!ids(items()).includes('bridge') && ids(items({}, { bridge: true })).includes('bridge'), 'real: the bridge item only with the bridge');
  const pc = real({}, { lang: 'pt' }), q = (s, c = pc) => ids(B.search(B.visibleItems(REAL, c), s, c.lang, c));
  assert.ok(q('lembrete').includes('reminders') && q('LEMBRETE').includes('reminders') && q('area').includes('snap-area'), 'real: no case, no accent');
  assert.ok(q('print').includes('snap-area') && q('screenshot', real()).includes('snap-area'), 'real: synonyms in both languages');
  for (const c of [pc, real()]) { eq(q('email', c), [...q('e-mail', c)], 'real: with the hyphen or without'); assert.ok(q('email', c).includes('composio'), `real: "email" finds the apps in ${c.lang}`); }
  // The Speaking items: by the provider's whole name, the menu's name and the key.
  for (const [c, words] of [[pc, ['fish audio', 'fala', 'chave']], [real(), ['fish audio', 'speaking', 'key']]]) for (const w of words) assert.ok(q(w, c).includes('spoken-replies'), `real: "${w}" finds Spoken replies in ${c.lang}`);
  for (const [c, words] of [[pc, ['fala', 'chave', 'google']], [real(), ['speaking', 'key', 'google']]]) for (const w of words) assert.ok(q(w, c).includes('live-call'), `real: "${w}" finds the Live call in ${c.lang}`);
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
    const m = mount({ html: '<div data-k="learnskills">x</div>', st: { ...stateOf({ lang }), ...GENERAL, actions: false, skipAllow: false } }), cat = m.tour.catalog(), off = (id) => cat.querySelector(`[data-item="${id}"] .bt-off`)?.textContent;
    assert.equal(off('skip-allow'), REAL.ui.offPlain[lang]);
    assert.equal(off('files-commands'), B.t('off', lang, REAL.items.find((i) => i.id === 'files-commands').off.where[lang]));
    m.fire(cat.querySelector('[data-tour="see:skills"]')); await m.on('geral-aprender');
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
// with all its options, and Speaking with each voice.
{
  box.BALU_TUTORIAL = REAL;
  const html = realPage(), done = new Set(), all = { ...GENERAL, actions: true, problem: { code: 'E1' }, update: { on: true, available: null }, permsMissing: ['mic'], model: { provider: 'anthropic', id: 'm' },
    providers: [{ id: 'anthropic', on: true, models: [{ id: 'm', levels: ['low', 'high'] }] }], hybrid: { on: true }, fallbacks: { on: true }, subagents: { on: true, crew: [{ id: 'reviewer' }, { id: 'tidier' }] } };
  for (const lang of ['pt', 'en']) for (const [s, talk] of VOICES) {
    const st = { ...stateOf({ lang, newItems: [] }, { updater: true, flowResult: true }), ...all, ...s }, c = B.ctxOf(st), wins = { panel: mount({ html, st }), dashboard: mount({ win: 'dashboard', html, st }) };
    for (const menu of REAL.menus) {
      const mine = menu.id === 'fala' ? talk : REAL.steps.filter((x) => x.menu === menu.id).map((x) => x.id);
      if (menu.id !== 'fala' && s !== VOICES[0][0]) continue; // the others are the same with any voice: once
      const m = wins[menu.window];
      for (const [i, id] of mine.entries()) {
        const real = REAL.steps.find((x) => x.id === id), words = B.stepText(real, c); done.add(id);
        m.tour.startAt(id); await m.on(id);
        assert.equal(m.at(), `${menu.title[lang]} ${B.t('stepOf', lang, i + 1, mine.length)}: ${words.title}`);
        assert.equal(m.$('.bt-text').textContent, words.text);
        assert.equal(m.$('.bt-say').textContent, words.example);
        assert.ok(!/null|undefined|\{/.test(m.$('.bt-card').textContent), `${id} (${lang}): no word missing`);
        assert.equal(!!m.btn('try'), id === 'inicio-ensina', `Try it only for Teach me (${id})`);
      }
    }
    for (const m of Object.values(wins)) m.tour.destroy();
  }
  eq([...done].sort(), [...REAL.steps].map((x) => x.id).sort(), 'every step was drawn');
  box.BALU_TUTORIAL = CAT;
}

// The real menus, one after the other: from Home to Model, then Speaking's last step names General and marks Speaking as seen; Back from General's
// first is Speaking's last; Skip goes on with nothing seen. And each taken up again in the middle and at its longest step.
{
  box.BALU_TUTORIAL = REAL;
  const html = realPage();
  for (const lang of ['pt', 'en']) for (const [s, talk, what] of VOICES) {
    const [fala, geral] = ['fala', 'geral'].map((id) => REAL.menus.find((x) => x.id === id).title[lang]), st = { ...stateOf({ lang }), ...GENERAL, ...s }, m = mount({ html, st }), end = talk.at(-1), n = talk.length;
    const count = (x, of) => m.at().startsWith(`${x} ${of}: `) || assert.fail(`${what} (${lang}): "${m.at()}", not ${x} ${of}`), of = (x, y) => B.t('stepOf', lang, x, y);
    m.tour.begin(); await m.on(BEFORE[0]); // from Home to Model first
    assert.ok(m.btn('back').disabled); assert.equal(m.$('.bt-open').textContent, REAL.steps[0].open[lang]);
    for (const id of [...BEFORE.slice(1), 'fala-modo']) { m.press('next'); await m.on(id); }
    const menuOf = (id) => REAL.steps.find((x) => x.id === id)?.menu;
    eq(m.sent.splice(0), [...BEFORE.flatMap((id, i) => [i ? told(id) : start(id), ...(menuOf(BEFORE[i + 1]) !== menuOf(id) ? [saw(menuOf(id))] : [])]), told('fala-modo')], 'each menu before Speaking, seen at its last');
    assert.ok(!m.btn('back').disabled); assert.equal(m.$('.bt-open').textContent, REAL.steps.find((x) => x.id === 'fala-modo').open[lang]);
    for (const id of talk.slice(1)) { assert.equal(m.btn('next').textContent, B.t('next', lang)); m.press('next'); await m.on(id); }
    count(fala, of(n, n));
    assert.equal(m.btn('next').textContent, lang === 'pt' ? 'Próximo: Geral' : 'Next: General');
    assert.equal(m.btn('skippart').textContent, B.t('skipPart', lang));
    eq(m.sent.splice(0), [...talk.slice(1).map(told), saw('fala')], `${what}: each step told, and Speaking seen at its last`);
    m.press('next'); await m.on('geral-idioma'); count(geral, of(1, 14));
    assert.ok(!m.btn('back').disabled && m.$('.bt-open'), 'General opens with its own line, and Back goes to the menu before');
    m.press('back'); await m.on(end); count(fala, of(n, n));
    eq(m.sent.splice(0), [told('geral-idioma'), told(end)], 'seen once');
    eq([...new Set(m.pages)], ['home', 'memory', 'abilities:skills', 'abilities:routines', 'model:default', 'model:accounts', 'model:accounts:ollama', 'model:accounts:lmstudio', 'model:accounts:local-add', 'model:advanced', 'speaking', 'general'], 'each menu\'s page is opened, its tab, and the account it is about');
    m.tour.destroy();
    // Skip this menu, from the first step and from the middle.
    for (const from of [talk[0], talk[2]]) {
      const o = mount({ html, st }); o.tour.startAt(from); await o.on(from); o.press('skippart'); await o.on('geral-idioma');
      eq(o.sent, [start(from), told('geral-idioma')], `${what}: skipped from ${from}, not seen`);
      o.press('menus'); assert.equal(o.doc.querySelectorAll('.bt-seen').length, 0);
      o.tour.destroy();
    }
    // Closed, and taken up again from what the sidecar kept.
    const c = B.ctxOf(st), list = B.visibleSteps(REAL, c);
    for (const menu of REAL.menus.filter((x) => x.window === 'panel' && x.id !== 'inicio')) { // Home's one step is where the tour starts: nothing to resume
      const mine = list.filter((x) => x.menu === menu.id), size = (x) => B.stepText(x, c).text.length, longest = mine.reduce((a, b) => (size(b) > size(a) ? b : a));
      for (const x of new Set([mine[Math.ceil(mine.length / 2) - 1], longest])) {
        const o = mount({ html, st }), at = mine.indexOf(x) + 1;
        o.tour.startAt(x.id); await o.on(x.id); o.press('x');
        eq(o.sent.filter((y) => y.action !== 'seen'), [start(x.id), shut('x')]);
        o.sent.length = 0; o.tour.update({ ...st, tour: { ...st.tour, resumeStep: x.id, seen: at === mine.length ? [menu.id] : [] } }); o.tour.begin();
        assert.equal(o.btn('resume').textContent, B.t('resume', lang, at, mine.length, menu.title[lang]), `${what} (${lang}): the offer at ${x.id}`);
        o.press('resume'); await o.on(x.id);
        eq(o.sent.slice(0, 1), [start(x.id)]); assert.equal(o.at(), `${menu.title[lang]} ${of(at, mine.length)}: ${B.stepText(x, c).title}`);
        o.tour.destroy();
      }
    }
    // Stopped in the big window: the panel offers it, and hands it over.
    const o = mount({ html, st: { ...st, tour: { ...st.tour, resumeStep: 'grande-mensagens' } } });
    o.tour.begin(); assert.equal(o.btn('resume').textContent, B.t('resume', lang, 1, 1, lang === 'pt' ? 'Conversa' : 'Conversation'));
    o.press('resume'); await until(() => o.sent.length === 2, 'handed over'); eq(o.sent, [start('grande-mensagens'), EXPAND]);
    o.tour.destroy();
  }
  // Off a Mac there is no Voice mode: the menu opens at Spoken replies, with the menu's line there and only there, and so
  // does a tour that had stopped at Voice mode (a config from a Mac).
  for (const platform of ['windows', 'linux']) for (const lang of ['pt', 'en']) {
    const st = { ...stateOf({ lang, platform }), ...GENERAL, ...FRESH }, m = mount({ html, st }), of = (id) => REAL.steps.find((x) => x.id === id), line = of('fala-modo').open[lang];
    m.tour.startAt(BEFORE.at(-1)); await m.on(BEFORE.at(-1)); m.press('next'); await m.on('fala-respostas');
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
  m.tour.update(st({ at: 'fala-chave', tts: 'voicestudio', studio: STUDIO })); await m.on('geral-idioma');
  m.tour.destroy();
  // "What Balu does": the items of Speaking go to their step.
  const o = mount({ html, st: { ...stateOf(), ...GENERAL, ...FRESH } }), cat = o.tour.catalog();
  for (const [item, id] of [['live-call', 'fala-modo'], ['gemini-quota', 'fala-modo'], ['spoken-replies', 'fala-respostas']]) { o.fire(cat.querySelector(`[data-tour="see:${item}"]`)); await o.on(id); o.tour.close('x'); }
  o.tour.destroy();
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
