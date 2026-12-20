<div align="center">

<img src="docs/art/jarvis-orb.gif" width="180" alt="Balu, a glowing orb of light that ripples as it speaks">

<h1>Balu - Daludi</h1>

<p><strong>Talk to your computer: say “Ei Balu” (or “Hey Balu”) and ask.</strong></p>

<p>It sees your screen, points, draws, clicks and calls tools, all grounded in your second brain.</p>

<p>
<img alt="Platforms" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-desktop-1f883d?style=flat-square">
<img alt="Models" src="https://img.shields.io/badge/Gemini%20%C2%B7%20Claude%20%C2%B7%20ChatGPT%20%C2%B7%20local-models-d97757?style=flat-square">
<img alt="License" src="https://img.shields.io/badge/license-AGPL--3.0-0969da?style=flat-square">
</p>

<p>⭐ Star it · <a href="https://www.skool.com/erictech">Join the community →</a></p>

<p>🎤 DevFest Vancouver 2026 talk: <a href="slides/Gemini%20Live%20Agents.pdf"><strong>Gemini Live Agents slides (PDF)</strong></a> · <a href="slides/">deck folder</a></p>

<p><a href="#install">Install</a> · <a href="#how-it-works">How it works</a> · <a href="#second-brain">Second brain</a> · <a href="#models">Models</a> · <a href="#safety">Safety</a></p>

</div>

## Install

Balu - Daludi has no installer to download: build it from this repository.

```bash
cd showcase/tauri
(cd sidecar && npm ci && npm test)
./build.sh
```

- Needs Rust, Node.js 22+, [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), the Tauri CLI (`cargo install tauri-cli --version "^2"`); on the Mac also the Xcode Command Line Tools (`xcode-select --install`, for the Swift helpers)
- The app is called “Balu - Daludi” (identifier `br.daludi.balu`); its files are in `~/Balu-Daludi`
- `get.sh` and `get.ps1` install the original Jarvis, not this app

### Build on the Mac

```bash
showcase/tauri/scripts/mac-signing-setup.sh unlock     # over SSH, once per session (see below)
export DALUDI_SIGN_IDENTITY="Daludi Balu Local"        # or a "Developer ID Application: …" certificate
export TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/balu-daludi.key"   # the updater key: a path or the key itself
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(security find-generic-password -s balu-updater-key -w)"
./showcase/tauri/build.sh
```

- Keep the updater key and its password outside the repo (a file only you can read, or the keychain). Never commit them
- Without `TAURI_SIGNING_PRIVATE_KEY` the build still works, but makes no updater files (it says so)
- Everything lands in `showcase/tauri/src-tauri/target/release/bundle/`: `macos/Balu - Daludi.app`, `macos/Balu - Daludi.app.tar.gz` and its `.sig` (updater), `dmg/Balu - Daludi_<version>_<arch>.dmg`. With `--target <triple>`: `target/<triple>/release/bundle/`

### Signing on the Mac

macOS ties Microphone, Accessibility and Screen Recording permissions to the app's signature. An ad-hoc signature
changes with every build, so macOS asks for them all again. `build.sh` signs the app and its helpers (hands, voice,
node) with one certificate and a fixed requirement (`identifier "br.daludi.balu…" and certificate leaf = H"<SHA-1>"`),
then warns about anything that doesn't match. Which certificate: `DALUDI_SIGN_IDENTITY`, else `APPLE_SIGNING_IDENTITY`,
else a Developer ID, else “Daludi Balu Local”, else ad-hoc (with a warning).

- One time: `showcase/tauri/scripts/mac-signing-setup.sh` makes “Daludi Balu Local” in its own keychain (the key stays on this Mac; the keychain password is random, in `~/.config/daludi-balu/`)
- `mac-signing-setup.sh status` shows it; `trust` asks macOS to trust it (you type your Mac password in the macOS dialog)
- Limit: a self-signed certificate only helps on this Mac. For people downloading the app, use an Apple Developer ID certificate and notarization

### Release

