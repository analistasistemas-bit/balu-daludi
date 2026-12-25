// The menus of the guided tour checked on the places their steps name (what is checked on every step is written at the top of
// tutorial-layout.test.mjs), a test for each: Top of the panel, Home, Memory, Abilities, Model, Appearance, Second brain and
// What's new. The others have a step for each option of their page and are in tourwalk.mjs and tourmenu.mjs.
// Each state in a window of its own: the steps must be exactly those, in that order. A step whose place vanished (the tour would
// pass over it) or one more than there should be is a count that never comes; a button without a step fails in
// tutorial-coverage.test.mjs.
import { on } from './tourlistening.mjs';
import { EXPAND, LOW, PANEL, T, bad, both, clean, click, closed, done, fill, general, inMenu, menuOf, mid, named, picture, settled, shots, wrong } from './tourpage.mjs';

const stepOf = (id) => T.steps.find((x) => x.id === id);
const of = (menu, ...names) => names.map((x) => `${menu}-${x}`);
// ---------- the states: the steps there; query, more and conds: what the panel says, as in general() ----------
const NOTHING = { providers: [], model: null, recent: [], facts: [], skills: [], jobs: [], commitments: [], connections: [], usage: null }, NO_AI = { more: NOTHING, conds: { claude: false } };
// Off the Mac: the Linux app, with or without what marks an area of the screen.
const pc = (snap = true) => { const { tour, ...x } = on('linux'); return { ...x, snap, tour: { ...tour, conds: { ...tour.conds, snap } } }; }, UPDATES = { on: true, available: null };
const TOP = of('topo', 'balu', 'estado', 'expandir', 'daludi', 'encerrar');
const HOME = of('inicio', 'perguntar', 'explicar', 'ensina', 'lista', 'area', 'nova', 'recentes', 'uso'), without = (list, ...no) => list.filter((x) => !no.some((n) => x.endsWith(`-${n}`)));
const MEMORY = of('memoria', 'guardar', 'lembro', 'conhecer', 'esquecer-tudo', 'compromissos');
const ABLE = of('recursos', 'habilidades', 'conexoes', 'conectar', 'resumo', 'todoist', 'distracoes', 'agendadas');
const ACCOUNTS = of('modelo', 'leve', 'contas', 'contas-locais', 'contas-lmstudio', 'contas-servidor', 'avancado');
const HYBRID = ['', '-todas', '-codigo', '-computador', '-web', '-desenho', '-agentes'].map((x) => `modelo-hibrido${x}`), CREW = of('modelo', 'subagentes', 'delegar', 'explorador', 'construtor', 'redator'), BACKUPS = of('modelo', 'reservas', 'primeira-reserva', 'segunda-reserva');
const LOOKS = of('aparencia', 'visual', 'visual-2', 'visual-3', 'tamanho');
const BRAIN = of('cerebro', 'em-uso', 'como', 'raiz', 'provas', 'contexto', 'pesquisa', 'projetos', 'agentes', 'automatico', 'salvar');
const NEWS = [...of('novidades', 'lista', 'versao'), 'expandir-agora'];
const NOTES = { root: '/Users/you/Notes', raw: '/Users/you/Notes/_raw', context: '/Users/you/Notes/_context', research: '', projects: '/Users/you/Notes/projects', agents: '' };
const folder = (more) => ({ more: { secondBrain: { saved: null, using: null, missing: false, found: [], home: '/Users/you', name: 'Notes', ...more } } });
export const STATES = {
  topo: {
    listening: { ids: TOP },
    updates: { ids: [...TOP, 'topo-atualizar'], query: '&updates=on', more: { update: UPDATES } },
    waiting: { ids: [...TOP, 'topo-atualizar'], query: '&updates=on&update', more: { update: { on: true, available: '9.9.9' } } },
    paused: { ids: TOP, query: '&paused' },
    off: { ids: TOP, query: '&voiceoff' },
    why: { ids: TOP, query: '&perms=mic', more: { status: { state: 'off', since: 0 } } }, // off for a permission: See why, not Turn on
    working: { ids: TOP, query: '&controlling' },
    teaching: { ids: TOP, more: { status: { state: 'listening', teaching: true, since: 0 } } },
    pc: { ids: TOP, more: pc() },
  },
  inicio: {
    used: { ids: HOME },
    lite: { ids: without(HOME, 'explicar'), more: { lite: true } },
    first: { ids: ['inicio-conectar', ...without(HOME, 'uso')], ...NO_AI },
    signedout: { ids: ['inicio-conectar', ...HOME], query: '&signedout', conds: { claude: false } },
    limit: { ids: ['inicio-conectar', ...HOME], query: '&limit' },
    permission: { ids: ['inicio-conectar', ...HOME], query: '&perms=screen', more: { teachNeeds: 'screen' } },
    busy: { ids: HOME, query: '&busy' },
    many: { ids: HOME, query: '&many' },
    pc: { ids: [...without(HOME, 'recentes', 'uso'), 'inicio-mostrar', 'inicio-recentes', 'inicio-uso'], more: pc() },
    wayland: { ids: [...without(HOME, 'area', 'recentes', 'uso'), 'inicio-mostrar', 'inicio-recentes', 'inicio-uso'], more: pc(false) },
  },
  memoria: {
    used: { ids: MEMORY },
    many: { ids: MEMORY, query: '&many' },
    empty: { ids: without(MEMORY, 'esquecer-tudo'), query: '&empty' },
    first: { ids: without(MEMORY, 'esquecer-tudo'), ...NO_AI },
    signedout: { ids: MEMORY, query: '&signedout', conds: { claude: false } },
  },
  recursos: {
    used: { ids: ABLE },
    linked: { ids: without(ABLE, 'todoist'), more: { connections: [{ name: 'linear', remote: true, where: 'https://mcp.linear.app/mcp', enabled: true, state: 'connected', toolCount: 23, error: null }], brief: { on: false, todoist: false, canTodoist: true } } },
    focus: { ids: ABLE, more: { focus: { until: Date.now() + 25 * 60e3, task: '', list: ['YouTube', 'Reddit'], custom: false } } },
    nohands: { ids: without(ABLE, 'todoist', 'distracoes'), more: { brief: { on: true, todoist: false, canTodoist: false }, focus: null }, conds: { hands: false } },
    empty: { ids: ABLE, query: '&empty' },
    first: { ids: without(ABLE, 'todoist'), more: { ...NOTHING, brief: { on: false, todoist: false, canTodoist: true } }, conds: { claude: false } },
    signedout: { ids: ABLE, query: '&signedout', conds: { claude: false } },
  },
  // As used, with an Effort to pick and everything of Advanced's on; and with no account at all.
  modelo: {
    used: { ids: ['modelo-padrao', 'modelo-esforco', ...ACCOUNTS, ...HYBRID, ...CREW, ...BACKUPS] },
    extrasoff: { ids: ['modelo-padrao', 'modelo-esforco', ...ACCOUNTS, 'modelo-hibrido', 'modelo-subagentes', 'modelo-reservas'], query: '&extrasoff' },
    crew: { ids: ['modelo-padrao', 'modelo-esforco', ...ACCOUNTS, ...HYBRID, ...CREW, 'modelo-revisor', 'modelo-organizador', ...BACKUPS], more: { subagents: { on: true, delegate: 'auto', crew: [...['Scout', 'Builder', 'Writer', 'Reviewer', 'Tidier'].map((x) => ({ id: x.toLowerCase(), label: both(x), hint: '', value: '', via: '', uses: '' }))] } } },
    first: { ids: ['modelo-padrao', ...ACCOUNTS], ...NO_AI },
  },
  aparencia: {
    used: { ids: LOOKS },
    silent: { ids: LOOKS, more: { replies: 'text', look: 'mangue', size: 'small' } },
    nocursor: { ids: LOOKS, more: { ...pc(false), look: 'holo', sizes: [['default', both('Default')], ['small', both('Small')]] } }, // Linux on Wayland
  },
  'segundo-cerebro': {
    none: { ids: without(BRAIN, 'automatico'), ...folder({}) },
    used: { ids: BRAIN, ...folder({ saved: NOTES, using: NOTES, found: [both('original documents'), both('summaries'), both('projects')] }) },
    missing: { ids: BRAIN, ...folder({ saved: NOTES, missing: true }) },
  },
  novidades: {
    used: { ids: NEWS },
    updates: { ids: NEWS, query: '&updates=on', more: { update: UPDATES } },
  },
};
const card = ([m, c]) => { const n = document.querySelector('.bt-root:not([hidden]) .bt-step .bt-count'); return n?.querySelector('b').textContent === m && (!c || n.querySelector('span').textContent === c); };

