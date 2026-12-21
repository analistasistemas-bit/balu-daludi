# Privacy

Effective date: 21 December 2026

Balu - Daludi is an open-source desktop app, a modified version of [Jarvis](https://github.com/EricTechPro/jarvis) by
EricTechPro (itself based on Roamies). This page says, in plain words, what data Balu handles and where it goes. Where
the app's behaviour and this page disagree, the code in this repository is what runs; please report the difference.

## The short version

- The people who make Balu run no servers for it and receive nothing from it. The app has no analytics or telemetry.
- Your data stays on your computer, except what goes to the services you choose to use, listed below.
- Each of those services' own privacy terms apply to what it receives.

## What leaves your computer, and where it goes

**Claude** (Anthropic). Balu uses Claude through your own Claude subscription: you sign in with Claude (Claude Code,
which Balu downloads from the npm registry and runs on your computer). You can also add an Anthropic API key. Claude
receives:

- your messages and the conversation so far
- a "live state" block: the date and time, the app and window in front (name, title, and the page address for a
  browser), and the facts, reminders and routines Balu keeps in memory
- screenshots and window text, when Balu looks at your screen to answer
- the content of files you ask about on the Files page, and results from apps you connected (Composio and other
  connections)

The Files page, Live calls' app requests and a few other features always use the Claude subscription sign-in, never
an API key or another model.

**Google (Gemini)**, if you use it:

- **Gemini Live (voice calls):** while a call is on, your microphone audio is streamed to Google, with the same
  conversation, memory and live state as above. Screenshots and window text Balu reads during the call go to Gemini
  too (the "Me ensina" teaching mode is the exception: there the screen never goes to Gemini).
- **Gemini as the chat model, or Gemini's voice for spoken replies:** what you write, the replies to speak, the live
  state and screen reads go to Google.
- **Never sent to Gemini:** content from connected apps (e-mail, documents, calendars, anything through Composio or
  another connection: those tools aren't given to Gemini, app requests go to Claude, and earlier app results are
  removed before a conversation goes to Gemini), and the Files page's files (not their content, not answers made from
  them, not their names; Gemini only learns how many files there are). A History conversation reopened on a model
  other than Claude on the subscription gets those parts replaced by a "kept off" note.
- Gemini uses your own key. On Google's free tier, Google says it may use what it receives to improve its products.

**Other AI providers** you sign in to or add a key for (ChatGPT, OpenRouter and others) receive the same as Claude
above when you pick them, except the Files page's content (and, for Google's models on any provider, connected-app
content, as below). **Local models** (Ollama, LM Studio, a server you
add) run on the address you give.

**Composio**, only if you connect it (you paste your own Composio key). When the agent uses one of your connected
apps, the call and what it needs (for example the text of an e-mail to send, or the words to search for) go to
Composio's servers and from there to that app; the result comes back to Claude only. Other connections (MCP servers)
work the same way, only the ones you add.

**OpenBot bridge** (hidden, off by default). It exists only if you add `"openbotBridge": true` to `settings.json` by
hand, then give each target an `https://` address and a key and switch it on. After that, Balu can send a request you
dictated (at most 2000 characters, signed with that key) to the address you set, and only after you approve it on a
review card. It is refused if the request read anything from outside (screen, web, mail, apps, files). It only sends;
it never listens.

**Fish Audio** receives the text of each reply to speak, if you pick it as the voice (with your own key).

**GitHub** (and skills.sh) are used when you ask Balu to install a skill. **Hugging Face** is used once, on Windows and
Linux, to download the speech model. **Wikipedia** is used for photos on photo cards, and websites' `favicon.ico` for
source cards. **Websites** you or the agent open or fetch receive the usual request a browser would send. **Web
search** runs through Claude on Anthropic's side, or, on other models, the search words go to DuckDuckGo and, if it
doesn't answer, to Brave, Bing or Google.

**Updates:** about 20 seconds after it starts, and then every 6 hours (or when you ask), Balu downloads `latest.json`
from this repository's [GitHub releases](https://github.com/analistasistemas-bit/balu-daludi/releases). GitHub sees the
usual request (such as your IP address). An update is installed only when you click to install it, and only if its
signature matches the key built into the app.

## Speech, microphone and screen

- **macOS:** speech is turned into text on your Mac by Apple's recognizer, on the device when your language supports
  it; otherwise Apple's recognizer may use Apple's servers, under Apple's terms.
