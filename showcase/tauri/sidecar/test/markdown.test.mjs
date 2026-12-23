// Markdown in the Sidekick's replies (showcase/jarvis/markdown.js, shared with the overlay). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({ URL });
vm.runInContext(fs.readFileSync(new URL('../../../jarvis/markdown.js', import.meta.url), 'utf8'), ctx);
const md = ctx.Jarvis.md;
const plain = (o) => JSON.parse(JSON.stringify(o));

// inline
assert.deepEqual(plain(md.inline('a **b** c')), [{ t: 'text', s: 'a ' }, { t: 'b', c: [{ t: 'text', s: 'b' }] }, { t: 'text', s: ' c' }]);
assert.deepEqual(plain(md.inline('use `npm i`')), [{ t: 'text', s: 'use ' }, { t: 'code', s: 'npm i' }]);
assert.deepEqual(plain(md.inline('[Docs](https://x.dev/a)')), [{ t: 'a', href: 'https://x.dev/a', c: [{ t: 'text', s: 'Docs' }] }]);
assert.deepEqual(plain(md.inline('[bad](javascript:alert(1))')), [{ t: 'text', s: 'bad' }, { t: 'text', s: ')' }], 'only http(s) and mailto links become links');
assert.deepEqual(plain(md.inline('2 * 3 * 4')), [{ t: 'text', s: '2 * 3 * 4' }], 'spaced stars are maths, not italics');
assert.deepEqual(plain(md.inline('snake_case_name')), [{ t: 'text', s: 'snake_case_name' }], 'underscores inside words stay');
assert.deepEqual(plain(md.inline('*it* and ~~gone~~')), [{ t: 'i', c: [{ t: 'text', s: 'it' }] }, { t: 'text', s: ' and ' }, { t: 's', c: [{ t: 'text', s: 'gone' }] }]);
assert.deepEqual(plain(md.inline('**open')), [{ t: 'text', s: '**open' }], 'an unclosed marker waits as text');
assert.deepEqual(plain(md.inline('\\*not italic\\*')), [{ t: 'text', s: '*not italic*' }], 'escapes');

// blocks
const b = plain(md.blocks('The answer is **42**.\n\n## Why\n- one\n- two\n  - two a\n1. first\n2. second\n\n> quoted\n\n```js\nconst x = 1;\n```\n---\n| A | B |\n|---|---|\n| 1 | 2 |\nSources: example.com'));
assert.deepEqual(b.map((x) => x.t), ['p', 'h', 'ul', 'ol', 'quote', 'code', 'hr', 'table', 'src']);
assert.equal(b[0].lead, true, 'the first paragraph is the lead');
assert.equal(b[1].level, 2);
assert.equal(b[2].items.length, 2);
assert.equal(b[2].items[1].sub.items.length, 1, 'nested bullet');
assert.equal(b[3].start, 1);
assert.equal(b[5].lang, 'js');
assert.equal(b[5].s, 'const x = 1;');
assert.equal(b[7].head.length, 2);
assert.equal(b[7].rows[0][1][0].s, '2');
assert.deepEqual(plain(md.blocks('```\nstill streaming')).map((x) => x.t), ['code'], 'an unclosed fence is code to the end');
assert.equal(plain(md.blocks('First.\nSecond line.'))[0].c[0].s, 'First. Second line.', 'soft line breaks join');

