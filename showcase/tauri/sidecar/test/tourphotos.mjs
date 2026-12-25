// The pictures of the guided tour's steps in the big window, at its smallest size, in both languages. Not a test:
//   node tourphotos.mjs <dir> [menu…]        (all the big window's menus when none is named)
// They go in <dir>/<menu>/, one for each state that looks different on that step: 01-numeros-used-pt.png is the step's place in
// its menu, its name, the state (tourstates.mjs) and the language. And one sheet per menu and language with all of them, step by
// step: folha-g-inicio-pt.png. A step whose card never comes is written at the end, and the run fails.
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LANGS, T, WIDE, done, open, runAll } from './tourpage.mjs';
import { through } from './tourbig.mjs';
import { BIG_MENUS, STATES } from './tourstates.mjs';

const [dir, ...asked] = process.argv.slice(2), all = BIG_MENUS.map((m) => m.id);
if (!dir || asked.some((x) => !all.includes(x))) { console.error(`node tourphotos.mjs <dir> [${all.join(' | ')}]`); process.exit(1); }
process.umask(0o002);
const save = (file, data) => { writeFileSync(file, data); chmodSync(file, 0o664); };

// The sheet: 2896 px wide, three to a line, and more when it would be too tall for one picture.
async function sheet(file, lang, shots) {
  const WIDTH = 2896, GAP = 16, NAME = 34, lines = (n) => Math.ceil(shots.length / n) * ((WIDTH - GAP * (n + 1)) / n * (WIDE.height / WIDE.width) + NAME + GAP);
  let n = 3; while (lines(n) > 15900) n++;
  const { page } = await open('dashboard/index.html', `lang=${lang}`, { width: WIDTH, height: 800 });
  await page.goto('about:blank'); // away from the app's page and what it may load
  await page.setContent(`<style>body{margin:0;padding:${GAP}px;background:#e8e8e8;font:20px/${NAME}px sans-serif;display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:${GAP}px;box-sizing:border-box}figure{margin:0}img{display:block;width:100%}</style>`);
  for (const x of shots) await page.evaluate(async ([name, data]) => { const f = document.createElement('figure'), i = new Image(); i.src = `data:image/png;base64,${data}`; await i.decode(); f.append(name, i); document.body.append(f); }, [x.name, x.png.toString('base64')]);
  save(file, await page.screenshot({ fullPage: true }));
  await done(page);
}

const count = {};
const jobs = (asked.length ? asked : all).flatMap((menu) => LANGS.map((lang) => async () => {
  const to = path.join(dir, menu), order = T.steps.filter((s) => s.menu === menu).map((s) => s.id), shots = [];
  mkdirSync(to, { recursive: true }); chmodSync(to, 0o2775);
  for (const [state, query] of Object.entries(STATES[menu])) {
    await through(lang, WIDE, [menu], `${menu}, ${state}`, query, { shoot: async (page, s) => {
      const png = await page.screenshot(), at = order.indexOf(s.id);
      if (shots.some((x) => x.at === at && x.png.equals(png))) return; // the same as in a state before
      const name = `${String(at + 1).padStart(2, '0')}-${s.id.replace(/^grande-/, '')}-${state}`;
      save(path.join(to, `${name}-${lang}.png`), png); shots.push({ at, name, png });
    } });
  }
  shots.sort((a, b) => a.at - b.at);
  await sheet(path.join(to, `folha-${menu}-${lang}.png`), lang, shots);
  count[`${menu} ${lang}`] = shots.length;
}));
await runAll(jobs);
console.log(Object.entries(count).map(([k, n]) => `${k}: ${n}`).join('\n'));
