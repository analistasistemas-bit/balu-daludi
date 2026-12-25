// The states of the Shortcuts menu of the guided tour, for the test that checks its card in a real browser
// (tutorial-layout-shortcuts.test.mjs on a Mac, …-shortcuts-pc on the others). The walk through them is tourmenu.mjs.
import { CONDS, model, on } from './tourlistening.mjs';
import { walker } from './tourmenu.mjs';
import { both } from './tourpage.mjs';

// The page as the app draws it on each system: the keys it comes with there, or the commands to bind where no app may hold any.
const KEYS = {
  mac: { talk: 'Control+Option', write: 'Option+Command', highlight: 'Control+Command', summon: 'Control+Option+S', snap: 'Control+Option+A', list: 'Control+Option+L', pause: 'Control+Option+M' },
  windows: { talk: 'Ctrl+Alt', write: 'Ctrl+Shift', summon: 'Ctrl+Alt+S', snap: 'Ctrl+Alt+A', list: 'Ctrl+Alt+L', pause: 'Ctrl+Alt+M' },
};
KEYS.linux = KEYS.windows;
const id = (keys) => keys.toLowerCase();
const page = (computer, voice, mode, { change = {}, conds = {} } = {}) => {
  const k = { ...KEYS[computer], ...change }, mac = computer === 'mac', pairs = mac ? ['Control+Option', 'Option+Command', 'Control+Command', 'Control+Shift', 'Option+Shift'] : ['Ctrl+Alt', 'Ctrl+Shift'];
  const said = Object.fromEntries(Object.entries(k).filter(([, x]) => x).map(([n, x]) => [n, x.replaceAll('+', ' + ')])), s = on(computer, { keys: said.talk, pauseKeys: said.pause ?? null, ...voice }, mode);
  return { ...s, bind: null,
    shortcuts: { talk: { value: id(k.talk), pairs: pairs.map((x) => [id(x), x]) }, keys: ['summon', 'snap', 'list', 'pause'].filter((n) => n !== 'snap' || conds.snap !== false).map((n) => ({ id: n, words: k[n] || both('No keys') })),
      highlight: mac ? { value: k.highlight ? id(k.highlight) : null, words: k.highlight || null, note: !k.highlight ? both('{0} and Option + Shift are both taken by your other keys, so highlighting is off.', 'Control + Command')
        : k.highlight === 'Control+Command' ? both('Hold {0} and circle part of the screen.', 'Control + Command') : both('{0} are your {1} keys, so highlighting uses {2}.', 'Control + Command', both('talk'), 'Option + Shift') } : null },
    writeKeys: { value: k.write ? id(k.write) : 'off', pairs: pairs.filter((x) => x !== k.talk).map((x) => [id(x), x]) },
    tour: { ...s.tour, keys: said, conds: { ...CONDS, circle: mac, hotkeys: true, ...conds } } };
};
const wayland = (voice) => { const s = on('linux', voice); return { ...s, shortcuts: null, writeKeys: null, tour: { ...s.tour, conds: { ...s.tour.conds, snap: false, circle: false, hotkeys: false } } }; };
const PC = ['falar', 'escrever', 'mostrar', 'area', 'lista', 'pausar'], MAC = ['falar', 'destacar', ...PC.slice(1)], COPY = ['falar', 'mostrar', 'perguntar', 'lista', 'painel'].map((x) => `comando-${x}`);
const NO_AI = { providers: [], model: null }; // with the voice off as well, to go through both at once
export const KEYBOARD = {
  mac: [page('mac'), MAC],
  macoff: [{ ...page('mac', { on: false }), ...NO_AI }, MAC],
  macpaused: [page('mac', { paused: true }), MAC],
  // Talk and Type to me have the two pairs circling can use; nothing opens the text box; nothing pauses.
  mactaken: [page('mac', {}, 'classic', { change: { talk: 'Control+Command', write: 'Option+Shift', highlight: '', pause: '' } }), MAC],
  macmoved: [page('mac', {}, 'classic', { change: { talk: 'Control+Command', write: '', highlight: 'Option+Shift' } }), MAC],
  live: [page('mac', {}, 'live'), MAC],
  livepaused: [page('mac', { paused: true }, 'live'), MAC],
  livenokey: [{ ...page('mac', {}, 'live'), geminiKey: false }, MAC],
  win: [page('windows', {}, 'classic', { conds: { circle: true } }), PC],
  winnocircle: [page('windows', {}, 'live'), PC],
  winoff: [{ ...page('windows', { on: false }, 'classic', { conds: { circle: true } }), ...NO_AI }, PC],
  winmissing: [page('windows', model('missing'), 'classic', { conds: { circle: true } }), PC],
  winpaused: [page('windows', { paused: true }), PC],
  linux: [page('linux'), PC],
  linuxnosnap: [page('linux', {}, 'classic', { conds: { snap: false } }), PC.filter((x) => x !== 'area')],
  wayland: [wayland(), COPY],
  waylandoff: [wayland({ on: false }), COPY],
  waylandmissing: [wayland(model('missing')), COPY],
  waylandloading: [wayland(model('downloading')), COPY],
  waylandpaused: [wayland({ paused: true }), COPY],
};
export const walk = walker('atalhos', Object.fromEntries(Object.entries(KEYBOARD).map(([k, [state, ids]]) => [k, [state, ids.map((x) => `atalhos-${x}`)]])));