1. Raise `version` in `showcase/tauri/src-tauri/tauri.conf.json`, build on the Mac as above (with the updater key)
2. Copy the files to names without spaces (GitHub renames them), e.g. `Balu-Daludi-macos-arm64.app.tar.gz` (+ `.sig`) and `Balu-Daludi-macos-arm64.dmg`
3. `node showcase/tauri/scripts/make-latest-json.mjs --version <x.y.z> --current <previous> --notes "…" --out latest.json darwin-aarch64 Balu-Daludi-macos-arm64.app.tar.gz`
4. Upload the `.app.tar.gz`, its `.sig`, `latest.json` and the DMG to the GitHub release `v<x.y.z>` of [balu-daludi](https://github.com/analistasistemas-bit/balu-daludi/releases), and publish it

### CI

- `CI` (`.github/workflows/ci.yml`) builds and tests on Linux, macOS and Windows for pushes and pull requests to `main`
- `Balu test builds` (`release.yml`) runs only by hand (Actions > Run workflow), never on a tag, so pushing `v<x.y.z>` for the release above starts nothing
- It makes the macOS DMGs (ad-hoc signed, `-adhoc` in the name), the Windows installer and the Linux files as workflow artifacts. It uses no secrets and has no updater key, so no `.app.tar.gz`, `.sig` or `latest.json`
- It can't touch GitHub Releases (read-only token): only the hand-signed release provides `latest.json` to the updater. Don't upload its ad-hoc DMGs in place of the signed ones

## How it works

```md
# how-it-works.md

1. Hold ⌃ + ⌥ and talk
2. Balu reads your notes
3. It answers out loud
4. It points, draws or clicks
```

<p align="center"><img src="docs/art/jarvis-shows-you-how.gif" width="49%" alt="Balu rings the button to click"> <img src="docs/art/jarvis-explains.gif" width="49%" alt="Balu sketches an answer on screen"></p>

## Second brain

Your notes folder is the memory.

```
your-notes/
├── AGENTS.md
├── _context/
│   └── index.md
├── _raw/
├── _research/
├── projects/
│   └── index.md
└── .agents/
```

```md
# AGENTS.md

- Read _context first
- Cite _raw, never edit it
- Put outputs in _research
```

- Every chat starts with your `AGENTS.md`

## Shortcuts

```md
# shortcuts.md

talk       ⌃ + ⌥        Ctrl + Alt
highlight  ⌃ + ⌘        (Mac: hold and circle)
type       ⌥ + ⌘        Ctrl + Shift
show       ⌃ + ⌥ + S    Ctrl + Shift + S
```

## Models

```md
# models.md

- Gemini    free key, AI Studio
- Claude    subscription
- ChatGPT   subscription
- Local     Ollama, LM Studio
```

- Free Gemini key: [AI Studio](https://aistudio.google.com/apikey)
- Local models need vision, tool calls, **32k+ context**

## Safety

Risky things start off. Defaults:

```jsonc
// Change them in the panel. Fixed rules can't be turned off.
{
  "allowActions": false, // file edits, commands, app control
  "skipAllow":    false, // risky steps ask you first
  "rawReadOnly":  true,  // fixed: _raw is never written
  "telemetry":    false  // fixed: nothing goes to the developer
}
```

- Data goes only to the model you pick ([PRIVACY.md](PRIVACY.md))

## Settings

- Starters to copy into `~/Balu-Daludi/Data/settings.json` (keys stay in the keychain): [Classic](docs/settings.classic.example.json), [Live](docs/settings.live.example.json)

---

## Credits

- Based on [Roamies](https://github.com/KenKaiii/Roamies) by Ken Kai
- Agent: Ken Kai's [gg-framework](https://github.com/KenKaiii/gg-framework)
- Modified by Eric Tech, 2026-11-22: renamed, second brain, updater off
- Balu - Daludi 1.0.0: Based on [Jarvis v0.2.12](https://github.com/EricTechPro/jarvis) by EricTechPro (AGPL-3.0). Source code of this app: [analistasistemas-bit/balu-daludi](https://github.com/analistasistemas-bit/balu-daludi)
- This copy is a personal, local modification of [Jarvis](https://github.com/EricTechPro/jarvis), 2026-12-20: its own name, identifier and folders, Brazilian Portuguese Live voice, Claude thinking inside Live calls. The original's install commands (get.sh, get.ps1) fetch the original, not this copy: build this one from source
- License: [AGPL-3.0](LICENSE). Share source if you ship changes
- Other licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

<sub>Art by Ken Kai. Not affiliated with Marvel, Disney or Valve. [Takedown request](https://github.com/EricTechPro/jarvis/issues)</sub>

<p align="center"><sub>Made by Eric Tech</sub></p>
