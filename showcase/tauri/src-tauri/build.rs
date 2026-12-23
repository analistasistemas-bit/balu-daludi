// On macOS, compiles the Swift helpers into the sidecar paths Tauri bundles (externalBin):
// jarvis-voice (talk chord + speech) and jarvis-hands (window capture, reading and controlling apps).
// The app's name, identifier and folder come from tauri.conf.json (productName, identifier), the one place to change
// them: the Rust code gets them as APP_NAME, APP_ID and APP_FOLDER, the Swift helpers as appName and appID.
fn main() {
    let (name, id) = identity();
    // Same rule as folderOf in sidecar/identity.mjs.
    let folder: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    assert!(!folder.is_empty(), "productName in tauri.conf.json needs a letter or a digit");
    println!("cargo:rustc-env=APP_NAME={name}");
    println!("cargo:rustc-env=APP_ID={id}");
    println!("cargo:rustc-env=APP_FOLDER={folder}");
    #[cfg(target_os = "macos")]
    {
        build_swift_helper("voice", &name, &id);
        build_swift_helper("hands", &name, &id);
    }
    // The app's commands get permissions (allow-<command>), so a window can call only the ones its capability in
    // capabilities/ grants it, and only from the app's own pages. Keep this list the same as generate_handler! in main.rs.
    let manifest = tauri_build::AppManifest::new().commands(&[
        "buddy", "ink_wait", "set_hot", "set_hit_rects", "sidecar_send", "set_typing", "perm_status", "perm_request",
        "perm_guide", "screen_check", "open_settings", "onboarding_finish", "guide_close", "panel_hide", "pick_folder",
        "esc_watch", "relaunch", "focus_guide", "guide_aside", "drag_window",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest)).expect("tauri build")
}

fn identity() -> (String, String) {
    println!("cargo:rerun-if-changed=tauri.conf.json");
    let text = std::fs::read_to_string("tauri.conf.json").expect("tauri.conf.json");
    let conf: serde_json::Value = serde_json::from_str(&text).expect("tauri.conf.json is JSON");
    let get = |k: &str| conf[k].as_str().unwrap_or_else(|| panic!("{k} in tauri.conf.json")).to_string();
    (get("productName"), get("identifier"))
}

#[cfg(target_os = "macos")]
fn build_swift_helper(name: &str, app_name: &str, app_id: &str) {
    use std::path::PathBuf;
    use std::process::Command;
    println!("cargo:rerun-if-changed={name}");
    println!("cargo:rerun-if-changed=shared");
    let target = std::env::var("TARGET").expect("cargo sets TARGET");
    let arch = if target.starts_with("aarch64") { "arm64" } else { "x86_64" };
    let dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("cargo sets this")).join("binaries");
    std::fs::create_dir_all(&dir).expect("create binaries dir");
    let out = dir.join(format!("jarvis-{name}-{target}"));
    // {:?} quotes and escapes them, which Swift reads the same way for the plain text a name is.
    let identity = PathBuf::from(std::env::var("OUT_DIR").expect("cargo sets OUT_DIR")).join("identity.swift");
    std::fs::write(&identity, format!("let appName = {app_name:?}\nlet appID = {app_id:?}\n")).expect("write identity.swift");
    // The helper's Objective-C, for what Swift can't do (voice/safeaudio.m catches exceptions): compiled with clang and
    // linked into the same binary, its header given to Swift. -fobjc-arc-exceptions: cleaned up after an exception too.
    let mut objc: Vec<std::ffi::OsString> = Vec::new();
    for file in with_extension(name, "m") {
        let object = PathBuf::from(std::env::var("OUT_DIR").expect("cargo sets OUT_DIR")).join(file.with_extension("o").file_name().expect("a file"));
        let status = Command::new("clang")
            .args(["-c", "-O2", "-fmodules", "-fobjc-arc", "-fobjc-arc-exceptions", "-target", &format!("{arch}-apple-macos11.0"), "-o"])
            .arg(&object)
            .arg(&file)
            .status()
            .expect("clang not found (install the Xcode Command Line Tools)");
        assert!(status.success(), "compiling {} failed", file.display());
        objc.extend(["-import-objc-header".into(), file.with_extension("h").into(), object.into()]);
    }
    let status = Command::new("swiftc")
        .args(["-O", "-swift-version", "5", "-target", &format!("{arch}-apple-macos11.0")])
        // Newer than macOS 11: loaded only where it exists (used behind #available).
        .args(["-Xlinker", "-weak_framework", "-Xlinker", "ScreenCaptureKit", "-o"])
        .arg(&out)
        .args(sources(name))
        .arg(&identity)
        .args(&objc)
        .status()
        .expect("swiftc not found (install the Xcode Command Line Tools)");
    assert!(status.success(), "compiling the {name} helper failed");
}

/// Every .swift file in the helper's folder, main.swift first (it holds the top-level code), then the shared ones.
#[cfg(target_os = "macos")]
fn sources(name: &str) -> Vec<std::path::PathBuf> {
    let mut files = with_extension(name, "swift");
    files.sort_by_key(|p| (p.file_name() != Some(std::ffi::OsStr::new("main.swift")), p.clone()));
    files.extend(with_extension("shared", "swift"));
    files
}

/// The folder's files with that extension, sorted.
#[cfg(target_os = "macos")]
fn with_extension(folder: &str, extension: &str) -> Vec<std::path::PathBuf> {
    let mut files: Vec<_> = std::fs::read_dir(folder)
        .expect("helper folder")
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == extension))
        .collect();
    files.sort();
    files
}
