// The app's language (i18n/i18n.js, i18n/pt-BR.js, i18n.mjs): Portuguese (Brazil) unless English is picked, both
// languages with the same texts, the choice kept after a restart, and no text left out of the dictionary. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript'; // installed with ggcoder: reads the code's texts

const side = fileURLToPath(new URL('..', import.meta.url)), show = path.resolve(side, '../..');
const read = (f) => fs.readFileSync(f, 'utf8');
delete process.env.JARVIS_LANG; // the other tests run in English (run.mjs)
const { APP_FOLDER } = await import('../identity.mjs');
const { $n, $t, I18N, appLangOf, dateLocale } = await import('../i18n.mjs');
const DICT = globalThis.JARVIS_PT_BR;

// ---------- the language in use ----------
assert.equal(I18N.lang, 'pt-BR', 'nothing picked: Portuguese');
assert.equal(appLangOf({}), 'pt-BR', 'settings from before the choice existed');
assert.equal(appLangOf({ appLang: null }), 'pt-BR');
assert.equal(appLangOf({ appLang: 'xx' }), 'pt-BR');
assert.equal(appLangOf({ appLang: 'en' }), 'en');
assert.equal($t('Memory'), 'Memória');
assert.equal($n(1, 'every {0} hour', 'every {0} hours'), 'a cada 1 hora');
assert.equal($n(3, 'every {0} hour', 'every {0} hours'), 'a cada 3 horas');
assert.equal(dateLocale(), 'pt-BR');
const name = 'Ana';
assert.equal($t`no such text for ${name}`, 'no such text for Ana', 'a missing text shows in English');
I18N.set('en');
assert.equal($t('Memory'), 'Memory');
assert.equal($t('the web§tag'), 'the web', 'what tells two meanings apart is never shown');
I18N.set('pt-BR');

// ---------- the code's texts and the dictionary's ----------
const mjs = fs.readdirSync(side).filter((f) => f.endsWith('.mjs') && f !== 'i18n.mjs').map((f) => path.join(side, f));
const jarvis = fs.readdirSync(path.join(show, 'jarvis')).filter((f) => f.endsWith('.js')).map((f) => path.join(show, 'jarvis', f));
const windows = [path.join(show, 'panel/panel.js'), path.join(show, 'dashboard/dashboard.js'), path.join(show, 'onboarding/onboarding.js'), ...jarvis];
const keyOf = (n) => (ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join('') : n.text);
const parse = (f) => ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const called = (n, re) => ts.isCallExpression(n) && re.test(n.expression.getText());

