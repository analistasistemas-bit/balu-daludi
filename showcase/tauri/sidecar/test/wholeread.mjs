// For the stand-ins of the hands helper: what the lock before every press reads (`ui <target> all`, see presslock.mjs),
// made from the reply to a plain `ui`: every text, option and name in the window (readlines.mjs). Texts that were cut short are not a whole read.
// A line of everyday words goes with them, as a real window has: one that says next to nothing asks (tellsNothing).
import { readLines } from './readlines.mjs';

export const wholeRead = (args, o, { bar = [], url = '', windows, dialogs = 0 } = {}) => {
  if (args[0] !== 'ui' || args[2] !== 'all' || !o?.ok || !o.window) return o;
  const texts = o.texts ?? [], all = readLines(texts, o.controls ?? []);
  if (all.length) all.push('Uma janela de todo dia, com notas da turma, receita de bolo, fotos da praia e lista de livros');
  return { ...o, all, bar, url, windows: windows ?? [{ id: o.window.id, title: o.window.title }], dialogs, whole: !texts.some((x) => /more lines/.test(x)) };
};
// The stand-ins write it into a script of their own (`${wholeRead}`): with the reader it uses.
const source = String(wholeRead);
wholeRead.toString = () => `((readLines) => ${source})(${readLines})`;
