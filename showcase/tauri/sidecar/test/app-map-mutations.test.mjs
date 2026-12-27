// What would make the map lie: an option on another tab or gone, a name changed in one language, a title or a page with
// another name, two tabs trading names. Each one alone fails the quick lock (app-map.test.mjs), and reading the screens
// again says exactly what moved. On copies of the app, in the light mode (the everyday situation only).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diff, ROOT, sources } from '../../scripts/app-map.mjs';
import { chrome } from './chromewindow.mjs';
import { build } from './mapwalk.mjs';

const swap = (a, b) => (s) => s.replace(a, () => b);
const M = [
  ['an option goes to another tab', 'panel/panel.js', (s) => { const l = s.split('\n'), [w] = l.splice(l.findIndex((x) => x.includes("act('wakeword'), 'wakeword'")), 1); l.splice(l.findIndex((x) => x.includes("'mutetalk') : null,")), 0, w); return l.join('\n'); },
    'A', [/^gone: panel\|listening\|tab-handsfree\|wakeword /m, /^new: panel\|listening\|tab-talking\|wakeword \(Listening > Talking > Wake word\)/m]],
  ['an option leaves the panel', 'panel/panel.js', (s) => s.split('\n').filter((x) => !x.includes("'learnskills') : null")).join('\n'), 'A', [/^gone: panel\|general\|\|learnskills /m]],
  ['a title has another name', 'panel/panel.js', swap("sc.talk ? group($t('Talk')", "sc.talk ? group($t('Skills')"), 'A', [/panel\|shortcuts\|\|.*(Shortcuts > Skills|Skills)/m]],
  ['a page of the big window has another name', 'dashboard/dashboard.js', swap("chat: { label: $k('Conversation')", "chat: { label: $k('Messages')"), 'A', [/^dash\|chat\|\| en: "[^"]*Conversation" -> "[^"]*Messages"/m]],
  ['an option has another name in Portuguese', 'i18n/pt-BR.js', swap('"Wake word": "Palavra de ativação"', '"Wake word": "Palavra mágica"'), 'B', [/wakeword pt: "[^"]*Palavra de ativação" -> "[^"]*Palavra mágica"/m]],
  ['a tab has another name in Portuguese', 'i18n/pt-BR.js', swap('"Hands-free": "Mãos livres"', '"Hands-free": "Sem as mãos"'), 'B', [/^panel\|listening\|tab-talking\| pt: "Escuta > Falar" -> "Escuta > Sem as mãos"/m]],
  ['two tabs trade names', 'panel/panel.js', swap("[['talking', $t('Talking')], ['handsfree', $t('Hands-free')]]", "[['talking', $t('Hands-free')], ['handsfree', $t('Talking')]]"), 'B', [/^panel\|listening\|tab-talking\| en: "Listening > Talking" -> "Listening > Hands-free"/m]],
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balu-map-')), copy = (n) => {
  const to = path.join(tmp, n);
  for (const d of ['i18n', 'panel', 'dashboard', 'jarvis', 'onboarding', 'brand', 'tauri/scripts']) fs.cpSync(path.join(ROOT, d), path.join(to, d), { recursive: true });
  fs.mkdirSync(path.join(to, 'tauri/sidecar')); fs.copyFileSync(path.join(ROOT, 'tauri/sidecar/sidekick.mjs'), path.join(to, 'tauri/sidecar/sidekick.mjs'));
  return to;
};
const change = (root, [name, f, fn]) => { const file = path.join(root, f), was = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), is = fn(was); assert.notEqual(is, was, `${name}: ${f} still has what this changes`); fs.writeFileSync(file, is); return () => fs.writeFileSync(file, was); };
try {
  // Alone, each one changes the fingerprint of its own file and nothing else's; Windows line ends change none.
  const one = copy('one'), before = await sources(one);
  for (const m of M) { const back = change(one, m), after = await sources(one); assert.deepEqual(Object.keys(before).filter((k) => before[k] !== after[k]), [m[1]], `${m[0]}: the quick lock sees it`); back(); }
  const crlf = path.join(one, 'panel/panel.js'); fs.writeFileSync(crlf, fs.readFileSync(crlf, 'utf8').replace(/\n/g, '\r\n'));
  assert.deepEqual(await sources(one), before, 'a checkout with Windows line ends is the same app');

  const b = await chrome();
  if (b) {
    await b.close();
    const light = (root) => build(root, { launch: chrome, light: true }), base = await light(ROOT);
    for (const g of ['A', 'B']) {
      const root = copy(g), ms = M.filter((m) => m[3] === g); for (const m of ms) change(root, m);
      const d = diff(base, await light(root), Infinity).join('\n');
      for (const [name, , , , lines] of ms) for (const re of lines) assert.match(d, re, `${name}: the map says so`);
    }
  }
  console.log(`app-map mutations: ${M.length} caught${b ? '' : ' (fingerprints only)'}`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(0);