const used = new Map();
for (const f of [...mjs, ...windows]) {
  const lit = (x) => {
    if (ts.isStringLiteralLike(x)) used.set(x.text, path.basename(f));
    else if (ts.isConditionalExpression(x)) { lit(x.whenTrue); lit(x.whenFalse); } else if (ts.isParenthesizedExpression(x)) lit(x.expression);
    else if (ts.isBinaryExpression(x) && /^(\?\?|\|\|)$/.test(x.operatorToken.getText())) { lit(x.left); lit(x.right); }
  };
  const go = (n) => {
    if (ts.isTaggedTemplateExpression(n) && n.tag.getText() === '$t') used.set(keyOf(n.template), path.basename(f));
    if (called(n, /^\$[tk]$/) && n.arguments[0]) lit(n.arguments[0]);
    if (called(n, /^\$n$/)) { lit(n.arguments[1]); lit(n.arguments[2]); }
    ts.forEachChild(n, go);
  };
  go(parse(f));
}
// A page's own words, the way i18n.js page() reads them.
for (const f of ['panel/index.html', 'onboarding/index.html', 'desktop.html']) {
  const s = read(path.join(show, f)).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, '\u0001');
  const put = (t) => { const k = t.trim().replace(/\s+/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"'); if (/[A-Za-z]{2}/.test(k)) used.set(k, f); };
  if (!read(path.join(show, f)).includes('data-page')) continue;
  for (const m of s.matchAll(/ (?:aria-label|title|placeholder|data-name|alt)="([^"]*)"/g)) used.set(m[1].replace(/&amp;/g, '&'), f);
  for (const t of s.replace(/<[^>]*>/g, '\u0001').split('\u0001')) put(t);
}
// The native side's: t("…") and tf("…", …) in Rust; the helpers' Swift texts come from lists there.
const rust = path.join(show, 'tauri/src-tauri/src');
for (const f of fs.readdirSync(rust).filter((x) => x.endsWith('.rs'))) {
  for (const m of read(path.join(rust, f)).split('#[cfg(test)]')[0].matchAll(/\b(?:i18n::)?(?:tf?|k)\(\s*"((?:[^"\\]|\\.)*)"/g)) used.set(JSON.parse(`"${m[1]}"`), f);
}
const missing = [...used].filter(([k]) => !Object.hasOwn(DICT, k) && /[A-Za-z]{2}/.test(k.replace(/\{\d+\}/g, '')));
assert.deepEqual(missing, [], 'every text in the code has its Portuguese one');
const native = [read(path.join(show, 'tauri/src-tauri/hands/main.swift')), ...fs.readdirSync(rust).map((f) => read(path.join(rust, f)))].join('\n');
// Tauri's own menu bar: its labels come from Tauri (main.rs app_menu puts them in the app's language), so no file here has them.
const TAURI_MENU = ['About {0}', 'Services', 'Hide {0}', 'Hide Others', 'Quit {0}', 'File', 'Close Window', 'Edit', 'Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Select All', 'View', 'Toggle Full Screen', 'Window', 'Minimize', 'Zoom', 'Help'];
assert.deepEqual(TAURI_MENU.filter((k) => !Object.hasOwn(DICT, k)), [], 'every label of the menu bar has its Portuguese one');
const extra = Object.keys(DICT).filter((k) => !used.has(k) && !TAURI_MENU.includes(k) && !native.includes(JSON.stringify(k).slice(1, -1)));
assert.deepEqual(extra, [], 'no text in the dictionary that nothing uses');
// Both versions take the same values, so none goes missing in one language.
const slots = (s) => [...new Set(s.match(/\{\d+\}/g) ?? [])].sort().join();
assert.deepEqual(Object.entries(DICT).filter(([k, v]) => slots(k) !== slots(v)).map(([k]) => k), [], 'the same {0} in both languages');
assert.deepEqual(Object.values(DICT).filter((v) => !v.trim() || v.includes('§') || v.includes('—')), [], 'no empty text and no em dash');

// ---------- no visible English outside the dictionary ----------
// Names of products, models, voices and keys stay as they are.
const NAMES = /^(Balu|Desktop|Documents|Downloads|Second Brain|Google|Anthropic|OpenAI|Ctrl|Win|Super|Control|Alt|Shift|Meta|Command|Option|Guide|Panel|Sidekick|Dither blob|Ollama|Moonshot|LM Studio|Kimi Code)$|^MiMo |^Gemini|^Claude(?! (takes|is|isn|needs|did))|^\{0\}$/;
const SHOWN_PROPS = /^['"]?(textContent|placeholder|title|aria-label|alt|label|text|hint|note|why|detail)['"]?$/;
const SAYS = /(^|\.)(say|quip|panelNote|toast|speakLine|alert|confirm)$/;
const wordy = (k) => / /.test(k.trim()) ? /[A-Za-z]{2,} +[A-Za-z]{2,}/.test(k.replace(/\{\d+\}/g, '')) : /^[A-Z][a-z]{2,}[.!?…]?$/.test(k);
// Not on screen: log reasons, the model's text, and the raw download line the guide rewords (its preview sends one).
const INSIDE = /^(new conversation|history changed)$|^\{0\}\n\(Attached: |^Downloading Claude Code… \{0\}%/;
const loose = [];
for (const f of [...windows, path.join(side, 'sidekick.mjs'), path.join(side, 'livecall.mjs')]) {
  const sf = parse(f);
  const go = (n) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n)) {
      let p = n.parent, c = n;
      while (ts.isConditionalExpression(p) ? p.condition !== c : ts.isParenthesizedExpression(p) || (ts.isBinaryExpression(p) && /^(\?\?|\|\||\+)$/.test(p.operatorToken.getText()))) { c = p; p = p.parent; }
      const shown = (ts.isPropertyAssignment(p) && p.initializer === c && SHOWN_PROPS.test(p.name.getText()))
        || (ts.isBinaryExpression(p) && p.operatorToken.getText() === '=' && p.right === c && /\.(textContent|placeholder|title|ariaLabel)$/.test(p.left.getText()))
        || (called(p, SAYS) && p.arguments[0] === c)
        || (called(p, /\.setAttribute$/) && p.arguments[1] === c && /aria-label|title|placeholder/.test(p.arguments[0].getText()));
      const k = keyOf(n);
      if (shown && wordy(k) && !NAMES.test(k) && !INSIDE.test(k)) loose.push(`${path.basename(f)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${k.slice(0, 80)}`);
    }
    ts.forEachChild(n, go);
  };
  go(sf);
}
assert.deepEqual(loose, [], 'every text on screen goes through $t');

