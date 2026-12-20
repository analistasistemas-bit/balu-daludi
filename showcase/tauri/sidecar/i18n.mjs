// The app's language for the sidecar: the same texts and the same $t as the windows (../../i18n). What the model reads
// (prompts, tool descriptions and results) and the logs stay English; only what a person sees or hears goes through $t.
// JARVIS_LANG sets the language a process starts in (the older tests assert the English texts); settings.json decides after.
import '../../i18n/pt-BR.js';
import '../../i18n/i18n.js';

export const { $t, $n, $k, JARVIS_I18N: I18N } = globalThis;
I18N.set(process.env.JARVIS_LANG);

/** 'pt-BR' or 'en' for what settings.json holds; a missing or odd value is the default, Portuguese. */
export const appLangOf = (config) => I18N.known(config?.appLang ?? process.env.JARVIS_LANG);
/** Dates and times a person sees, written the way the app's language writes them. */
export const dateLocale = () => I18N.locale;
