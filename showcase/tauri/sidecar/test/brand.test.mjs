// Daludi's look: the logo that opens daludi.com.br (panel header and setup guide), the colours (WCAG AA contrast for
// every text pair the pages use), the Sora and Inter fonts with their licences, the app and menu bar icons and the DMG
// background. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SAFE, checkLink } from '../safety.mjs';

const show = new URL('../../../', import.meta.url);
const at = (p) => new URL(p, show);
const read = (p) => fs.readFileSync(at(p), 'utf8');
const bytes = (p) => fs.readFileSync(at(p));

// ---------- the logo opens exactly https://www.daludi.com.br, through open_link (safety.mjs checkLink) ----------
const URL_ = 'https://www.daludi.com.br';
assert.equal(checkLink(URL_).level, SAFE, 'checkLink rates the Daludi site safe, so open_link opens it');
for (const [page, js, img] of [['panel/index.html', 'panel/panel.js', 'daludi-simbolo.png'], ['onboarding/index.html', 'onboarding/onboarding.js', 'daludi-logo-horizontal.png']]) {
  const html = read(page), code = read(js);
  const btn = html.match(/<button class="brand" type="button" id="brand" aria-label="Daludi website"><img src="\.\.\/brand\/([\w.-]+)" alt="" width="\d+" height="\d+"><\/button>/);
  assert.ok(btn, `${page}: the logo is a labelled button`);
  assert.equal(btn[1], img, `${page}: shows ${img}`);
  assert.equal(code.match(/const DALUDI_URL = '([^']*)'/)?.[1], URL_, `${js}: the logo's address is exactly ${URL_}`);
  assert.match(code, /\$\('brand'\)\.addEventListener\('click', \(\) => send\(\{ type: 'open_link', url: DALUDI_URL \}\)\);/, `${js}: a click opens it like the other links`);
}
for (const f of ['daludi-logo-horizontal.png', 'daludi-simbolo.png']) {
  const b = bytes(`brand/${f}`);
  assert.ok(b.length < 10_000, `${f} is a small, optimised copy`);
  assert.ok(b[25] === 6 || (b[25] === 3 && b.includes(Buffer.from('tRNS'))), `${f} keeps transparency (RGBA, or a palette with alpha)`);
}
assert.match(read('tauri/build.sh'), /cp -R [^\n]*\.\.\/brand [^\n]*dist\/$/m, 'build.sh ships the brand folder');
assert.match(read('../THIRD_PARTY_NOTICES.md'), /Daludi name and logo[\s\S]*trademarks of Daludi[\s\S]*not licensed under the AGPL-3\.0/, 'the trademark note');

// ---------- colours: Daludi's dark theme, AA contrast ----------
const css = read('onboarding/onboarding.css');
const root = Object.fromEntries([...css.match(/:root \{([^}]*)\}/)[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(([, k, v]) => [k, v.toLowerCase()]));
assert.deepEqual(
  [root.bg, root.panel, root.accent, root['accent-lo'], root['line-hot'], root.ink, root['ink-3'], root.line],
  ['#050505', '#11151a', '#00f5c4', '#00c2a8', '#00a38c', '#e6f1f0', '#8fa3a1', '#1f2a33'],
  'the palette from marca.md',
);
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
assert.equal(Math.round(contrast('#000000', '#ffffff') * 10) / 10, 21, 'the formula');
const v = (n) => root[n] ?? n;
// [text, background]: body text, quiet text, links and labels in the accent, and dark labels on accent fills.
const PAIRS = [
  ['ink', 'bg'], ['ink', 'panel'], ['ink-2', 'bg'], ['ink-2', 'panel'], ['ink-3', 'bg'], ['ink-3', 'panel'],
  ['ink', '#0b0f14'], ['ink', '#1a1f24'], ['ink-3', '#0b0f14'], ['ink-2', '#1a1f24'],
  ['accent', 'bg'], ['accent', 'panel'], ['accent', '#08261f'], ['accent', '#0b3a30'], ['accent-hi', 'panel'],
  ['accent-ink', 'accent'], ['accent-ink', 'accent-hi'], ['accent-ink', 'accent-lo'], ['accent-ink', 'danger'],
  ['danger', 'bg'], ['danger', 'panel'], ['ink', '#08261f'],
];
for (const [fg, bg] of PAIRS) {
  const r = contrast(v(fg), v(bg));
  assert.ok(r >= 4.5, `${fg} (${v(fg)}) on ${bg} (${v(bg)}): ${r.toFixed(2)}:1, AA needs 4.5:1`);
}
// Nothing left from the old teal theme (its fills were remapped to the ones checked above).
for (const f of ['onboarding/onboarding.css', 'panel/panel.css']) {
  assert.ok(!/#78ffe2|#051214|#071a1c|rgba\(120, 255, 226/i.test(read(f)), `${f}: no colour left from the old teal theme`);
}

// ---------- fonts: Sora (headings) and Inter (text), woff2 with their OFL texts and credits ----------
const notices = read('../THIRD_PARTY_NOTICES.md');
for (const [family, file, ofl] of [['Sora', 'sora.woff2', 'OFL-Sora.txt'], ['Inter', 'inter.woff2', 'OFL-Inter.txt']]) {
  const b = bytes(`onboarding/fonts/${file}`);
  assert.equal(b.subarray(0, 4).toString('latin1'), 'wOF2', `${file} is woff2`);
  assert.ok(b.length > 10_000 && b.length < 120_000, `${file} is bundled, subset`);
  assert.match(read(`onboarding/fonts/${ofl}`), /SIL Open Font License, Version 1\.1/, `${ofl}: the licence`);
  assert.match(css, new RegExp(`@font-face \\{\\s*font-family: "${family}";\\s*src: url\\("fonts/${file}"\\)`), `onboarding.css declares ${family}`);
  assert.ok(notices.includes(`[${family}](`) && notices.includes(ofl), `THIRD_PARTY_NOTICES credits ${family} and points at ${ofl}`);
}
assert.match(css, /--display: "Sora"/, 'headings in Sora');
assert.match(css, /--sans: "Inter", "Jarvis Arabic"/, 'text in Inter, Arabic letters after it');
assert.match(css, /body \{[^}]*font: 400 12px\/1\.55 var\(--sans\)/, 'the body reads in Inter');
// Monospace only where it's a command; the overlay (desktop.html) still draws with Doto and Martian Mono, so they stay.
for (const f of ['onboarding/onboarding.css', 'panel/panel.css']) {
  for (const line of read(f).split('\n').filter((l) => l.includes('var(--mono)'))) assert.match(line, /cmd/, `${f}: monospace only for commands: ${line.trim()}`);
}
for (const f of ['doto.woff2', 'martian-mono.woff2', 'OFL-Doto.txt', 'OFL-MartianMono.txt']) assert.ok(fs.existsSync(at(`onboarding/fonts/${f}`)), `${f} stays: desktop.html uses it`);
assert.ok(read('desktop.html').includes('onboarding/fonts/doto.woff2') && read('desktop.html').includes('onboarding/fonts/martian-mono.woff2'), 'desktop.html still loads them');

// ---------- icons: the app icon set and the menu bar template ----------
const png = (p) => { const b = bytes(p); assert.equal(b.subarray(1, 4).toString('latin1'), 'PNG', `${p} is a PNG`); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; };
const ICONS = 'tauri/src-tauri/icons/';
const SIZES = { '32x32.png': 32, '64x64.png': 64, '128x128.png': 128, '128x128@2x.png': 256, 'icon.png': 512, 'StoreLogo.png': 50, 'tray-template.png': 18, 'tray-template@2x.png': 36 };
for (const n of [30, 44, 71, 89, 107, 142, 150, 284, 310]) SIZES[`Square${n}x${n}Logo.png`] = n;
for (const [f, n] of Object.entries(SIZES)) {
  const [w, h, type] = png(ICONS + f);
  assert.deepEqual([w, h], [n, n], `${f} is ${n}×${n}`);
  assert.equal(type, 6, `${f} has an alpha channel`);
}
assert.equal(bytes(`${ICONS}icon.icns`).subarray(0, 4).toString('latin1'), 'icns', 'icon.icns');
assert.ok(bytes(`${ICONS}icon.icns`).includes(Buffer.from('ic10')), 'icon.icns has the 1024 px picture');
assert.deepEqual([...bytes(`${ICONS}icon.ico`).subarray(0, 4)], [0, 0, 1, 0], 'icon.ico');
// The menu bar icon: 36×36 RGBA (18 pt at 2x), black with alpha only, so macOS can tint it as a template.
const tray = bytes(`${ICONS}tray-template@2x.rgba`);
assert.equal(tray.length, 36 * 36 * 4, 'the raw menu bar icon is 36×36 RGBA');
let ink = 0;
for (let i = 0; i < tray.length; i += 4) { assert.ok(tray[i] === 0 && tray[i + 1] === 0 && tray[i + 2] === 0, 'black only'); ink += tray[i + 3] > 128; }
assert.ok(ink > 300 && ink < 1000, `the symbol fills part of the square (${ink} px)`);
const main = read('tauri/src-tauri/src/main.rs');
assert.match(main, /const TRAY_RGBA: &\[u8\] = include_bytes!\("\.\.\/icons\/tray-template@2x\.rgba"\);/, 'main.rs embeds it');
assert.match(main, /tauri::image::Image::new\(TRAY_RGBA, TRAY_PX, TRAY_PX\)/);
assert.match(main, /const TRAY_PX: u32 = 36;/);
assert.match(main, /tray = tray\.icon\(tray_image\(\)\)\.icon_as_template\(true\);/, 'as a template image on macOS');

// ---------- the DMG background: 660×400 and a 1320×800 @2x layer, like the window in tauri.macos.conf.json ----------
const tiff = bytes('tauri/src-tauri/dmg/background.tiff');
const le = tiff.subarray(0, 2).toString('latin1') === 'II';
const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o)), u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
const layers = [];
for (let ifd = u32(4); ifd; ) {
  const n = u16(ifd), tags = {};
  for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12, type = u16(e + 2); tags[u16(e)] = type === 3 ? u16(e + 8) : u32(e + 8); }
  layers.push([tags[256], tags[257]]);
  ifd = u32(ifd + 2 + n * 12);
}
assert.deepEqual(layers, [[660, 400], [1320, 800]], 'background.tiff: 1x and 2x layers');
const dmg = JSON.parse(read('tauri/src-tauri/tauri.macos.conf.json')).bundle.macOS.dmg;
assert.deepEqual([dmg.windowSize.width, dmg.windowSize.height], [660, 400], 'the DMG window matches it');
assert.ok(!/sidekick|jarvis/i.test(tiff.toString('latin1')), 'no old name in its metadata');

console.log('brand tests: passed');