// ---------- yes and no in Portuguese ----------
const { isYes } = await import('../safety.mjs');
for (const y of ['s', 'S', 'sim', 'Sim, pode', 'pode', 'Pode.', 'pode ir', 'permitir', 'confirmo']) assert.ok(isYes(y), `"${y}" is a yes`);
for (const n of ['n', 'não', 'nao', 'sábado', 'simular', 'pode parar', 'pode não', 'claro que não', 'só um pouco', 'sei lá', 'cancelar']) assert.ok(!isYes(n), `"${n}" is not a yes`);

// ---------- picked, kept and back after a restart (the real sidecar, no window) ----------
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-i18n-')));
const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_HANDS: '' };
for (const k of Object.keys(env)) if (/^(JARVIS_LANG|JARVIS_DATA_DIR|LOCALAPPDATA)$|_API_KEY$|^(ANTHROPIC|GEMINI|GOOGLE|OPENAI)_/.test(k)) delete env[k];
async function run(fn) {
  const child = spawn(process.execPath, [path.join(side, 'sidekick.mjs')], { env, cwd: side, stdio: ['pipe', 'pipe', 'pipe'] });
  const got = []; let buf = '', err = '';
  child.stdout.on('data', (d) => { buf += d; const l = buf.split('\n'); buf = l.pop(); for (const x of l) try { got.push(JSON.parse(x)); } catch { /* not a message */ } });
  child.stderr.on('data', (d) => { err += d; });
  const until = async (what, ok) => {
    for (let i = 0; i < 300; i++) { const m = got.findLast(ok); if (m) return m; await new Promise((r) => setTimeout(r, 100)); }
    child.kill(); assert.fail(`${what}\n${err.slice(-1500)}`);
  };
  const say = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  try { await fn({ until, say }); } finally { const gone = new Promise((r) => child.once('exit', r)); child.stdin.end(); setTimeout(() => child.kill(), 3000).unref(); await gone; }
}
const state = (m) => m.type === 'onboard' && m.msg?.kind === 'state';
const menuText = (m) => m.type === 'menu' && JSON.stringify(m);
const settings = path.join(home, APP_FOLDER, 'Data', 'settings.json');
try {
  await run(async ({ until, say }) => {
    say({ type: 'ob_hello', from: 'onboarding' });
    assert.equal((await until('the guide gets its state', state)).msg.appLang, 'pt-BR', 'a fresh start is in Portuguese');
    assert.match(menuText(await until('a menu', menuText)), /Abrir painel/, 'and so is the menu');
    say({ type: 'ob_lang', lang: 'en' });
    await until('the shell hears of it', (m) => m.type === 'lang' && m.lang === 'en');
    await until('the overlay hears of it', (m) => m.type === 'ui' && m.msg?.kind === 'lang' && m.msg.lang === 'en');
    await until('the guide comes back in English', (m) => state(m) && m.msg.appLang === 'en');
    await until('the menu too', (m) => /Open Panel/.test(menuText(m) || ''));
    for (let i = 0; i < 50 && !fs.existsSync(settings); i++) await new Promise((r) => setTimeout(r, 100));
  });
  assert.equal(JSON.parse(read(settings)).appLang, 'en', 'kept in the settings');
  await run(async ({ until, say }) => {
    say({ type: 'ob_hello', from: 'onboarding' });
    assert.equal((await until('the state after a restart', state)).msg.appLang, 'en', 'still English after a restart');
    say({ type: 'menu', id: 'applang:pt-BR' });
    await until('back to Portuguese from the panel', (m) => state(m) && m.msg.appLang === 'pt-BR');
  });
  // Someone who used the app before the choice existed.
  const old = JSON.parse(read(settings)); delete old.appLang; fs.writeFileSync(settings, JSON.stringify(old));
  await run(async ({ until, say }) => {
    say({ type: 'ob_hello', from: 'onboarding' });
    assert.equal((await until('the state with older settings', state)).msg.appLang, 'pt-BR');
  });
} finally { fs.rmSync(home, { recursive: true, force: true }); }

console.log('i18n tests: passed');
process.exit(0);
