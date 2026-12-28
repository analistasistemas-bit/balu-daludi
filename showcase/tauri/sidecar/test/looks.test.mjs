import assert from 'node:assert/strict';
import '../i18n.mjs'; // $t and $k, which the windows' lists use
import { spawn } from 'node:child_process';
import fs, { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_VOICE } from '../fish.mjs';
import { APP_FOLDER } from '../identity.mjs';

// The pickers offer the eight mascots (Balu first, the default); the older looks still work for whoever saved one.
const src = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/\r\n/g, '\n'); // LF lines, also from a Windows checkout
const side = src('../sidekick.mjs'), guide = src('../../../onboarding/onboarding.js'), panelSrc = src('../../../panel/panel.js');
const list = (name) => [...side.slice(side.indexOf(`const ${name} = [`), side.indexOf('];', side.indexOf(`const ${name} = [`))).matchAll(/\['(\w+)', '([^']+)', (DEFAULT_VOICE|'(\w+)')\]/g)];
const looks = list('LOOKS'), old = list('OLD_LOOKS');
const MASCOTS = ['jarvis', 'hexa', 'anel', 'bit', 'tuba', 'mangue', 'orbita', 'holo'];
const LABELS = ['Balu', 'Hexa', 'Anel', 'Bit', 'Tuba', 'Mangue', 'Órbita', 'Holo'];
const OLD = ['glayos', 'ultren', 'sarah', 'adrian', 'rita'];
assert.deepEqual(looks.map((m) => m[1]), MASCOTS, 'Balu first (the default), then the other mascots');
assert.deepEqual(looks.map((m) => m[2]), LABELS);
assert.deepEqual(old.map((m) => m[1]), OLD, 'the older looks are kept, out of the pickers');
const voices = Object.fromEntries([...looks, ...old].map((m) => [m[1], m[4] ?? null]));
assert.equal(DEFAULT_VOICE, '2680da81de8348a68e1f4dbaa79272f1');
assert.equal(voices.jarvis, 'e13fa398a7f445a685316a3de6089ce7', 'Balu keeps his voice');
const KNOWN = ['e13fa398a7f445a685316a3de6089ce7', '933563129e564b19a115bedd57b7406a', 'bf322df2096a46f18c579d0baa36f41d', '84aadb575ed74e9aa44ba7ab8619d1a1', '06cfdb3653a4496983d6ad77f98cc184', 'ee885900b0874d12b1c3439d1e56cc95'];
for (const [id, v] of Object.entries(voices)) assert.ok(KNOWN.includes(v), `${id} speaks with one of the app's voices`);
assert.ok(!/config\.fishVoice/.test(side), 'a saved fishVoice (the old JARVIS default) is never used');
// The older looks keep their own voices.
assert.equal(voices.sarah, '933563129e564b19a115bedd57b7406a');
assert.equal(voices.adrian, 'bf322df2096a46f18c579d0baa36f41d');
assert.equal(voices.rita, '84aadb575ed74e9aa44ba7ab8619d1a1');
assert.equal(voices.ultren, '06cfdb3653a4496983d6ad77f98cc184');
assert.equal(voices.glayos, 'ee885900b0874d12b1c3439d1e56cc95');
// No look is called Jarvis, anywhere it's shown.
const hostNames = src('../../../jarvis/host.js').match(/const NAMES = (\{[^}]*\})/);
assert.ok(hostNames, 'host.js names the looks');
const names = new Function(`return ${hostNames[1]}`)();
assert.deepEqual(Object.keys(names).filter((id) => MASCOTS.includes(id)), MASCOTS, 'host.js names every mascot');
for (const label of [...looks, ...old].map((m) => m[2]).concat(Object.values(names))) assert.ok(!/jarvis/i.test(label), `no look shows as Jarvis (${label})`);
// Both pickers (the setup guide and Settings' preview) list exactly the eight mascots.
const pairs = (text, re) => [...text.match(re)[1].matchAll(/\['(\w+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]);
const want = MASCOTS.map((id, i) => [id, LABELS[i]]);
assert.deepEqual(pairs(guide, /const LOOKS = (\[\[.*?\]\]),/), want, 'the setup guide offers the eight mascots');
assert.deepEqual(pairs(panelSrc, /looks: (\[\[.*?\]\]),/), want, 'Settings (preview) offers the eight mascots');
for (const id of OLD) assert.ok(!guide.includes(`['${id}',`) && !panelSrc.includes(`['${id}',`), `${id} is not in a picker`);
assert.match(side, /looks: LOOKS\.map\(\(\[id, label\]\) => \[id, label\]\)/, 'Settings lists the pickable looks only');
// Each mascot greets you in its voice when picked, with the words Settings and the setup guide show.
{
  const obj = (text, name) => new Function(`return ${text.match(new RegExp(`const ${name} = (\\{[^}]*\\})`))[1]}`)();
  const said = obj(side, 'LOOK_GREETINGS');
  assert.deepEqual(Object.keys(said), MASCOTS, 'a greeting for every mascot');
  assert.deepEqual(obj(panelSrc, 'QUIPS'), said, 'Settings shows the spoken greeting');
  assert.deepEqual(obj(guide, 'LOOK_QUIPS'), said, 'the setup guide shows the spoken greeting');
  const set = side.slice(side.indexOf('function setLook('), side.indexOf('\n}\n', side.indexOf('function setLook(')));
  assert.match(set, /if \(changed && VOICE_ON\(\) && !busy\)/, 'only for a new look, with voice on, and not over a reply');
  assert.match(set, /v\.say\(\$t\(LOOK_GREETINGS\[l\]\)\)/);
  // Each talks its own way, in the full prompt and in Lite mode, and the prompt names every look.
  assert.deepEqual(Object.keys(obj(side, 'LOOK_STYLE')), [...MASCOTS, ...OLD], 'a talking style for every look, old ones too');
  assert.deepEqual(Object.keys(obj(side, 'LOOK_BODY')), [...MASCOTS, ...OLD], 'a description of every look, old ones too');
  assert.match(side, /Personality: \$\{talkStyle\(config, LOOK_STYLE\[config\.look\] \?\? LOOK_STYLE\.jarvis, userName\)\}/, 'the look sets the style unless the user wrote a personality (Assistente)');
  assert.match(side, /style: talkStyle\(config, LOOK_STYLE\[config\.look\], userName\)/);
  assert.match(side, /your name and your voice: \$\{LOOKS\.slice\(0, -1\)/);
}

// The characters draw at every size without throwing, inside their area, and the sprites are well formed.
const warns = [];
globalThis.window = { Jarvis: {} };
const warn = console.warn; console.warn = (m) => warns.push(m);
new Function(src('../../../jarvis/people.js'))();
console.warn = warn;
assert.deepEqual(warns, [], 'every sprite row is half or whole width');
const P = window.Jarvis.people, M = window.Jarvis.mascots;
assert.deepEqual(Object.keys(M), MASCOTS, 'a drawing for every mascot');
for (const id of OLD) assert.ok(P[id], `${id} still draws (for whoever saved it)`);
const th = () => 0.5;
const STATES = [{}, { mode: 'talk', voice: 0.9 }, { mode: 'listen', heard: 0.6 }, { mode: 'think' }, { sleepy: 1 }, { happy: 1 }, { open: 0 }, { dizzy: 1 }, { act: 'hype', actA: 0.2 }, { act: 'upset', actA: 0.1 }];
const base = () => ({ t: 1, dt: 0.016, mode: null, voice: null, act: null, actA: 0, open: 1, look: [0.5, -0.3], vx: 0, sq: 0, wide: 0, dizzy: 0, happy: 0, sleepy: 0, mouth: null, brow: null, arms: 0, hands: [[-1, 0.6], [1, 0.6]], spin: 0 });
const draw = (who, size, state) => {
  const cells = [];
  const k = { put: (x, y, l) => { assert.ok(Number.isInteger(x) && Number.isInteger(y) && l >= 0 && l <= 4, `${who} ${size} cell`); cells.push([x, y, l]); }, L: 4, th };
  const st = { ...base(), ...state }, D = M[who] ?? P[who];
  if (size === 'cursor') D.cursor(k, 50, 50, 46, 43, st); else D.body(k, 50, 50, size === 'small' ? 6.4 : 12.75, st);
  return cells;
};
// ken: Ken Kai, on the About page (drawn the same way, though not a look you can pick).
for (const who of [...MASCOTS, ...OLD, 'ken']) for (const size of ['default', 'small', 'cursor']) for (const state of STATES) {
  const cells = draw(who, size, state);
  assert.ok(cells.length > 40, `${who} ${size} draws`);
  const span = Math.max(...cells.map(([x]) => x)) - Math.min(...cells.map(([x]) => x));
  assert.ok(span < (size === 'default' ? 40 : 24), `${who} ${size} stays its size (${span})`);
}
// Each mascot shows what it's doing: listening, speaking, thinking and paused all look different from each other.
for (const who of MASCOTS) for (const size of ['default', 'small']) {
  const seen = new Map();
  for (const [name, state] of [['listening', { mode: 'listen', heard: 0.6 }], ['speaking', { mode: 'talk', voice: 0.9 }], ['thinking', { mode: 'think' }], ['paused', { sleepy: 1 }]]) {
    const key = JSON.stringify(draw(who, size, state).sort((p, q) => p[0] - q[0] || p[1] - q[1]));
    assert.ok(!seen.has(key), `${who} ${size}: ${name} looks different from ${seen.get(key)}`);
    seen.set(key, name);
  }
}
assert.ok(!looks.some((m) => m[1] === 'ken'), 'Ken is not a pickable look');

// The real sidecar, with a fresh home: Balu on a new install; a picked mascot, or an older look saved before, is kept
// after a restart; a look that's gone becomes Balu.
{
  const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-looks-')));
  const data = path.join(home, 'data'), file = path.join(data, APP_FOLDER, 'Data', 'settings.json');
  const run = async (work) => {
    const env = { ...process.env, HOME: home, USERPROFILE: home, JARVIS_DATA_DIR: data };
    for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$/.test(k)) delete env[k];
    const child = spawn(process.execPath, [SIDEKICK], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], waiters = [];
    let buf = '', err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        out.push(m);
        for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
      }
    });
    const next = (pred, what, from) => {
      const seen = out.slice(from).find(pred);
      if (seen) return Promise.resolve(seen);
      return new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error(`timed out waiting for ${what}\nstderr:\n${err.slice(-2000)}`)), 20000);
        waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
      });
    };
    const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
    const s = {
      send,
      async guide() { const from = out.length; send({ type: 'ob_hello', from: 'onboarding' }); return (await next((m) => m.type === 'onboard' && m.msg?.kind === 'state', 'guide state', from)).msg; },
      async panel() { const from = out.length; send({ type: 'panel_open' }); return (await next((m) => m.type === 'panel' && m.msg?.kind === 'state', 'panel state', from)).msg.state; },
    };
    try { await work(s); } finally { child.stdin.end(); child.kill(); await new Promise((r) => (child.exitCode != null ? r() : child.once('exit', r))); }
  };
  const savedLook = async (want) => {
    for (let i = 0; i < 200; i++) { try { if (JSON.parse(fs.readFileSync(file, 'utf8')).look === want) return; } catch {} await new Promise((r) => setTimeout(r, 50)); }
    assert.fail(`the look ${want} was not saved`);
  };
  try {
    await run(async (s) => {
      assert.equal((await s.guide()).look, 'jarvis', 'a new install starts as Balu (setup guide)');
      const p = await s.panel();
      assert.equal(p.look, 'jarvis'); assert.equal(p.name, 'Balu', 'and is called Balu');
      assert.deepEqual(p.looks, want, 'Settings offers exactly the eight mascots');
      s.send({ type: 'ob_look', look: 'hexa' });
      await savedLook('hexa');
    });
    await run(async (s) => {
      const p = await s.panel();
      assert.equal(p.look, 'hexa', 'a picked mascot is kept after a restart'); assert.equal(p.name, 'Hexa');
      assert.equal((await s.guide()).look, 'hexa');
    });
    // An older look, saved before this version: still worn, still named, still out of the pickers.
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...cfg, look: 'glayos' }));
    await run(async (s) => {
      const p = await s.panel();
      assert.equal(p.look, 'glayos', 'a saved older look is kept'); assert.equal(p.name, 'GlayOS');
      assert.deepEqual(p.looks, want, 'and still not offered in the picker');
    });
    fs.writeFileSync(file, JSON.stringify({ ...cfg, look: 'anime' }));
    await run(async (s) => { assert.equal((await s.panel()).look, 'jarvis', 'a look that is gone becomes Balu'); });
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
}
console.log('looks tests: passed');

