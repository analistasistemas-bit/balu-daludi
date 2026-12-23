// Markdown in the Sidekick's replies, read while it streams in (an unclosed ** or ` just waits for its pair).
//  - blocks(text): headings, paragraphs (the first is the lead), - / 1. lists with one level of nesting,
//    > quotes, ``` code, --- rules, | tables | and a closing "Sources:" line, for the research card.
//  - inline(text): **bold**, __bold__, *italic*, _italic_, ~~strike~~, `code` and [links](https://…), as spans.
//  - flat(text): one-line-at-a-time plain text plus a style per character, for the dot-grid speech bubbles,
//    which have no room for layout: markers go, bullets become •, headings turn bold.
//  - chat(text): blocks for the big window's Conversation and a flow's result: only http and https links (bare ones too),
//    line breaks as they came; clean(text): the same as plain text, for Copy.
// Pure functions (no DOM), so the sidecar tests can run them. Loaded after core.js.
(() => {
  const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

  // ---------- inline ----------
  // Spans: { t: 'text', s } | { t: 'code', s } | { t: 'b' | 'i' | 's', c: spans } | { t: 'a', href, c: spans }
  const INLINE = [
    { re: /`([^`\n]+)`/y, make: (m) => ({ t: 'code', s: m[1] }) },
    { re: /\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/y, make: (m) => (SAFE_LINK.test(m[2]) ? { t: 'a', href: m[2], c: inline(m[1]) } : { t: 'text', s: m[1] }) },
    { re: /<(https?:\/\/[^>\s]+)>/y, make: (m) => ({ t: 'a', href: m[1], c: [{ t: 'text', s: m[1] }] }) },
    { re: /\*\*(?=\S)([^\n]*?\S)\*\*/y, make: (m) => ({ t: 'b', c: inline(m[1]) }) },
    { re: /__(?=\S)([^\n]*?\S)__(?!\w)/y, make: (m) => ({ t: 'b', c: inline(m[1]) }) },
    { re: /~~(?=\S)([^\n]*?\S)~~/y, make: (m) => ({ t: 's', c: inline(m[1]) }) },
    { re: /\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\*)/y, make: (m) => ({ t: 'i', c: inline(m[1]) }) },
    { re: /(?<![\w])_(?=\S)([^_\n]*?\S)_(?![\w])/y, make: (m) => ({ t: 'i', c: inline(m[1]) }) },
  ];
  const OPENERS = /[`[<*_~]/;
  // The Conversation's. A link is http or https with nothing hidden in it, or its words stay text (with the address, for
  // e-mail); one whose words read like another address has the real one in `to`. A star or underscore between letters or
  // digits is just that. label: inside a link's words, where there are no more links.
  const LABELLED = /\[([^\]\n]{1,300})\]\(((?:[^()\s]|\([^()\s]*\)){1,3000})(?:\s+"[^"\n]*")?\)/y;
  const plainLabel = (m) => flatText(inline(m, CHAT_LABEL));
  const chatRules = (label) => { const sub = (t) => inline(t, label ? CHAT_LABEL : CHAT); return [
    INLINE[0],
    { re: LABELLED, make: (m) => {
      const href = label ? null : webLink(m[2]);
      if (href) return { t: 'a', href, ...farFrom(plainLabel(m[1]), href), c: inline(m[1], CHAT_LABEL) };
      const mail = /^mailto:([^?\s]+)/i.exec(m[2])?.[1], s = plainLabel(m[1]);
      return { t: 'text', s: mail && !s.includes(mail) ? `${s} (${mail})` : s };
    } },
    ...(label ? [] : [
      { re: /<(https?:\/\/[^>\s]+)>/iy, make: (m) => bare(m[1]) },
      { re: /(?<![\p{L}\p{N}])https?:\/\/[^\s<>"`]+/iuy, cut: bareEnd, make: (m) => bare(m[0]) },
    ]),
    { re: /(?<!\p{N})\*\*(?=\S)([^\n]*?\S)\*\*(?!\*(?!\*))/uy, make: (m) => ({ t: 'b', c: sub(m[1]) }) },
    { re: /(?<![\p{L}\p{N}_])__(?=\S)([^\n]*?\S)__(?![\p{L}\p{N}_])/uy, make: (m) => ({ t: 'b', c: sub(m[1]) }) },
    { re: /~~(?=\S)([^\n]*?\S)~~/y, make: (m) => ({ t: 's', c: sub(m[1]) }) },
    { re: /(?<![\p{L}\p{N}*])\*(?=[^\s*])((?:[^*\n]|\*\*(?=\S)[^*\n]*\*\*)*?[^\s*]|\*\*(?=\S)[^*\n]*\*\*)\*(?![\p{L}\p{N}*])/uy, make: (m) => ({ t: 'i', c: sub(m[1]) }) },
    { re: /(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\p{L}\p{N}_])/uy, make: (m) => ({ t: 'i', c: sub(m[1]) }) },
  ]; };
  const CHAT = { rules: [], openers: /[`[<*_~h]/i, max: 6000 }, CHAT_LABEL = { rules: [], openers: OPENERS, max: 6000 };
  CHAT.rules = chatRules(false); CHAT_LABEL.rules = chatRules(true);
  const webLink = (s) => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname && !u.username && !u.password && /^https?:\/\//i.test(s) ? u.href : null; } catch { return null; } };
  const bare = (s) => { const href = webLink(s); return href ? { t: 'a', href, ...farFrom(s, href), c: [{ t: 'text', s }] } : { t: 'text', s }; };
  // A sentence's own ending isn't in the address, nor is a ) that was opened before it.
  function bareEnd(s) {
    let n = s.length, over = s.split(')').length - s.split('(').length; // the ) with no ( before them
    for (; n; n--) if (s[n - 1] === ')' && over > 0) over--; else if (!/[.,;:!?'’”*_~…\]}|]/.test(s[n - 1])) break;
    return s.slice(0, n);
  }
  // Words that read like an address (or play with the writing direction) and aren't where the link goes: { to }.
  function farFrom(label, href) {
    const s = label.normalize('NFKC').replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').replace(/。/g, '.').trim(), u = new URL(href);
    const trim = (x) => x.replace(/^[a-z][a-z\d+.-]*:\/*/i, '').replace(/^www\./i, '').replace(/\/+$/, '');
    const at = /(?:[\p{L}\p{N}-]+\.)+\p{L}[\p{L}\p{N}-]+(?::\d+)?(?:[/?#@]\S*)?/u.exec(s), odd = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(s);
    if (!odd && !at && !/^[a-z][a-z\d+.-]*:\//i.test(s)) return {};
    const goes = [u.href, (() => { try { return decodeURI(u.href); } catch { return u.href; } })()].map((x) => trim(x).toLowerCase()), says = trim(at?.[0] ?? s).toLowerCase();
    if (!odd && goes.some((g) => g === says || (g.startsWith(says) && /[/?#:]/.test(g[says.length])))) return {};
    const to = `${u.host}${u.pathname === '/' ? '' : u.pathname}${u.search}`;
    return { to: to.length > u.host.length + 40 ? `${to.slice(0, u.host.length + 40)}…` : to };
  }
  function inline(text, o = null) {
    if (o && text.includes('\n')) return text.split('\n').flatMap((l, k) => [...(k ? [{ t: 'text', s: '\n' }] : []), ...inline(l, o)]);
    const rules = o?.rules ?? INLINE, openers = o?.openers ?? OPENERS;
    const out = [];
    let buf = '', i = 0;
    const flush = () => { if (buf) { out.push({ t: 'text', s: buf }); buf = ''; } };
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\' && i + 1 < text.length && /[\\`*_~[\]()<>#|-]/.test(text[i + 1])) { buf += text[i + 1]; i += 2; continue; }
      if (openers.test(ch)) {
        let hit = null;
        for (const r of rules) {
          r.re.lastIndex = i;
          const m = r.re.exec(text);
          if (m && r.cut) m[0] = r.cut(m[0]);
          if (m) { hit = [r.make(m), m[0].length]; break; }
        }
        if (hit) { flush(); out.push(hit[0]); i += hit[1]; continue; }
      }
      buf += ch; i++;
    }
    flush();
    return out;
  }

  // ---------- blocks ----------
  const BULLET = /^(\s*)[-*+•]\s+(.*)$/, NUM = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
  const isRule = (l) => /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

  const spansOf = inline;
  // The same as below in one pass however long the line, and "# C#" keeps its #.
  const chatHead = (l) => { const m = /^(#{1,6})\s+(\S.*)$/.exec(l); if (m && m[2].endsWith('#')) { let n = m[2].length; while (m[2][n - 1] === '#') n--; if (!n || /\s/.test(m[2][n - 1])) m[2] = m[2].slice(0, n).trimEnd(); } return m; };
  function blocks(text, o = null) {
    const lines = String(text ?? '').replace(/\r/g, '').split('\n');
    const out = [], inline = (t) => spansOf(t, o);
    let i = 0, lead = false;
    const para = [];
    const endPara = () => {
      if (!para.length) return;
      out.push({ t: 'p', lead: !lead, c: inline(para.join(o ? '\n' : ' ')) });
      lead = true; para.length = 0;
    };
    while (i < lines.length) {
      const line = lines[i], trimmed = line.trim();
      if (!trimmed) { endPara(); i++; continue; }
      if (o && line.length > o.max) { endPara(); out.push({ t: 'p', c: [{ t: 'text', s: trimmed }] }); i++; continue; } // no one writes a line like that
      // ``` code (an unclosed fence runs to the end: it's still streaming)
      const fence = /^\s*(`{3,}|~{3,})\s*([\w+-]*)\s*$/.exec(line);
      if (fence) {
        endPara();
        const body = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
        i++;
        out.push({ t: 'code', lang: fence[2] || '', s: body.join('\n') });
        lead = true;
        continue;
      }
      const src = !o && /^\**(?:sources?|fontes?)\**\s*:\s*(.*)$/i.exec(trimmed);
      if (src) { endPara(); out.push({ t: 'src', c: inline(src[1]) }); i++; continue; }
      const head = o ? chatHead(trimmed) : /^(#{1,6})\s+(.*?)\s*#*$/.exec(trimmed);
      if (head) { endPara(); out.push({ t: 'h', level: head[1].length, c: inline(head[2]) }); lead = true; i++; continue; }
      if (isRule(line) && !BULLET.test(line)) { endPara(); out.push({ t: 'hr' }); i++; continue; }
      if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSep(lines[i + 1]) && !(o && cells(line).length > 12)) {
        endPara();
        const head = cells(line), rows = [];
        i += 2;
        while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
        out.push({ t: 'table', head: head.map(inline), rows: rows.map((r) => head.map((_, k) => inline(r[k] ?? ''))) });
        lead = true;
        continue;
      }
      if (/^\s*>/.test(line)) {
        endPara();
        const q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(o ? /^\s*(?:>\s?)+/ : /^\s*>\s?/, ''));
        out.push({ t: 'quote', c: blocks(q.join('\n'), o).map((b) => (b.t === 'p' ? { ...b, lead: false } : b)) });
        lead = true;
        continue;
      }
      if (BULLET.test(line) || NUM.test(line)) {
        endPara();
        const ordered = !BULLET.test(line);
        const list = { t: ordered ? 'ol' : 'ul', start: ordered ? +NUM.exec(line)[2] : 1, items: [] };
        let last = null; // the item being read: { it, raw }
        const add = (to, raw) => { const it = { c: inline(raw) }; to.push(it); last = { it, raw }; };
        const base = (BULLET.exec(line) ?? NUM.exec(line))[1].length;
        while (i < lines.length) {
          const l = lines[i];
          if (!l.trim()) {
            // A blank line inside a list: it carries on only if the next line is another item.
            const next = lines[i + 1] ?? '';
            if (BULLET.test(next) || NUM.test(next)) { i++; continue; }
            break;
          }
          const bm = BULLET.exec(l), nm = NUM.exec(l), m = bm ?? nm;
          if (m) {
            const ind = m[1].length, body = bm ? bm[2] : nm[3];
            if (ind > base + 1 && list.items.length) {
              const parent = list.items[list.items.length - 1];
              add((parent.sub ??= { t: nm ? 'ol' : 'ul', start: nm ? +nm[2] : 1, items: [] }).items, body);
            } else if ((!!nm) === ordered) add(list.items, body);
            else break; // the other kind of list starts here
            i++;
            continue;
          }
          // A wrapped line belongs to the item above it.
          if (o && /^\s{2,}\S/.test(l) && last) { last.raw += `\n${l.trim()}`; last.it.c = inline(last.raw); i++; continue; }
          if (/^\s{2,}\S/.test(l) && list.items.length) { const it = list.items[list.items.length - 1]; it.c = inline(`${flatText(it.c)} ${l.trim()}`); i++; continue; }
          break;
        }
        out.push(list);
        lead = true;
        continue;
      }
      para.push(trimmed);
      i++;
    }
    endPara();
    return out;
  }

  // ---------- the Conversation ----------
  const MAX = 60000, MAX_LINES = 3000; // past them, it's shown as it came
  /** partial: it's still being written: a marker that hasn't closed yet doesn't show. */
  function chat(text, { partial = false } = {}) {
    const s = String(text ?? '');
    const asIs = [{ t: 'p', c: [{ t: 'text', s }] }];
    if (s.length > MAX || s.split('\n').length > MAX_LINES) return asIs;
    try { return blocks(partial ? closed(s) : s, CHAT); } catch { return asIs; }
  }
  function closed(s) {
    const at = s.lastIndexOf('\n') + 1, line = s.slice(at);
    if ((s.match(/^\s*(?:`{3,}|~{3,})/gm) ?? []).length % 2) return s; // in code
    if (/^\s*(?:#{1,6}|[-*+•>]|\d{1,3}[.)]|`{1,2}|\*\*|__)?\s*$/.test(line)) return s.slice(0, at);
    if (line.length > CHAT.max) return s;
    if (/(?:^|[\s(])(?:[*_`]{1,3}|~~?|\[)$/.test(line)) return s.replace(/[*_`~[]+$/, '');
    const words = /(^|[^\]\\])\[([^[\]\n]{1,300})\]?$/.exec(line);
    if (words) return s.slice(0, at + words.index) + words[1] + words[2]; // a link's words, most likely
    const open = pendingOpen(line);
    if (open?.linkText) return s.slice(0, at + open.at) + open.linkText;
    if (open) { const rest = line.slice(open.at + open.len).trimEnd(); return s.slice(0, at + open.at) + (rest ? `${line.slice(open.at, open.at + open.len)}${rest.replace(/\*$/, '')}${line.slice(open.at, open.at + open.len)}` : ''); }
    const one = /(?:^|[\s(])(\*|__?|~~)(?=[^\s*_~])[^*_~]*[_~]?$/.exec(line.replace(/\*\*/g, '  ').replace(/`[^`]*`/g, (c) => ' '.repeat(c.length)).replace(/^(\s*)[-*+](?=\s)/, '$1 '));
    return one ? `${s.trimEnd().replace(/[_~]$/, '')}${one[1]}` : s;
  }
  /** The same with no markers, as Copy gives it: a link keeps its address, a list its dashes and numbers. */
  function clean(text) {
    const line = (spans) => spans.map((x) => (x.t === 'a' ? (webLink(flatText(x.c)) === x.href ? flatText(x.c) : `${line(x.c)} (${x.href})`) : x.c ? line(x.c) : x.s)).join('');
    const list = (l, pad) => l.items.flatMap((it, k) => [`${pad}${l.t === 'ol' ? `${l.start + k}.` : '-'} ${line(it.c)}`, ...(it.sub ? list(it.sub, `${pad}   `) : [])]);
    const one = (b) => (b.t === 'code' ? b.s : b.t === 'hr' ? '---' : b.t === 'quote' ? b.c.map(one).join('\n\n')
      : b.t === 'table' ? [b.head, ...b.rows].map((r) => r.map(line).join(' | ')).join('\n') : b.items ? list(b, '').join('\n') : line(b.c));
    return chat(text).map(one).join('\n\n');
  }

  const flatText = (spans) => spans.map((s) => (s.c ? flatText(s.c) : s.s)).join('');

  // ---------- flat (speech bubbles) ----------
  // Styles per character: bit 1 bold, 2 code, 4 italic, 8 link.
  const BOLD = 1, CODE = 2, ITAL = 4, LINK = 8;
  function flat(text) {
    let s = '';
    const sty = [];
    const put = (str, st) => { s += str; for (let k = 0; k < str.length; k++) sty.push(st); };
    const walk = (spans, st) => {
      for (const sp of spans) {
        if (sp.t === 'text') put(sp.s, st);
        else if (sp.t === 'code') put(sp.s, st | CODE);
        else if (sp.t === 'a') walk(sp.c, st | LINK);
        else walk(sp.c, st | (sp.t === 'b' ? BOLD : sp.t === 'i' ? ITAL : 0));
      }
    };
    const lines = String(text ?? '').replace(/\r/g, '').split('\n');
    let inCode = false;
    lines.forEach((raw, n) => {
      if (n) put('\n', 0);
      if (/^\s*(`{3,}|~{3,})/.test(raw)) { inCode = !inCode; s = s.replace(/\n$/, ''); sty.length = s.length; return; }
      if (inCode) { put(raw, CODE); return; }
      let line = raw, st = 0;
      const head = /^\s*#{1,6}\s+(.*?)\s*#*$/.exec(line);
      if (head) { line = head[1]; st = BOLD; }
      const bm = /^(\s*)[-*+]\s+(.*)$/.exec(line);
      if (bm && !head) { put(`${bm[1]}• `, 0); line = bm[2]; }
      const q = /^\s*>\s?(.*)$/.exec(line);
      if (q) line = q[1];
      if (isRule(raw) && !bm) return;
      // Streaming: a ** or ` that hasn't closed yet hides its marker and styles what follows.
      let tail = '', tailSt = 0;
      const open = pendingOpen(line);
      if (open) { tail = open.linkText ?? line.slice(open.at + open.len); tailSt = open.st; line = line.slice(0, open.at); }
      walk(inline(line), st);
      if (tail) walk(inline(tail), st | tailSt);
    });
    return { s, sty };
  }
  // The last unclosed ** / ` / [text]( in a line, if any.
  function pendingOpen(line) {
    const tick = (line.match(/`/g) ?? []).length % 2 ? line.lastIndexOf('`') : -1;
    if (tick >= 0) return { at: tick, len: 1, st: CODE };
    const stars = line.split('**').length - 1;
    if (stars % 2) { const at = line.lastIndexOf('**'); if (/\S/.test(line.slice(at + 2, at + 3) || 'x')) return { at, len: 2, st: BOLD }; }
    // A link still streaming in shows only its text.
    const link = /\[([^\]\n]+)\]\([^)]*$/.exec(line);
    if (link) return { at: link.index, len: 0, st: LINK, linkText: link[1] };
    return null;
  }
  const api = { blocks, inline, flat, chat, clean, text: flatText, BOLD, CODE, ITAL, LINK };
  (globalThis.Jarvis ??= {}).md = api;
})();
