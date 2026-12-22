// The guided tour and the "What Balu does" catalog, shared by the panel and the big window (dashboard). A classic
// script: it sets globalThis.BaluTour. The words come from i18n/tutorial.js (globalThis.BALU_TUTORIAL); this file
// only picks which steps and items show on this computer, fills in the person's keys and draws them.
//
//   const tour = BaluTour.create({ win: 'panel', send, goPage, state: () => state })
//   tour.update(state)        every state from the sidecar (state.tour: see below); redraws in the current language
//   tour.begin('all'|'new')   from a link or button: offers "Continue from step N" when there's a step to go back to
//   tour.startAt(n, mode)     straight to step n (the catalog's "See in tutorial")
//   tour.close(reason)        'done' | 'skip' | 'esc' | 'x' | 'later' | 'notnow'
//   tour.catalog()            the "What Balu does" page, as an element
//   tour.banner()             "New in the tutorial: N items" with "Only what's new", or null
//
// state.tour (from the sidecar): { active, step, resumeStep, offer: null|'welcome'|'update', newCount, lang: 'en'|'pt',
// conds: {snap, circle, hotkeys, wake, hands, notLite, bridge, gameMode, notch, updater, live, claude}, keys: {talk: '⌃⌥', …},
// platform: 'mac'|'windows'|'linux', hint }. Optional: mode ('all'|'new'), newItems (item ids), seenRev.
// Everything goes back as send({ type: 'tour', action, … }): start {mode, step}, step {step}, close {reason, blank?},
// try {item}, catalog. Never a field called `from`: main.rs puts the sending window's kind there over anything of ours.
// blank: a run that ended before any step was drawn (the sidecar then doesn't count it as seen).
// The tour never clicks, approves, switches anything on or runs an action: Try it only sends 'try'.
(() => {
  'use strict';
  const G = globalThis;
  const CAT = () => G.BALU_TUTORIAL ?? null;

  // ---------------------------------------------------------------- words
  // Every word of the tour's chrome comes from BALU_TUTORIAL.ui (ui[key] = {en, pt}); there is no second copy here. A key
  // missing there shows its English, or the key's own name, so a gap is plain to see. UI_KEYS lists every key this file
  // and the panel ask for (test/tutorial-panel.test.mjs checks each one exists with en and pt).
  const UI_KEYS = ['start', 'notNow', 'skipTour', 'skipPart', 'next', 'back', 'close', 'closeTour', 'stepOf', 'resume', 'restart',
    'seeAll', 'onlyNew', 'skip', 'later', 'hint', 'welcome', 'updated', 'searchPlaceholder', 'searchLabel', 'noResults', 'seeInTour',
    'openCatalog', 'tryIt', 'tryNoModel', 'tryNoClaude', 'tryOffline', 'off', 'lite', 'noHotkeysKeys', 'keys', 'whereLabel', 'sayLabel',
    'catalogTitle', 'tourTitle', 'newItems'];
  const normLang = (l) => (/^pt/i.test(String(l ?? '')) ? 'pt' : l === 'en' ? 'en' : null);
  const pick = (v, lang) => (v == null ? '' : typeof v === 'string' ? v : typeof v === 'object' ? v[lang] ?? v.en ?? v.pt ?? '' : String(v));
  const fill = (s, args) => (args.length ? s.replace(/\{(\d+)\}/g, (all, i) => (+i in args ? String(args[+i]) : all)) : s);
  function t(key, lang, ...args) {
    const v = CAT()?.ui?.[key], l = normLang(lang) ?? 'en';
    const str = v == null ? key : typeof v === 'string' ? v : v[l] || v.en || key;
    return fill(str, args);
  }

  // ---------------------------------------------------------------- what shows on this computer
  const PLATFORM = { mac: 'mac', darwin: 'mac', win: 'windows', windows: 'windows', linux: 'linux' };
  // state.tour.conds, else what the panel's own state says (before the sidecar sends them).
  function ctxOf(state, langOverride) {
    const s = state ?? {}, tour = s.tour ?? {}, c = tour.conds ?? {};
    const os = PLATFORM[tour.platform] ?? PLATFORM[s.os] ?? null;
    const model = anyModel(s);
    const guess = {
      snap: s.snap ?? os === 'mac', circle: os === 'mac', hotkeys: s.wayland != null ? !s.wayland : os !== 'linux', wake: !!(s.voice?.wake ?? s.voice?.wakeWord), hands: os !== 'linux',
      notLite: !s.lite, bridge: false, gameMode: s.gameMode != null, notch: s.notch != null, updater: !!s.update?.on, live: false,
      claude: !!s.providers?.some((p) => p.on && p.id === 'anthropic') || /claude|anthropic/i.test(`${s.model?.provider ?? ''} ${s.model?.id ?? ''}`), model,
    };
    const conds = { ...guess, ...c };
    if (c.notLite == null && s.lite != null) conds.notLite = !s.lite;
    const lang = normLang(tour.lang) ?? normLang(langOverride) ?? normLang(G.JARVIS_I18N?.lang) ?? 'en';
    return { lang, platform: os, conds, keys: tour.keys ?? {}, state: s };
  }
  // A model to answer with: one signed in with models, or the one in use.
  const anyModel = (s) => !!(s?.providers?.some((p) => p.on && (p.models?.length ?? 1) > 0) || s?.model);
  const condOk = (c, conds) => (String(c).startsWith('!') ? !conds[String(c).slice(1)] : !!conds[c]);
  const whenOk = (when, conds) => (when ?? []).every((c) => condOk(c, conds));
  const platOk = (list, p) => !list?.length || !p || list.includes(p);
  // OpenBot bridge content: never without conds.bridge, whatever its own conditions say.
  const isBridge = (x) => (x.when ?? []).includes('bridge') || /^(bridge|openbot)/i.test(String(x.theme ?? ''));
  const shows = (x, ctx) => whenOk(x.when, ctx.conds) && platOk(x.platforms, ctx.platform) && (ctx.conds.bridge || !isBridge(x));
  const visibleSteps = (cat, ctx) => (cat?.steps ?? []).filter((s) => shows(s, ctx)).sort((a, b) => a.n - b.n);
  const visibleItems = (cat, ctx) => (cat?.items ?? []).filter((i) => shows(i, ctx));
  // Items new since the version of the tutorial they saw: the sidecar's list, else newer than seenRev, else this REV's own.
  function newIds(cat, tour = {}) {
    if (Array.isArray(tour.newItems)) return new Set(tour.newItems);
    const items = cat?.items ?? [];
    const seen = tour.seenRev ?? (typeof cat?.REV === 'number' ? cat.REV - 1 : null);
    return new Set(items.filter((i) => (seen == null ? i.rev === cat?.REV : i.rev > seen)).map((i) => i.id));
  }
  // The steps of one run: all that show, or only those with something new ('new').
  function runSteps(cat, ctx, mode = 'all') {
    const all = visibleSteps(cat, ctx);
    if (mode !== 'new') return all;
    const fresh = newIds(cat, ctx.state?.tour);
    return all.filter((s) => (s.items ?? []).some((id) => fresh.has(id)));
  }
  const counter = (run, n) => ({ x: run.findIndex((s) => s.n === n) + 1, y: run.length });
  // "Skip this part": the first step of the next part in the run, or null in the last part.
  function skipPartTarget(run, n) {
    const i = run.findIndex((s) => s.n === n);
    if (i < 0) return null;
    return run.slice(i + 1).find((s) => s.part !== run[i].part) ?? null;
  }
  // The window a step is shown in: its own, or for 'none' the one of the step before it (the panel at the start).
  function ownerOf(run, i) {
    for (let j = i; j >= 0; j--) if (run[j] && run[j].window && run[j].window !== 'none') return run[j].window;
    return 'panel';
  }
  const findStep = (run, ref) => run.find((s) => s.n === ref || s.id === ref) ?? null;

  // ---------------------------------------------------------------- the words of a step
  const KEY = /\{key:([\w-]+)\}/g;
  const missingKeys = (s, keys) => [...String(s).matchAll(KEY)].some((m) => !keys?.[m[1]]);
  const fillKeys = (s, keys, lang) => String(s ?? '').replace(KEY, (all, k) => keys?.[k] || t('keys', lang));
  // A text with its keys filled in; a key it can't fill reads ui.keys ("your keys") and the text ends with ui.noHotkeysKeys.
  function fillText(s, keys, lang) {
    const str = String(s ?? '');
    const out = fillKeys(str, keys, lang);
    return missingKeys(str, keys) ? `${out} ${t('noHotkeysKeys', lang)}` : out;
  }
  // The first variant that applies wins: noHotkeys (no global keys, or a key in the text isn't set), then live, then wake.
  function stepText(step, ctx) {
    const { lang, conds, keys } = ctx, v = step.variants ?? {};
    const has = (x) => pick(x, lang) !== '';
    const keysOn = conds.hotkeys ? keys : {};
    let text = conds.live && has(v.live) ? pick(v.live, lang) : conds.wake && has(v.wake) ? pick(v.wake, lang) : pick(step.text, lang);
    if ((!conds.hotkeys || missingKeys(text, keysOn)) && has(v.noHotkeys)) text = pick(v.noHotkeys, lang);
    return { title: fillKeys(pick(step.title, lang), keysOn, lang), text: fillText(text, keysOn, lang), say: step.say ? fillKeys(pick(step.say, lang), keysOn, lang) || null : null };
  }
  function itemText(item, ctx) {
    const { lang, conds, keys } = ctx, k = conds.hotkeys ? keys : {};
    return { title: fillKeys(pick(item.title, lang), k, lang), text: fillText(pick(item.text, lang), k, lang), where: pick(item.where, lang), say: item.say ? fillKeys(pick(item.say, lang), k, lang) || null : null };
  }
  const quoted = (s) => (/^["“'«]/.test(s) ? s : `“${s}”`);

  // ---------------------------------------------------------------- search
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  // Every word of the query in the title, the text or a synonym, in the current language; accents and case don't count.
  function search(items, q, lang, ctx = null) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return items;
    return items.filter((i) => {
      const x = ctx ? itemText(i, ctx) : { title: pick(i.title, lang), text: pick(i.text, lang) };
      const hay = norm([x.title, x.text, ...(i.synonyms?.[lang] ?? [])].join(' \u0001 '));
      return words.every((w) => hay.includes(w));
    });
  }
  // An item's feature switched off: its off.flag is off in the state (allowActions is state.actions).
  const FLAGS = { allowActions: (s) => s.actions, actions: (s) => s.actions, gameMode: (s) => s.gameMode, learnSkills: (s) => s.learnSkills, sound: (s) => s.sound };
  function isOff(item, ctx) {
    const f = item.off?.flag;
    if (!f) return false;
    const v = (FLAGS[f] ?? ((s) => s[f]))(ctx.state ?? {});
    return v === false || v === 0;
  }
  // Why Try it can't be used now, or null.
  function tryBlock(item, ctx) {
    const nav = G.navigator;
    if (nav && nav.onLine === false) return t('tryOffline', ctx.lang);
    if ((item.when ?? []).includes('claude') && !ctx.conds.claude) return t('tryNoClaude', ctx.lang);
    if (!ctx.conds.claude && !ctx.conds.model && !anyModel(ctx.state)) return t('tryNoModel', ctx.lang);
    return null;
  }

  // ---------------------------------------------------------------- the engine
  const HINT_REASONS = new Set(['skip', 'esc', 'x', 'later', 'notnow']);
  function create(opts = {}) {
    const win = opts.win === 'dashboard' ? 'dashboard' : 'panel';
    const send = (m) => { try { opts.send?.(m); } catch { /* the bridge is gone */ } };
    const D = opts.doc ?? G.document, V = opts.view ?? D?.defaultView ?? G;
    const handoff = opts.handoff ?? (() => send(win === 'panel' ? { type: 'dashboard', action: 'expand' } : { type: 'dashboard', action: 'collapse' }));
    const openCatalog = opts.openCatalog ?? (() => send({ type: 'tour', action: 'catalog' }));
    let st = null, seen = { active: false, step: null }, first = true;
    let open = false, away = false, cur = null, mode = 'all', dir = 1, pane = null, offerDone = null, hintShown = false, token = 0, lastFocus = null;
    let drawn = false; // a step was drawn in this window since the run started here or was taken up from the sidecar
    let quiet = 0;     // until when a mouse press is swallowed: the second one of a double click that handed the tour over
    let root = null, veil = null, dim = null, hole = null, card = null, hintBox = null, hintTimer = 0, cq = '';

    const getState = () => st ?? opts.state?.() ?? null;
    const ctx = () => ctxOf(getState(), opts.lang?.());
    const tour = () => getState()?.tour ?? {};
    const run = () => runSteps(CAT(), ctx(), mode);
    const T = (k, ...a) => t(k, ctx().lang, ...a);

    // Children without the empty ones: append and replaceChildren would write null as the text "null".
    const kids = (...a) => a.flat(Infinity).filter((c) => c != null && c !== false);
    // A small element builder (no innerHTML: every word is text).
    const h = (tag, props = {}, ...parts) => {
      const n = D.createElement(tag);
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
        else if (k === 'className' || k === 'textContent' || k === 'type' || k === 'disabled' || k === 'value' || k === 'id') n[k] = v;
        else n.setAttribute(k, v === true ? '' : String(v));
      }
      n.append(...kids(parts));
      return n;
    };
    const svg = (tag, props, ...parts) => {
      const n = D.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
      n.append(...parts);
      return n;
    };
    const button = (label, on, { kind = '', disabled = false, k, aria } = {}) => h('button', { type: 'button', className: `bt-btn${kind ? ` ${kind}` : ''}`, disabled, 'data-tour': k, 'aria-label': aria, textContent: label, on: { click: on } });

    function ensure() {
      if (root || !D?.body) return !!root;
      veil = h('div', { className: 'bt-veil' });
      dim = svg('svg', { class: 'bt-dim', 'aria-hidden': 'true' },
        svg('mask', { id: `bt-lit-${win}` }, svg('rect', { width: '100%', height: '100%', fill: '#fff' })),
        svg('rect', { width: '100%', height: '100%', mask: `url(#bt-lit-${win})` }));
      hole = h('div', { className: 'bt-hole', 'aria-hidden': 'true', on: { click: () => { const nx = pressNext(); if (nx) go(nx.n, { d: 1 }); } } });
      card = h('div', { className: 'bt-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `bt-title-${win}` });
      root = h('div', { className: `bt-root bt-${win}`, hidden: true }, veil, dim, hole, card);
      // A press on the dimmed window leaves the focus on the card's button, so Enter goes on working.
      root.addEventListener('mousedown', (e) => { if (!card.contains(e.target)) e.preventDefault(); });
      D.body.append(root);
      return true;
    }
    function showRoot() {
      if (!ensure()) return;
      if (root.hidden) lastFocus = D.activeElement;
      root.hidden = false;
    }
    function hideRoot() {
      if (!root) return;
      root.hidden = true; card.replaceChildren();
      if (lastFocus?.isConnected && typeof lastFocus.focus === 'function') { try { lastFocus.focus(); } catch { /* gone */ } }
      lastFocus = null;
    }
    const focusFirst = () => { const b = card?.querySelector('.bt-btn.primary') ?? card?.querySelector('button'); try { b?.focus(); } catch { /* not focusable */ } };

    // ---- the opening card: welcome or update, and the resume choice
    function offerCard(kind) {
      pane = kind === 'resume' ? 'resume' : 'offer';
      showRoot(); if (!root) return;
      const tr = tour(), c = ctx(), list = run();
      let text, buttons;
      if (kind === 'resume') {
        const rs = findStep(list, tr.resumeStep) ?? list.find((s) => s.n > tr.resumeStep);
        const { x, y } = counter(list, rs?.n);
        text = T('tourTitle');
        buttons = [button(T('resume', x, y), () => startAt(rs.n, 'all'), { kind: 'primary', k: 'resume' }),
          button(T('restart'), () => startAt(list[0]?.n ?? 1, 'all'), { k: 'restart' })];
      } else if (kind === 'update') {
        text = T('updated');
        buttons = [button(T('seeAll'), () => { offerDone = 'update'; begin('all'); }, { kind: 'primary', k: 'all' }),
          tr.newCount > 0 ? button(T('onlyNew'), () => { offerDone = 'update'; begin('new'); }, { k: 'new' }) : null,
          button(T('skip'), () => { offerDone = 'update'; close('skip'); }, { k: 'skip' }),
          button(T('later'), () => { offerDone = 'update'; close('later'); }, { k: 'later' })];
      } else {
        text = T('welcome');
        buttons = [button(T('start'), () => { offerDone = 'welcome'; begin('all'); }, { kind: 'primary', k: 'start' }),
          button(T('notNow'), () => { offerDone = 'welcome'; close('notnow'); }, { k: 'notnow' })];
      }
      card.className = 'bt-card bt-offer';
      card.setAttribute('lang', c.lang === 'pt' ? 'pt-BR' : 'en');
      card.replaceChildren(...kids(
        h('button', { type: 'button', className: 'bt-x', 'aria-label': T('closeTour'), 'data-tour': 'x', textContent: '×', on: { click: () => { if (kind !== 'resume') offerDone = tr.offer; close('x'); } } }),
        h('p', { className: 'bt-title', id: `bt-title-${win}`, textContent: text }),
        h('div', { className: 'bt-foot' }, buttons)));
      place(); focusFirst();
    }

    // ---- a step
    function stepCard(step) {
      const c = ctx(), list = run(), i = list.findIndex((s) => s.n === step.n), { x, y } = counter(list, step.n);
      const words = stepText(step, c);
      const items = (step.items ?? []).map((id) => (CAT()?.items ?? []).find((it) => it.id === id)).filter((it) => it && shows(it, c));
      const tryItem = items.find((it) => it.tryIt && !isOff(it, c));
      const why = tryItem ? tryBlock(tryItem, c) : null;
      const skipTo = skipPartTarget(list, step.n), last = i === list.length - 1;
      card.className = 'bt-card bt-step';
      card.setAttribute('lang', c.lang === 'pt' ? 'pt-BR' : 'en');
      card.replaceChildren(...kids(
        h('button', { type: 'button', className: 'bt-x', 'aria-label': T('closeTour'), 'data-tour': 'x', textContent: '×', on: { click: () => close('x') } }),
        h('p', { className: 'bt-count', textContent: T('stepOf', x, y) }),
        h('p', { className: 'bt-title', id: `bt-title-${win}`, textContent: words.title }),
        words.text ? h('p', { className: 'bt-text', textContent: words.text }) : null,
        words.say ? h('p', { className: 'bt-say', textContent: T('sayLabel', quoted(words.say)) }) : null,
        tryItem ? h('div', { className: 'bt-try' },
          button(T('tryIt'), () => send({ type: 'tour', action: 'try', item: tryItem.id }), { disabled: !!why, k: 'try' }),
          why ? h('p', { className: 'bt-why', textContent: why }) : null) : null,
        h('div', { className: 'bt-foot' },
          h('span', { className: 'bt-skips' },
            button(T('skipTour'), () => close('skip'), { kind: 'link', k: 'skip' }),
            skipTo ? button(T('skipPart'), () => go(skipTo.n, { d: 1 }), { kind: 'link', k: 'skippart' }) : null),
          h('span', { className: 'bt-moves' },
            i > 0 ? button(T('back'), () => go(list[i - 1].n, { d: -1 }), { k: 'back' }) : null,
            last ? (step.n === Math.max(...(CAT()?.steps ?? []).map((s) => s.n)) ? button(T('openCatalog'), () => { close('done'); openCatalog(); }, { k: 'catalog' }) : null) : null,
            button(last ? T('close') : T('next'), () => (last ? close('done') : go(list[i + 1].n, { d: 1 })), { kind: 'primary', k: 'next' })))));
    }

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    function findTarget(sel) {
      if (!sel || !D) return null;
      try {
        const n = D.querySelector(sel);
        if (!n) return null;
        const r = n.getBoundingClientRect?.();
        return r && (r.width > 0 || r.height > 0) ? n : null;
      } catch { return null; } // a selector the content got wrong
    }
    // ---- what a step lights
    // The page a step is about: its own, or the one its sidebar button opens. Neither: the page that's open stays.
    const pageOf = (step) => step.page ?? /^#nav-([\w-]+)$/.exec(step.target ?? '')?.[1] ?? null;
    // On the step whose lit place is the button that switches windows (Expand, Collapse), with the next step in the
    // other one: that step. A press on the lit button then does what Next does.
    const SWITCH = win === 'panel' ? '#head-expand' : '#collapse';
    function pressNext() {
      if (pane !== 'step') return null;
      const list = run(), i = list.findIndex((s) => s.n === cur), nx = list[i + 1];
      return i >= 0 && nx && list[i].target === SWITCH && ownerOf(list, i + 1) !== win ? nx : null;
    }
    // An option's whole row (its name, its description and its control) for the control a step points at, as the windows
    // build it (ROW); or, for a control with no row of its own, the block around it while it holds no other control: up
    // to its group, or up to the words that name or describe it. Never a page. Anything else is lit as it is.
    const ROW = '.setting, .list > li, .app-row, .ask-lock, .bridge-target, fieldset.keep, .field:not(.px)';
    const OPTION = 'select, input, textarea, [role="radiogroup"], [role="switch"]', PRESSABLE = 'button, a[href], select, input, textarea';
    const PAGE = '.pane, .body, .center, main, body';
    function rowOf(node) {
      const n = node.closest('[role="radiogroup"]') ?? node, tallest = (V.innerHeight || 600) * 0.6;
      const isRow = (a) => !a.matches(PAGE) && a.getBoundingClientRect().height <= tallest;
      const row = n.closest(ROW);
      if (row && isRow(row)) return [row];
      const words = ['aria-labelledby', 'aria-describedby'].flatMap((k) => (n.getAttribute(k) ?? '').split(/\s+/)).filter(Boolean).map((id) => D.getElementById(id)).filter((w) => w && !n.contains(w));
      const option = n.matches(OPTION);
      let out = n;
      if (option || words.length) {
        for (let a = n.parentElement; a && isRow(a) && ![...a.querySelectorAll(PRESSABLE)].some((x) => !n.contains(x)); a = a.parentElement) {
          if (option || words.some((w) => a.contains(w))) out = a;
          if (a.matches('.group, .reveal, section, fieldset') || (!option && out === a)) break;
        }
      }
      // Its name on a line above it, in a group of several (the panel's .sub).
      const name = out === n && option ? (n.closest('.px.field') ?? n).previousElementSibling : null;
      return name?.matches('.sub') ? [name, n.closest('.px.field') ?? n] : [out];
    }
    // Every place a step lights, its target's first: the target's row and those of `also` that are on screen.
    function litOf(step) {
      const out = [];
      for (const sel of step ? [step.target, ...(step.also ?? [])] : []) {
        const n = findTarget(sel), nodes = n && rowOf(n);
        if (nodes && !out.some((x) => x.nodes[0] === nodes[0])) out.push({ n, nodes });
      }
      return out;
    }
    // All of them into view, the target's last: if they don't fit together, it's the one that shows.
    function reveal(lit) {
      for (const n of lit.flatMap((x) => x.nodes).reverse()) { try { n.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* fine where it is */ } }
    }
    async function showStep(step) {
      const my = ++token;
      pane = 'step'; open = true; away = false;
      try {
        const page = pageOf(step);
        if (page) await opts.goPage?.(page);
        let target = null;
        if (step.target) {
          for (let k = 0; k < 12 && !target; k++) { target = findTarget(step.target); if (!target) await wait(k < 4 ? 16 : 50); if (my !== token) return; }
          if (!target) return skipMissing(step);
          reveal(litOf(step));
        }
        if (my !== token) return;
        showRoot(); if (!root) return;
        stepCard(step); drawn = true; place(); focusFirst();
      } catch { if (my === token) skipMissing(step); }
    }
    // A step whose place isn't on screen: on to the next one the way they were going; at the end, the tour is done.
    function skipMissing(step) {
      const list = run(), i = list.findIndex((s) => s.n === step.n), next = list[i + dir] ?? (dir < 0 ? list[i + 1] : null);
      if (!next || next.n === step.n) return close('done');
      go(next.n, { d: dir });
    }
    // To step n of the run (or the next one that shows): here, or handed to the other window.
    // follow: the sidecar said so (another window may already be showing it), so nothing is handed over.
    function go(n, { report = true, d = 1, follow = false } = {}) {
      const list = run();
      let i = list.findIndex((s) => s.n === n);
      if (i < 0) i = d < 0 ? list.findLastIndex((s) => s.n < n) : list.findIndex((s) => s.n > n);
      if (i < 0) return close('done');
      const step = list[i];
      cur = step.n; dir = d; open = true;
      if (report) send({ type: 'tour', action: 'step', step: step.n });
      if (ownerOf(list, i) !== win) {
        token++; away = true; pane = null; hideRoot();
        if (!follow) { quiet = Date.now() + 700; handoff(step); }
        return;
      }
      showStep(step);
    }

    function startAt(n = 1, m = 'all') {
      mode = m === 'new' ? 'new' : 'all';
      let list = run();
      // Nothing new shows here (the sidecar's list and this content disagree): the whole tour instead, never a run that
      // ends before it starts and counts as seen.
      if (!list.length && mode === 'new') { mode = 'all'; list = run(); n = list[0]?.n ?? n; }
      const step = findStep(list, n) ?? list.find((s) => s.n > n) ?? list[0];
      // No steps at all (no content): the page of everything, with nothing started or closed.
      if (!step) { drop(); openCatalog(); return; }
      drawn = false;
      send({ type: 'tour', action: 'start', mode, step: step.n });
      go(step.n, { report: false, d: 1 });
    }
    function begin(m = 'all') {
      if (m === 'new') return startAt(1, 'new');
      mode = 'all';
      const list = run(), rs = tour().resumeStep;
      const back = rs != null ? findStep(list, rs) ?? list.find((s) => s.n > rs) : null;
      if (back && back.n !== list[0]?.n) return offerCard('resume');
      startAt(list[0]?.n ?? 1, 'all');
    }
    function close(reason = 'x') {
      token++; open = false; away = false; pane = null; cur = null;
      hideRoot();
      send({ type: 'tour', action: 'close', reason, ...(reason === 'done' && !drawn ? { blank: true } : {}) });
      drawn = false;
      if (HINT_REASONS.has(reason)) showHint();
    }
    // Closed from the other side (the sidecar, or the big window collapsed): nothing to send back.
    function drop() { token++; open = false; away = false; pane = null; cur = null; drawn = false; hideRoot(); }

    function showHint() {
      hintShown = true;
      if (!D?.body) return;
      if (!hintBox) {
        hintBox = h('div', { className: 'bt-hint', role: 'status', hidden: true });
        D.body.append(hintBox);
      }
      hintBox.replaceChildren(h('span', { textContent: T('hint') }), h('button', { type: 'button', className: 'bt-x', 'aria-label': T('close'), textContent: '×', on: { click: () => { hintBox.hidden = true; } } }));
      hintBox.hidden = false;
      clearTimeout(hintTimer); hintTimer = setTimeout(() => { if (hintBox) hintBox.hidden = true; }, 12000);
    }

    // ---- where the card goes: next to the lit places, never over one, whole inside the window
    // The card is always drawn at its full height (no scrolling inside it): it moves, or grows wider to be shorter,
    // instead. In order: beside the lit places (below, above, right, left); for a big lit area (a whole page) with no
    // room around it, inside it, in a corner clear of its first part (what the step talks about first); else any spot
    // of the window clear of them all, or, with no such spot, clear of the step's own target and over as little of the
    // others as can be. Only a window too small for the card at all can make it overlap the target or scroll.
    const edges = (q) => ({ ...q, width: Math.max(0, q.right - q.left), height: Math.max(0, q.bottom - q.top) });
    const box = (n) => { const q = n?.getBoundingClientRect?.(); return q && edges({ left: q.left, top: q.top, right: q.right, bottom: q.bottom }); };
    const grow = (q, p) => edges({ left: q.left - p, top: q.top - p, right: q.right + p, bottom: q.bottom + p });
    const around = (qs) => edges({ left: Math.min(...qs.map((q) => q.left)), top: Math.min(...qs.map((q) => q.top)), right: Math.max(...qs.map((q) => q.right)), bottom: Math.max(...qs.map((q) => q.bottom)) });
    const both = (a, b) => edges({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
    const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    // The part of a place that shows: what the scrolling boxes around it leave of it.
    function shown(n) {
      let q = box(n);
      for (let a = n.parentElement; a && a !== D.body; a = a.parentElement) {
        const o = V.getComputedStyle?.(a);
        if (o && /auto|scroll|hidden|clip/.test(`${o.overflowX} ${o.overflowY}`)) q = both(q, box(a));
      }
      return q;
    }
    // A small control's line (a switch and its words): its ancestors while they stay one line high and not the whole window.
    function lineOf(target, vw) {
      const t = box(target); let out = t;
      if (!t || t.height > 60) return t;
      for (let a = target.parentElement; a && a !== D.body; a = a.parentElement) {
        const q = box(a);
        if (!q || q.height > Math.max(t.height * 2, t.height + 24) || q.width > vw - 16) break;
        out = around([out, q]);
      }
      return out;
    }
    // The first part of a big lit area with a size of its own (a page's first group).
    function firstPart(target) {
      const t = box(target);
      for (const c of target.children ?? []) { const q = box(c); if (q && q.width > 0 && q.height > 0 && q.height < t.height - 8) return q; }
      return null;
    }
    // The dark layer with a clear place for each of these boxes, and a ring around each (none: all dark).
    function light(rects) {
      veil.classList.toggle('dim', !rects.length);
      dim.toggleAttribute('hidden', !rects.length);
      const cuts = dim.firstElementChild, rings = () => [...root.querySelectorAll('.bt-hole')];
      while (cuts.children.length < rects.length + 1) cuts.append(svg('rect', { rx: 4, fill: '#000' }));
      while (cuts.children.length > rects.length + 1) cuts.lastElementChild.remove();
      while (rings().length < rects.length) card.before(h('div', { className: 'bt-hole', 'aria-hidden': 'true' }));
      rings().slice(Math.max(1, rects.length)).forEach((x) => x.remove());
      rects.forEach((q, i) => {
        const at = { x: q.left, y: q.top, width: q.width, height: q.height };
        for (const [k, v] of Object.entries(at)) cuts.children[i + 1].setAttribute(k, v);
        Object.assign(rings()[i].style, { left: `${q.left}px`, top: `${q.top}px`, width: `${q.width}px`, height: `${q.height}px` });
      });
      hole.hidden = !rects.length;
      hole.classList.toggle('press', !!pressNext());
    }
    let resized = false;
    function place() {
      if (!root || root.hidden || !card) return;
      const vw = V.innerWidth || 400, vh = V.innerHeight || 600, m = 8, gap = 10;
      const lit = litOf(pane === 'step' ? findStep(run(), cur) : null), target = lit[0]?.n ?? null;
      const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
      // The card's whole height at a width (measured with nothing capping it).
      const full = Math.max(160, vw - m * 2), heights = new Map();
      const tall = (w) => {
        if (!heights.has(w)) { card.style.width = `${w}px`; card.style.maxHeight = 'none'; heights.set(w, card.offsetHeight || 180); }
        return heights.get(w);
      };
      const widths = [...new Set([320, 400, 480].map((x) => Math.min(x, full)))], slim = [280, 240].filter((w) => w < widths[0]);
      const put = (x, y, w) => {
        card.style.width = `${w}px`; card.style.maxHeight = `${vh - m * 2}px`;
        card.style.left = `${Math.round(clamp(x, m, vw - w - m))}px`; card.style.top = `${Math.round(clamp(y, m, vh - tall(w) - m))}px`;
      };
      const center = () => { const w = widths.find((x) => tall(x) <= vh - m * 2) ?? widths.at(-1); put((vw - w) / 2, (vh - tall(w)) / 2, w); };
      if (!target) { light([]); return center(); }
      const win0 = { left: 0, top: 0, right: vw, bottom: vh };
      const see = () => lit.map((x) => { const q = both(around(x.nodes.map(shown)), win0); return q.width > 0 && q.height > 0 ? q : null; });
      // The window changed size, or the page scrolled it out of sight: back into view before the card is placed.
      const r0 = around(lit[0].nodes.map(box));
      let seen0 = see();
      if (resized || !seen0[0] || r0.top < 0 || r0.left < 0 || r0.bottom > vh || r0.right > vw) { resized = false; reveal(lit); seen0 = see(); }
      const raw = [seen0[0] ?? both(box(target), win0), ...seen0.slice(1).filter(Boolean)];
      // A little air around each, less between neighbours: their rings meet instead of crossing.
      let p = 4;
      raw.forEach((a, i) => raw.slice(i + 1).forEach((b) => {
        const dx = Math.max(a.left, b.left) - Math.min(a.right, b.right), dy = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom);
        if (Math.max(dx, dy) >= 0) p = Math.min(p, Math.max(0, (Math.max(dx, dy) - 2) / 2));
      }));
      const rects = raw.map((q) => both(grow(q, p), win0)), r = rects[0];
      light(rects);
      // What the card keeps clear of: the lit places and, for a small control, the rest of its line.
      const main = around([r, grow(lineOf(target, vw) ?? r, 4)]), keep = [main, ...rects.slice(1)];
      const at = (x, y, w) => ({ left: x, top: y, right: x + w, bottom: y + tall(w) });
      // A spot that holds the whole card inside the window, clear of the lit places.
      const fits = (x, y, w) => x >= m && y >= m && x + w <= vw - m + 0.5 && y + tall(w) <= vh - m + 0.5;
      const clear = (list) => list.find(([x, y, w]) => fits(x, y, w) && !keep.some((q) => meets(at(x, y, w), q)));
      const sides = (w, c) => {
        const h0 = tall(w), x0 = clamp(c.left, m, vw - w - m), y0 = clamp(c.top, m, vh - h0 - m);
        return [[x0, c.bottom + gap, w], [x0, c.top - gap - h0, w], [c.right + gap, y0, w], [c.left - gap - w, y0, w]];
      };
      // Beside them all together, else beside the target: the usual width first, then wider (so shorter) above or below,
      // then narrower to the right or left.
      const beside = (c) => clear(sides(widths[0], c)) ?? clear(widths.slice(1).flatMap((w) => sides(w, c).slice(0, 2))) ?? clear(slim.flatMap((w) => sides(w, c).slice(2)));
      let spot = beside(around(keep)) ?? (keep.length > 1 ? beside(main) : null);
      // A big lit area: inside it, at its bottom (or top) corner, clear of its first part.
      const part = spot ? null : firstPart(target);
      if (!spot && part) {
        const out = [grow(part, 4), ...keep.slice(1)];
        spot = widths.flatMap((w) => {
          const x0 = clamp(r.right - w - m, m, vw - w - m);
          return [[x0, r.bottom - m - tall(w), w], [x0, r.top + m, w]];
        }).find((s) => fits(...s) && !out.some((q) => meets(at(...s), q)));
      }
      // Anywhere in the window clear of the target, over the least of the others (none, if there's such a spot), the
      // nearest to the target.
      if (!spot) {
        const cx = (main.left + main.right) / 2, cy = (main.top + main.bottom) / 2;
        let best = Infinity;
        for (const w of [...widths, ...slim]) {
          for (let y = m; y + tall(w) <= vh - m; y += 8) for (let x = m; x + w <= vw - m; x += 8) {
            const c = at(x, y, w);
            if (meets(c, main)) continue;
            const over = keep.slice(1).reduce((sum, q) => { const o = both(c, q); return sum + o.width * o.height; }, 0);
            const d = over * 1e4 + Math.hypot(x + w / 2 - cx, y + tall(w) / 2 - cy);
            if (d < best) { best = d; spot = [x, y, w]; }
          }
          if (best < 1e4) break;
        }
      }
      // A window too small for the card beside anything: below or above the lit place, whichever is roomier.
      if (!spot) { const w = widths.at(-1); spot = [r.left, vh - r.bottom >= r.top ? r.bottom + gap : r.top - gap - tall(w), w]; }
      put(...spot);
    }
    let placeQueued = false;
    const queuePlace = () => {
      if (placeQueued) return; placeQueued = true;
      (V.requestAnimationFrame ?? ((f) => setTimeout(f, 16)))(() => { placeQueued = false; place(); });
    };

    // ---- keys: Esc closes the tour only (never the window, never "stop everything"); Tab stays in the card
    function onKey(e) {
      const up = root && !root.hidden && (pane === 'step' || pane === 'offer' || pane === 'resume');
      if (!up) return;
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.();
        if (pane === 'offer') offerDone = tour().offer ?? offerDone;
        close('esc');
      } else if (e.key === 'Tab' && card) {
        const all = [...card.querySelectorAll('button:not([disabled])')];
        if (!all.length) return;
        const at = all.indexOf(D.activeElement);
        if (at < 0 || (e.shiftKey && at === 0) || (!e.shiftKey && at === all.length - 1)) {
          e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus();
        }
      }
    }
    // The second press of a double click on Next or on the lit Expand lands on what was under the card: not a press on it.
    const onClick = (e) => { if (Date.now() < quiet && e.detail > 0) { e.preventDefault(); e.stopPropagation(); } };
    const onResize = () => { resized = true; queuePlace(); };
    V.addEventListener?.('keydown', onKey, true);
    V.addEventListener?.('click', onClick, true);
    V.addEventListener?.('resize', onResize);
    V.addEventListener?.('scroll', queuePlace, true);

    // ---- the sidecar's state
    function update(state) {
      st = state ?? st;
      const tr = st?.tour ?? {};
      const wasFirst = first; first = false;
      if (tr.mode === 'new' || tr.mode === 'all') mode = tr.mode;
      // Opened or moved on from elsewhere (the other window, a restart, a language change): follow it.
      if (tr.active && tr.step != null && (wasFirst || !seen.active || tr.step !== seen.step) && tr.step !== cur) {
        offerDone = tr.offer ?? offerDone;
        go(tr.step, { report: false, d: tr.step >= (cur ?? 0) ? 1 : -1, follow: true });
      } else if (!tr.active && seen.active && (open || away)) drop();
      seen = { active: !!tr.active, step: tr.step ?? null };
      if (!tr.offer) offerDone = null;
      if (tr.offer && !tr.active && !open && pane !== 'resume' && offerDone !== tr.offer && win === 'panel') offerCard(tr.offer === 'update' ? 'update' : 'welcome');
      if (tr.hint && !hintShown) showHint();
      // Same step: drawn again in the current language and with the current keys, the focus on the same button.
      if (pane === 'step' && open && !away && cur != null && root && !root.hidden) { const s = findStep(run(), cur); if (s) {
        const had = card.contains(D.activeElement) ? D.activeElement.dataset?.tour : null;
        stepCard(s); queuePlace();
        if (had) { const b = card.querySelector(`[data-tour="${had}"]:not([disabled])`); if (b) b.focus(); else focusFirst(); }
      } }
      else if ((pane === 'offer' || pane === 'resume') && root && !root.hidden) queuePlace();
    }

    // ---- "What Balu does"
    function catalog() {
      const c = ctx(), cat = CAT();
      const wrap = h('div', { className: 'bt-cat', lang: c.lang === 'pt' ? 'pt-BR' : 'en' });
      if (!cat) return wrap;
      const list = h('div', { className: 'bt-cat-list' });
      const input = h('input', { type: 'search', className: 'bt-find', value: cq, placeholder: T('searchPlaceholder'), 'aria-label': T('searchLabel'), autocomplete: 'off', spellcheck: 'false',
        on: { input: (e) => { cq = e.target.value; fillList(); },
          keydown: (e) => { if (e.key === 'Escape' && cq) { e.preventDefault(); e.stopPropagation(); e.target.value = cq = ''; fillList(); } } } });
      function fillList() {
        const cc = ctx(), steps = visibleSteps(cat, cc), items = search(visibleItems(cat, cc), cq, cc.lang, cc);
        const groups = [];
        const themes = [...(cat.themes ?? []), { id: null, title: '' }];
        for (const th of themes) {
          const mine = items.filter((it) => (th.id == null ? !(cat.themes ?? []).some((x) => x.id === it.theme) : it.theme === th.id));
          if (!mine.length) continue;
          groups.push(h('section', { className: 'bt-theme' },
            pick(th.title, cc.lang) ? h('h3', { textContent: pick(th.title, cc.lang) }) : null,
            h('ul', { className: 'bt-items' }, mine.map((it) => itemRow(it, cc, steps)))));
        }
        list.replaceChildren(...(groups.length ? groups : [h('p', { className: 'bt-empty', textContent: T('noResults') })]));
      }
      fillList();
      wrap.append(...kids(
        h('h2', { className: 'bt-cat-title', textContent: T('catalogTitle') }),
        c.conds.notLite ? null : h('p', { className: 'bt-lite', textContent: T('lite') }),
        h('div', { className: 'bt-find-row' }, input),
        list));
      return wrap;
    }
    function itemRow(it, c, steps) {
      const x = itemText(it, c), off = isOff(it, c), step = it.step != null ? findStep(steps, it.step) : null;
      const why = it.tryIt && !off ? tryBlock(it, c) : null;
      return h('li', { className: 'bt-item', 'data-item': it.id },
        h('p', { className: 'bt-item-title', textContent: x.title }),
        x.text ? h('p', { className: 'bt-item-text', textContent: x.text }) : null,
        x.where ? h('p', { className: 'bt-item-where', textContent: `${T('whereLabel')}: ${x.where}` }) : null,
        x.say ? h('p', { className: 'bt-say', textContent: T('sayLabel', quoted(x.say)) }) : null,
        off ? h('p', { className: 'bt-off', textContent: T('off', pick(it.off.where, c.lang)) }) : null,
        step || (it.tryIt && !off) ? h('div', { className: 'bt-item-btns' },
          step ? button(T('seeInTour'), () => startAt(step.n, 'all'), { k: `see:${it.id}` }) : null,
          it.tryIt && !off ? button(T('tryIt'), () => send({ type: 'tour', action: 'try', item: it.id }), { disabled: !!why, k: `try:${it.id}` }) : null) : null,
        why ? h('p', { className: 'bt-why', textContent: why }) : null);
    }
    // "New in the tutorial: N items", with "Only what's new": while there's something new and no opening card is up.
    function banner() {
      const tr = tour();
      if (!(tr.newCount > 0) || tr.offer || tr.active || open || !CAT()) return null;
      return h('div', { className: 'bt-banner', role: 'status' },
        h('span', { textContent: T('newItems', tr.newCount) }),
        button(T('onlyNew'), () => begin('new'), { kind: 'primary', k: 'banner-new' }));
    }

    return {
      update, begin, startAt, close, catalog, banner, place,
      next() { const list = run(), i = list.findIndex((s) => s.n === cur); if (i >= 0 && list[i + 1]) go(list[i + 1].n, { d: 1 }); else if (i >= 0) close('done'); },
      back() { const list = run(), i = list.findIndex((s) => s.n === cur); if (i > 0) go(list[i - 1].n, { d: -1 }); },
      skipPart() { const s = skipPartTarget(run(), cur); if (s) go(s.n, { d: 1 }); },
      t: T,
      get open() { return open && !away; },
      get step() { return cur; },
      get pane() { return pane; },
      destroy() { V.removeEventListener?.('keydown', onKey, true); V.removeEventListener?.('click', onClick, true); V.removeEventListener?.('resize', onResize); V.removeEventListener?.('scroll', queuePlace, true); root?.remove(); hintBox?.remove(); },
    };
  }

  G.BaluTour = {
    create, t, pick, normLang, ctxOf, visibleSteps, visibleItems, runSteps, newIds, counter, skipPartTarget, ownerOf, stepText, itemText, fillKeys, fillText, norm, search, isOff, tryBlock,
    UI_KEYS,
  };
})();