// Regression: a selected stage canvas showed as a grey box around Jarvis (WebKit tints selected canvases).
assert.match(src('../../../desktop.html'), /canvas \{[^}]*-webkit-user-select: none; user-select: none;[^}]*\}/);

// Regression: after a drawing the Sidekick stopped following the cursor and hopped away from it instead.
{
  const agent = src('../../../jarvis/agent.js'), rel = agent.slice(agent.indexOf('async release()'), agent.indexOf('place: (x, y) =>'));
  assert.match(agent, /pen\.follow = !!station\.byCursor/, 'take() remembers whether it was following the cursor');
  assert.match(rel, /if \(pen\.follow && presence\.ptr\) station\.byCursor = presence\.ptr\.slice\(\)/, 'release() goes back to following');
}

// The bubbles, tags and step list draw with glass.js, so the overlay loads it before them.
{
  const page = src('../../../desktop.html'), at = (f) => page.indexOf(`jarvis/${f}`);
  assert.ok(at('glass.js') > 0 && at('glass.js') < at('agent.js') && at('glass.js') < at('agent-cards.js'), 'desktop.html loads glass.js before agent.js and agent-cards.js');
}

// Regression: the hands trailed behind the body when it moved fast (they sprang after screen points, not body ones).
{
  const kit = src('../../../jarvis/10-dither.js');
  assert.match(kit, /spring\(h\.o, tg\[0\] \* R, tg\[1\] \* R/, 'hands spring in the body\'s own space');
  assert.match(kit, /h\.y = m\.y \+ oy \+ h\.o\.y/, 'and ride its hop once');
  assert.match(kit, /lerp\(sx, bx \+ h\.o\.x, arms\)/, 'hands are drawn from where the body is drawn');
}

// Regression: the cheer (hype) stuttered on the characters: the kit's hop plus one of their own at another rate.
for (const who of OLD) {
  const tops = new Set();
  for (const actA of [0, 0.1, 0.2, 0.3, 0.45]) {
    let top = Infinity;
    const st = { t: 1, mode: null, voice: null, act: 'hype', actA, open: 1, look: [0, 0], vx: 0, sq: 0, wide: 0, dizzy: 0, happy: 1, sleepy: 0, mouth: null, brow: null };
    P[who].body({ put: (x, y) => { top = Math.min(top, y); }, L: 4, th }, 50, 50, 12.75, st);
    tops.add(top);
  }
  assert.equal(tops.size, 1, `${who} doesn't hop on its own while cheering (the kit moves it)`);
}

// Balu ('jarvis') is the default look, and a saved look that's gone (the old blob, 'classic', or 'anime') becomes Balu.
assert.match(side, /const DEFAULT_LOOK = 'jarvis';/);
assert.match(side, /look: DEFAULT_LOOK, introDone/, 'a fresh install starts as Balu');
assert.match(side, /if \(!lookOf\(config\.look\)\) config\.look = DEFAULT_LOOK;/, 'a gone look falls back to Balu');
assert.ok(!/'anime'|Anime Girl/.test(side + guide + src('../../../panel/panel.js') + src('../../../jarvis/host.js') + src('../../../jarvis/people.js')), 'Anime Girl is gone');
assert.equal(window.Jarvis.people.anime, undefined);