// One menu in one of its states: opened by the index (the first one, by opening the tour), every step checked, on with the mouse
// or with Enter, and on to the next menu; the last one's Expand opens the big window, as Next does.
export async function places(lang, size, id, name, { enter = false, keys = false, quick = false, pics = false } = {}) {
  const { ids, ...how } = STATES[id][name], menu = menuOf(id), n = ids.length, held = {};
  const label = `${size.width}x${size.height} ${lang}, ${menu.title.en}, ${name}`, { page, sent } = await general(lang, size, 14, 'fish', how);
  const arrived = async (i) => {
    const want = [named(menu, stepOf(ids[i]), lang), fill(T.ui.stepOf[lang], i + 1, n)];
    try { await page.waitForFunction(card, want, { timeout: 20000 }); } catch { bad.push(`${label}: no card "${want.join(' ')}" for ${ids[i]}, but "${await page.evaluate(() => document.querySelector('.bt-count')?.textContent)}"`); return false; }
    await settled(page);
    return true;
  };
  if (menu.before) { await click(page, 'menus'); await page.click(`.bt-card [data-tour="menu:${id}"]`); }
  let from = null;
  for (const [i, x] of ids.entries()) {
    if (!await arrived(i)) return done(page);
    from ??= sent.length;
    if (pics) await picture(page, `${lang}-${name}-${String(i + 1).padStart(2, '0')}-${x}`);
    const step = stepOf(x), there = await page.evaluate((list) => list.filter((q) => window.__shown(q)), step.also ?? []);
    const sels = [step.target, ...there], turn = i === n - 1 && menu.after.window !== 'panel'; // the lit Expand is pressed below: it opens the big window
    const p = await wrong(page, lang, menu, i, n, held, sent, step, { keys, quick, sels, titled: false, silent: turn });
    // Connections, with one that failed: the buttons its words name (Try again, Copy details) are whole in the ring, not below it.
    if (x === 'recursos-conexoes' && name === 'used') p.push(...await page.evaluate(() => {
      const box = (e) => e?.getBoundingClientRect(), [q] = [...document.querySelectorAll('.bt-hole:not(.thin):not([hidden])')].map(box);
      return ['mcp:again:', 'mcp:details:'].filter((k) => { const b = box(document.querySelector(`[data-k^="${k}"]`)); return !(b && q && b.top >= q.top && b.bottom <= q.bottom && b.left >= q.left && b.right <= q.right); }).map((k) => `${k} is not in the ring`);
    }));
    if (p.length) bad.push(`${label}, ${x}: ${p.join('; ')}`);
    if (enter) await page.keyboard.press('Enter');
    else if (turn) { const [q] = (await page.evaluate((q) => window.__look(0, q), sels)).rings; await page.mouse.click(mid(q).x, mid(q).y); }
    else await click(page, 'next');
  }
  // On to the next menu, and closed there; or the big window opened, for the tour to go on in it.
  const here = menu.after.window === 'panel';
  if (here) { await inMenu(page, menu.after, lang); await click(page, 'x'); }
  await closed(page); await clean(page, label);
  const got = sent.slice(from).filter((m) => m.type === 'tour').map(({ type, ...m }) => m), next = got[n];
  const want = [...ids.slice(1).map((stepId) => ({ action: 'step', stepId })), { action: 'seen', menu: id }, next, ...(here ? [{ action: 'close', reason: 'x' }] : [])];
  if (JSON.stringify(got) !== JSON.stringify(want) || stepOf(next?.stepId)?.menu !== menu.after.id) bad.push(`${label}: told ${JSON.stringify(got)}`);
  if (!here && JSON.stringify(sent.at(-1)) !== JSON.stringify(EXPAND)) bad.push(`${label}: the big window isn't opened: ${JSON.stringify(sent.at(-1))}`);
  await done(page);
}
// The states of a menu, for its test: each at the panel's own size and on the low screen; every option pressed in the first one.
export const menuJobs = (lang, id) => Object.keys(STATES[id]).flatMap((name, i) => [
  () => places(lang, PANEL, id, name, { enter: lang === 'en', keys: !i, quick: !!i, pics: !!shots }),
  () => places(lang, LOW, id, name, { quick: true }),
]);
