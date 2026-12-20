// The helpers' own texts in the app's language. The app sends them when it starts a helper (JARVIS_TEXTS, a JSON object
// by English text; the list is in src/i18n.rs). Without it, or for a text that isn't in it, the English one is shown.
import Foundation

private let appTexts: [String: String] = {
    guard let json = ProcessInfo.processInfo.environment["JARVIS_TEXTS"], let data = json.data(using: .utf8) else { return [:] }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: String] ?? [:]
}()

/// A text in the app's language, by its English text; `value` takes the place of {0}.
func tr(_ english: String, _ value: String = "") -> String {
    (appTexts[english] ?? english).replacingOccurrences(of: "{0}", with: value)
}