// flat (speech bubbles)
const f = md.flat('# Title\n- **bold** and `code`\n[link](https://a.b) ok');
assert.equal(f.s, 'Title\n• bold and code\nlink ok');
assert.equal(f.sty[0], md.BOLD, 'heading is bold');
assert.equal(f.sty[f.s.indexOf('bold')], md.BOLD);
assert.equal(f.sty[f.s.indexOf('code')], md.CODE);
assert.equal(f.sty[f.s.indexOf('link')], md.LINK);
assert.equal(f.sty.length, f.s.length, 'one style per character');
assert.equal(md.flat('so **impor').s, 'so impor', 'streaming: an open ** hides its marker');
assert.equal(md.flat('so **impor').sty[4], md.BOLD);
assert.equal(md.flat('see [the do').s, 'see [the do', 'a bracket alone stays');
assert.equal(md.flat('see [the docs](https://ex').s, 'see the docs', 'a link mid-stream shows its text');
assert.equal(md.flat('a\n```\nx = 1\n```\nb').s, 'a\nx = 1\nb', 'fences go, their lines stay');
// chat (the big window's Conversation and a flow's result) and clean (Copy)
{
  const spans = (t, o) => plain(md.chat(t, o))[0]?.c ?? [], text = (t, o) => md.text(spans(t, o)), link = (t) => { const a = spans(t).find((x) => x.t === 'a'); return a ? [md.text(a.c), a.href, ...(a.to ? [a.to] : [])] : null; };
  // Links: http and https only, whole (a parenthesis too), never one inside another, never one with a name and password.
  assert.deepEqual(link('[Docs](https://x.dev/a_(b)) ok'), ['Docs', 'https://x.dev/a_(b)']);
  assert.deepEqual(link('(see https://x.dev/a_(b)).'), ['https://x.dev/a_(b)', 'https://x.dev/a_(b)']); assert.equal(text('(see https://x.dev/a).'), '(see https://x.dev/a).');
  for (const t of ['[bad](javascript:alert(1))', '[bad](JAVASCRIPT:alert(1))', '[bad](data:text/html,x)', '[bad](file:///etc/passwd)', '[bad](vbscript:x)', '[bad](//evil.com)', '[bad](https:evil.com)', '[bad](https://)']) { assert.equal(link(t), null, t); assert.equal(text(t), 'bad', t); }
  assert.equal(link('[bank](https://bank.com@evil.com/)'), null); assert.equal(link('https://bank.com@evil.com/'), null);
  assert.equal(text('[Ana](mailto:ana@x.com) [ana@x.com](mailto:ana@x.com)'), 'Ana (ana@x.com) ana@x.com', 'e-mail is text');
  // Where it goes, next to words that read like another address.
  for (const [t, to] of [['[bank.com](https://evil.com/x)', 'evil.com/x'], ['[https://bank.com/login](https://bank.com.evil.com/login)', 'bank.com.evil.com/login'], ['[Go to bank.com now](http://evil.com)', 'evil.com'], ['[ｂank。com](https://evil.com)', 'evil.com'], ['[bank.com](https://evil.com/bank.com)', 'evil.com/bank.com'], ['[bаnk.com](https://bank.com)', 'bank.com'], ['[\u202emoc.knab](https://evil.com)', 'evil.com']]) assert.equal(link(t)?.[2], to, t);
  for (const t of ['[bank.com](https://www.bank.com/login)', '[https://bank.com](https://bank.com/)', '[www.bank.com/a](https://bank.com/a?b=1)', '[the site](https://evil.com)', '[version 1.3](https://a.com)', 'https://bank.com/ação']) assert.equal(link(t)?.length, 2, t);
  assert.ok(link(`[a.com](https://b.com/${'x'.repeat(900)})`)[2].length < 60);
  // A marker that isn't one stays.
  for (const t of ['2*3*4', '10**2 e 3**2', 'a * b * c', 'um * solto', 'snake_case_name', '5 ** 3', '**', 'C:\\Users\\x', 'a*b **c', '[ ] ok', 'x [1] y']) assert.equal(text(t), t);
  assert.deepEqual(spans('***x***'), [{ t: 'b', c: [{ t: 'i', c: [{ t: 'text', s: 'x' }] }] }]);
  assert.deepEqual(spans('**a**, *b* e __c__').map((x) => x.t), ['b', 'text', 'i', 'text', 'b']);
  assert.equal(md.text(plain(md.chat('# C#'))[0].c), 'C#');
  // Lines as they came, "Sources:" a line like the others, a wrapped line in the item it's under with its bold.
  assert.equal(text('One\nTwo'), 'One\nTwo'); assert.deepEqual(plain(md.chat('Fontes: https://a.com')).map((x) => x.t), ['p']);
  const [l] = plain(md.chat('- **a**\n  goes *on*\n  - b\n    **too**\n- c'));
  assert.deepEqual(l.items[0].c.map((x) => x.t), ['b', 'text', 'text', 'i']); assert.deepEqual(l.items[0].sub.items[0].c.map((x) => x.t), ['text', 'text', 'b']); assert.equal(l.items.length, 2);
  // Being written: at no point a loose marker, and at the end the same as finished.
  const full = '# Olá\nCom **negrito**, *itálico*, `código` e [um link](https://a.com/b) aqui.\n\n- um **dois**\n  - ~~sub~~\n\n1. fim';
  const all = (blocks) => blocks.map((b) => (b.items ? b.items.map((it) => md.text(it.c) + (it.sub ? all([it.sub]) : '')).join('\n') : md.text(b.c))).join('\n');
  for (let i = 1; i <= full.length; i++) assert.doesNotMatch(all(md.chat(full.slice(0, i), { partial: true })), /[*`#~[\]]|https/, full.slice(0, i));
  assert.deepEqual(plain(md.chat(full, { partial: true })), plain(md.chat(full)));
  // Copy
  assert.equal(md.clean('# T\n**a** `b`\n\n- x\n  - [y](https://a.com/z)\n\n2. n\n\n```\n**k**\n```'), 'T\n\na b\n\n- x\n   - y (https://a.com/z)\n\n2. n\n\n**k**');
  // Too long, or made to be slow: shown as it came, and quickly.
  assert.deepEqual(plain(md.chat('**a** '.repeat(20000))), [{ t: 'p', c: [{ t: 'text', s: '**a** '.repeat(20000) }] }]);
  for (const t of ['>'.repeat(50000), '['.repeat(5900), '**a '.repeat(1400), '[a]('.repeat(1400), `# a${' '.repeat(50000)}x`, `http://a${'.)'.repeat(2900)}`, '*a**b'.repeat(1100), '_a '.repeat(1900), `${'|a'.repeat(9000)}|\n|--|\n${'|\n'.repeat(2900)}`, 'a-'.repeat(2900) + '.']) for (const partial of [false, true]) {
    const at = performance.now(); md.chat(t, { partial }); const ms = performance.now() - at;
    assert.ok(ms < 2000, `${t.slice(0, 12)}… took ${Math.round(ms)} ms`);
  }
}
console.log('markdown tests: passed');