- **Windows and Linux:** speech is turned into text on your computer (Parakeet).
- **Wake word (off by default):** when you turn it on, the microphone stays open so Balu can hear "Ei Balu" (or
  "Hey Balu"). On the Mac that listening is done only on the device.
- **Memory sync (off by default):** if you choose a sync folder, your reminders, commitments and remembered facts are
  written there encrypted (AES-256-GCM, with a key made from a passphrase you type); the key is kept in the secure store
  below. Conversations, sign-ins and keys are never written there.
- The screen is captured when Balu answers something about your screen, or when you mark an area.

## What's stored on your computer

Balu's files are in one folder in your home folder, `~/Balu-Daludi` (on Windows `%USERPROFILE%\Balu-Daludi`):

| File or folder         | What's in it                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `Data/settings.json`   | your settings                                                                                    |
| `Data/memory.json`     | facts Balu learned and your commitments                                                         |
| `Data/history/`        | the History page's conversations (kept 30 or 90 days, or for good; 90 by default)               |
| `Data/sessions/`       | the agent's conversations (the newest 60 are kept)                                              |
| `Data/logs/`           | activity logs (tool names, timings, errors, short snippets of tool results), kept 7 days, and the app's own logs |
| `Data/usage.jsonl`     | token counts and timings only, never content                                                    |
| `Data/files/`, `Data/files.json` | the files you add on the Files page, under made-up names; their original names only in `files.json` |
| `Data/bridge.json`     | only if you turned the OpenBot bridge on: its addresses and the last 50 requests sent, with their text |
| `Data/jobs.json`, `Data/flows.json`, `Data/mcp.json` | your routines, flows and connections (their keys are kept in the secure store, not here) |
| `Skills/`, `Agents/`   | skills Balu learned or you installed, and what background agents made                           |

**Where keys and sign-ins are kept:**

- **AI model sign-ins and API keys** (Claude, ChatGPT, Gemini as a model, and other providers) are in
  `~/.balu-daludi/auth.json` (on Windows `%USERPROFILE%\.balu-daludi\auth.json`), a plain JSON file readable only by
  your user account (mode 0600). Anything running as your user, and backups of your home folder, can read it.
- **Voice keys (Fish Audio, Gemini's voice), the Composio key, other connections' keys, the OpenBot bridge keys and
  the sync key** are in the macOS Keychain, in your desktop's keyring on Linux (Secret Service), or encrypted with
  DPAPI on Windows (`Data/secrets.json`). If no secure store is available, they aren't saved.

**From Jarvis - Daludi (earlier name):** the first launch copies `~/Jarvis-Daludi` to `~/Balu-Daludi` and
`~/.jarvis-daludi` to `~/.balu-daludi`, and copies keys saved under the old Keychain name to the new one. The old
folders and the old Keychain items are not deleted: they keep the old sign-ins, keys, conversations and logs. Once
you've checked Balu has everything, you can delete `~/Jarvis-Daludi` and `~/.jarvis-daludi` yourself (and, in
Keychain Access, the items named `br.daludi.jarvis`). Signing out or removing a key in Balu doesn't touch those old
copies.

**Save Diagnostics** writes one `jarvis-diagnostics-….log` file to your Downloads folder, only when you ask. It holds
the logs above, your system details, your audio devices, and your settings. Before writing, Balu replaces
known key and token patterns, settings whose names look like keys, passwords or names, e-mail addresses, your home
folder and your user name. That cleaning works by patterns, so read the file before you share it. Nothing is uploaded.

You can see what Balu remembers on the panel's **Memory** page and remove it there, and remove skills, connections and
routines on the **Abilities** page.

## Deleting everything

Uninstall the app, then delete `~/Balu-Daludi` and `~/.balu-daludi` (and the old `~/Jarvis-Daludi` and
`~/.jarvis-daludi`, if they're there). On the Mac, also remove the Keychain items named `br.daludi.balu` (and
`br.daludi.jarvis`) in Keychain Access; on Linux, the keyring items for `br.daludi.balu`. Sync folder copies, if you
used memory sync, stay until you delete them.

## Children

Balu isn't made for children under 13 (or the minimum age in their country), and it doesn't ask about age. Parents
should supervise any use by children.

## Changes and questions

Changes to this notice are made in this file, so its history shows what changed and when. Questions:
[open an issue](https://github.com/analistasistemas-bit/balu-daludi/issues). Security problems: see
[SECURITY.md](SECURITY.md).
