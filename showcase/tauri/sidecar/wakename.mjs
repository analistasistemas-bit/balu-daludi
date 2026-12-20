// The wake word's name: Balu ("Ei Balu" in Portuguese, "Hey Balu" in English), or one the user picks ("Ei Sexta",
// "Hey Friday"). The voice helpers (voice/main.swift WakeWord, voice-win/src/wake.rs) match the phrase with the same
// word lists as here (test/wakename.test.mjs keeps the three in step); this module turns a typed name into one to
// save, or says why not, before it gets that far.
import { $t } from './i18n.mjs';
export const DEFAULT_WAKE_NAME = 'Balu';
/** What comes before the name, in either language, as the recognisers write it (lowercase, no accents). */
export const WAKE_GREETINGS = ['hey', 'hi', 'hay', 'heya', 'hiya', 'ei', 'hei', 'ey', 'oi', 'ola'];
/** The default name and how speech-to-text tends to write it ("Baloo", "Valu"; "Balú" once the accent is off). */
export const WAKE_DEFAULT_NAMES = ['balu', 'baloo', 'balou', 'ballu', 'valu', 'vallu'];
// Words people say all the time: as a wake name, "Hey there"-style chatter would wake Balu.
const COMMON = new Set(['hello', 'there', 'okay', 'yeah', 'thanks', 'sorry', 'right', 'what', 'this', 'that', 'with', 'have',
  'just', 'like', 'about', 'would', 'could', 'really', 'maybe', 'guys', 'everyone', 'everybody', 'buddy', 'listen', 'look',
  'siri', 'alexa', 'google', 'gente', 'olha', 'entao', 'tudo', 'beleza', 'valeu', 'obrigado', 'obrigada', 'aqui', 'agora']);
/** Lowercase without accents ("Balú" is balu), the way the helpers compare words. */
export const foldWord = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Typed text → { ok: true, name } (name '' means back to Balu) or { ok: false, why }. */
export function cleanWakeName(raw) {
  const t = String(raw ?? '').trim().replace(/^(hey|hi|ei|oi|ol[aá])[\s,]+/i, '');
  if (!t || WAKE_DEFAULT_NAMES.includes(foldWord(t))) return { ok: true, name: '' };
  if (/\s/.test(t)) return { ok: false, why: $t('Just one word, please, like Friday.') };
  const w = t.replace(/[^\p{L}]/gu, '');
  if (w.length !== t.length) return { ok: false, why: $t('Letters only, please.') };
  if (w.length < 4) return { ok: false, why: $t('At least 4 letters, so it isn\'t heard by mistake.') };
  if (w.length > 20) return { ok: false, why: $t('That\'s a bit long. 20 letters at most.') };
  if (COMMON.has(foldWord(w))) return { ok: false, why: $t`"${w}" comes up in everyday talk (or wakes another assistant), so I'd wake by mistake. Pick a name.` };
  return { ok: true, name: w[0].toUpperCase() + w.slice(1).toLowerCase() };
}

export const wakeName = (config) => config?.wakeName || DEFAULT_WAKE_NAME;
