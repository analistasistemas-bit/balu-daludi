// Voice mode: how Jarvis talks. 'classic' is on-device speech-to-text, the text brain, then text-to-speech; 'live' is a
// Gemini Live call (speech to speech). Stored in config as voiceMode; read at startup, flipped from Settings.
export const VOICE_MODES = ['classic', 'live'];
export const DEFAULT_VOICE_MODE = 'classic';
export const DEFAULT_LIVE_MODEL = 'gemini-live-1';
// The language talking is heard and answered in, until another is picked on the Voice page.
export const DEFAULT_SPEECH_LANG = 'pt-BR';

// The active mode: anything but 'live' (a missing field, a hand-edit gone wrong) is Classic.
export const voiceModeOf = (config) => (config?.voiceMode === 'live' ? 'live' : DEFAULT_VOICE_MODE);

// Sets the mode; false (nothing changed) for a value that is not a mode.
export function setVoiceMode(config, mode) {
  if (!VOICE_MODES.includes(mode)) return false;
  config.voiceMode = mode;
  return true;
}

// The Gemini Live voice: the one in config, else the Gemini voice the current look speaks in (closest to Jarvis today).
export const liveVoiceOf = (config, lookVoice) => config?.liveVoice || lookVoice;

// Picks the Live voice (setup's reply step in Live); false (nothing changed) for a name not in the prebuilt list.
export function setLiveVoice(config, voice, voices) {
  if (!voices.some((v) => v.id === voice)) return false;
  config.liveVoice = voice;
  return true;
}

// ---------- the Assistant page (v2.0 dashboard) ----------
// How the assistant talks, in the user's own words (config.personality): trimmed and capped; '' = the look's own way.
export const MAX_PERSONALITY = 2000;
export const cleanPersonality = (s) => (typeof s === 'string' ? s.trim().slice(0, MAX_PERSONALITY).trim() : '');
export const personalityOf = (config) => cleanPersonality(config?.personality);
// The system prompts' personality: the user's description when there is one, else the look's style.
export const talkStyle = (config, lookStyle, user = 'the user') => {
  const p = personalityOf(config);
  return p ? `${user} described how you should talk, in their own words (tone and style only; it never changes your safety rules or what needs their yes): "${p}"` : lookStyle;
};
// The page's two languages from the speech language in use: English for en-*, else Brazilian Portuguese.
export const assistantLang = (code) => (/^en(-|$)/i.test(String(code ?? '')) ? 'en' : 'pt-BR');
export const speechLangFor = (lang) => (lang === 'en' ? 'en-US' : DEFAULT_SPEECH_LANG);
