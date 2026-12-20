// What a window's script finds from i18n/i18n.js (loaded before it on the page), for the tests that run one in a bare
// context: { ...LANG, window, … }. In English under npm test (run.mjs) or when JARVIS_LANG=en.
import { $k, $n, $t, I18N } from '../i18n.mjs';
export const LANG = { $k, $n, $t, JARVIS_I18N: I18N };
