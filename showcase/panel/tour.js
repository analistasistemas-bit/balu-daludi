// The guided tour and the "What Balu does" catalog, shared by the panel and the big window (dashboard). A classic
// script: it sets globalThis.BaluTour. The words come from i18n/tutorial.js (globalThis.BALU_TUTORIAL); this file
// only picks which steps and items show on this computer, fills in the person's keys and draws them.
//
//   const tour = BaluTour.create({ win: 'panel', send, goPage, state: () => state })
//   tour.update(state)        every state from the sidecar (state.tour: see below); redraws in the current language
//   tour.begin('all'|'new')   from a link or button: offers "Continue at General, 5 of 14" when there's a step to go back to
//   tour.startAt(id, mode)    straight to a step (the catalog's "See in tutorial")
//   tour.close(reason)        'done' | 'skip' | 'esc' | 'x' | 'later' | 'notnow'
//   tour.catalog()            the "What Balu does" page, as an element
//   tour.banner()             "New in the tutorial: N items" with "Only what's new", or null
//
// A step is known by its fixed name (its id in the content), never by a number; the counter runs within its menu.
// state.tour (from the sidecar): { active, stepId, resumeStep (a step's name), seen: [names of the menus gone through],
// offer: null|'welcome'|'update', newCount, lang: 'en'|'pt', conds: { every name in the content's `conditions` },
// keys: {talk: 'Control + Option', …}, platform: 'mac'|'windows'|'linux', hint }. Optional: mode ('all'|'new'), newItems (item ids), seenRev.
// Everything goes back as send({ type: 'tour', action, … }): start {mode, stepId}, step {stepId}, seen {menu},
// close {reason, blank?}, try {item}, catalog. Never a field called `from`: main.rs puts the sending window's kind there
// over anything of ours. blank: a run that ended before any step was drawn (the sidecar then doesn't count it as seen).
// The tour never clicks, approves, switches anything on or runs an action: Try it only sends 'try'. And nothing on the page
// can be changed while a step is up: a press on what is lit only shows ui.litPress in the card (the first card says so too).
(() => {
  'use strict';
  const G = globalThis;
  const CAT = () => G.BALU_TUTORIAL ?? null;

  // ---------------------------------------------------------------- words
  // Every word of the tour's chrome comes from BALU_TUTORIAL.ui (ui[key] = {en, pt}); there is no second copy here. A key
  // missing there shows its English, or the key's own name, so a gap is plain to see. UI_KEYS lists every key this file
  // and the panel ask for (test/tutorial-panel.test.mjs checks each one exists with en and pt).
  const UI_KEYS = ['start', 'notNow', 'skipPart', 'next', 'nextMenu', 'back', 'finish', 'close', 'closeTour', 'stepOf', 'resume', 'restart',
    'menus', 'menuSteps', 'menuOneStep', 'seen', 'seeAll', 'onlyNew', 'skip', 'later', 'hint', 'welcome', 'updated', 'onlyShowing', 'litPress', 'searchPlaceholder', 'searchLabel', 'noResults', 'seeInTour',
    'openCatalog', 'tryIt', 'tryNoModel', 'tryNoClaude', 'tryOffline', 'off', 'offPlain', 'lite', 'noHotkeysKeys', 'keys', 'whereLabel', 'sayLabel',
    'catalogTitle', 'tourTitle', 'newItems', 'newOneItem'];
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
      notLite: true, bridge: false, updater: !!s.update?.on, live: false,
      claude: !!s.providers?.some((p) => p.on && p.id === 'anthropic') || /claude|anthropic/i.test(`${s.model?.provider ?? ''} ${s.model?.id ?? ''}`), model,
    };
    // Options that come and go in the panel: its own state wins, since the page is drawn from it.
    const drawn = {
      notLite: ['lite', (v) => !v], gameMode: ['gameMode', (v) => v != null], notch: ['notch', (v) => v != null], notchReal: ['notchReal', (v) => !!v],
      actions: ['actions', (v) => !!v], problem: ['problem', (v) => !!v], login: ['login', (v) => v != null], learnSkills: ['learnSkills', (v) => v != null],
      sync: ['sync', (v) => !!v], syncOn: ['sync', (v) => !!v?.dir], syncPaused: ['sync', (v) => !!v?.paused], updateIdle: ['update', (v) => !!v?.on && !v.available], facts: ['facts', (v) => !!v?.length],
      // The Speaking page: the voice provider, and its key or its app.
      live: ['voiceMode', (v) => v === 'live'], geminiKey: ['geminiKey', (v) => !!v], speaks: ['replies', (v) => v === 'voice'],
      fish: ['tts', (v) => v !== 'gemini' && v !== 'elevenlabs' && v !== 'voicestudio'], gemini: ['tts', (v) => v === 'gemini'], eleven: ['tts', (v) => v === 'elevenlabs'], studio: ['tts', (v) => v === 'voicestudio'],
      voiceKey: ['tts', (v) => v === 'voicestudio' || !!s[v === 'gemini' ? 'geminiKey' : v === 'elevenlabs' ? 'elevenlabsKey' : 'fishKey']], voiceShared: ['tts', (v) => v === 'gemini' && !!(s.geminiKey && s.geminiShared)],
      fishFree: ['fishFree', (v) => !!v], studioOk: ['studio', (v) => !!v?.ok && !v.checking], studioBusy: ['tts', (v) => v === 'voicestudio' && (!s.studio || !!s.studio.checking)], studioVoices: ['studio', (v) => !!v?.voices?.length], elevenVoices: ['eleven', (v) => !!v?.voices?.length],
      // The Listening page: voice control, what it needs downloaded, and the switches that change the others.
      wake: ['voice', (v) => !!v?.wake], wakeOn: ['voice', (v) => !!v?.wakeWord], voiceOn: ['voice', (v) => !!v?.on], paused: ['voice', (v) => !!v?.paused],
      voiceLoading: ['voice', (v) => v?.download?.status === 'downloading'], voiceError: ['voice', (v) => v?.download?.status === 'error'],
      voiceWait: ['voice', (v) => !!v?.on && !!v.download], snoozeOn: ['voice', (v) => !!v?.snoozeListen],
      speechOnline: ['voice', (v) => v?.langOnline === true || (v?.langOnline == null && ['ar-SA', 'he-IL'].includes(v?.lang))], // as speakPicker in panel.js
      voiceDownload: ['voice', (v) => !!v?.download && v.download.status !== 'downloading'],
      pauseKey: ['voice', (v) => !!v?.pauseKeys], mics: ['voice', (v) => !!v?.mics?.length], listenOn: ['voice', (v) => !!v?.autoListen],
      // The Shortcuts page: the keys that work from anywhere, or the commands to bind (Linux Wayland).
      hotkeys: ['bind', (v) => !v], highlightOn: ['shortcuts', (v) => !!v?.highlight?.value], writeOn: ['writeKeys', (v) => !!v && v.value !== 'off'],
      // Home and the rest of the lists: what I'm doing, and what each holds.
      busy: ['busy', (v) => !!v], canNew: ['canNew', (v) => !!v], usage: ['usage', (v) => !!v], teachPerm: ['teachNeeds', (v) => !!v],
      statusWorking: ['status', (v) => v?.state === 'controlling'], statusTeaching: ['status', (v) => !!v?.teaching && v.state !== 'controlling'],
      statusPaused: ['status', (v) => v?.state === 'paused'], statusOff: ['status', (v) => v?.state === 'off'],
      commits: ['commitments', (v) => !!v?.length], connections: ['connections', (v) => !!v?.length], connError: ['connections', (v) => !!v?.some((x) => x.state === 'error')],
      briefOn: ['brief', (v) => !!v?.on], briefTodo: ['brief', (v) => !!v?.on && !!v.canTodoist], hands: ['focus', (v) => v != null], focusOn: ['focus', (v) => !!v?.until],
      cursorSize: ['sizes', (v) => !!v?.some(([id]) => id === 'cursor')],
      brainOn: ['secondBrain', (v) => !!v?.using?.root], brainSaved: ['secondBrain', (v) => !!v?.saved],
      brainAuto: ['secondBrain', (v) => Object.entries(v?.saved ?? {}).some(([k, at]) => k !== 'root' && !!at)],
    };
    // The top of Home and the lists, and Model: an account, what's on, and whether its rows are there.
    const on = (p) => !!p?.on, account = !!s.providers?.some(on), helper = (id) => !!(s.subagents?.crew?.some((x) => x.id === id));
    const out = !!s.model && !!s.providers && !s.providers.some((p) => p.id === s.model.provider && p.on), limit = account && !out && !!s.atLimit && !s.fallbacks?.on;
    Object.assign(drawn, {
      account: ['providers', () => account], signedOut: ['model', () => out], limit: ['atLimit', () => limit],
      strip: ['providers', () => !account || out || limit || !!s.permsMissing?.length],
      recent: ['recent', (v) => !!v?.length], skills: ['skills', (v) => !!v?.length], jobs: ['jobs', (v) => !!v?.length],
      effort: ['model', (v) => (s.providers?.find((p) => p.id === v?.provider && p.on)?.models?.find((m) => m.id === v.id)?.levels?.length ?? 0) > 0],
      hybridOn: ['hybrid', (v) => account && on(v)], helpersOn: ['subagents', (v) => (account || !!v?.codex?.ok) && on(v)], backupsOn: ['fallbacks', (v) => account && on(v)],
      reviewer: ['subagents', () => helper('reviewer')], tidier: ['subagents', () => helper('tidier')],
    });
    const conds = { ...guess, mac: os === 'mac', ...c };
    for (const [name, [key, is]] of Object.entries(drawn)) if (key in s) conds[name] = is(s[key]);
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
  const visibleSteps = (cat, ctx) => (cat?.steps ?? []).filter((s) => shows(s, ctx));
  const visibleItems = (cat, ctx) => (cat?.items ?? []).filter((i) => shows(i, ctx));
  // New since the version of the tutorial they saw: newer than seenRev, else this REV's own.
  const isNew = (x, cat, tour) => {
    const seen = tour?.seenRev ?? (typeof cat?.REV === 'number' ? cat.REV - 1 : null);
    return seen == null ? x.rev === cat?.REV : x.rev > seen;
  };
  // The new items: the sidecar's list when it sends one.
  const newIds = (cat, tour = {}) => new Set(Array.isArray(tour.newItems) ? tour.newItems : (cat?.items ?? []).filter((i) => isNew(i, cat, tour)).map((i) => i.id));
  // The steps of one run: all that show, or only those that are new or have something new ('new').
  function runSteps(cat, ctx, mode = 'all') {
    const all = visibleSteps(cat, ctx);
    if (mode !== 'new') return all;
    const tour = ctx.state?.tour, fresh = newIds(cat, tour);
    return all.filter((s) => isNew(s, cat, tour) || (s.items ?? []).some((id) => fresh.has(id)));
  }
  const findStep = (run, id) => run.find((s) => s.id === id) ?? null;
  // Where a step is in its menu: x of y.
  function counter(run, id) {
    const mine = run.filter((s) => s.menu === findStep(run, id)?.menu);
    return { x: mine.findIndex((s) => s.id === id) + 1, y: mine.length };
  }
  // "Skip this menu": the first step of the next menu in the run, or null in the last one.
  function nextMenu(run, id) {
    const i = run.findIndex((s) => s.id === id);
    return i < 0 ? null : run.slice(i + 1).find((s) => s.menu !== run[i].menu) ?? null;
  }
  // The step to show for a name: itself, else (its option isn't on this screen now) the nearest one that shows, looking
  // first the way they were going. Null for a name the content doesn't have.
  function nearest(cat, run, id, d = 1) {
    const at = (x) => cat.steps.findIndex((s) => s.id === x), i = at(id);
    if (i < 0) return null;
    const after = run.find((s) => at(s.id) >= i), before = run.findLast((s) => at(s.id) <= i);
    return (d < 0 ? before ?? after : after ?? before) ?? null;
  }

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
  // The line that opens a menu, written on its first step: it goes on the first one that shows, whichever that is.
  const menuOpen = (cat, step, { lang, conds, keys }) => fillKeys(pick(cat.steps.find((s) => s.menu === step.menu && s.open)?.open, lang), conds.hotkeys ? keys : {}, lang);
  // {name} is mine, {wake} the name you call me by and {size} what the voice model takes to download, each as the page writes it.
  const ownWords = ({ lang, state }) => {
    const mine = { name: state?.name || 'Balu', wake: state?.voice?.wakeName || 'Balu', size: state?.voice?.download?.size || '' };
    return (v) => pick(v, lang)?.replace(/\{(name|wake|size)\}/g, (all, k) => mine[k]);
  };
  // The step's words, or those of its first variant whose conditions hold.
  function stepText(step, ctx) {
    const { lang, conds } = ctx, keys = conds.hotkeys ? ctx.keys : {}, own = ownWords(ctx), say = (v) => fillKeys(own(v), keys, lang);
    const v = (step.variants ?? []).find((x) => whenOk(x.when, conds)), text = v?.text ?? step.text;
    return { title: say(v?.title ?? step.title), text: fillText(own(text), keys, lang), example: say(v?.example ?? step.example), ...(v?.noTry ? { noTry: true } : {}) };
  }
  function itemText(item, ctx) {
    const { lang, conds, keys } = ctx, k = conds.hotkeys ? keys : {}, own = ownWords(ctx), v = (item.variants ?? []).find((x) => whenOk(x.when, conds)); // its text on this computer, as a step's
    return { title: fillKeys(own(item.title), k, lang), text: fillText(own(v?.text ?? item.text), k, lang), where: pick(item.where, lang), say: item.say ? fillKeys(own(item.say), k, lang) || null : null };
  }
  const quoted = (s) => (/^["“'«]/.test(s) ? s : `“${s}”`);

  // ---------------------------------------------------------------- search
  const HYPHEN = /[-\u2010\u2011]/g;
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(HYPHEN, '').toLowerCase();
  // Every word of the query in the title, the text or a synonym, in the current language; accents, case and hyphens don't
  // count ("email" finds "e-mail", "passo-a-passo" finds "passo a passo").
  function search(items, q, lang, ctx = null) {
    const words = String(q ?? '').split(/\s+/).filter((w) => norm(w));
    if (!words.length) return items;
    return items.filter((i) => {
      const x = ctx ? itemText(i, ctx) : { title: pick(i.title, lang), text: pick(i.text, lang) };
      const hay = norm([x.title, x.text, ...(i.synonyms?.[lang] ?? [])].join(' \u0001 '));
      return words.every((w) => hay.includes(norm(w)) || w.split(HYPHEN).every((part) => hay.includes(norm(part))));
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
    // Its account signed out leaves the AI chosen, and nothing answers: the same as none.
    const { claude, model, account, signedOut } = ctx.conds;
    if (account === false || signedOut || (!claude && !model && !anyModel(ctx.state))) return t('tryNoModel', ctx.lang);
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
    let st = null, seen = { active: false, stepId: null }, first = true;
    let open = false, away = false, cur = null, mode = 'all', dir = 1, pane = null, offerDone = null, hintShown = false, token = 0, lastFocus = null;
    let drawn = false; // a step was drawn in this window since the run started here or was taken up from the sidecar
    let intro = null;  // the step whose card says that nothing changes here: the first one shown in this run
    let noted = false; // the lit place was pressed on this step: its card says so in its .bt-line
    let closing = 0;   // closed here: until when a state that still says the tour is open is an old one (see update)
    let quiet = 0;     // until when a mouse press is swallowed: the second one of a double click that handed the tour over
    const through = new Set(); // menus gone through here, before the sidecar says so
    let room = null;   // the scrolling box with room made at its end for the lit place to rise over the card
    let root = null, veil = null, dim = null, hole = null, card = null, live = null, liveTimer = 0, hintBox = null, hintTimer = 0, cq = '';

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
        else if (k === 'style') Object.assign(n.style, v);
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
      hole = h('div', { className: 'bt-hole', 'aria-hidden': 'true', on: { click: () => { const nx = pressNext(); if (nx) go(nx.id); } } });
      // What a screen reader is told: always in the card, never drawn again with it, so it is there before its words.
      live = h('div', { className: 'bt-live', role: 'status', 'aria-live': 'polite' });
      card = h('div', { className: 'bt-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `bt-title-${win}` }, live);
      root = h('div', { className: `bt-root bt-${win}`, hidden: true }, veil, dim, hole, card);
      // A press on the dimmed window leaves the focus on the card's button, so Enter goes on working.
      root.addEventListener('mousedown', (e) => { if (!card.contains(e.target)) e.preventDefault(); });
      // By the press's own way, not by where its button is now: a press on Next or on a menu's name draws the card again first.
      root.addEventListener('click', (e) => { if (!e.composedPath().includes(card) && onLit(e)) note(); });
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
      root.hidden = true; fillCard(); clearRoom();
      if (lastFocus?.isConnected && typeof lastFocus.focus === 'function') { try { lastFocus.focus(); } catch { /* gone */ } }
      lastFocus = null;
    }
    const focusFirst = () => { const b = card?.querySelector('.bt-btn.primary') ?? card?.querySelector('button'); try { b?.focus(); } catch { /* not focusable */ } };

    // ---- the card: its words, drawn again in place whenever the state changes
    function fillCard(...parts) { for (const n of [...card.childNodes]) if (n !== live) n.remove(); card.append(...kids(parts)); }
    // Said again when it is the same words: the region is emptied first.
    function tell(text) { clearTimeout(liveTimer); if (live) live.textContent = ''; if (text) liveTimer = setTimeout(() => { live.textContent = text; }, 80); }
    function draw(kind, name, ...parts) {
      pane = kind; hideHint();
      showRoot(); if (!root) return;
      const { lang } = ctx();
      card.className = `bt-card bt-${name}`;
      card.setAttribute('lang', lang === 'pt' ? 'pt-BR' : 'en');
      fillCard(parts);
    }
    const closeX = (on) => h('button', { type: 'button', className: 'bt-x', 'aria-label': T('closeTour'), 'data-tour': 'x', textContent: '×', on: { click: on } });
    const title = (text) => h('p', { className: 'bt-title', id: `bt-title-${win}`, textContent: text });
    const menuOf = (id) => (CAT()?.menus ?? []).find((m) => m.id === id);
    const menuName = (id) => pick(menuOf(id)?.title, ctx().lang);
    const resumeAt = (list, id) => { const { x, y } = counter(list, id); return T('resume', x, y, menuName(findStep(list, id).menu)); };

    // ---- the opening card: welcome or update, and the resume choice
    function offerCard(kind) {
      const tr = tour(), list = run();
      let text, buttons;
      if (kind === 'resume') {
        const back = nearest(CAT(), list, tr.resumeStep);
        text = T('tourTitle');
        buttons = [button(resumeAt(list, back.id), () => startAt(back.id), { kind: 'primary', k: 'resume' }),
          button(T('restart'), () => startAt(), { k: 'restart' })];
      } else if (kind === 'update') {
        // Only what's new, unless there's nothing new or that would be the whole tour.
        const some = runSteps(CAT(), ctx(), 'new').length;
        text = T('updated');
        buttons = [button(T('seeAll'), () => { offerDone = 'update'; begin('all'); }, { kind: 'primary', k: 'all' }),
          some > 0 && some < runSteps(CAT(), ctx()).length ? button(T('onlyNew'), () => { offerDone = 'update'; begin('new'); }, { k: 'new' }) : null,
          button(T('skip'), () => { offerDone = 'update'; close('skip'); }, { k: 'skip' }),
          button(T('later'), () => { offerDone = 'update'; close('later'); }, { k: 'later' })];
      } else {
        text = T('welcome');
        buttons = [button(T('start'), () => { offerDone = 'welcome'; begin('all'); }, { kind: 'primary', k: 'start' }),
          button(T('notNow'), () => { offerDone = 'welcome'; close('notnow'); }, { k: 'notnow' })];
      }
      draw(kind === 'resume' ? 'resume' : 'offer', 'offer',
        closeX(() => { if (kind !== 'resume') offerDone = tr.offer; close('x'); }), title(text), h('div', { className: 'bt-foot' }, buttons));
      place(); focusFirst();
    }

    // ---- the index: every menu with steps on this computer, how many, and those already seen
    function menusCard() {
      const list = run(), done = new Set([...(tour().seen ?? []), ...through]);
      draw('menus', 'menus',
        closeX(() => close('x')), title(T('menus')),
        h('ul', { className: 'bt-index' }, (CAT()?.menus ?? []).map((m) => {
          const mine = list.filter((s) => s.menu === m.id);
          return mine.length ? h('li', {}, h('button', { type: 'button', className: 'bt-menu', 'data-tour': `menu:${m.id}`, on: { click: () => go(mine[0].id) } },
            h('b', { textContent: pick(m.title, ctx().lang) }), done.has(m.id) ? h('span', { className: 'bt-seen', textContent: T('seen') }) : null,
            h('span', { textContent: mine.length === 1 ? T('menuOneStep') : T('menuSteps', mine.length) }))) : null;
        })),
        h('div', { className: 'bt-foot' }, button(resumeAt(list, cur), () => go(cur), { kind: 'primary', k: 'resume' })));
    }
    function openMenus() { token++; clearRoom(); menusCard(); place(); focusFirst(); }

    // ---- a step
    function stepCard(step) {
      const c = ctx(), list = run(), i = list.findIndex((s) => s.id === step.id), { x, y } = counter(list, step.id);
      const words = stepText(step, c), opening = x === 1 ? menuOpen(CAT(), step, c) : '';
      const items = (step.items ?? []).map((id) => (CAT()?.items ?? []).find((it) => it.id === id)).filter((it) => it && shows(it, c));
      const tryItem = words.noTry ? null : items.find((it) => it.tryIt && !isOff(it, c));
      const why = tryItem ? tryBlock(tryItem, c) : null;
      const skipTo = nextMenu(list, step.id), last = i === list.length - 1;
      const say = words.example ? h('p', { className: 'bt-say', textContent: words.example }) : null;
      draw('step', 'step',
        h('div', { className: 'bt-count' },
          h('b', { textContent: [menuName(step.menu), tabOf(step)?.textContent].filter(Boolean).join(' › ') }), h('span', { textContent: T('stepOf', x, y) }),
          button(T('menus'), openMenus, { kind: 'link bt-to-menus', k: 'menus' }), closeX(() => close('x'))),
        h('div', { className: 'bt-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${(x / y) * 100}%` } })),
        title(words.title),
        opening ? h('p', { className: 'bt-open', textContent: opening }) : null,
        words.text ? h('p', { className: 'bt-text', textContent: words.text }) : null,
        say && intro === step.id ? say : null,
        // The example (on the first card, that nothing changes here) and, in the same place, what a press on the lit option
        // says: the taller of the two makes the room, so nothing moves. The live region reads it out.
        h('div', { className: `bt-line${noted ? ' noted' : ''}` },
          intro === step.id ? h('p', { className: 'bt-intro', textContent: T('onlyShowing') }) : say,
          pressNext() ? null : h('p', { className: 'bt-note', 'aria-hidden': 'true', textContent: T('litPress') })),
        tryItem ? h('div', { className: 'bt-try' },
          button(T('tryIt'), () => send({ type: 'tour', action: 'try', item: tryItem.id }), { disabled: !!why, k: 'try' }),
          why ? h('p', { className: 'bt-why', textContent: why }) : null) : null,
        // At the very end, over the buttons: Back and Finish stay where Back and Next were, and Skip's place is empty.
        last ? h('div', { className: 'bt-try' }, button(T('openCatalog'), () => { close('done'); openCatalog(); }, { k: 'catalog' })) : null,
        h('div', { className: 'bt-foot' },
          last ? null : button(T('skipPart'), skipMenu, { kind: 'link', k: 'skippart' }),
          h('span', { className: 'bt-moves' },
            button(T('back'), back, { disabled: i === 0, k: 'back' }),
            button(last ? T('finish') : skipTo && x === y ? T('nextMenu', menuName(skipTo.menu)) : T('next'), next, { kind: 'primary', k: 'next' }))));
    }
    const at = () => { const list = run(); return { list, i: list.findIndex((s) => s.id === cur) }; };
    function next() { const { list, i } = at(); if (i >= 0) { if (list[i + 1]) go(list[i + 1].id); else close('done'); } }
    function back() { const { list, i } = at(); if (i > 0) go(list[i - 1].id, { d: -1 }); }
    // To the next menu; from the last one, to the index, at the same step still and with nothing marked as seen.
    function skipMenu() { const to = nextMenu(run(), cur); if (to) go(to.id); else if (cur) openMenus(); }
    // A menu is seen once its last step is on screen.
    function markSeen(step) {
      if (visibleSteps(CAT(), ctx()).findLast((s) => s.menu === step.menu)?.id !== step.id) return;
      if (through.has(step.menu) || tour().seen?.includes(step.menu)) return;
      through.add(step.menu);
      send({ type: 'tour', action: 'seen', menu: step.menu });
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
    // The open tab, on a page that has them (page 'listening:handsfree'): its name is on the card and a thin ring is around it.
    const tabOf = (step) => { const id = String(step.page).split(':')[1]; return id ? findTarget(`#tab-${id}[aria-selected="true"]`) : null; };
    // ---- what a step lights
    // On the step whose lit place is the button that switches windows (Expand, Collapse), with the next step in the
    // other one: that step. A press on the lit button then does what Next does.
    const SWITCH = win === 'panel' ? '#head-expand' : '#collapse';
    function pressNext() {
      if (pane !== 'step') return null;
      const { list, i } = at(), nx = list[i + 1];
      return i >= 0 && nx && list[i].target === SWITCH && nx.window !== win ? nx : null;
    }
    // An option's whole row (its name, its description and its control) for the control a step points at, as the windows
    // build it (ROW); or, for a control with no row of its own, the block around it while it holds no other control and no
    // other option's row: up to its group, or up to the words that name or describe it. Never a page. Anything else is lit as it is.
    const ROW = '.setting, .list > li, .app-row, .ask-lock, .bridge-target, fieldset.keep, .field:not(.px)';
    const OPTION = 'select, input, textarea, [role="radiogroup"], [role="switch"]', PRESSABLE = 'button, a[href], select, input, textarea';
    const PAGE = '.pane, .body, .center, main, body';
    function rowOf(node) {
      const n = node.closest('[role="radiogroup"]') ?? node, tallest = (V.innerHeight || 600) * 0.6;
      const isRow = (a) => !a.matches(PAGE) && a.getBoundingClientRect().height <= tallest;
      const row = n.closest(ROW);
      // With how to do it, when that is right under the row (ElevenLabs's key).
      const how = row?.nextElementSibling;
      if (row && isRow(row)) return how?.matches('[data-anim="eleven-steps"]') ? [row, how] : [row];
      const words = ['aria-labelledby', 'aria-describedby'].flatMap((k) => (n.getAttribute(k) ?? '').split(/\s+/)).filter(Boolean).map((id) => D.getElementById(id)).filter((w) => w && !n.contains(w));
      const option = n.matches(OPTION);
      let out = n;
      if (option || words.length) {
        for (let a = n.parentElement; a && isRow(a) && ![...a.querySelectorAll(`${PRESSABLE}, .setting`)].some((x) => !n.contains(x) && !x.contains(n)); a = a.parentElement) {
          if (option || words.some((w) => a.contains(w))) out = a;
          if (a.matches('.group, .reveal, section, fieldset') || (!option && out === a)) break;
        }
      }
      // Its name above it, in a group of several (the panel's .sub, or the group's own heading for its first option).
      const field = n.closest('.px.field') ?? n, name = (out === n || out === field) && option ? field.previousElementSibling : null;
      return name?.matches('.sub, .ghead') ? [name, field] : [out];
    }
    // Every place a step lights, its target's first: the target's row and those of `also` that are on screen (each: just them).
    function litOf(step) {
      const out = [];
      for (const sel of step ? [step.target, ...(step.also ?? [])] : []) {
        const n = findTarget(sel), nodes = n && (step.each ? [n] : rowOf(n));
        if (nodes && !out.some((x) => x.nodes[0] === nodes[0])) out.push({ n, nodes });
      }
      return out;
    }
    // ---- a press on what is lit, by any way: the option never gets it, and the card says why
    const inLit = (n) => pane === 'step' && litOf(findStep(run(), cur)).some((x) => x.nodes.some((y) => y.contains(n)));
    const onLit = (e) => pane === 'step' && !pressNext() && [...root.querySelectorAll('.bt-hole:not(.thin):not([hidden])')].map(box)
      .some((q) => e.clientX >= q.left && e.clientX <= q.right && e.clientY >= q.top && e.clientY <= q.bottom);
    function note() {
      const line = card.querySelector('.bt-line'), old = line?.querySelector('.bt-note');
      if (!old) return;
      noted = true; line.classList.add('noted');
      const again = old.cloneNode(true); // a new one, so a press again fades it in again
      again.classList.add('now'); old.replaceWith(again);
      tell(T('litPress'));
    }
    async function showStep(step) {
      const my = ++token;
      pane = 'step'; open = true; away = false;
      clearRoom();
      try {
        if (step.page) await opts.goPage?.(step.page);
        let target = null;
        for (let k = 0; k < 12 && !target; k++) { target = findTarget(step.target); if (!target) await wait(k < 4 ? 16 : 50); if (my !== token) return; }
        if (!target) return skipMissing(step);
        intro ??= step.id;
        stepCard(step); if (!root) return;
        drawn = true; place(); focusFirst(); markSeen(step);
      } catch { if (my === token) skipMissing(step); }
    }
    // A step whose place isn't on screen: on to the next one the way they were going; at the end, the tour is done.
    function skipMissing(step) {
      const { list, i } = at(), turn = dir < 0 && i === 0, next = list[turn ? 1 : i + dir];
      if (!next || i < 0) return close('done');
      go(next.id, { d: turn ? 1 : dir });
    }
    // To a step of the run (or the nearest one that shows): here, or handed to the other window.
    // follow: the sidecar said so (another window may already be showing it), so nothing is handed over.
    function go(id, { report = true, d = 1, follow = false } = {}) {
      const list = run(), step = nearest(CAT(), list, id, d) ?? list[0];
      if (!step) return close('done');
      cur = step.id; dir = d; open = true; noted = false; tell(''); hideHint();
      if (report) send({ type: 'tour', action: 'step', stepId: step.id });
      if (step.window !== win) {
        token++; away = true; pane = null; intro ??= ''; hideRoot();
        if (!follow) { quiet = Date.now() + 700; handoff(step); }
        return;
      }
      showStep(step);
    }

    function startAt(id = null, m = 'all') {
      mode = m === 'new' ? 'new' : 'all';
      let list = run();
      // Nothing new shows here (the sidecar's list and this content disagree): the whole tour instead, never a run that
      // ends before it starts and counts as seen.
      if (!list.length && mode === 'new') { mode = 'all'; list = run(); }
      // No steps at all (no content): the page of everything, with nothing started or closed.
      if (!list.length) { drop(); openCatalog(); return; }
      const step = nearest(CAT(), list, id) ?? list[0];
      drawn = false; intro = null; closing = 0;
      send({ type: 'tour', action: 'start', mode, stepId: step.id });
      go(step.id, { report: false });
    }
    function begin(m = 'all') {
      if (m === 'new') return startAt(null, 'new');
      mode = 'all';
      const list = run(), to = list.length ? nearest(CAT(), list, tour().resumeStep) : null;
      if (to && to !== list[0]) return offerCard('resume');
      startAt();
    }
    function close(reason = 'x') {
      token++; open = false; away = false; pane = null; cur = null;
      closing = Date.now() + 5000; seen = { active: false, stepId: null };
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
      hintBox.replaceChildren(h('span', { textContent: T('hint') }), h('button', { type: 'button', className: 'bt-x', 'aria-label': T('close'), textContent: '×', on: { click: hideHint } }));
      hintBox.hidden = false;
      clearTimeout(hintTimer); hintTimer = setTimeout(hideHint, 12000);
    }
    // It sits where the card's buttons go: gone as soon as the tour goes on, here or in the other window, or draws any card.
    function hideHint() { clearTimeout(hintTimer); if (hintBox) hintBox.hidden = true; }

    // ---- where the card goes: at the bottom of the page's column, whole, never over the sidebar or the top (at its top for
    // what never scrolls and is always at its bottom: the big window's message field and its buttons). The
    // page scrolls the lit place up over it, with room made at its end (tour.css) so the last option can rise too.
    const COLUMN = win === 'panel' ? { sel: '.body', side: 8, most: Infinity } : { sel: '.center', side: 36, most: 588 };
    const EDGE = 8, AIR = 5, CLOSE = 1; // CLOSE: over and under a lone button or link, which has its own room; lines of links are near. An app's whole row (.acct) has its room inside: none
    const edges = (q) => ({ ...q, width: Math.max(0, q.right - q.left), height: Math.max(0, q.bottom - q.top) });
    const box = (n) => { const q = n?.getBoundingClientRect?.(); return q && edges({ left: q.left, top: q.top, right: q.right, bottom: q.bottom }); };
    const grow = (q, p, v = p) => edges({ left: q.left - p, top: q.top - v, right: q.right + p, bottom: q.bottom + v });
    const around = (qs) => edges({ left: Math.min(...qs.map((q) => q.left)), top: Math.min(...qs.map((q) => q.top)), right: Math.max(...qs.map((q) => q.right)), bottom: Math.max(...qs.map((q) => q.bottom)) });
    const both = (a, b) => edges({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
    const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
    // What a lit place draws: its box, and a button of its own drawn wider than it (Check for updates, under the version).
    const drawnBox = (nodes) => around(nodes.flatMap((n) => [n, ...n.querySelectorAll(':scope > button:not([hidden])')]).map(box).filter((q, i) => !i || q.width));
    // The box of the page that scrolls a place, if one does (one drawn a page at a time, as Memory, does while it's lit).
    function scrollerOf(n) {
      for (let a = n.parentElement; a && a !== D.body; a = a.parentElement) {
        if (a.matches('.pagebox')) continue; // the list's own box: its page scrolls instead, over the card
        if (/auto|scroll/.test(V.getComputedStyle?.(a)?.overflowY ?? '') || a.matches('.pane.paged')) return a.closest(COLUMN.sel) ? a : null;
      }
      return null;
    }
    function clearRoom() {
      if (!room) return;
      room.classList.remove('bt-room'); room.style.removeProperty('--bt-room'); room.style.removeProperty('--bt-list'); room.scrollTop = 0;
      room = null;
    }
    // The lit places (the first is the target's) up to a calm spot between the top of the page and the card.
    function raise(lit, floor) {
      const s = scrollerOf(lit[0].n);
      if (s !== room) clearRoom();
      if (!s) return;
      room = s;
      const list = s.matches('.pane.paged') && !s.classList.contains('bt-room') ? s.querySelector('.group.paged') : null;
      const rows = list?.querySelector('.pagebox');
      if (list) s.style.setProperty('--bt-list', `${list.offsetHeight + (rows ? rows.scrollHeight - rows.clientHeight : 0)}px`); // its own height, so it keeps the rows it has, with all of them in it
      s.classList.add('bt-room'); s.style.setProperty('--bt-room', `${s.clientHeight}px`);
      const top = Math.max(0, box(s).top), q = around(lit[0].nodes.map(box));
      const move = q.top - top - clamp((floor - top - q.height) / 2, EDGE, 60);
      if (Math.abs(move) >= 1) s.scrollTop += move;
    }
    // The dark layer with a clear place for each of these boxes, and a ring around each (none: all dark). The last rings are
    // thin ones: around the open page's name in the sidebar and around its open tab, when they are there.
    function light(lit, names = []) {
      const rects = [...lit, ...names];
      veil.classList.toggle('dim', !rects.length);
      dim.toggleAttribute('hidden', !rects.length);
      const cuts = dim.firstElementChild, rings = () => [...root.querySelectorAll('.bt-hole')];
      while (cuts.children.length < rects.length + 1) cuts.append(svg('rect', { rx: 6, fill: '#000' }));
      while (cuts.children.length > rects.length + 1) cuts.lastElementChild.remove();
      while (rings().length < rects.length) card.before(h('div', { className: 'bt-hole', 'aria-hidden': 'true' }));
      rings().slice(Math.max(1, rects.length)).forEach((x) => x.remove());
      rects.forEach((q, i) => {
        const spot = { x: q.left, y: q.top, width: q.width, height: q.height };
        for (const [k, v] of Object.entries(spot)) cuts.children[i + 1].setAttribute(k, v);
        Object.assign(rings()[i].style, { left: `${q.left}px`, top: `${q.top}px`, width: `${q.width}px`, height: `${q.height}px` });
        rings()[i].classList.toggle('thin', names.includes(q));
      });
      hole.hidden = !rects.length;
      hole.classList.toggle('press', !!pressNext());
    }
    function place() {
      if (!root || root.hidden) return;
      const vw = V.innerWidth || 400, vh = V.innerHeight || 600, whole = { left: 0, top: 0, right: vw, bottom: vh };
      const col = box(D.querySelector(COLUMN.sel)) ?? edges(whole), width = Math.min(col.width - COLUMN.side * 2, COLUMN.most);
      Object.assign(card.style, { left: `${col.left + COLUMN.side}px`, width: `${width}px`, maxHeight: `${vh - Math.max(0, col.top) - EDGE * 2}px`, top: '', bottom: '' });
      card.classList.remove('tight', 'up');
      const step = pane === 'step' ? findStep(run(), cur) : null, lit = litOf(step), above = () => vh - EDGE - (card.offsetHeight || 180);
      if (!lit.length) return light([]);
      // No room for the whole lit place over the card (a low screen, a tall option): the card gives up what isn't needed.
      const s = scrollerOf(lit[0].n);
      if (s && around(lit[0].nodes.map(box)).height + AIR + EDGE + 10 > above() - Math.max(0, box(s).top)) card.classList.add('tight');
      const foot = !s && lit[0].n.closest(COLUMN.sel) ? around(lit[0].nodes.map(box)) : null, high = Math.max(0, col.top) + EDGE;
      card.classList.toggle('up', !!foot); // one height for all the steps like this (tour.css), so its buttons stay put there too
      const up = !!foot && foot.bottom > above() && foot.top >= high + card.offsetHeight + EDGE + AIR; // it fits whole under the card at the top
      card.classList.toggle('up', up);
      if (up) Object.assign(card.style, { top: `${high}px`, bottom: 'auto' });
      const top = above();
      raise(lit, top - 10);
      const nav = findTarget(`#nav-${String(step.page).split(':')[0]}`), named = nav && !lit.some((x) => x.n === nav);
      for (const n of [named ? nav : null, room ? null : lit[0].n]) { try { n?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* fine where it is */ } }
      // A lit place taller than the room over the card is lit down to it, never under it.
      const over = (n) => (!up && (room || n.closest(COLUMN.sel)) ? { ...whole, bottom: top - AIR } : whole);
      const sub = tabOf(step), at = sub && box(sub), tab = at && at.top >= col.top && at.bottom <= over(sub).bottom ? sub : null; // not when it's scrolled away
      light(lit.map((x) => both(grow(drawnBox(x.nodes), AIR, x.nodes[0].matches('.acct') ? 0 : x.nodes[0].matches(PRESSABLE) ? CLOSE : AIR), over(x.n))), [named ? both(grow(box(nav), 2), whole) : null, tab && grow(box(tab), 2)].filter(Boolean));
    }
    let placeQueued = false;
    const queuePlace = () => {
      if (placeQueued) return; placeQueued = true;
      (V.requestAnimationFrame ?? ((f) => setTimeout(f, 16)))(() => { placeQueued = false; place(); });
    };

    // ---- keys: Esc closes the tour only (never the window, never "stop everything"); Tab stays in the card; the rest work
    // only there
    function onKey(e) {
      const up = root && !root.hidden && pane;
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
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        // The focus got out of the card, onto the page (a screen reader can take it there): no key works anything there.
        const on = D.activeElement;
        if (!on || on === D.body || root.contains(on) || hintBox?.contains(on)) return;
        e.preventDefault(); e.stopPropagation();
        if (/^(Enter| |Arrow\w+)$/.test(e.key) && inLit(on)) { const nx = pressNext(); if (nx) go(nx.id); else note(); }
      }
    }
    // The second press of a double click on Next or on the lit Expand lands on what was under the card: not a press on it.
    // And a press that reaches the lit option without the mouse (a screen reader's) is one on the lit place too.
    const onClick = (e) => {
      const lit = root && !root.hidden && !root.contains(e.target) && !pressNext() && inLit(e.target);
      if (!lit && !(Date.now() < quiet && e.detail > 0)) return;
      e.preventDefault(); e.stopPropagation();
      if (lit) note();
    };
    V.addEventListener?.('keydown', onKey, true);
    V.addEventListener?.('click', onClick, true);
    V.addEventListener?.('resize', queuePlace);
    V.addEventListener?.('scroll', queuePlace, true);
    D?.fonts?.addEventListener?.('loadingdone', queuePlace); // the first card may be placed before its letters are here

    // ---- the sidecar's state
    function update(state) {
      st = state ?? st;
      const tr = st?.tour ?? {};
      const wasFirst = first; first = false;
      if (tr.mode === 'new' || tr.mode === 'all') mode = tr.mode;
      // Closed here, and the answer to the step before may still be on its way: not followed, or the card would come back and
      // take the hint with it. Until the sidecar says it is closed; never for long, as its states are joined and that one may not come.
      if (!tr.active) closing = 0;
      const late = Date.now() < closing;
      // Opened or moved on from elsewhere (the other window, a restart, a language change): follow it.
      if (!late && tr.active && tr.stepId != null && (wasFirst || !seen.active || tr.stepId !== seen.stepId) && tr.stepId !== cur) {
        offerDone = tr.offer ?? offerDone;
        if (wasFirst || !seen.active) intro = null;
        go(tr.stepId, { report: false, follow: true });
      } else if (!tr.active && seen.active && (open || away)) drop();
      if (!late) seen = { active: !!tr.active, stepId: tr.stepId ?? null };
      if (!tr.offer) offerDone = null;
      if (tr.offer && !tr.active && !open && pane !== 'resume' && offerDone !== tr.offer && win === 'panel') offerCard(tr.offer === 'update' ? 'update' : 'welcome');
      if (tr.hint && !hintShown && !tr.active && (!root || root.hidden)) showHint();
      if (!root || root.hidden) return;
      // Its option left the page (an error cleared, a switch turned off): on to the nearest step that shows.
      const s = cur != null && open && !away ? findStep(run(), cur) : null;
      if ((pane === 'step' || pane === 'menus') && !s) return go(cur);
      // Same card: drawn again in the current language, with the current keys and count, the focus on the same button.
      if (s) {
        const had = card.contains(D.activeElement) ? D.activeElement.dataset?.tour : null;
        if (pane === 'menus') menusCard(); else { stepCard(s); markSeen(s); }
        if (had) { const b = card.querySelector(`[data-tour="${had}"]:not([disabled])`); if (b) b.focus(); else focusFirst(); }
      }
      queuePlace();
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
      const x = itemText(it, c), off = isOff(it, c), step = it.step != null ? findStep(steps, it.step) ?? steps.find((s) => s.items?.includes(it.id)) : null; // its own step, else (not on this computer) the first one about it
      const why = it.tryIt && !off ? tryBlock(it, c) : null;
      return h('li', { className: 'bt-item', 'data-item': it.id },
        h('p', { className: 'bt-item-title', textContent: x.title }),
        x.text ? h('p', { className: 'bt-item-text', textContent: x.text }) : null,
        x.where ? h('p', { className: 'bt-item-where', textContent: `${T('whereLabel')}: ${x.where}` }) : null,
        x.say ? h('p', { className: 'bt-say', textContent: T('sayLabel', quoted(x.say)) }) : null,
        off ? h('p', { className: 'bt-off', textContent: it.off.where ? T('off', pick(it.off.where, c.lang)) : T('offPlain') }) : null,
        step || (it.tryIt && !off) ? h('div', { className: 'bt-item-btns' },
          step ? button(T('seeInTour'), () => startAt(step.id), { k: `see:${it.id}` }) : null,
          it.tryIt && !off ? button(T('tryIt'), () => send({ type: 'tour', action: 'try', item: it.id }), { disabled: !!why, k: `try:${it.id}` }) : null) : null,
        why ? h('p', { className: 'bt-why', textContent: why }) : null);
    }
    // "New in the tutorial: N items", with "Only what's new": while there's something new and no opening card is up.
    function banner() {
      const tr = tour();
      if (!(tr.newCount > 0) || tr.offer || tr.active || open || !CAT()) return null;
      return h('div', { className: 'bt-banner', role: 'status' },
        h('span', { textContent: tr.newCount === 1 ? T('newOneItem') : T('newItems', tr.newCount) }),
        button(T('onlyNew'), () => begin('new'), { kind: 'primary', k: 'banner-new' }));
    }

    return {
      update, begin, startAt, close, catalog, banner, place,
      next, back, skipPart: skipMenu,
      t: T,
      get open() { return open && !away; },
      get step() { return cur; },
      get pane() { return pane; },
      destroy() { V.removeEventListener?.('keydown', onKey, true); V.removeEventListener?.('click', onClick, true); V.removeEventListener?.('resize', queuePlace); V.removeEventListener?.('scroll', queuePlace, true); D?.fonts?.removeEventListener?.('loadingdone', queuePlace); root?.remove(); hideHint(); hintBox?.remove(); },
    };
  }

  G.BaluTour = {
    create, t, pick, normLang, ctxOf, visibleSteps, visibleItems, runSteps, newIds, counter, nextMenu, nearest, menuOpen, stepText, itemText, fillKeys, fillText, norm, search, isOff, tryBlock,
    UI_KEYS,
  };
})();
