// The app's language, for the few texts Rust (and the Swift helpers it starts) shows itself: the fallback menu, window
// titles, the permission guide. Same rules and dictionary as the pages and the sidecar (showcase/i18n/i18n.js): the
// English text is the key, Brazilian Portuguese is the default, and a key that isn't in the dictionary stays in English.

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

use serde_json::{json, Value};

const PT_BR: &str = include_str!("../../../i18n/pt-BR.js");

static ENGLISH: AtomicBool = AtomicBool::new(false);

/// What the Swift helpers show (shared/texts.swift). They get these in JARVIS_TEXTS when they start.
const SWIFT_TEXTS: [&str; 11] = [
    // hands/main.swift, the permission guide
    "{0} app. Drag into the list above.",
    "{0} permission guide",
    "Drag me into the list above.",
    "Add me to the list above.",
    "Use Screen & System Audio Recording, not the audio-only list.",
    "Already there? Just switch me on.",
    "Press + under the list and pick {0}.",
    "All set!",
    "You can close System Settings.",
    // voice/buddy.swift and voice/wave.swift, read out by VoiceOver
    "Balu sidekick",
    "Balu is listening",
];

pub(crate) fn lang() -> &'static str {
    if ENGLISH.load(Ordering::Relaxed) { "en" } else { "pt-BR" }
}

/// Missing or unknown: Brazilian Portuguese, like `known` in i18n.js.
pub(crate) fn set_lang(lang: Option<&str>) {
    ENGLISH.store(lang == Some("en"), Ordering::Relaxed);
}

/// The language picked in the panel, from the sidecar's settings.json (`appLang`). Never picked: JARVIS_LANG, as in i18n.mjs.
pub(crate) fn load(settings: &Path) {
    let picked = std::fs::read_to_string(settings).ok().and_then(|t| app_lang(&t));
    set_lang(picked.or_else(|| std::env::var("JARVIS_LANG").ok()).as_deref());
}

fn app_lang(settings: &str) -> Option<String> {
    serde_json::from_str::<Value>(settings).ok()?.get("appLang")?.as_str().map(str::to_owned)
}

/// For a window's init script: the pages open in this language (i18n.js).
pub(crate) fn lang_js() -> String {
    format!("window.JARVIS_LANG={};", json!(lang()))
}

/// The object between the first `{` and the last `}` of pt-BR.js, as JSON. A comma after the last entry is fine in
/// JavaScript, so it's dropped here (only that one); anything else JSON doesn't allow still fails.
fn object_json(src: &str) -> String {
    let inner = src.find('{').zip(src.rfind('}')).and_then(|(a, b)| src.get(a + 1..b)).unwrap_or("");
    let inner = inner.trim_end();
    format!("{{{}}}", inner.strip_suffix(',').unwrap_or(inner))
}

fn dictionary() -> &'static HashMap<String, String> {
    static D: OnceLock<HashMap<String, String>> = OnceLock::new();
    D.get_or_init(|| {
        serde_json::from_str(&object_json(PT_BR)).unwrap_or_else(|e| {
            eprintln!("pt-BR.js can't be read: {e}");
            HashMap::new()
        })
    })
}

fn look(lang: &str, key: &str) -> String {
    let found = if lang == "en" { None } else { dictionary().get(key) };
    // What follows § only tells two meanings of a word apart; it's never shown.
    found.cloned().unwrap_or_else(|| key.split('§').next().unwrap_or(key).to_owned())
}

fn fill(text: String, args: &[&str]) -> String {
    args.iter().enumerate().fold(text, |t, (i, a)| t.replace(&format!("{{{i}}}"), a))
}

/// A text in the app's language, by its English text.
pub(crate) fn t(key: &str) -> String {
    look(lang(), key)
}

/// The same with values: {0}, {1}…
pub(crate) fn tf(key: &str, args: &[&str]) -> String {
    fill(t(key), args)
}

/// The Swift helpers' texts as a JSON object, for JARVIS_TEXTS.
pub(crate) fn swift_texts() -> String {
    Value::Object(SWIFT_TEXTS.iter().map(|k| (k.to_string(), json!(t(k)))).collect()).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    // One test: the language is shared by the whole process.
    #[test]
    fn portuguese_by_default_english_when_picked() {
        assert_eq!(lang(), "pt-BR");
        assert_eq!(t("Choose a folder"), "Escolha uma pasta", "the dictionary is read");
        assert_eq!(tf("Quit {0}", &["Jarvis"]), "Encerrar Jarvis");
        assert_eq!(t("not in the dictionary"), "not in the dictionary");
        assert_eq!(tf("{0} and {1}, nowhere§test", &["a", "b"]), "a and b, nowhere");
        assert_eq!(lang_js(), r#"window.JARVIS_LANG="pt-BR";"#);

        set_lang(Some("en"));
        assert_eq!((lang(), t("Choose a folder")), ("en", "Choose a folder".into()));
        assert_eq!(tf("Quit {0}", &["Jarvis"]), "Quit Jarvis");
        let sent: HashMap<String, String> = serde_json::from_str(&swift_texts()).unwrap();
        assert!(sent.len() == SWIFT_TEXTS.len() && sent.iter().all(|(k, v)| k == v));

        set_lang(Some("fr"));
        assert_eq!(lang(), "pt-BR", "an unknown language is the default");
        set_lang(None);
        assert_eq!(lang(), "pt-BR");
    }

    #[test]
    fn the_dictionary_reads_with_or_without_a_last_comma() {
        let read = |s: &str| serde_json::from_str::<HashMap<String, String>>(&object_json(s)).ok();
        let one = Some(HashMap::from([("a".to_string(), "b".to_string())]));
        assert_eq!(read("x = {\n  \"a\": \"b\"\n};"), one);
        assert_eq!(read("x = {\n  \"a\": \"b\",\n};"), one);
        assert_eq!(read("x = {};"), Some(HashMap::new()));
        assert_eq!(read("nothing"), Some(HashMap::new()));
        assert_eq!(read("x = {\n  \"a\": \"b\",,\n};"), None, "only one last comma is dropped");
        assert_eq!(read("x = {\n  \"a\": \"b\", // note\n};"), None, "still JSON, no comments");
        assert!(dictionary().len() > 1000, "all of pt-BR.js is read");
    }

    #[test]
    fn the_language_comes_from_the_settings() {
        assert_eq!(app_lang(r#"{"appLang":"en","voice":true}"#).as_deref(), Some("en"));
        assert_eq!(app_lang(r#"{"appLang":null}"#), None);
        assert_eq!(app_lang("{}"), None);
        assert_eq!(app_lang("not json"), None);
    }

    // The helpers' words are kept in two places: here and in the Swift sources.
    #[test]
    fn every_text_the_swift_helpers_show_is_sent() {
        let swift = [include_str!("../hands/main.swift"), include_str!("../voice/buddy.swift"), include_str!("../voice/wave.swift")].concat();
        let used: Vec<&str> = swift.split("tr(\"").skip(1).filter_map(|s| s.split('"').next()).collect();
        assert_eq!(used.len(), SWIFT_TEXTS.len());
        for k in used {
            assert!(SWIFT_TEXTS.contains(&k), "{k}");
        }
    }
}
