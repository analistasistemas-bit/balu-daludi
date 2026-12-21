# Security policy

Balu - Daludi is a desktop app that runs a local agent: it can take screenshots, read windows and read files, and, if
you turn them on, click and type in other apps, write files and run commands. It keeps your AI sign-ins and model API
keys in `~/.balu-daludi/auth.json` (readable only by your user) and its other keys in the system's secure store (see
[PRIVACY.md](PRIVACY.md)). Security reports are taken seriously.

## Supported versions

Only the latest release gets security fixes: [latest release](https://github.com/analistasistemas-bit/balu-daludi/releases/latest).

## Reporting a vulnerability

Please **do not open a public issue**. Report it privately with GitHub's private vulnerability reporting on
[analistasistemas-bit/balu-daludi](https://github.com/analistasistemas-bit/balu-daludi): open the **Security** tab and
click **Report a vulnerability** (direct link: [new report](https://github.com/analistasistemas-bit/balu-daludi/security/advisories/new)).

Include:

- what an attacker can do, and what they need first (e.g. "a malicious web page", "a file the user opens", "local access")
- steps to reproduce, or a proof of concept
- affected version and OS

You'll get an acknowledgement through the report. Once a fix ships, the advisory is published with credit to you,
unless you'd rather stay anonymous.

## In scope

- the agent sidecar and its tools: file access, commands, screenshots, app control, connections
- the safety switches for writing files and running commands, and the review cards
- the Tauri shell and its commands
- the helpers (voice and hands) on macOS, Windows and Linux
- memory, settings, history and session files in `~/Balu-Daludi/Data/`, and sign-ins in `~/.balu-daludi/`
- the installers (`get.sh`, `get.ps1`), the build and signing scripts and the GitHub workflows in this repository

## Out of scope

- an AI model choosing to do something you asked for or that your settings allow
- attacks that need an already-compromised user account or machine
- problems only in the original Jarvis or in third-party services (report those to their own projects)

## Credits

Balu - Daludi is based on [Jarvis](https://github.com/EricTechPro/jarvis) by EricTechPro (AGPL-3.0), itself based on
Roamies. This policy is adapted from Jarvis' own.
