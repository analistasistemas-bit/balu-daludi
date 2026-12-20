#!/usr/bin/env node
// Writes latest.json, the static update manifest the in-app updater reads (tauri-plugin-updater 2.14.1, Static Format):
//   { "version", "notes", "pub_date" (RFC 3339), "platforms": { "<os>-<arch>[-<installer>]": { "signature", "url" } } }
// Each artifact's signature is the text of <artifact>.sig beside it (what `tauri build` / `tauri signer sign` write),
// and its url is this repo's release download link for tag v<version>.
//
//   node make-latest-json.mjs --version 1.0.1 [--notes "…"] [--current 1.0.0] [--out latest.json] \
//     darwin-aarch64 path/to/Balu-Daludi.app.tar.gz [<platform> <artifact> …]
//
// Refuses (exit 1, nothing written) when a .sig is missing or empty, the version isn't semver, or it isn't newer
// than --current. No dependencies: Node 18+.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = 'analistasistemas-bit/balu-daludi';
// The updater's own target names (updater_os, updater_arch and Installer::name in tauri-plugin-updater).
const PLATFORM = /^(linux|darwin|windows)-(i686|x86_64|armv7|aarch64|riscv64)(-(app|appimage|deb|rpm|msi|nsis))?$/;
// Semantic Versioning 2.0.0 (the plugin drops a leading "v" before parsing; so do we).
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function parseSemver(v) {
  const m = SEMVER.exec(String(v ?? '').replace(/^v/, ''));
  if (!m) return null;
  return { text: m[0], core: [m[1], m[2], m[3]].map(BigInt), pre: m[4] ? m[4].split('.') : [] };
}

/** Semver precedence: <0, 0 or >0 (build metadata ignored). */
export function compareSemver(a, b) {
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  if (!a.pre.length || !b.pre.length) return (b.pre.length > 0) - (a.pre.length > 0);
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny) return BigInt(x) < BigInt(y) ? -1 : 1;
    if (nx !== ny) return nx ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

export function makeLatestJson({ version, notes = '', current, pairs, now = new Date() }) {
  const v = parseSemver(version);
  if (!v) throw new Error(`"${version}" is not a valid semver version (like 1.2.3)`);
  if (current != null) {
    const c = parseSemver(current);
    if (!c) throw new Error(`--current "${current}" is not a valid semver version`);
    if (compareSemver(v, c) <= 0) throw new Error(`${v.text} is not newer than the current ${c.text}`);
  }
  if (!pairs.length) throw new Error('give at least one <platform> <artifact> pair');
  const platforms = {};
  for (const [platform, artifact] of pairs) {
    if (!PLATFORM.test(platform)) throw new Error(`"${platform}" is not an updater platform (like darwin-aarch64, windows-x86_64, linux-x86_64)`);
    if (platforms[platform]) throw new Error(`${platform} is given twice`);
    if (!artifact || !fs.statSync(artifact, { throwIfNoEntry: false })?.isFile()) throw new Error(`${artifact}: no such file`);
    if (artifact.endsWith('.sig')) throw new Error(`${artifact}: give the artifact, not its .sig`);
    const sigFile = `${artifact}.sig`;
    if (!fs.existsSync(sigFile)) throw new Error(`${sigFile} is missing: sign the artifact first (TAURI_SIGNING_PRIVATE_KEY)`);
    const signature = fs.readFileSync(sigFile, 'utf8').trim();
    if (!signature) throw new Error(`${sigFile} is empty`);
    // Base64 of minisign's text signature, as Tauri writes it (the updater decodes it the same way).
    const text = /^[A-Za-z0-9+/]+=*$/.test(signature) ? Buffer.from(signature, 'base64').toString('utf8') : '';
    if (!text.startsWith('untrusted comment:')) throw new Error(`${sigFile} is not a Tauri (minisign) signature`);
    const name = path.basename(artifact);
    if (/\s/.test(name)) process.stderr.write(`WARNING: GitHub renames uploaded files with spaces ("${name}"); upload it under a name without spaces, or this url won't match.\n`);
    platforms[platform] = { signature, url: `https://github.com/${REPO}/releases/download/v${v.text}/${encodeURIComponent(name)}` };
  }
  return { version: v.text, notes: String(notes), pub_date: now.toISOString().replace(/\.\d{3}Z$/, 'Z'), platforms };
}

function parseArgs(argv) {
  const o = { pairs: [] }, rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '--version') o.version = val();
    else if (a === '--notes') o.notes = val();
    else if (a === '--current') o.current = val();
    else if (a === '--out') o.out = val();
    else if (a === '-h' || a === '--help') o.help = true;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else rest.push(a);
  }
  if (rest.length % 2) throw new Error('platforms and artifacts come in pairs: <platform> <artifact>');
  for (let i = 0; i < rest.length; i += 2) o.pairs.push([rest[i], rest[i + 1]]);
  return o;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = parseArgs(process.argv.slice(2));
    if (o.help || !o.version) {
      console.error('usage: make-latest-json.mjs --version <x.y.z> [--notes <text>] [--current <x.y.z>] [--out <file>] <platform> <artifact> [<platform> <artifact> …]');
      process.exit(o.help ? 0 : 1);
    }
    const json = `${JSON.stringify(makeLatestJson(o), null, 2)}\n`;
    if (o.out) { fs.writeFileSync(o.out, json); console.error(`wrote ${o.out}`); } else process.stdout.write(json);
  } catch (e) {
    console.error(`make-latest-json: ${e.message}`);
    process.exit(1);
  }
}
