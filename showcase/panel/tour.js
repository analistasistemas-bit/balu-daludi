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
// Everything goes back as send({ type: 'tour', action, … }): start {mode, from}, step {step}, close {reason}, try {item},
// catalog. The tour never clicks, approves, switches anything on or runs an action: Try it only sends 'try'.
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
    let root = null, veil = null, hole = null, card = null, hintBox = null, hintTimer = 0, cq = '';

    const getState = () => st ?? opts.state?.() ?? null;
    const ctx = () => ctxOf(getState(), opts.lang?.());
    const tour = () => getState()?.tour ?? {};
    const run = () => runSteps(CAT(), ctx(), mode);
    const T = (k, ...a) => t(k, ctx().lang, ...a);

    // A small element builder (no innerHTML: every word is text).
    const h = (tag, props = {}, ...kids) => {
      const n = D.createElement(tag);
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
        else if (k === 'className' || k === 'textContent' || k === 'type' || k === 'disabled' || k === 'value' || k === 'id') n[k] = v;
        else n.setAttribute(k, v === true ? '' : String(v));
      }
      n.append(...kids.flat().filter((c) => c != null && c !== false));
      return n;
    };
    const button = (label, on, { kind = '', disabled = false, k, aria } = {}) => h('button', { type: 'button', className: `bt-btn${kind ? ` ${kind}` : ''}`, disabled, 'data-tour': k, 'aria-label': aria, textContent: label, on: { click: on } });

    function ensure() {
      if (root || !D?.body) return !!root;
      veil = h('div', { className: 'bt-veil' });
      hole = h('div', { className: 'bt-hole', 'aria-hidden': 'true' });
      card = h('div', { className: 'bt-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `bt-title-${win}` });
      root = h('div', { className: `bt-root bt-${win}`, hidden: true }, veil, hole, card);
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
      hole.hidden = true; veil.classList.add('dim');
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
      card.replaceChildren(
        h('button', { type: 'button', className: 'bt-x', 'aria-label': T('closeTour'), 'data-tour': 'x', textContent: '×', on: { click: () => { if (kind !== 'resume') offerDone = tr.offer; close('x'); } } }),
        h('p', { className: 'bt-title', id: `bt-title-${win}`, textContent: text }),
        h('div', { className: 'bt-foot' }, buttons));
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
      card.replaceChildren(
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
            button(last ? T('close') : T('next'), () => (last ? close('done') : go(list[i + 1].n, { d: 1 })), { kind: 'primary', k: 'next' }))));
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
    async function showStep(step) {
      const my = ++token;
      pane = 'step'; open = true; away = false;
      try {
        if (step.page) await opts.goPage?.(step.page);
        let target = null;
        if (step.target) {
          for (let k = 0; k < 12 && !target; k++) { target = findTarget(step.target); if (!target) await wait(k < 4 ? 16 : 50); if (my !== token) return; }
          if (!target) return skipMissing(step);
          try { target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* fine where it is */ }
        }
        if (my !== token) return;
        showRoot(); if (!root) return;
        stepCard(step); place(); focusFirst();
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
        if (!follow) handoff(step);
        return;
      }
      showStep(step);
    }

    function startAt(n = 1, m = 'all') {
      mode = m === 'new' ? 'new' : 'all';
      const list = run();
      const step = findStep(list, n) ?? list.find((s) => s.n > n) ?? list[0];
      if (!step) { send({ type: 'tour', action: 'start', mode, from: n }); close('done'); if (mode === 'new') openCatalog(); return; }
      send({ type: 'tour', action: 'start', mode, from: step.n });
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
      send({ type: 'tour', action: 'close', reason });
      if (HINT_REASONS.has(reason)) showHint();
    }
    // Closed from the other side (the sidecar, or the big window collapsed): nothing to send back.
    function drop() { token++; open = false; away = false; pane = null; cur = null; hideRoot(); }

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

    // ---- where the card goes: next to the lit place, never over it, inside the window
    function place() {
      if (!root || root.hidden || !card) return;
      const vw = V.innerWidth || 400, vh = V.innerHeight || 600, m = 8, gap = 10;
      const w = Math.min(320, vw - m * 2);
      card.style.width = `${w}px`; card.style.maxHeight = `${vh - m * 2}px`;
      const step = pane === 'step' ? findStep(run(), cur) : null;
      const target = step?.target ? findTarget(step.target) : null;
      const center = () => { card.style.left = `${Math.round((vw - w) / 2)}px`; card.style.top = `${Math.round(Math.max(m, (vh - (card.offsetHeight || 160)) / 2))}px`; };
      if (!target) { hole.hidden = true; veil.classList.add('dim'); return center(); }
      veil.classList.remove('dim');
      const r0 = target.getBoundingClientRect(), p = 4;
      const r = { left: Math.max(0, r0.left - p), top: Math.max(0, r0.top - p), right: Math.min(vw, r0.right + p), bottom: Math.min(vh, r0.bottom + p) };
      Object.assign(hole.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${Math.max(0, r.right - r.left)}px`, height: `${Math.max(0, r.bottom - r.top)}px` });
      hole.hidden = false;
      const ch = card.offsetHeight || 180;
      const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
      const below = vh - r.bottom - gap - m, above = r.top - gap - m, right = vw - r.right - gap - m, left = r.left - gap - m;
      let x, y;
      if (below >= ch) { y = r.bottom + gap; x = clamp(r.left, m, vw - w - m); }
      else if (above >= ch) { y = r.top - gap - ch; x = clamp(r.left, m, vw - w - m); }
      else if (right >= w) { x = r.right + gap; y = clamp(r.top, m, vh - ch - m); }
      else if (left >= w) { x = r.left - gap - w; y = clamp(r.top, m, vh - ch - m); }
      else {
        // No side holds it whole (a small panel): the roomier of above and below, the card scrolling inside.
        const room = Math.max(below, above, 96);
        card.style.maxHeight = `${room}px`;
        const hh = Math.min(ch, room);
        y = below >= above ? r.bottom + gap : r.top - gap - hh;
        x = clamp(r.left, m, vw - w - m);
      }
      card.style.left = `${Math.round(x)}px`; card.style.top = `${Math.round(Math.max(m, y))}px`;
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
    V.addEventListener?.('keydown', onKey, true);
    V.addEventListener?.('resize', queuePlace);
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
      // Same step: drawn again in the current language and with the current keys.
      if (pane === 'step' && open && !away && cur != null && root && !root.hidden) { const s = findStep(run(), cur); if (s) { stepCard(s); queuePlace(); } }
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
      wrap.append(
        h('h2', { className: 'bt-cat-title', textContent: T('catalogTitle') }),
        c.conds.notLite ? null : h('p', { className: 'bt-lite', textContent: T('lite') }),
        h('div', { className: 'bt-find-row' }, input),
        list);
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
      destroy() { V.removeEventListener?.('keydown', onKey, true); V.removeEventListener?.('resize', queuePlace); V.removeEventListener?.('scroll', queuePlace, true); root?.remove(); hintBox?.remove(); },
    };
  }

  G.BaluTour = {
    create, t, pick, normLang, ctxOf, visibleSteps, visibleItems, runSteps, newIds, counter, skipPartTarget, ownerOf, stepText, itemText, fillKeys, fillText, norm, search, isOff, tryBlock,
    UI_KEYS,
  };
})();
