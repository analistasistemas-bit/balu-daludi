// The app's language. Every text the user reads goes through $t: the English text is its own key, and pt-BR.js holds the
// Portuguese one. Portuguese (Brazil) is the default. A key that isn't in the dictionary falls back to English (and
// sidecar/test/i18n.test.mjs fails).
//
//   $t('Save')                  a plain text
//   $t`Remove the ${name} key`  a text with values; its key is 'Remove the {0} key'
//   $n(n, '{0} skill', '{0} skills')  singular or plural by n, which is {0}
//   $k('Small')                a text kept in a constant, shown later with $t(size)
//   $t('Done§update')           the same English word with another meaning; what follows § is never shown
//
// A classic script: the windows load it with pt-BR.js before their own scripts, and the sidecar through i18n.mjs.
(() => {
  'use strict';
  const G = globalThis;
  const LANGS = { 'pt-BR': 'Português (Brasil)', en: 'English' }, DEFAULT = 'pt-BR';
  const known = (l) => (typeof l === 'string' && Object.hasOwn(LANGS, l) ? l : DEFAULT);
  const english = (key) => key.replace(/§.*$/s, '');
  const look = (key) => { const d = lang === 'pt-BR' ? G.JARVIS_PT_BR : null; return d && Object.hasOwn(d, key) ? d[key] : english(key); };
  const fill = (text, args) => (args.length ? text.replace(/\{(\d+)\}/g, (all, i) => (+i in args ? String(args[+i]) : all)) : text);
  let lang = DEFAULT;

  G.$t = (s, ...args) => {
    if (Array.isArray(s)) return fill(look(s.reduce((out, part, i) => `${out}{${i - 1}}${part}`)), args);
    return typeof s === 'string' ? fill(look(s), args) : s;
  };
  // Marks a text kept in a list or a constant; it goes through $t when it's shown.
  G.$k = (key) => key;
  G.$n = (n, one, many, ...args) => G.$t(n === 1 ? one : many, n, ...args);

  // A page's own words (index.html): its texts, labels and placeholders, in the language it opened in.
  const ATTRS = ['aria-label', 'title', 'placeholder', 'data-name', 'alt'];
  const SKIP = /^(SCRIPT|STYLE|SVG)$/i;
  function page(doc) {
    doc.documentElement.lang = lang;
    doc.title = G.$t(doc.title);
    const go = (n) => {
      if (n.nodeType === 3) {
        const [, before, text, after] = n.data.match(/^(\s*)(.*?)(\s*)$/s);
        if (text) { const to = G.$t(text.replace(/\s+/g, ' ')); if (to !== text) n.data = before + to + after; }
      } else if (n.nodeType === 1 && !SKIP.test(n.tagName)) {
        for (const a of ATTRS) if (n.hasAttribute(a)) n.setAttribute(a, G.$t(n.getAttribute(a)));
        for (const c of [...n.childNodes]) go(c);
      }
    };
    go(doc.body);
  }

  const I = G.JARVIS_I18N = {
    LANGS, DEFAULT, known, english,
    get lang() { return lang; },
    set(l) { lang = known(l); if (G.document) G.document.documentElement.lang = lang; return lang; },
    // For toLocaleDateString and friends: the app's language, or the system's own way of writing dates in English.
    get locale() { return lang === 'en' ? undefined : lang; },
    page,
    // The panel and the setup guide draw again from the start in the other language (they hold no state of their own: the
    // sidecar sends it again). keep: what to come back to ({ tab: 'general' }).
    reload(l, keep = {}) {
      if (known(l) === lang) return false;
      const q = new URLSearchParams(G.location.search);
      for (const [k, v] of Object.entries({ ...keep, lang: known(l) })) if (v == null) q.delete(k); else q.set(k, v);
      G.location.replace(`${G.location.pathname}?${q}`);
      return true;
    },
  };
  // The window's language: the address (after a change), else what main.rs read from the settings, else the default.
  if (G.document) {
    I.set(new URLSearchParams(G.location.search).get('lang') ?? G.JARVIS_LANG);
    if (G.document.currentScript?.hasAttribute('data-page')) page(G.document);
  }
})();
