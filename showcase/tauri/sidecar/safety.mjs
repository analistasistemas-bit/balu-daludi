// What Sidekick may do on its own, what needs a yes from the user first, and what it never does.
// Pure functions so every rule is tested (test/safety.test.mjs). When unsure, ask; never guess "safe".
import dns from 'node:dns/promises';
import fs from 'node:fs';
import nodePath from 'node:path';
import { slugKind } from './composio.mjs';
import { $t } from './i18n.mjs';
import { APP_FOLDER, LOGIN_FOLDER } from './identity.mjs';
import { OLD } from './migrate.mjs';
// Rules work on forward-slash paths everywhere, so a Windows path (C:\Users\ken\.ssh) meets the same checks.
const path = nodePath.posix;
const slash = (p) => String(p ?? '').replace(/\\/g, '/');
const isAbs = (p) => p.startsWith('/') || /^[a-z]:\//i.test(p);

export const SAFE = 'safe', ASK = 'ask', BLOCK = 'block';
const verdict = (level, reason = '') => ({ level, reason });

// Secrets: keys, tokens, passwords, browser cookies and the keychain. Never read, never sent anywhere.
const SECRET = [
  new RegExp(`(^|/)${LOGIN_FOLDER}(/|$)`, 'i'), new RegExp(`(^|/)${APP_FOLDER}/Data/secrets\\.json$`, 'i'), // this app's own; the original's are below
  /(^|\/)\.ssh(\/|$)/, /(^|\/)\.gnupg(\/|$)/, /(^|\/)\.aws(\/|$)/, /(^|\/)\.azure(\/|$)/, /(^|\/)\.kube\/config$/,
  /(^|\/)\.docker\/config\.json$/, /(^|\/)\.netrc$/, /(^|\/)\.npmrc$/, /(^|\/)\.pypirc$/, /(^|\/)\.git-credentials$/,
  /(^|\/)\.config\/gh(\/|$)/, /(^|\/)\.config\/gcloud(\/|$)/, /(^|\/)\.gg\/auth\.json$/, /(^|\/)Jarvis\/Data\/secrets\.json$/i, /(^|\/)\.tauri(\/|$)/,
  /(^|\/)Library\/Keychains(\/|$)/, /(^|\/)Library\/Cookies(\/|$)/, /\/(Cookies|Login Data|Web Data)(-journal)?$/,
  /(^|\/)\.env(\.[\w-]+)?$/, /\.(pem|p12|pfx|key|keystore|jks)$/i, /(^|\/)id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$/,
  /(^|\/)\.(bash|zsh|fish)_history$/, /(^|\/)\.zsh_sessions(\/|$)/,
  /(^|\/)AppData\/(Roaming\/Microsoft\/(Credentials|Protect|Crypto)|Local\/Microsoft\/Credentials)(\/|$)/i, /\/(User Data|Profiles)\/.*\/(Cookies|Login Data|logins\.json|key4\.db)$/i,
  // Linux: GNOME's keyring and KDE's wallet, pass, the NSS certificate store and Firefox's saved logins and cookies.
  /(^|\/)\.local\/share\/(keyrings|kwalletd)(\/|$)/, /(^|\/)\.password-store(\/|$)/, /(^|\/)\.pki(\/|$)/,
  /(^|\/)\.mozilla\/.*\/(cookies\.sqlite|logins\.json|key4\.db|cert9\.db)$/,
];
// Other apps' private data and synced libraries: reading these sets off macOS privacy prompts.
const PRIVATE = [
  /(^|\/)Library\/(Containers|Group Containers|Application Support\/com\.apple\.TCC|Mail|Messages|Safari|Calendars|Photos|Accounts)(\/|$)/,
  /(^|\/)Pictures\/Photos Library\.photoslibrary(\/|$)/, /(^|\/)Music\/(Music|iTunes)(\/|$)/,
  /(^|\/)AppData\/Local\/Packages(\/|$)/i,
];
// Writing here could let something run on its own later, or break the Mac.
const NO_WRITE = [
  new RegExp(`(^|/)${APP_FOLDER}/(Skills|Data)(/|$)`, 'i'), new RegExp(`(^|/)${OLD.folder}/(Skills|Data)(/|$)`, 'i'), /(^|\/)\.jarvis[^/]*(\/|$)/i,
  /(^|\/)\.(zshrc|zprofile|zshenv|zlogin|bashrc|bash_profile|profile|login|inputrc)$/, /(^|\/)\.config\/fish(\/|$)/,
  /(^|\/)Library\/(LaunchAgents|LaunchDaemons|StartupItems|Preferences|Keychains|Application Support\/com\.apple)(\/|$)/,
  /(^|\/)\.gitconfig$/, /(^|\/)\.ssh(\/|$)/, /(^|\/)\.gg(\/|$)/, /(^|\/)Jarvis\/(Skills|Data)(\/|$)/i, /(^|\/)\.tauri(\/|$)/, /\.app(\/|$)/, /(^|\/)crontab$/,
  /\/Start Menu\/Programs\/Startup(\/|$)/i, /(^|\/)Documents\/(Windows)?PowerShell\/.*profile\.ps1$/i, /^[a-z]:\/(Windows|Program Files( \(x86\))?|ProgramData)(\/|$)/i,
  // Linux: what starts at login (autostart entries, systemd user units, session environment), app launchers and
  // D-Bus services (each names a program the desktop runs), and the X session's startup files.
  /(^|\/)\.config\/(autostart|autostart-scripts|systemd|environment\.d|plasma-workspace\/(env|shutdown))(\/|$)/,
  /(^|\/)\.local\/share\/(systemd|dbus-1|applications|kservices[56]?)(\/|$)/, /\.desktop$/i,
  /(^|\/)\.(xprofile|xinitrc|xsession|xsessionrc|pam_environment|bash_login|bash_logout)$/,
];
// Writing checks these in any letter case: macOS and Windows ignore it (~/.SSH is ~/.ssh there).
const anyCase = (re) => (re.flags.includes('i') ? re : new RegExp(re.source, `${re.flags}i`));
const GUARDED = [...SECRET, ...NO_WRITE].map(anyCase);
// Asked about on a card even for a new file (Skip Allow never skips it): other apps' data and settings in ~/Library
// (iCloud Drive and the cloud folders kept there are the user's own files), and the home folder's own dotfiles and dot
// folders (~/.config, ~/.local/bin, ~/.vimrc). Paths relative to the home folder.
const ASK_WRITE = [/^Library(\/(?!(Mobile Documents|CloudStorage)(\/|$))|$)/i, /^\.[^/]/];
const SYSTEM_ROOTS = ['/System', '/usr', '/bin', '/sbin', '/etc', '/private', '/Library', '/Applications', '/var', '/opt', '/cores'];

const norm = (p, home) => {
  const s = slash(p).trim(), h = slash(home);
  const abs = s === '~' ? h : s.startsWith('~/') ? path.join(h, s.slice(2)) : isAbs(s) ? s : path.join(h, s);
  return path.normalize(abs).replace(/(.)\/$/, '$1');
};
const rel = (abs, home) => { const h = slash(home); return abs === h ? '' : abs.startsWith(h + '/') ? abs.slice(h.length + 1) : abs; };
// Where a path really leads once symlinks are followed (also a dangling link, or a path not made yet): a link in a
// harmless folder can point into ~/.ssh or a startup file.
function realOf(abs, depth = 0) {
  if (depth > 8) return abs;
  try { return slash(fs.realpathSync.native(abs)); } catch {}
  const rest = [];
  let at = abs;
  for (let i = 0; i < 64; i++) {
    try {
      const st = fs.lstatSync(at);
      if (st.isSymbolicLink()) { const t = slash(fs.readlinkSync(at)); return realOf(path.join(isAbs(t) ? t : path.join(path.dirname(at), t), ...rest), depth + 1); }
      return path.join(slash(fs.realpathSync.native(at)), ...rest);
    } catch {
      const up = path.dirname(at);
      if (up === at) return abs;
      rest.unshift(path.basename(at)); at = up;
    }
  }
  return abs;
}
// The same path and where it really leads: every rule is checked against both.
// Windows puts a drive on a /-path (/tmp → D:/tmp) and may change letter case: that's the same path, not a link.
const samePath = (a, b) => { const k = (p) => (process.platform === 'win32' ? p.replace(/^[a-z]:(?=\/)/i, '').toLowerCase() : p); return k(a) === k(b); };
const bothOf = (abs) => { const r = realOf(abs); return samePath(r, abs) ? [abs] : [abs, r]; };

// Buttons that delete, pay, send or sign out: Sidekick needs the user's yes before clicking one,
// even if it was asked to "show" it. Kept in sync with RISKY in hands/main.swift.
// Order matters: the longer Portuguese labels come before their bare verb ("excluir conta" is its own kind, not "excluir").
// Moving to the Trash comes first, whatever is named in between; a "move" (or "put", "throw") as long as a name cut at
// 80 characters, or with 300 or more after it, may have its destination out of sight, so it asks too. Emptying the Trash (or clearing it)
// deletes for good: with or without "the", "my" or quotes. Paying goes by verb and object ("submit" + "your" +
// "payment"), before the bare "send" and "enviar", so its card is the one for paying; a rent or a get pays when there
// is a price within 80 characters of it, on either side. "Replace", "Overwrite", "Upgrade", "Renew", "Reserve" and
// "Deposit" only as the whole label; so are "Empty" (the Mac's Trash), "Post", "Programar" ("Agendar reunião" sends nothing), "Don't Save", "Close without saving", "Revert
// changes", "Confirm wire" ("Confirm wire transfer" goes by its words) and their like ("Don't save password" loses nothing). "Apostar", "Investir", "Resgatar" or "Cash out" only come first. Everyday names that share those words ("Clear all filters", "Add
// credit card", "Ativar plano de fundo", a switch named "Auto-renew subscription", an away game, "Jogar fora de casa",
// a coupon, "Get $10 off") don't ask, but only when the label ends right there.
// "Submit", "Clear", "Sell" and a full or partial refund only as the whole label too; "Redeem", "Resgate total" and "Sell 10" only
// come first ("Resend code" and "Redeem coupon" send and pay nothing). "Reply" and "Forward" aren't here: see replyKind.
export const RISKY_CLICK = /(?:^|[^\p{L}])((?:(?:(?:mover|enviar|mandar|move|send)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:para|pra|pro|ao|à|to|into)|(?:colocar|jogar|put|throw)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:para|pra|pro|ao|à|n[oa]|to|into|in))\s+(?:(?:[oa]s?|meus?|minha|seus?|sua|the|my|your|this)\s+){0,2}(?:pasta\s+(?:d[aeo]\s+)?)?[“”‘’'\x22]?(?:lixo|lixeira|(?:itens\s+)?(?:exclu[ií]dos|eliminados)|trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bin|deleted\s+items)|(?:mover|mueve|enviar|mandar|poner|tirar|echar|pasar|d[eé]placer|placer|mettre|envoyer|jeter|sposta|spostare|metti|verschieben?|bewegen?|legen?|verplaats|verplaatsen|zet|gooi|pindahkan|pindah|alihkan|alih|buang)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:a|à|al|dans|vers|en|nel|in|naar|ke)\s+(?:(?:la|mi|tu|su|ma|votre|mio|tuo|den|de)\s+)?[“”‘’'\x22]?(?:papelera|basura|corbeille|poubelle|papierkorb|cestino|prullenmand|prullenbak|(?:tong\s+)?sampah))(?!@)|in\s+(?:den\s+)?papierkorb\s+(?:legen|verschieben|bewegen|werfen)|naar\s+(?:de\s+)?prullen(?:mand|bak)\s+verplaatsen|vaciar\s+(?:(?:la|mi|tu|su|esta)\s+)?[“”‘’'\x22]?(?:papelera|basura)|vider\s+(?:(?:la|ma|votre)\s+)?[“”‘’'\x22]?(?:corbeille|poubelle)|svuota(?:re)?\s+(?:(?:il|mio|tuo)\s+){0,2}[“”‘’'\x22]?cestino|papierkorb\s+(?:leeren|entleeren)|prullen(?:mand|bak)\s+(?:legen|leegmaken)|leeg\s+(?:de\s+)?[“”‘’'\x22]?prullen(?:mand|bak)|kosongkan\s+[“”‘’'\x22]?(?:tong\s+)?sampah|mover?(?<=^mover?)(?=[\s\S]{74,90}$|[\s\S]{300})|(?:colocar|jogar|put|throw)(?<=^(?:colocar|jogar|put|throw))(?=[\s\S]{72,90}$|[\s\S]{300})|limpar\s+(?:todo\s+)?(?:o\s+)?(?:(?:meu|seu)\s+)?hist[oó]rico|clear\s+(?:(?:the|my|your|this|all)\s+){0,2}(?:(?:(?:browsing|browser|search)\s+)?history|(?:cache\s+and\s+)?(?:(?:browsing|browser|site|website|app|cached|third(?:[-‑–]|\s+)party)\s+)?(?:data(?!\s+filters[\s….]*$)|storage|cookies)|chats|chat(?!\s+filters[\s….]*$)|conversations?|messages)|(?:empty|clear)\s+(?:(?:the|my|your|this|all)\s+){0,2}[“”‘’'\x22]?(?:trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bins?|deleted\s+items|spam|junk)|(?:esvaziar|limpar)\s+(?:tod[oa]s?\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:(?:(?:pasta|caixa)\s+(?:d[aeo]s?\s+)?)?[“”‘’'\x22]?(?:spam|lixos?|lixeiras?|(?:itens\s+)?(?:exclu[ií]dos|eliminados))|conversas?|mensagens|(?:cache\s+e\s+)?(?:dados(?!\s+d[eo]\s+formul[aá]rio[\s….]*$)|cookies|armazenamento))|jogar\s+fora(?!\s+de\s+casa[\s….]*$)|trash\s+this|clear\s+all(?!\s+(?:(?:the|my)\s+)?(?:filters|notifications)[\s….]*$)|(?:leave|exit)\s+(?:(?:the|this|my|your)\s+)?(?:group|channel)|start\s+(?:(?:a|the|my|your|this)\s+)?(?:free\s+)?(?:[0123456789]{0,2}[0123456789](?:[-‑–]|\s+)days?\s+)?(?:free\s+)?trial|(?:iniciar|come[cç]ar)\s+(?:(?:o|um)\s+)?(?:(?:meu|seu)\s+)?teste\s+(?:gr[aá]tis|gratuito)|(?:iniciar|come[cç]ar)\s+(?:(?:a|uma)\s+)?(?:(?:minha|sua)\s+)?avalia[cç][aã]o\s+(?:gr[aá]tis|gratuita)|(?:submit|make(?!\s+(?:(?:the|my|your|this|it)\s+){0,2}default\s+payment\s+method[\s….]*$)|complete|authori[sz]e|approve|process|finali[sz]e|schedule|send|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:\S{1,30}\s+)?payments?(?!\s+method\s+(?:as\s+)?default[\s….]*$)|(?:submit|complete(?!\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}offers?\s+form[\s….]*$)|finali[sz]e|finish|place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:(?!(?:job|work|sort)\s)\S{1,30}\s+)?(?:orders?|purchases?|bids?|bookings?|reservations?(?!\s+details[\s….]*$)|offers?)|(?:make|accept)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:(?!(?:job|work|sort)\s)\S{1,30}\s+)?offers?|(?:concluir|confirmar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}reservas?|(?:autorizar|aprovar|agendar|enviar|submeter|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pagamentos?|submeter\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pedidos?|(?:dar|fazer|enviar|aceitar|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:lances?|ofertas?)|(?:fazer|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}apostas?|autorizar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}d[eé]bitos?|aceitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:proposta(?!\s+de\s+hor[aá]rio[\s….]*$)|propostas)|(?:aplicar|liberar|mover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}dinheiro|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:pix|transfer[eê]ncias?|transfers?|pagamentos?|payments?|boletos?|saques?|withdrawals?|bills?)|(?:programar|(?:re)?agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|boletos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|dep[oó]sitos?)|(?:autorizar|aprovar|agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}faturas?|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar|processar|submeter|executar|iniciar|repetir|aceitar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|dep[oó]sitos?|empr[eé]stimos?)|(?:enviar|mandar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|dinheiro)|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}docs?|efetivar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:compras?|pedidos?)|devolver\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|dinheiro|valor(?:es)?|r?[$€£¥])|(?:efetivar|efetuar|realizar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|estornar|reembolsar|(?:fazer|efetuar|efetivar|realizar|emitir|confirmar|finalizar|concluir|autorizar|aprovar|liberar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:estornos?|reembolsos?)|refund\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?|pix|transfers?|transactions?|charges?|deposits?|orders?|purchases?|sales?|customers?|buyers?|clients?|money)|(?:issue|give|make|process|approve|authori[sz]e|confirm|complete|finish|finali[sz]e|release|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?(?!\s+forms?[\s….]*$)|submit\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?(?!\s+(?:requests?|forms?)[\s….]*$)|return\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?(?!\s+methods?[\s….]*$)|pix(?!\s+keys?[\s….]*$)|transfers?|money|funds)|(?:confirmar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:boletos?|d[eé]bitos?)|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:teds?|transfer[eê]ncias?(?!\s+de\s+titularidade[\s….]*$)|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|empr[eé]stimos?)|(?:cancel|finish|release|start|repeat|accept|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}payments?(?!\s+methods?[\s….]*$)|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?\s+(?:to|of|for|now)|withdrawals?|deposits?|loans?|investments?(?!\s+profiles?[\s….]*$)|redemptions?(?!\s+(?:codes?|of\s+(?:(?:an?|the|your|my)\s+)?(?:coupon|code|points|gift\s+card))[\s….]*$)|pix(?!\s+keys?[\s….]*$))|send\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?|money|funds|pix(?!\s+keys?[\s….]*$))|(?:wire|release|move)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:money|funds)|redeem\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:investments?|shares?|funds)|(?:confirm|approve|authori[sz]e)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}bills?|(?:place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}bets?|pedir\s+de\s+novo|order\s+again|confirm(?:ar)?\s+uberx?|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}viage(?:m|ns)|request\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}rides?|(?:pe[cç]a|pedir|doe|alugue|alugar|reserve|reservar|renove|renovar|recarregue|recarregar|adquira|adquirir|encomende|encomendar|garanta|invista|investir|venda|vender|aposte|apostar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:j[aá]|agora)|(?:order|rent|book|reserve|bid|hire|upgrade|renew|subscribe|donate|invest|sell|trade|recharge)\s+now|pague\s+(?:n[oa]|via)|(?:compre|pague)\s+com|(?:alugar|alugue|rent|obter(?!\s+cupo(?:m|ns)\s+de\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}[\s….]*$)|obtenha|get(?!\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}\s+off[\s….]*$))(?:[^\p{L}]\s*[\s\S]{0,80}?)?[$€£¥]|(?:r|us)?[$€£¥](?:[^$€£¥]{0,80}?[^\p{L}])?(?:alugar|alugue|rent|obter|obtenha|get)|(?:assine(?!\s+(?:(?:a|nossa|minha|sua)\s+)?newsletter\s+agora[\s….]*$)|compre|contrate|pague)\s+(?:\S{1,30}\s+){0,5}(?:j[aá]|agora)|(?:fazer\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:up|down)grade(?!\s+do\s+navegador[\s….]*$)|(?:alterar|mudar|trocar|atualizar)\s+(?:de\s+)?(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:plano(?!\s+de\s+(?:fundo(?:\s+da\s+(?:mesa|[aá]rea\s+de\s+trabalho))?|aula|estudos|projeto)[\s….]*$)|planos|assinatura(?!\s+d[eo]\s+e(?:[-‑–]|\s+)?mail[\s….]*$)|assinaturas)|change\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}plan|(?:go|get|seja)\s+premium|top(?:[-‑–]|\s+)up(?!\s+history[\s….]*$)|upgrade\s+to\s+(?:\S{1,30}\s+)?(?:pro|premium|plus|max|business))|recarregar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:saldos?|celular|cr[eé]ditos?|contas?|moedas?)|(?:boost|promote)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:posts?|ads?)|(?:turbinar|promover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:posts?|publica[cç](?:[aã]o|[oõ]es)|an[uú]ncios?)|(?:start|(?:re)?activate|renew(?!(?<=^auto[-‑–\s]renew)\s+subscription[\s….]*$)|resume|upgrade)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:subscriptions?|memberships?|plan)|(?:ativar|efetivar|iniciar|come[cç]ar|retomar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?(?!\s+de\s+(?:fundo|treinos?|leitura|aulas?|estudos?)[\s….]*$)|assinaturas?)|(?:reativar|renovar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?|assinaturas?)|(?:add|deposit)\s+(?:(?:more|some|the|your|my)\s+){0,2}(?:funds?|money|credits?(?!\s+cards?[\s….]*$)|balance)|(?:adicionar|colocar|depositar)\s+(?:(?:mais|[oa]s?|meus?|seus?)\s+){0,2}(?:saldos?|fundos|dinheiro|cr[eé]ditos?)|(?:start|(?:re)?activate|launch)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}campaigns?|(?:(?:re)?ativar|iniciar|come[cç]ar|lan[cç]ar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}campanhas?|(?:concluir|executar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|(?:fazer|efetuar|efetivar|realizar|confirmar|finalizar|concluir|autorizar|aprovar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:devolu[cç](?:[aã]o|[oõ]es)\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|valor(?:es)?|dinheiro)|transa[cç](?:[aã]o|[oõ]es)|valor(?:es)?\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?|boletos?))|(?:confirm|authori[sz]e|approve|release|submit|process|complete|finish|finali[sz]e|accept|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}transactions?|(?:request|apply\s+for)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:withdrawals?|redemptions?|loans?)|pedir\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:empr[eé]stimos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$))|(?:quitar|parcelar|antecipar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:faturas?|parcelas?|d[ií]vidas?|empr[eé]stimos?|financiamentos?|boletos?|contas?|pagamentos?|compras?|saldos?|d[eé]bitos?|valor(?:es)?|tota(?:l|is)|restantes?|cart(?:[aã]o|[oõ]es)|cr[eé]ditos?|carn[eê]s?|contratos?|acordos?|multas?|juros|impostos?|hipotecas?|mensalidades?|presta[cç](?:[aã]o|[oõ]es)|pend[eê]ncias?|pix)|prepay|settle\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:bills?|invoices?|debts?|loans?|balances?)|vender\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:a[cç](?:[aã]o|[oõ]es)|ativos?|cotas?|fundos?|t[ií]tulos?|moedas?|cripto(?:moedas?)?|bitcoins?|tudo)|sell\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shares?|stocks?|assets?|bonds?|funds?|coins?|crypto|bitcoins?|positions?|all|everything)|reenviar(?!\s+(?:(?:o|um)\s+)?c[oó]digo(?:\s+(?:de\s+(?:verifica[cç][aã]o|seguran[cç]a|confirma[cç][aã]o|acesso)|por\s+(?:sms|e[-‑–]?mail)))?[\s….]*$)|resend(?!\s+(?:(?:the|a|my)\s+)?(?:(?:verification|security|confirmation|access)\s+)?code[\s….]*$)|zerar|resetar|limpar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:carrinhos?|cestas?|sacolas?)|(?:clear|empty)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shopping\s+)?(?:carts?|baskets?|bags?)|doar|donate|impulsionar|assinar|subscribe|contratar|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:envios?|sends?|mensage(?:m|ns)|messages?|e[-‑–]?mails?|publica[cç](?:[aã]o|[oõ]es)|posts?|postage(?:m|ns)|tweets?|campanhas?|campaigns?|respostas?|repl(?:y|ies)|sms|newsletters?|stor(?:y|ies)|reels?)|post\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:comment|reply)|submit\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}forms?|(?:re)?schedule\s+for\s+later|delete|remove|erase|destroy|wipe|reset|deactivate|close (my |your )?account|cancel (my |your |the )?(subscription|plan|membership|account|order)|unsubscribe|pay|purchase|buy|place (the |your )?order|checkout|check out|confirm (payment|order|purchase|transfer)|send|transfer|withdraw|uninstall|discard|sign out|log out|logout|format|revoke|publish|(?:excluir|apagar|deletar|remover|eliminar|desativar|cancelar|encerrar|finalizar|terminar|fechar|sair\s+d[ae]s?)\s+(?:tod[oa]s\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:contas?|sess(?:[aã]o|[oõ]es)|dispositivos)|(?:cancelar|encerrar|confirmar|finalizar|concluir|fechar|fazer|efetuar|realizar)\s+(?:tod[oa]s\s+)?(?:(?:[oa]s?|uma?)\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:assinaturas?|planos?|inscri[cç](?:[aã]o|[oõ]es)|pedidos?|compras?|pagamentos?|transfer[eê]ncias?|saques?|pix)|confirmar\s+(?:a\s+)?exclus[aã]o|restaurar\s+(?:[oa]s?\s+)?(?:padr(?:[aã]o|[oõ]es)|configura[cç](?:[aã]o|[oõ]es))\s+d[ae]\s+f[aá]brica|restore\s+(?:(?:the|my|your|all)\s+){0,2}factory\s+(?:defaults?|settings)|limpar\s+tudo|sair(?<!\p{L}[^\p{L}]sair)(?!\s+d[aeo]s?\s+(?:telas?|modo|apresenta[cç][aã]o|visualiza[cç][aã]o)(?!\p{L}))|formatar(?!\s+(?:[oa]s?\s+)?(?:textos?|par[aá]grafos?|c[eé]lulas?|fontes?)(?!\p{L}))|deletar|remover|publicar|postar|transferir|sacar|desinstalar|esvaziar|descartar|redefinir|desativar|revogar|desconectar|deslogar|desinscrever|descadastrar|eliminar|borrar|pagar|comprar|enviar|cerrar sesi[oó]n|supprimer|effacer|payer|acheter|envoyer|se d[eé]connecter|d[eé]connexion|l[oö]schen|entfernen|bezahlen|kaufen|senden|abmelden|excluir|apagar|elimina|cancella|paga|acquista|invia|esci|verwijderen|betalen|kopen|verzenden|uitloggen|afmelden|padam|hapus|bayar|beli|hantar|kirim|log keluar|nyahlanggan)(?![\p{L}])|删除|刪除|移除|清空|支付|付款|购买|購買|发送|發送|退出登录|登出|注销|削除|消去|支払|購入|送信|ログアウト|退会|삭제|결제|구매|전송|보내기|로그아웃|(?:移到|移至|移入|移动到|移動到|放入|放到|丢到|丟到|扔到)(?:废纸篓|廢紙簍|回收站|垃圾桶|垃圾箱|資源回收筒)|(?:ゴミ箱|ごみ箱)(?:に入れる|に移動|へ移動|に移す|に捨てる|を空にする)|휴지통(?:으로|에)\s+(?:이동|옮기기|버리기|넣기)|휴지통을?\s+비우기|^\s*(?:(?:substituir|replace|sobrescrever|overwrite)\s*|(?:upgrade|renovar|renew|reservar|reserve|depositar|deposit|refund|quitar|parcelar|empty|programar|agendar|schedule|post|tweet|repost|repostar|submit|clear|limpar|sell|vender|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}wires?|(?:full|partial|total)\s+refund|(?:reembolso|estorno|devolu[cç][aã]o)\s+(?:total|parcial|integral)|(?:full|total|early|partial)\s+(?:redemption|withdrawal)|confirmar\s+(?:(?:os?|este|esse|meu|seu)\s+)?valor(?:es)?(?:\s+total)?|confirm\s+(?:(?:the|this|your|my)\s+)?(?:total\s+)?amounts?)[\s….]*)$|^\s*(?:(?:n[aã]o\s+(?:salvar|guardar)|(?:don['’]?t|do\s+not)\s+save|(?:fechar|sair|continuar|encerrar|prosseguir)\s+sem\s+(?:salvar|guardar)|(?:close|exit|quit|leave|continue)\s+without\s+saving)(?:\s+(?:(?:todas|as|suas|minhas|all|the|my|your)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as|changes))?|reverter\s+(?:(?:todas|as|suas|minhas)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as)|revert\s+(?:(?:all|the|my|your)\s+){0,3}changes)[\s.…]*$|^\s*(?:apostar|bet\s+(?:now|r?[$€£¥]|[0123456789])|refund\s+(?:now|all|r?[$€£¥]|[0123456789])|(?:finalizar|concluir|dobrar|aumentar|registrar)\s+(?:(?:as?|uma|minhas?|suas?)\s+){0,2}apostas?|(?:place|submit|confirm|make|double|raise)\s+(?:(?:an?|the|my|your|all)\s+){0,2}(?:bets?|wagers?)|cash(?:[-‑–]|\s+)?out|investir|resgatar(?!\s+(?:(?:os?|um)\s+)?(?:cupom|c[oó]digo|pontos)[\s….]*$)|redeem(?!\s+(?:(?:an?|the|your|my)\s+)?(?:coupons?|codes?|points|vouchers?|gift\s+cards?)[\s….]*$)|resgate\s+(?:total|parcial|antecipado)|(?:sell|vender)\s+(?:r?[$€£¥]|[0123456789])|(?:quitar|parcelar)\s+(?:tudo|agora|j[aá]|hoje|antes|antecipad(?:[oa]s?|amente)|(?:integral|total|parcial)(?:mente)?|[aà]\s+vista|com|sem|em|e|nas?|pel[oa]s?|via|(?:nos?|por)\s+(?:(?:meu|seu)\s+)?(?:pix|boletos?|cart(?:[aã]o|[oõ]es)|cr[eé]dito|d[eé]bito|carn[eê]|dinheiro|saldo|banco|app|aplicativo|site)|de\s+uma\s+(?:s[oó]\s+)?vez|(?:(?:o|[oa]s|at[eé])\s+)?(?:(?:r|us)?[$€£¥]|[0123456789]x|[0123456789](?![0123456789]{0,6}\s+(?:filtros?|favoritos?|elementos?|art[ií]culos?|productos?|etiquetas?|archivos?|fotos?)[\s….]*$)))|confirmar\s+(?:o\s+)?valor\s+(?:de\s+)?(?:r?[$€£¥]|[0123456789]))(?!\p{L})/iu;
export const NAME_MAX = 2000; // a longer name isn't read through: it asks
// What a name can hold that nobody sees: soft hyphens, zero-width characters and direction marks. "Pa<U+200B>gar" asks as
// "Pagar" does. It's also read with a space for each: one may be all that parts two words, and then it asks too.
export const UNSEEN = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;
const readings = (name) => { const s = String(name ?? ''), seen = s.replace(UNSEEN, ''); return (seen === s ? [s] : [seen, s.replace(UNSEEN, ' ')]).map((x) => x.normalize('NFC')); };
// The same name as a card shows it; an emoji keeps the joiner that makes it one (👩‍💻).
const HIDES = new RegExp(String.raw`(?!(?<=\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]?)\u200D\p{Extended_Pictographic})${UNSEEN.source}`, 'gu');
const shownName = (name) => String(name ?? '').replace(HIDES, '');
export const isRiskyClick = (label) => String(label ?? '').length > NAME_MAX || readings(label).some((s) => RISKY_CLICK.test(s));
/** A control's whole name, or its label when nothing was cut from it. */
export const wholeName = (c) => String(c?.name ?? c?.label ?? '');
/**
 * Does clicking this control ({ label, name, cut, role }, from the helper) need a yes? It goes by the whole name, never
 * only the 80 characters in its label. A name that came cut asks: what matters may be in the part that's missing. In a
 * field (its name can be the text in it) a click only puts the cursor there, so its label is enough.
 */
export function isRiskyControl(c) {
  const label = String(c?.label ?? '');
  if (isRiskyClick(label)) return true;
  if (/field|area|combo/i.test(c?.role ?? '')) return false;
  return !!c?.cut || (c?.name == null ? [...label].length >= LABEL_CUT : isRiskyClick(c.name));
}
const LABEL_CUT = 80; // where the helpers cut a label
// Names too common to ask every time, which still publish a text ('post') or settle a payment ('money') in some windows.
// Only the plan's side knows the window (tools.mjs act_in_app), so they aren't in RISKY_CLICK nor in the helpers. Only the
// whole name, with no more letters: "✓ Confirmar", "Confirmar R$ 120,00", "Comentar (12)".
const MAYBE = /^[^\p{L}]*(?:(comentar|comment|tuitar|(?:publicar|adicionar|postar|add|post) (?:(?:um|o|seu|a|your) )?(?:coment[aá]rio|comment))|confirmar|confirm|aprovar|liquidar|amortizar)(?!\p{L})(?:[^\p{L}]|r(?=\$))*$/iu;
export const maybeRisky = (name) => { const m = readings(String(name ?? '').slice(0, NAME_MAX)).map((s) => MAYBE.exec(s)).find(Boolean); return !m ? '' : m[1] ? 'post' : 'money'; };
/** Does this text speak of a payment, a Pix, a transfer or an amount? */
export const aboutMoney = (text) => /[$€]|(?<!\p{L})(?:pagamentos?|pagar|payments?|pay|pix|transfer[eê]ncias?|transferir|transfers?|valor|amount)(?!\p{L})/iu.test(String(text ?? '').normalize('NFC'));
const DIALOG_MODS = /^(?:cmd|command|ctrl|control|shift|opt|option|alt|meta|super|win|cmdorctrl)$/;
/** A key that answers a dialog without a click: 'enter', 'space', 'cmdd' (Don't Save on the Mac), 'letter' (alone or with Alt), or 'other'. */
export function dialogKey(key) {
  const k = String(key ?? '').toLowerCase().replace(/\s+/g, '');
  if (key === ' ' || /^(?:shift\+)?space(?:bar)?$/.test(k)) return 'space';
  const mods = k.split('+'), last = mods.pop();
  if (!mods.every((m) => DIALOG_MODS.test(m))) return 'other';
  if (/^(?:return|enter|kp_?enter|keypadenter|numpadenter|numenter)$/.test(last)) return 'enter';
  if (last === 'd' && mods.length && mods.every((m) => /^(?:cmd|command|meta|super|cmdorctrl)$/.test(m))) return 'cmdd';
  return /^\p{L}$/u.test(last) && mods.every((m) => /^(?:alt|opt|option)$/.test(m)) ? 'letter' : 'other';
}
/**
 * Does this key need a yes with this dialog open (null: none is)? 'go', 'unknown' (nobody can name what it presses: ask)
 * or the risky control it would press. d, from the helper's `dialog`: web, button (the default one), focus (field: text or
 * a list, which it doesn't press) and buttons. The helpers have the same rule (dialogVerdict, dialog_verdict). also: the
 * controls that need one here by more than their name (maybeRisky).
 */
export function dialogAsks(key, d, also = []) {
  const kind = dialogKey(key);
  if (!d || kind === 'other') return 'go';
  const { web, button, focus } = d, field = !!focus?.field;
  const named = (c) => !!String(c?.label ?? '').trim(), risky = (c) => also.includes(c) || isRiskyControl(c && { ...c, role: '' });
  if (kind === 'cmdd' || kind === 'letter') {
    if (web || (kind === 'letter' && field && !String(key).includes('+'))) return 'go'; // the browser's, or only typed
    const all = (d.buttons ?? []).filter(named);
    return all.find(risky) ?? (all.length ? 'go' : 'unknown');
  }
  if (kind === 'space' && field) return 'go';
  if (kind === 'enter') {
    if (risky(button)) return button;
    if (!field && risky(focus)) return focus;
    if (named(button) || (web && field)) return 'go';
  }
  return field || !named(focus) ? 'unknown' : risky(focus) ? focus : 'go';
}
// Which kind of risky click a label is ("Delete post" → "delete"), so one yes can cover the same kind and no other.
export function riskyKind(label) {
  const all = readings(String(label ?? '').slice(0, NAME_MAX)), find = (re) => all.reduce((m, s) => m ?? re.exec(s), null), m = find(NOT_SAVED) ?? find(RISKY_CLICK); // "Sair sem salvar" isn't "Sair"
  const kind = m && (m[1] ?? m[0]).toLowerCase().replace(/\s+/g, ' ').replace(/[\s.…]+$/, '').trim();
  return /^(?:mover?|colocar|jogar|put|throw)$/.test(kind) ? 'move to trash' : kind; // cut before its destination
}

// ---------- where typed text lands ----------
// Messaging and mail apps (or their web pages, by window title or address), where Return alone sends.
export const MESSAGING = /\b(whatsapp|telegram|signal|slack|discord|teams|messages|mensagens|messenger|imessage|e?mail|webmail|hotmail|inbox|gmail|outlook|thunderbird|spark|airmail|mailspring|mimestream|fastmail|superhuman|skype|wechat|viber|mattermost|element|zoom|webex|linkedin|instagram|kakao ?talk|beeper|google chat|chat\.google)\b/i;
// Chat apps whose name is a common word, or in letters \b doesn't know: only by the whole name.
const CHAT_APP = /^\s*(?:line(?: (?:desktop|messenger|beta))?|카카오톡|ライン)\s*$/iu;
/** A chat or mail app, by its name. */
export const isChatApp = (app) => MESSAGING.test(String(app ?? '')) || CHAT_APP.test(String(app ?? ''));
// Terminals, where Return runs what was typed, by app name; and the words that say so in an unknown app's window title.
const TERMINAL_APP = /\b(terminal|windowsterminal|openconsole|iterm2?|warp|ghostty|kitty|alacritty|wezterm|hyper|konsole|gnome-terminal|powershell|pwsh|cmd|command prompt|prompt de comando|git bash|mintty|xterm|tabby|tilix|terminator|ptyxis|kgx|putty)\b/i;
const TERMINAL_TITLE = /\b(terminal|zsh|bash|powershell|pwsh|command prompt|prompt de comando|cmd\.exe|cloud ?shell)\b/i;
// Where a line break is only a new line, whatever the file is called.
const TEXT_EDITOR = /^\s*(?:textedit|editor de texto|text editor|gnome-text-editor|gedit|kate|mousepad|notes|notas|notepad|bloco de notas|(?:microsoft )?(?:word|onenote)|wordpad|pages|stickies|sticky notes|libreoffice.*|soffice.*|obsidian|bear|notion|evernote|typora|ulysses|scrivener)\s*$/i;
const CODE_EDITOR = /^\s*(?:visual studio|vs ?code|code|vscodium|codium|cursor|windsurf|zed|sublime|xcode|intellij|pycharm|webstorm|phpstorm|goland|rider|clion|rubymine|datagrip|android studio|textmate|nova|bbedit|coteditor|notepad\+\+|macvim|gvim|emacs)(?![\p{L}\d])/iu;
// Sheets, slides, calendars and the like: what the file or the list is called never makes them a chat.
const OFFICE_APP = /^\s*(?:(?:microsoft )?(?:excel|powerpoint|project|visio)|numbers|keynote|calend[aá]rio|calendar|lembretes|reminders|preview|pr[eé]-visualiza[cç][aã]o)\s*$/iu;
const BROWSER_APP = /\b(browser|safari|chrome|chromium|edge|firefox|arc|brave|opera|vivaldi|orion|zen)\b/i;
export const isBrowserApp = (app) => BROWSER_APP.test(String(app ?? ''));
// E-mail apps, where a line break in the text is only a new line (Send, or Command+Return, sends): by the bundle id
// (Mac) or program name (Windows) when it's known, else by the exact name. A chat's bundle id wins over any name.
const MAIL_APP = /^\s*(?:mail|apple mail|(?:microsoft )?outlook|(?:mozilla )?thunderbird|spark(?: mail| desktop)?|airmail(?: \d)?|mailspring|mimestream|fastmail|superhuman)\s*$/i;
const MAIL_ID = /^(?:com\.apple\.mail|com\.microsoft\.outlook|org\.mozilla\.(?:thunderbird|thunderbird-daily|thunderbirdbeta)|com\.readdle\.(?:smartemail-mac|sparkdesktop)|it\.bloop\.airmail\d?|com\.mailspring\.mailspring|com\.mimestream\.mimestream|com\.fastmail\.mac\.fastmail|com\.superhuman\.electron|outlook|olk|hxoutlook|thunderbird|spark|spark desktop|mailspring|fastmail|superhuman)$/i;
const CHAT_ID = /^(?:com\.apple\.(?:mobilesms|ichat)|net\.whatsapp\..*|desktop\.whatsapp|whatsapp.*|ru\.keepcoder\.telegram|org\.telegram\..*|com\.tdesktop\.telegram|com\.tinyspeck\..*|com\.hnc\.discord.*|com\.microsoft\.teams\d?|ms-teams|us\.zoom\..*|org\.whispersystems\..*|com\.facebook\.archon.*|com\.skype\..*|mattermost\..*|im\.riot\..*|jp\.naver\.line.*|com\.linecorp\..*|line|com\.kakao\..*|kakaotalk)$/i;
// Web e-mail, by the exact host and the start of the path; its chat pages (Google Chat inside Gmail) aren't e-mail.
const MAIL_SITES = { 'mail.google.com': /^\/mail(?:\/|$)/, 'outlook.live.com': /^\/mail(?:\/|$)/, 'outlook.office.com': /^\/mail(?:\/|$)/, 'outlook.office365.com': /^\/mail(?:\/|$)/, 'outlook.cloud.microsoft': /^\/mail(?:\/|$)/, 'mail.yahoo.com': /^\//, 'mail.proton.me': /^\//, 'app.fastmail.com': /^\/mail(?:\/|$)/, 'mail.superhuman.com': /^\//, 'www.icloud.com': /^\/mail(?:\/|$)/ };
const CHAT_PART = /[/#?&=](?:chat|dm|rooms?|spaces?)(?=[/#?&=]|$)/i;
// Google Docs, Sheets, Slides and Forms: a document, whatever it is called.
const DOC_SITES = /^(?:docs|sheets|slides|forms|drive)\.google\.com$/;
// Parts of any other address that name a chat, an inbox or a terminal: a whole word of the host, a whole step of the path.
const CHAT_HOST = /^(?:chat|webchat|messaging|zulip|rocketchat)$/i, CHAT_STEP = /^(?:chat|messages?|messaging|mensagens|messenger|direct|dm|inbox|webmail|e?-?mail)$/i;
const SHELL_WORD = /^(?:terminal|webterminal|shell|webshell|cloud-?shell|ttyd|wetty)$/i;
// Chats and web mail that live at anybody's own address: only there does the page's own name (a whole part of the
// title, "geral | Mattermost") add a question.
const OWN_SITE = /^(?:mattermost|rocket\.chat|zulip|element|webmail|roundcube(?: webmail)?|terminal|zsh|bash|cloud ?shell(?: editor)?)$/i;
const TITLE_SHELL = /^(?:terminal|zsh|-?zsh|bash|powershell|pwsh|command prompt|prompt de comando|cmd\.exe|cloud ?shell(?: editor)?)$/i;
const titleParts = (title) => String(title ?? '').split(/\s+[—–-]\s+|\s*[|·•]\s*|:\s+/).map((x) => x.replace(/^\(\d+\)\s*|\s*\[\d+\]$/g, '').trim());
// The characters that act as keys when text is typed key by key: line breaks (\n, \r, vertical tab, form feed, NEL, line
// and paragraph separators, the keypad's Enter \x03) and the other control codes; all but Tab.
export const TYPED_KEYS = /[\u0000-\u0008\u000a-\u001f\u007f\u0085\u2028\u2029]/;
/** What a page is, by its address alone: 'email' (web e-mail), 'message', 'terminal', 'page', or 'unknown' (an address
 *  that can't be read, or one that only looks like a chat or an e-mail's: mail.google.com.example.com). */
export function siteKind(address, title = '') {
  let u;
  const text = String(address ?? '').trim();
  try { u = new URL(/^[\w.-]+:\d+(?:[/?#]|$)/.test(text) ? `http://${text}` : text); } catch { return 'unknown'; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return 'unknown';
  const host = u.host.toLowerCase().replace(/\.$/, '');
  if (Object.hasOwn(MAIL_SITES, host) && u.protocol === 'https:' && MAIL_SITES[host].test(u.pathname)) return CHAT_PART.test(u.pathname + u.search + u.hash) ? 'message' : 'email';
  if (DOC_SITES.test(host)) return 'page';
  if (MESSAGING.test(host)) return 'message';
  const words = host.split(/[.:-]/), steps = u.pathname.split('/').filter(Boolean);
  if (words.some((w) => CHAT_HOST.test(w)) || steps.some((x) => CHAT_STEP.test(x))) return 'message';
  if (words.some((w) => SHELL_WORD.test(w)) || steps.some((x) => SHELL_WORD.test(x))) return 'terminal';
  return titleParts(title).some((x) => OWN_SITE.test(x)) ? 'unknown' : 'page';
}
/** Where text typed in an app goes: 'message', 'email' (a line break is a new line there; Send still sends), 'terminal',
 *  'editor' (text or code), 'page' (a browser's), 'other', or 'unknown' (no app, or a browser whose page nothing names).
 *  id: the app's bundle id or program name; url: the page's address, when the helper read one. With them the title has
 *  no say; it only adds a question about an app or a page that nothing else names. */
export function placeKind(app, title = '', { id = '', url = '' } = {}) {
  const a = String(app ?? '').replace(/\p{Cf}/gu, '').trim(), t = String(title ?? '').trim(), i = String(id ?? '').trim();
  if (CHAT_ID.test(i)) return 'message';
  if (TERMINAL_APP.test(a) || TERMINAL_APP.test(i)) return 'terminal';
  if (TEXT_EDITOR.test(a)) return 'editor';
  // A terminal opened as one of the editor's own tabs is the first part of the title; a project's name never is.
  if (CODE_EDITOR.test(a)) return TITLE_SHELL.test(titleParts(t)[0]) ? 'terminal' : 'editor';
  if (i ? MAIL_ID.test(i) : MAIL_APP.test(a)) return 'email';
  if (isChatApp(a)) return 'message';
  if (isBrowserApp(a)) {
    if (url) return siteKind(url, t);
    if (MESSAGING.test(t)) return 'message';
    if (titleParts(t).some((x) => TITLE_SHELL.test(x))) return 'terminal';
    return t ? 'page' : 'unknown';
  }
  if (OFFICE_APP.test(a)) return 'other';
  if (MESSAGING.test(t)) return 'message';
  if (TERMINAL_TITLE.test(t)) return 'terminal';
  return a ? 'other' : 'unknown';
}
export const isCodeEditor = (app) => CODE_EDITOR.test(String(app ?? ''));
// The apps where typing only writes, by their whole name: "Terminal de pagamento" is none of them, nor is any page.
const ONLY_WRITES = {
  terminal: /^(?:terminal|windows ?terminal|openconsole|iterm2?|warp|ghostty|kitty|alacritty|wezterm|hyper|konsole|gnome-terminal(?:-server)?|(?:windows )?powershell(?: 7)?|pwsh|cmd|command prompt|prompt de comando|git bash|mintty|xterm|tabby|tilix|terminator|ptyxis|kgx|putty)(?:\.exe)?$/i,
  editor: /^(?:textedit|editor de texto|text editor|gnome-text-editor|gedit|kate|mousepad|notes|notas|notepad|bloco de notas|(?:microsoft )?(?:word|onenote)|wordpad|pages|stickies|sticky notes|libreoffice(?: writer)?|soffice(?:\.bin)?|obsidian|bear|notion|evernote|typora|ulysses|scrivener)$/i,
  code: /^(?:(?:microsoft )?visual studio(?: code)?(?: - insiders)?|vs ?code|code(?: - (?:insiders|oss))?|vscodium|codium|cursor|windsurf|zed(?: preview)?|sublime text(?: \d)?|xcode|intellij idea(?: (?:ce|ultimate|community edition))?|pycharm(?: (?:ce|professional|community edition))?|webstorm|phpstorm|goland|rider|clion|rubymine|datagrip|android studio|textmate|nova|bbedit|coteditor|notepad\+\+|macvim|gvim|emacs)(?:\.exe)?$/i,
};
/** 'editor' (its lines go in whatever they say), 'terminal' (a line does nothing until Return), or '' for any other app. */
export function onlyWritesIn(app, title = '') {
  const a = String(app ?? '').trim();
  if (ONLY_WRITES.terminal.test(a)) return 'terminal';
  if (ONLY_WRITES.editor.test(a)) return 'editor';
  return ONLY_WRITES.code.test(a) ? (placeKind(a, title) === 'terminal' ? 'terminal' : 'editor') : '';
}
// The terminal inside a code editor, by the name of the control that has the focus ("Terminal 1, zsh").
export const isShellField = (label) => /^\s*(?:(?:terminal|entrada do terminal|terminal input)(?![-\w.])|(?:zsh|bash|pwsh|powershell)(?![-\w.]))/i.test(String(label ?? ''));
// In an e-mail: its own fields, by name; the box of a chat that shares the window (Google Chat in Gmail: "History is
// on", "Message Ana"), where Return sends; and the search box.
const MAIL_FIELD = /^\s*(?:(?:message|e-?mail) body|body|corpo(?: d[aeo] (?:mensagem|e-?mail))?|texto d[aeo] (?:mensagem|e-?mail)|message text(?: area)?|to|para|assunto|subject|b?cc|cco|recipients|(?:to|cc|bcc) recipients|destinat[aá]rios?|add a subject|adicionar um assunto)(?![\p{L}])/iu;
const CHAT_BOX = /(?:^|[^\p{L}])(?:chat|bate-?papo|conversa|conversation|history is o(?:n|ff)|hist[oó]rico (?:est[aá] )?(?:des)?ativado|historial|historique|coment[aá]r(?:io)?|comment)(?![\p{L}])|^\s*(?:send a |type a |type a new |new )?message(?: to)?\s+(?!body|text|content)\S|^\s*(?:type|write|send) (?:a |an |your )?(?:new |direct )?message|^\s*(?:digite|escreva|enviar|envie) (?:uma |a |sua )?(?:nova )?mensagem|^\s*mensagem (?:para|a|de texto para) /iu;
const SEARCH_BOX = /(?:^|[^\p{L}])(?:search|pesquisar?|buscar?|procurar)(?![\p{L}])/iu;
export const mailFieldKind = (label) => { const l = String(label ?? ''); return MAIL_FIELD.test(l) ? 'mail' : CHAT_BOX.test(l) ? 'chat' : SEARCH_BOX.test(l) ? 'search' : ''; };
// Buttons that open a message to write, in web e-mail and e-mail apps.
export const isComposeClick = (label) => /^\s*(?:escrever|redigir|compose|nov[oa] (?:e-?mail|mensagem)|new (?:e-?mail|mail|message)|responder(?: a todos)?|reply(?: all)?|encaminhar|forward)\s*$/i.test(String(label ?? ''));
// "Reply" and "Forward" open a box in some places and send in others: the plan says which (tools.mjs act_in_app).
export const replyKind = (label) => (readings(label).some((x) => /^\s*(?:encaminhar|forward)(?!\p{L})/iu.test(x)) ? 'forward' : readings(label).some((x) => /^\s*(?:responder|reply)(?!\p{L})/iu.test(x)) ? 'reply' : '');

// ---------- the review card (an Allow with the details: what, where, on what, the exact text) ----------
// Which card a risky step gets: send, delete, pay, or other (sign out, cancel, reset, run, connect…). Works on a
// risky click's words, a tool's name (send_message → send) or a command; in doubt it's other.
const W = (re) => new RegExp(`(?:^|[^\\p{L}])(?:${re})(?![\\p{L}])`, 'iu');
// The same words as in RISKY_CLICK (a test checks).
export const TO_TRASH = String.raw`(?:(?:(?:mover|enviar|mandar|move|send)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:para|pra|pro|ao|à|to|into)|(?:colocar|jogar|put|throw)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:para|pra|pro|ao|à|n[oa]|to|into|in))\s+(?:(?:[oa]s?|meus?|minha|seus?|sua|the|my|your|this)\s+){0,2}(?:pasta\s+(?:d[aeo]\s+)?)?[“”‘’'\x22]?(?:lixo|lixeira|(?:itens\s+)?(?:exclu[ií]dos|eliminados)|trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bin|deleted\s+items)|(?:mover|mueve|enviar|mandar|poner|tirar|echar|pasar|d[eé]placer|placer|mettre|envoyer|jeter|sposta|spostare|metti|verschieben?|bewegen?|legen?|verplaats|verplaatsen|zet|gooi|pindahkan|pindah|alihkan|alih|buang)\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?(?:a|à|al|dans|vers|en|nel|in|naar|ke)\s+(?:(?:la|mi|tu|su|ma|votre|mio|tuo|den|de)\s+)?[“”‘’'\x22]?(?:papelera|basura|corbeille|poubelle|papierkorb|cestino|prullenmand|prullenbak|(?:tong\s+)?sampah))(?!@)`;
export const EMPTY_TRASH = String.raw`in\s+(?:den\s+)?papierkorb\s+(?:legen|verschieben|bewegen|werfen)|naar\s+(?:de\s+)?prullen(?:mand|bak)\s+verplaatsen|vaciar\s+(?:(?:la|mi|tu|su|esta)\s+)?[“”‘’'\x22]?(?:papelera|basura)|vider\s+(?:(?:la|ma|votre)\s+)?[“”‘’'\x22]?(?:corbeille|poubelle)|svuota(?:re)?\s+(?:(?:il|mio|tuo)\s+){0,2}[“”‘’'\x22]?cestino|papierkorb\s+(?:leeren|entleeren)|prullen(?:mand|bak)\s+(?:legen|leegmaken)|leeg\s+(?:de\s+)?[“”‘’'\x22]?prullen(?:mand|bak)|kosongkan\s+[“”‘’'\x22]?(?:tong\s+)?sampah`;
const TRASH_CJK = String.raw`(?:移到|移至|移入|移动到|移動到|放入|放到|丢到|丟到|扔到)(?:废纸篓|廢紙簍|回收站|垃圾桶|垃圾箱|資源回收筒)|(?:ゴミ箱|ごみ箱)(?:に入れる|に移動|へ移動|に移す|に捨てる|を空にする)|휴지통(?:으로|에)\s+(?:이동|옮기기|버리기|넣기)|휴지통을?\s+비우기`;
// "Enviar DOC" is a bank transfer; "Enviar docs" sends files.
const PAY = W(String.raw`^\s*(?:upgrade|renovar|renew|reservar|reserve|depositar|deposit|refund|quitar|parcelar|sell|vender|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}wires?|(?:full|partial|total)\s+refund|(?:reembolso|estorno|devolu[cç][aã]o)\s+(?:total|parcial|integral)|(?:full|total|early|partial)\s+(?:redemption|withdrawal)|confirmar\s+(?:(?:os?|este|esse|meu|seu)\s+)?valor(?:es)?(?:\s+total)?|confirm\s+(?:(?:the|this|your|my)\s+)?(?:total\s+)?amounts?)[\s….]*$|(?:concluir|executar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|(?:fazer|efetuar|efetivar|realizar|confirmar|finalizar|concluir|autorizar|aprovar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:devolu[cç](?:[aã]o|[oõ]es)\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|valor(?:es)?|dinheiro)|transa[cç](?:[aã]o|[oõ]es)|valor(?:es)?\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?|boletos?))|(?:confirm|authori[sz]e|approve|release|submit|process|complete|finish|finali[sz]e|accept|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}transactions?|(?:request|apply\s+for)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:withdrawals?|redemptions?|loans?)|pedir\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:empr[eé]stimos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$))|(?:quitar|parcelar|antecipar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:faturas?|parcelas?|d[ií]vidas?|empr[eé]stimos?|financiamentos?|boletos?|contas?|pagamentos?|compras?|saldos?|d[eé]bitos?|valor(?:es)?|tota(?:l|is)|restantes?|cart(?:[aã]o|[oõ]es)|cr[eé]ditos?|carn[eê]s?|contratos?|acordos?|multas?|juros|impostos?|hipotecas?|mensalidades?|presta[cç](?:[aã]o|[oõ]es)|pend[eê]ncias?|pix)|prepay|settle\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:bills?|invoices?|debts?|loans?|balances?)|vender\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:a[cç](?:[aã]o|[oõ]es)|ativos?|cotas?|fundos?|t[ií]tulos?|moedas?|cripto(?:moedas?)?|bitcoins?|tudo)|sell\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shares?|stocks?|assets?|bonds?|funds?|coins?|crypto|bitcoins?|positions?|all|everything)|(?:finalizar|fazer)\s+(?:(?:[oa]s?|uma?)\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?pedidos?|start\s+(?:(?:a|the|my|your|this)\s+)?(?:free\s+)?(?:[0123456789]{0,2}[0123456789](?:[-‑–]|\s+)days?\s+)?(?:free\s+)?trial|(?:iniciar|come[cç]ar)\s+(?:(?:o|um)\s+)?(?:(?:meu|seu)\s+)?teste\s+(?:gr[aá]tis|gratuito)|(?:iniciar|come[cç]ar)\s+(?:(?:a|uma)\s+)?(?:(?:minha|sua)\s+)?avalia[cç][aã]o\s+(?:gr[aá]tis|gratuita)|(?:submit|make(?!\s+(?:(?:the|my|your|this|it)\s+){0,2}default\s+payment\s+method[\s….]*$)|complete|authori[sz]e|approve|process|finali[sz]e|schedule|send|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:\S{1,30}\s+)?payments?(?!\s+method\s+(?:as\s+)?default[\s….]*$)|(?:submit|complete(?!\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}offers?\s+form[\s….]*$)|finali[sz]e|finish|place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:(?!(?:job|work|sort)\s)\S{1,30}\s+)?(?:orders?|purchases?|bids?|bookings?|reservations?(?!\s+details[\s….]*$)|offers?)|(?:make|accept)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:(?!(?:job|work|sort)\s)\S{1,30}\s+)?offers?|(?:concluir|confirmar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}reservas?|(?:autorizar|aprovar|agendar|enviar|submeter|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pagamentos?|submeter\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pedidos?|(?:dar|fazer|enviar|aceitar|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:lances?|ofertas?)|(?:fazer|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}apostas?|autorizar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}d[eé]bitos?|aceitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:proposta(?!\s+de\s+hor[aá]rio[\s….]*$)|propostas)|(?:aplicar|liberar|mover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}dinheiro|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:pix|transfer[eê]ncias?|transfers?|pagamentos?|payments?|boletos?|saques?|withdrawals?|bills?)|(?:programar|(?:re)?agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|boletos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|dep[oó]sitos?)|(?:autorizar|aprovar|agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}faturas?|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar|processar|submeter|executar|iniciar|repetir|aceitar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|dep[oó]sitos?|empr[eé]stimos?)|(?:enviar|mandar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|doc|transfer[eê]ncias?|pagamentos?|dinheiro)|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}docs?|efetivar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:compras?|pedidos?)|devolver\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|dinheiro|valor(?:es)?|r?[$€£¥])|(?:efetivar|efetuar|realizar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|estornar|reembolsar|(?:fazer|efetuar|efetivar|realizar|emitir|confirmar|finalizar|concluir|autorizar|aprovar|liberar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:estornos?|reembolsos?)|refund\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?|pix|transfers?|transactions?|charges?|deposits?|orders?|purchases?|sales?|customers?|buyers?|clients?|money)|(?:issue|give|make|process|approve|authori[sz]e|confirm|complete|finish|finali[sz]e|release|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?(?!\s+forms?[\s….]*$)|submit\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?(?!\s+(?:requests?|forms?)[\s….]*$)|return\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?(?!\s+methods?[\s….]*$)|pix(?!\s+keys?[\s….]*$)|transfers?|money|funds)|(?:confirmar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:boletos?|d[eé]bitos?)|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:teds?|transfer[eê]ncias?(?!\s+de\s+titularidade[\s….]*$)|saques?|resgates?(?!\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)[\s….]*$)|investimentos?|empr[eé]stimos?)|(?:cancel|finish|release|start|repeat|accept|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}payments?(?!\s+methods?[\s….]*$)|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?\s+(?:to|of|for|now)|withdrawals?|deposits?|loans?|investments?(?!\s+profiles?[\s….]*$)|redemptions?(?!\s+(?:codes?|of\s+(?:(?:an?|the|your|my)\s+)?(?:coupon|code|points|gift\s+card))[\s….]*$)|pix(?!\s+keys?[\s….]*$))|send\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?|money|funds|pix(?!\s+keys?[\s….]*$))|(?:wire|release|move)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:money|funds)|redeem\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:investments?|shares?|funds)|(?:confirm|approve|authori[sz]e)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}bills?|(?:place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}bets?|pedir\s+de\s+novo|order\s+again|confirm(?:ar)?\s+uberx?|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}viage(?:m|ns)|request\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}rides?|(?:pe[cç]a|pedir|doe|alugue|alugar|reserve|reservar|renove|renovar|recarregue|recarregar|adquira|adquirir|encomende|encomendar|garanta|invista|investir|venda|vender|aposte|apostar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:j[aá]|agora)|(?:order|rent|book|reserve|bid|hire|upgrade|renew|subscribe|donate|invest|sell|trade|recharge)\s+now|pague\s+(?:n[oa]|via)|(?:compre|pague)\s+com|(?:alugar|alugue|rent|obter(?!\s+cupo(?:m|ns)\s+de\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}[\s….]*$)|obtenha|get(?!\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}\s+off[\s….]*$))(?:[^\p{L}]\s*[\s\S]{0,80}?)?[$€£¥]|(?:r|us)?[$€£¥](?:[^$€£¥]{0,80}?[^\p{L}])?(?:alugar|alugue|rent|obter|obtenha|get)|(?:assine(?!\s+(?:(?:a|nossa|minha|sua)\s+)?newsletter\s+agora[\s….]*$)|compre|contrate|pague)\s+(?:\S{1,30}\s+){0,5}(?:j[aá]|agora)|(?:fazer\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:up|down)grade(?!\s+do\s+navegador[\s….]*$)|(?:alterar|mudar|trocar|atualizar)\s+(?:de\s+)?(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:plano(?!\s+de\s+(?:fundo(?:\s+da\s+(?:mesa|[aá]rea\s+de\s+trabalho))?|aula|estudos|projeto)[\s….]*$)|planos|assinatura(?!\s+d[eo]\s+e(?:[-‑–]|\s+)?mail[\s….]*$)|assinaturas)|change\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}plan|(?:go|get|seja)\s+premium|top(?:[-‑–]|\s+)up(?!\s+history[\s….]*$)|upgrade\s+to\s+(?:\S{1,30}\s+)?(?:pro|premium|plus|max|business))|recarregar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:saldos?|celular|cr[eé]ditos?|contas?|moedas?)|(?:boost|promote)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:posts?|ads?)|(?:turbinar|promover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:posts?|publica[cç](?:[aã]o|[oõ]es)|an[uú]ncios?)|(?:start|(?:re)?activate|renew(?!(?<=^auto[-‑–\s]renew)\s+subscription[\s….]*$)|resume|upgrade)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:subscriptions?|memberships?|plan)|(?:ativar|efetivar|iniciar|come[cç]ar|retomar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?(?!\s+de\s+(?:fundo|treinos?|leitura|aulas?|estudos?)[\s….]*$)|assinaturas?)|(?:reativar|renovar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?|assinaturas?)|(?:add|deposit)\s+(?:(?:more|some|the|your|my)\s+){0,2}(?:funds?|money|credits?(?!\s+cards?[\s….]*$)|balance)|(?:adicionar|colocar|depositar)\s+(?:(?:mais|[oa]s?|meus?|seus?)\s+){0,2}(?:saldos?|fundos|dinheiro|cr[eé]ditos?)|(?:start|(?:re)?activate|launch)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}campaigns?|(?:(?:re)?ativar|iniciar|come[cç]ar|lan[cç]ar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}campanhas?|doar|donate|impulsionar|` + 'pay|payment|purchase|buy|charge|refund|checkout|check out|place (?:the |your )?order|confirm (?:payment|order|purchase|transfer)|transfer|withdraw|pagar|pagamentos?|comprar|compras?|transferir|transfer[eê]ncias?|sacar|saques?|pix|payer|acheter|bezahlen|kaufen|paga|acquista|betalen|kopen|bayar|beli|assinar|subscribe|contratar')
  , PAY_CJK = /支付|付款|购买|購買|支払|購入|결제|구매/u;
const BET = /^\s*(?:apostar|bet\s+(?:now|r?[$€£¥]|[0123456789])|refund\s+(?:now|all|r?[$€£¥]|[0123456789])|(?:finalizar|concluir|dobrar|aumentar|registrar)\s+(?:(?:as?|uma|minhas?|suas?)\s+){0,2}apostas?|(?:place|submit|confirm|make|double|raise)\s+(?:(?:an?|the|my|your|all)\s+){0,2}(?:bets?|wagers?)|cash(?:[-‑–]|\s+)?out|investir|resgatar(?!\s+(?:(?:os?|um)\s+)?(?:cupom|c[oó]digo|pontos)[\s….]*$)|redeem(?!\s+(?:(?:an?|the|your|my)\s+)?(?:coupons?|codes?|points|vouchers?|gift\s+cards?)[\s….]*$)|resgate\s+(?:total|parcial|antecipado)|(?:sell|vender)\s+(?:r?[$€£¥]|[0123456789])|(?:quitar|parcelar)\s+(?:tudo|agora|j[aá]|hoje|antes|antecipad(?:[oa]s?|amente)|(?:integral|total|parcial)(?:mente)?|[aà]\s+vista|com|sem|em|e|nas?|pel[oa]s?|via|(?:nos?|por)\s+(?:(?:meu|seu)\s+)?(?:pix|boletos?|cart(?:[aã]o|[oõ]es)|cr[eé]dito|d[eé]bito|carn[eê]|dinheiro|saldo|banco|app|aplicativo|site)|de\s+uma\s+(?:s[oó]\s+)?vez|(?:(?:o|[oa]s|at[eé])\s+)?(?:(?:r|us)?[$€£¥]|[0123456789]x|[0123456789](?![0123456789]{0,6}\s+(?:filtros?|favoritos?|elementos?|art[ií]culos?|productos?|etiquetas?|archivos?|fotos?)[\s….]*$)))|confirmar\s+(?:o\s+)?valor\s+(?:de\s+)?(?:r?[$€£¥]|[0123456789]))(?!\p{L})/iu, NOT_SAVED = /^\s*(?:(?:n[aã]o\s+(?:salvar|guardar)|(?:don['’]?t|do\s+not)\s+save|(?:fechar|sair|continuar|encerrar|prosseguir)\s+sem\s+(?:salvar|guardar)|(?:close|exit|quit|leave|continue)\s+without\s+saving)(?:\s+(?:(?:todas|as|suas|minhas|all|the|my|your)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as|changes))?|reverter\s+(?:(?:todas|as|suas|minhas)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as)|revert\s+(?:(?:all|the|my|your)\s+){0,3}changes)[\s.…]*$/iu; // as in RISKY_CLICK
const DELETE = W(TO_TRASH + String.raw`|^\s*empty[\s….]*$|${EMPTY_TRASH}|limpar\s+(?:todo\s+)?(?:o\s+)?(?:(?:meu|seu)\s+)?hist[oó]rico|clear\s+(?:(?:the|my|your|this|all)\s+){0,2}(?:(?:(?:browsing|browser|search)\s+)?history|(?:cache\s+and\s+)?(?:(?:browsing|browser|site|website|app|cached|third(?:[-‑–]|\s+)party)\s+)?(?:data(?!\s+filters[\s….]*$)|storage|cookies)|chats|chat(?!\s+filters[\s….]*$)|conversations?|messages)|(?:empty|clear)\s+(?:(?:the|my|your|this|all)\s+){0,2}[“”‘’'\x22]?(?:trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bins?|deleted\s+items|spam|junk)|(?:esvaziar|limpar)\s+(?:tod[oa]s?\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:(?:(?:pasta|caixa)\s+(?:d[aeo]s?\s+)?)?[“”‘’'\x22]?(?:spam|lixos?|lixeiras?|(?:itens\s+)?(?:exclu[ií]dos|eliminados))|conversas?|mensagens|(?:cache\s+e\s+)?(?:dados(?!\s+d[eo]\s+formul[aá]rio[\s….]*$)|cookies|armazenamento))|jogar\s+fora(?!\s+de\s+casa[\s….]*$)|trash\s+this|clear\s+all(?!\s+(?:(?:the|my)\s+)?(?:filters|notifications)[\s….]*$)` + '|delete|remove|erase|destroy|wipe|drop|purge|truncate|discard|uninstall|rm|rmdir|unlink|shred|trash|excluir|exclus[aã]o|apagar|deletar|remover|eliminar|esvaziar|limpar tudo|descartar|desinstalar|supprimer|effacer|l[oö]schen|entfernen|elimina|verwijderen|padam|hapus|borrar')
  , DELETE_CJK = new RegExp(`删除|刪除|移除|清空|削除|消去|삭제|${TRASH_CJK}`, 'u');
const SEND = W(String.raw`^\s*(?:programar|agendar|schedule|post|tweet|repost|repostar|submit)[\s….]*$|reenviar(?!\s+(?:(?:o|um)\s+)?c[oó]digo(?:\s+(?:de\s+(?:verifica[cç][aã]o|seguran[cç]a|confirma[cç][aã]o|acesso)|por\s+(?:sms|e[-‑–]?mail)))?[\s….]*$)|resend(?!\s+(?:(?:the|a|my)\s+)?(?:(?:verification|security|confirmation|access)\s+)?code[\s….]*$)|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:envios?|sends?|mensage(?:m|ns)|messages?|e[-‑–]?mails?|publica[cç](?:[aã]o|[oõ]es)|posts?|postage(?:m|ns)|tweets?|campanhas?|campaigns?|respostas?|repl(?:y|ies)|sms|newsletters?|stor(?:y|ies)|reels?)|post\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:comment|reply)|submit\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}forms?|(?:re)?schedule\s+for\s+later|mandar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}docs|` + 'send|post|tweet|reply|forward|publish|share|invite|mail|sendmail|enviar|publicar|postar|responder|encaminhar|compartilhar|envoyer|senden|invia|verzenden|hantar|kirim')
  , SEND_CJK = /发送|發送|送信|전송|보내기/u;
export function reviewKind(what) {
  const kinds = readings(what).map(kindOf);
  return ['delete', 'pay', 'send'].find((k) => kinds.includes(k)) ?? 'other';
}
function kindOf(words) {
  const s = words.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  if (DELETE.test(s) || DELETE_CJK.test(s) || NOT_SAVED.test(words)) return 'delete';
  if (PAY.test(s) || PAY.test(words) || BET.test(words) || PAY_CJK.test(s)) return 'pay';
  if (SEND.test(s) || SEND.test(words) || SEND_CJK.test(s)) return 'send';
  return 'other';
}
// The card carries every part whole, character for character what runs after Approve. Only past REVIEW_MAX (more than
// anyone reads, or a card can show) is a part cut: what's left out is counted, the card says so, and nothing approves it
// (reviewWhole, checked by review-card.js and sidekick.mjs showAsk).
export const REVIEW_MAX = 1_000_000;
/** All of it on the card? If not, a click on Approve doesn't count. */
export const reviewWhole = (r) => !(r?.targetMore > 0 || r?.textMore > 0);
// What the card calls a field of a connected app's call ("subject" → "Assunto"). Only the label: the call goes out as it
// came, and what the person wrote is never touched. A field it doesn't know keeps its own name.
const FIELDS = {
  subject: () => $t('Subject§field'), body: () => $t('Body§field'), text: () => $t('Text§field'), to: () => $t('To§field'), cc: () => $t('Cc§field'), bcc: () => $t('Bcc§field'), title: () => $t('Title§field'),
  message: () => $t('Message§field'), channel: () => $t('Channel§field'), date: () => $t('Date§field'), start: () => $t('Start§field'), end: () => $t('End§field'), description: () => $t('Description§field'),
  comment: () => $t('Comment§field'), content: () => $t('Content§field'),
};
export const fieldLabel = (key) => { const k = String(key).toLowerCase(); return Object.hasOwn(FIELDS, k) ? FIELDS[k]() : String(key); };
// What the card calls a key ("cmd+return" → "Cmd+Enter"). One it doesn't know stays as it came.
const KEYS = {
  space: () => $t('Space§key'), enter: () => $t('Enter§key'), tab: () => $t('Tab§key'), delete: () => $t('Delete§key'), esc: () => $t('Esc§key'),
  up: () => $t('Up Arrow§key'), down: () => $t('Down Arrow§key'), left: () => $t('Left Arrow§key'), right: () => $t('Right Arrow§key'), home: () => $t('Home§key'), end: () => $t('End§key'),
  pageup: () => $t('Page Up§key'), pagedown: () => $t('Page Down§key'),
};
const KEY_SAME = { return: 'enter', spacebar: 'space', del: 'delete', forwarddelete: 'delete', backspace: 'delete', back: 'delete', escape: 'esc', arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', page_up: 'pageup', pgup: 'pageup', page_down: 'pagedown', pgdn: 'pagedown' };
const KEY_MODS = { cmd: 'Cmd', command: 'Cmd', ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', opt: 'Option', option: 'Option', shift: 'Shift', win: 'Win', super: 'Super', meta: 'Meta', fn: 'Fn' };
export function keyLabel(key) {
  const parts = String(key).split('+').map((x) => x.trim().toLowerCase());
  const names = parts.map((p, i) => {
    if (i < parts.length - 1) return Object.hasOwn(KEY_MODS, p) ? KEY_MODS[p] : null;
    const k = Object.hasOwn(KEY_SAME, p) ? KEY_SAME[p] : p;
    return Object.hasOwn(KEYS, k) ? KEYS[k]() : /^(?:[a-z0-9]|f\d{1,2})$/.test(k) && i > 0 ? k.toUpperCase() : null;
  });
  return names.includes(null) ? String(key) : names.join('+');
}
/**
 * A review for confirm(): { kind, action, app, target, targetKind, text, textKind, draft, risk }, every part whole (draft:
 * the text in the field that the new one would replace).
 * Only what the caller knows: a missing part is left out, never filled in.
 * targetKind: button, file, folder, recipient, url or item; textKind: message, command, content or details.
 */
export function makeReview({ kind, action, app, target, targetKind, text, textKind, draft, risk } = {}) {
  // A button's name without what nobody sees in it; every other part stays character for character.
  if (targetKind === 'button') { action = shownName(action); target = shownName(target); }
  const r = { kind: ['send', 'delete', 'pay', 'other'].includes(kind) ? kind : 'other', action: String(action ?? ''), app: String(app || computerName()) };
  if (target != null && String(target).trim()) { r.target = String(target); if (targetKind) r.targetKind = targetKind; }
  // A card about a key ("Press space"): the key's own name. An item that isn't one never has these exact words.
  if (r.targetKind === 'item' && r.action === $t`Press ${r.target}`) { r.target = keyLabel(r.target); r.action = $t`Press ${r.target}`; }
  if (text != null && String(text) !== '') { r.text = String(text); r.textKind = textKind || (r.kind === 'send' ? 'message' : 'details'); }
  if (draft != null && String(draft).trim()) r.draft = String(draft);
  if (risk && String(risk).trim()) r.risk = String(risk).trim();
  return clipReview(r);
}
/** Past REVIEW_MAX: cut, and counted in targetMore (the target) or textMore (any other part). Changes r. */
export function clipReview(r) {
  for (const k of ['action', 'app', 'target', 'text', 'draft', 'risk']) {
    const over = (r[k]?.length ?? 0) - REVIEW_MAX, more = k === 'target' ? 'targetMore' : 'textMore';
    if (over > 0) { r[k] = r[k].slice(0, REVIEW_MAX); r[more] = (r[more] ?? 0) + over; }
  }
  return r;
}
/** What the card says the step happens on when it isn't one app: this computer. */
export const computerName = (platform = process.platform) => (platform === 'win32' ? 'Windows' : platform === 'linux' ? 'Linux' : 'Mac');
/** What ask() gives back for a review nobody answered in time (sidekick.mjs REVIEW_MS): counted as no. */
export const REVIEW_TIMED_OUT = '\u0000review timed out';

/** Tool arguments as they go in the activity log: anything typed into fields or files becomes its length. */
export function redactArgs(name, args = {}) {
  const len = (t) => `[${String(t ?? '').length} chars]`;
  // Steps that aren't a list (a model sent them as one string) are logged as their size only: they can hold typed
  // text too, and reading them as a list crashed the request before the tool could say what was wrong.
  if (name === 'act_in_app') return { ...args, steps: Array.isArray(args.steps) ? args.steps.map((s) => (['type', 'set', 'fill'].includes(s?.do) ? { ...s, text: len(s.text) } : s)) : args.steps == null ? [] : `[${typeof args.steps}, ${len(typeof args.steps === 'string' ? args.steps : JSON.stringify(args.steps)).slice(1)}` };
  if (name === 'write_file') return { path: args.path, content: len(args.content) };
  // What goes to a connected app, a skill's steps and a job's brief can hold their words too.
  if (name === 'use_connection') return { ...args, args: len(args.args) };
  if (name === 'save_skill') return { ...args, steps: len(args.steps) };
  if (name === 'schedule_job') return { ...args, brief: len(args.brief) };
  if (name === 'find_in_app') return { question: len(args.question) }; // their own words
  return args;
}
/** A tool call's 'tool' line in the activity log, the same for Classic and Live: its arguments through redactArgs. */
export const toolLog = ({ turn, id, name, args }) => ({ turn, id, name, args: redactArgs(name, args ?? {}) });

/** read_file / list_files / search_files. Returns { level, reason, path }. */
export function checkRead(p, home, { recursive = false } = {}) {
  home = slash(home);
  const abs = norm(p, home), all = bothOf(abs), hit = (list) => all.some((a) => list.some((re) => re.test(rel(a, home)) || re.test(a)));
  if (hit(SECRET)) return { ...verdict(BLOCK, `${p} holds passwords or keys, so I never read it.`), path: abs };
  if (hit(PRIVATE)) return { ...verdict(BLOCK, `${p} is another app's private data. Reading it sets off macOS privacy prompts.`), path: abs };
  if (recursive && (abs === home || abs === '/' || /^[a-z]:$/i.test(abs) || abs === path.join(home, 'Library') || abs === path.join(home, 'AppData') || /^(\/Users|\/Volumes|\/home|[a-z]:\/Users)$/i.test(abs))) {
    return { ...verdict(BLOCK, `Searching all of ${p} reaches into other apps' data and sets off macOS privacy prompts. Pick a specific folder, or use Spotlight (mdfind) to find files by name.`), path: abs };
  }
  return { ...verdict(SAFE), path: abs };
}

// Read-only folders (the second brain's raw evidence folder, _raw or wherever it's set): reading is fine, changing anything never.
// Checked where the path really leads (links followed) and in any letter case on every platform: Linux can hold the
// folder on a disk that ignores case (exFAT, NTFS, a casefold ext4 folder, a network share), where _RAW is _raw.
export const READ_ONLY_REASON = 'That is raw evidence in your second brain, so it is read-only.';
const foldCase = (p) => p.toLowerCase();
/** Whether `p` is in (or is) one of the `readOnly` folders. */
export function inReadOnly(p, home, readOnly = []) {
  if (!readOnly?.length) return false;
  home = slash(home);
  const all = bothOf(norm(p, home)).map(foldCase);
  return readOnly.some((d) => { const o = norm(d, home); return [o, realOf(o)].map(foldCase).some((r) => all.some((a) => a === r || a.startsWith(r + '/'))); });
}

/** write_file. Existing files need a yes; secrets, startup files and system folders never. `own`: a folder that is
 *  the writer's own (an agent's folder), where overwriting needs no yes; only where the path really leads counts.
 *  `readOnly`: folders nothing may be written in (see inReadOnly). */
const SKILLS_DIR = new RegExp(`(^|/)(${APP_FOLDER}|${OLD.folder}|Jarvis)/Skills(/|$)`, 'i');
// Keys, startup scripts, the app's own settings: never written, wherever the path (or a link in it) leads.
const guarded = (all, home) => all.some((a) => GUARDED.some((re) => re.test(rel(a, home)) || re.test(a)));
export function checkWrite(p, home, { exists = false, own = null, readOnly = [] } = {}) {
  home = slash(home);
  const abs = norm(p, home), r = rel(abs, home), all = bothOf(abs);
  if (inReadOnly(abs, home, readOnly)) return { ...verdict(BLOCK, READ_ONLY_REASON), path: abs };
  if (guarded(all, home)) {
    return { ...verdict(BLOCK, `${p} is a protected file (keys, settings, startup scripts or an app), so I won't write to it.`), path: abs };
  }
  const realHome = realOf(home), inside = (a) => [home, realHome].some((h) => a.startsWith(h + '/')) || /^\/(private\/)?tmp\//.test(a);
  if (!all.every(inside)) {
    return { ...verdict(BLOCK, `I only write files inside your home folder, not ${p}.`), path: abs };
  }
  if (exists && own) {
    const o = norm(own, home), ro = realOf(o), within = (a) => [o, ro].some((d) => a === d || a.startsWith(d + '/'));
    if (all.every(within)) return { ...verdict(SAFE), path: abs };
  }
  // sensitive: the card says the place holds app settings; real: where it really writes, when a link leads elsewhere.
  const real = all[all.length - 1], under = (a) => [home, realHome].map((h) => (a.startsWith(h + '/') ? a.slice(h.length + 1) : null)).find((x) => x != null);
  const more = real === abs ? {} : { real };
  if (all.some((a) => { const x = under(a); return x != null && ASK_WRITE.some((re) => re.test(x)); })) {
    return { ...verdict(ASK, $t`Write ${r || abs}? It is in a folder with settings or data of apps.`), path: abs, sensitive: true, ...more };
  }
  if (exists) return { ...verdict(ASK, $t`Overwrite ${r || abs}?`), path: abs, ...more };
  return { ...verdict(SAFE), path: abs };
}

// ---------- shell commands ----------

// Split into simple commands on ; && || | & and newlines, outside quotes. Returns null if quoting is unbalanced.
export function splitCommand(cmd) {
  const parts = []; let cur = '', q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { cur += c; if (c === q) q = null; else if (c === '\\' && q === '"') cur += cmd[++i] ?? ''; continue; }
    if (c === '\\') { cur += c + (cmd[++i] ?? ''); continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    // 2>&1, <&3 and &>file are redirects, not "run in the background".
    if (c === '&' && (cmd[i - 1] === '>' || cmd[i - 1] === '<' || (cmd[i + 1] === '>' && cmd[i - 1] !== '&'))) { cur += c; continue; }
    // >| overwrites a file (even with noclobber): a redirect, not a pipe.
    if (c === '|' && cmd[i - 1] === '>') { cur += c; continue; }
    if (c === ';' || c === '\n' || c === '|' || c === '&') {
      if (cur.trim()) parts.push({ text: cur.trim(), pipeIn: false });
      cur = '';
      if ((c === '|' || c === '&') && cmd[i + 1] === c) i++;
      else if (c === '|') parts.push({ pipe: true });
      continue;
    }
    cur += c;
  }
  if (q) return null;
  if (cur.trim()) parts.push({ text: cur.trim() });
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].pipe) { if (out.length && parts[i + 1] && !parts[i + 1].pipe) parts[i + 1].pipeIn = true; continue; }
    out.push(parts[i]);
  }
  return out;
}

const words = (s) => (s.match(/"(?:\\.|[^"])*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^(['"])([\s\S]*)\1$/, '$2'));
// Skip env assignments and wrappers to find the program that really runs. `assigns`: it sets environment variables
// for it (PAGER=, MANPAGER=, GIT_EXTERNAL_DIFF= and the like can make a read-only program run another one).
function program(ws) {
  let i = 0, assigns = false;
  while (i < ws.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(ws[i])) { i++; assigns = true; }
  while (i < ws.length && ['command', 'builtin', 'exec', 'nohup', 'time', 'nice', 'caffeinate', 'env', 'xargs', 'stdbuf'].includes(path.basename(ws[i]))) {
    i++; while (i < ws.length && ws[i].startsWith('-')) i++;
    while (i < ws.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(ws[i])) { i++; assigns = true; }
  }
  return { name: slash(ws[i] ?? '').split('/').pop().replace(/\.(exe|com|bat|cmd)$/i, ''), args: ws.slice(i + 1), assigns };
}
// checkWrite's refusal where it's only asked about (making a folder elsewhere): the same words, in the app's language.
function shownWhy({ reason }) {
  const guarded = /^(.*) is a protected file \(keys, settings, startup scripts or an app\), so I won't write to it\.$/s.exec(reason);
  if (guarded) return $t`${guarded[1]} is a protected file (keys, settings, startup scripts or an app), so I won't write to it.`;
  const outside = /^I only write files inside your home folder, not (.*)\.$/s.exec(reason);
  return outside ? $t`I only write files inside your home folder, not ${outside[1]}.` : reason;
}
// "Read-only" programs that still write a file named in their arguments, or run another program they're given.
// Said why, or null when the arguments are harmless.
function sideEffect(name, args) {
  const plain = args.filter((a) => !a.startsWith('-')), flag = (re) => args.some((a) => re.test(a));
  if (name === 'sort' && flag(/^(-o.*|--output(=.*)?)$/)) return $t('`sort -o` writes a file.');
  if (name === 'uniq' && plain.length >= 2) return $t('`uniq` with two files writes the second one.');
  if (name === 'xxd' && (flag(/^-r/) || plain.length >= 2)) return $t('`xxd` here writes a file.');
  if (name === 'tree' && flag(/^-o/)) return $t('`tree -o` writes a file.');
  if (name === 'file' && flag(/^-C$/)) return $t('`file -C` writes a file.');
  if ((name === 'less' || name === 'more') && flag(/^(-[oO].*|--log-file(=.*)?|--LOG-FILE(=.*)?)$/)) return $t('`less` here writes a log file.');
  if (name === 'man' && flag(/^(-[PHt].*|--pager(=.*)?|--html(=.*)?)$/)) return $t('`man` here runs another program.');
  if ((name === 'rg' || name === 'ag') && flag(/^(--pre(-glob)?(=.*)?|--pager(=.*)?|--search-zip|-z)$/)) return $t`\`${name}\` here runs another program on each file.`;
  if (name === 'fd' && flag(/^(-x|-X|--exec(-batch)?(=.*)?)$/)) return $t('`fd` here runs a command on each file.');
  if (name === 'sysctl' && (flag(/^-w$/) || plain.some((a) => a.includes('=')))) return $t('`sysctl` here changes system settings.');
  if (name === 'git' && flag(/^--(output|ext-diff|textconv)(=.*)?$/)) return $t('`git` here writes a file or runs a diff program.');
  return null;
}

const BLOCKED_PROGRAMS = {
  sudo: 'needs admin rights', doas: 'needs admin rights', su: 'switches user', mkfs: 'erases disks', newfs_apfs: 'erases disks',
  newfs_hfs: 'erases disks', fdisk: 'edits disk partitions', gpt: 'edits disk partitions', csrutil: 'changes Mac security',
  nvram: 'changes firmware settings', bless: 'changes how the Mac boots', shutdown: 'shuts the Mac down', reboot: 'restarts the Mac',
  halt: 'shuts the Mac down', launchctl: 'installs or stops background services', crontab: 'schedules commands to run on their own',
  tccutil: 'resets privacy permissions', systemsetup: 'changes system settings', dscl: 'edits user accounts', sysadminctl: 'edits user accounts',
  passwd: 'changes passwords', chflags: 'changes protected file flags', kextload: 'loads kernel code', spctl: 'changes app security checks',
  srm: 'shreds files', shred: 'shreds files', wipefs: 'erases disks', fsck: 'repairs disks', mount: 'mounts disks', umount: 'unmounts disks',
  // Windows
  format: 'erases disks', diskpart: 'edits disks', bcdedit: 'changes how Windows boots', vssadmin: 'deletes backups', wbadmin: 'deletes backups',
  schtasks: 'schedules commands to run on their own', takeown: 'takes over protected files', runas: 'needs admin rights', cipher: 'can wipe disk space',
  sc: 'installs or stops services', netsh: 'changes network and firewall settings', setx: 'changes system settings for good',
  // Linux
  pkexec: 'needs admin rights', 'systemd-run': 'starts programs as background services', at: 'schedules commands to run on their own',
  batch: 'schedules commands to run on their own', 'kwallet-query': 'reads your saved passwords',
};
const SHELLS = new Set(['powershell', 'pwsh', 'cmd', 'sh', 'bash', 'zsh', 'fish', 'dash', 'ksh', 'csh', 'tcsh', 'python', 'python3', 'node', 'perl', 'ruby', 'php', 'osascript', 'swift', 'deno', 'bun', 'lua']);
// Read-only programs that are fine to run without asking (paths still checked).
const READ_ONLY = new Set([
  'ls', 'cd', 'pwd', 'date', 'cal', 'whoami', 'id', 'uname', 'sw_vers', 'hostname', 'uptime', 'which', 'type', 'whereis', 'echo', 'printf',
  'cat', 'head', 'tail', 'less', 'more', 'wc', 'file', 'stat', 'du', 'df', 'tree', 'basename', 'dirname', 'realpath', 'readlink',
  'grep', 'egrep', 'fgrep', 'rg', 'ag', 'find', 'fd', 'mdfind', 'mdls', 'locate', 'sort', 'uniq', 'cut', 'tr', 'column', 'jq', 'diff', 'cmp',
  'ps', 'pgrep', 'top', 'vm_stat', 'sysctl', 'system_profiler', 'ioreg', 'pmset', 'defaults', 'networksetup', 'scutil', 'ifconfig',
  'sw_vers', 'arch', 'nproc', 'env', 'printenv', 'true', 'false', 'test', 'seq', 'expr', 'bc', 'md5', 'shasum', 'cksum', 'xxd', 'od',
  'man', 'tldr', 'git', 'npm', 'node', 'python3', 'python', 'brew', 'cargo', 'rustc', 'go', 'java', 'ruby', 'pip', 'pip3',
]);
// For tools that change things depending on the subcommand, these subcommands only look.
const READ_ONLY_SUB = {
  // Only the looking forms: `git branch -D`, `git tag -d`, `git remote add` change the repo. diff, show, blame and
  // log -p can run a program a downloaded repo's own settings name (textconv), so they ask.
  git: /^(status|rev-parse|ls-files|shortlog|describe|config\s+--get\b|stash\s+list|--version|-v)\b|^log\b(?!.*\s(-p|-u|--patch|-L|--ext-diff|--textconv)\b)|^branch(\s+(-a|-r|-v|-vv|--list|--all|--remotes|--show-current|--merged|--no-merged|--contains))*\s*$|^tag(\s+(-l|--list)(\s+[^-\s]\S*)*)?\s*$|^remote(\s+-v)?\s*$|^remote\s+(show|get-url)\s+\S+\s*$/,
  npm: /^(ls|list|view|info|outdated|audit|--version|-v|-h|help|config\s+get|root|prefix|bin|search|explain|why)\b/,
  brew: /^(list|ls|info|search|outdated|deps|leaves|config|doctor|--version|--prefix|home)\b/,
  cargo: /^(--version|-V|tree|metadata|search)\b/, pip: /^(list|show|freeze|--version|search)\b/, pip3: /^(list|show|freeze|--version)\b/,
  defaults: /^(read|domains|find|read-type)\b/, networksetup: /^-(list|get)/, pmset: /^-g\b/,
  node: /^(-v|--version)$/, python3: /^(-V|--version)$/, python: /^(-V|--version)$/, ruby: /^(-v|--version)$/, go: /^(version\b|env(\s+(-json|[A-Z][A-Z0-9_]*))*\s*$)/,
  // Only the looking forms: these also set the clock, the computer's name or network settings.
  date: /^((-[uRj]+|--utc|--universal|-I\w*|--iso-8601(=\w+)?|--rfc-[\w=-]+|-r\s+\S+)(\s+|$))*(\+.*)?$/,
  hostname: /^((-[sfdiIaA]|--(short|fqdn|long|domain|ip-address|all-ip-addresses|all-fqdns|alias))(\s+|$))*$/,
  ifconfig: /^((-[aLlvudm]+)(\s+-[aLlvudm]+)*|[a-z][\w.:]*)?$/i,
  scutil: /^(--get\s+\S+|--dns|--proxy|--nwi|-r\s+\S+|--nc\s+(list|status)(\s+\S+)?)$/,
  java: /^(-version|--version)$/, rustc: /^(-V|--version)$/, env: /^$/, printenv: /^$/,
};

// The program only looks, whatever paths it's given: the READ_ONLY list's rule (and sed -n …p), without side effects.
function looksOnly(name, args, joined, prog) {
  if (name === 'sed') { const flags = args.filter((a) => a.startsWith('-')), rest = args.filter((a) => !a.startsWith('-')); return flags.length > 0 && flags.every((f) => f === '-n') && rest.length >= 1 && /^((\d+|\$)(,(\d+|\$))?|\/[^/;{}]*\/)p$/.test(rest[0]); }
  if (name === 'find' && /\s-(delete|exec|execdir|ok|okdir|fprint\w*)\b/.test(' ' + joined)) return false;
  if (!READ_ONLY.has(name) || prog.assigns || sideEffect(name, args)) return false;
  const sub = READ_ONLY_SUB[name];
  return !sub || sub.test(joined.trim());
}

// The folders a changing command may change everything under, even without naming what's inside: find's start
// folders (-delete, -exec), the repo for git's tree-wide subcommands, where tar and unzip extract, the destination of
// a recursive copy, the paths of a recursive rm or chmod. cwd: the folder it runs in.
const GIT_TREE = /^(checkout|restore|clean|stash|reset|switch|pull|merge|rebase|apply|am|cherry-pick|revert|read-tree|checkout-index|rm|mv|worktree|filter-branch|update-index)\b/;
function repoOf(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    if (fs.existsSync(nodePath.join(d, '.git'))) return d;
    if (path.dirname(d) === d) return null;
  }
}
function treeTargets(name, args, pathArgs, joined, cwd, home) {
  const plain = pathArgs.filter((a) => !a.startsWith('-')), opt = (re) => { const i = args.findIndex((a) => re.test(a)); return i < 0 ? null : (args[i].includes('=') ? args[i].split('=')[1] : pathArgs[i + 1]); };
  if (name === 'find') { const i = args.findIndex((a) => /^[-(!]/.test(a)); const t = pathArgs.slice(0, i < 0 ? args.length : i); return t.length ? t : [cwd]; }
  if (name === 'git') {
    const c = args[0] === '-C' ? norm(pathArgs[1] ?? '.', home) : cwd, sub = (args[0] === '-C' ? args.slice(2) : args).join(' ');
    const repo = GIT_TREE.test(sub) ? repoOf(norm(c, home)) : null;
    return repo ? [repo] : [];
  }
  if (name === 'tar') return /^-?[a-zA-Z]*x[a-zA-Z]*$/.test(args[0] ?? '') || args.some((a) => /^-[a-zA-Z]*x[a-zA-Z]*$/.test(a) || a === '--extract' || a === '--get') ? [opt(/^(-C|--directory(=.*)?)$/) ?? cwd] : [];
  if (name === 'unzip') return [opt(/^-d$/) ?? cwd];
  if (['cp', 'rsync', 'ditto'].includes(name)) return name === 'ditto' || /(^|\s)-[a-zA-Z]*[rRa]|--recursive|--archive|--delete/.test(joined) ? plain.slice(-1) : [];
  if (/(^|\s)-[a-zA-Z]*[rR]|--recursive/.test(joined)) return plain.length ? plain : [cwd];
  return [];
}

function checkSimple(text, pipeIn, home, cwd = home, opts = {}) {
  const ws = words(text);
  const prog = program(ws), args = prog.args;
  // Path checks see relative arguments from the folder a cd moved to.
  const at = (a) => (cwd !== home && !a.startsWith('-') && !/^[~/$]/.test(a) && !/^[a-z]:[\\/]/i.test(a) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(a) ? path.join(cwd, slash(a)) : a);
  const pathArgs = args.map(at);
  const name = prog.name.replace(/^(mkfs|newfs|fsck)[._].*$/, '$1').toLowerCase();
  const joined = args.join(' ');
  if (!name) return verdict(SAFE);
  if (BLOCKED_PROGRAMS[name]) return verdict(BLOCK, `\`${name}\` ${BLOCKED_PROGRAMS[name]}.`);
  // A command that may change things never names a path in a read-only folder (rm, mv, touch, sed -i, find -delete…).
  // Only the looking ones pass (cat, ls, grep), and cp, ditto, rsync and ln may still read from there: their last
  // path is the one they write.
  const ro = opts.readOnly;
  if (ro?.length) {
    const plain = pathArgs.filter((a) => !a.startsWith('-')), named = ['cp', 'ditto', 'rsync', 'ln', 'install'].includes(name) ? plain.slice(-1) : plain;
    const hits = (a) => (/[*?[]/.test(a) ? (globHits(a, home, cwd) ?? [a]) : [a]).some((x) => inReadOnly(x.replace(/^\$\{?HOME\}?(?=\/|$)/, '~'), home, ro));
    if (named.some(hits) && !looksOnly(name, args, joined, prog)) return verdict(BLOCK, READ_ONLY_REASON);
    // Nor a whole tree that holds one: commands start in the second brain, the folder above _raw.
    if (!looksOnly(name, args, joined, prog) && treeTargets(name, args, pathArgs, joined, cwd, home).some((t) => ro.some((d) => inReadOnly(d, home, [t])))) return verdict(BLOCK, READ_ONLY_REASON);
  }
  if (name === 'diskutil' && /\b(erase\w*|partition\w*|zero\w*|secureErase|reformat|apfs\s+(delete|erase)\w*|unmount\w*|eject)\b/i.test(joined)) return verdict(BLOCK, '`diskutil` would erase or change a disk.');
  if (name === 'dd' && /\bof=/.test(joined)) return verdict(BLOCK, '`dd` writing to a file or disk can wipe it.');
  if (name === 'security' && /\b(find-(generic|internet)-password|dump-keychain|export|delete-keychain|unlock-keychain|set-keychain|add-trusted-cert|authorizationdb)\b/.test(joined)) return verdict(BLOCK, '`security` would read or change your saved passwords and certificates.');
  if (name === 'reg' && /^(delete|add|import|restore|load|copy)\b/i.test(joined)) return verdict(BLOCK, '`reg` would change the Windows registry.');
  // Linux: the desktop's keyring, background services and the D-Bus calls that reach either.
  if (name === 'secret-tool') return verdict(BLOCK, '`secret-tool` reads or changes your saved passwords.');
  if (name === 'systemctl' && /\b(enable|disable|reenable|preset|start|stop|restart|reload|try-restart|kill|mask|unmask|link|edit|revert|set-default|isolate|daemon-reload|reboot|poweroff|halt|suspend|hibernate|set-environment|import-environment)\b/.test(joined)) return verdict(BLOCK, '`systemctl` here installs, starts or stops background services.');
  if (['gdbus', 'dbus-send', 'busctl', 'qdbus', 'qdbus6'].includes(name) && /org\.freedesktop\.(secrets|impl\.portal\.Secret)|org\.kde\.kwalletd|org\.gnome\.keyring|org\.freedesktop\.systemd1/i.test(joined)) return verdict(BLOCK, `\`${name}\` here would reach your saved passwords or background services.`);
  if ((name === 'powershell' || name === 'pwsh') && /(-e(nc(odedcommand)?)?\s|iex\b|invoke-expression|downloadstring|downloadfile|invoke-webrequest|\biwr\b|start-bitstransfer|set-executionpolicy|remove-item\b.*-recurse)/i.test(joined)) return verdict(BLOCK, 'that PowerShell command downloads and runs code, or deletes whole folders.');
  if (['rd', 'rmdir', 'del', 'erase'].includes(name) && /\/s\b/i.test(joined)) {
    const t = args.filter((a) => !a.startsWith('/'));
    if (!t.length || t.some((x) => { const a = norm(x.replace(/[\\/]\*(\.\*)?$/, ''), home); return a === home || /^[a-z]:\/?$/i.test(a) || path.dirname(a) === path.dirname(home) || /\/(Desktop|Documents|Downloads)$/i.test(a); })) return verdict(BLOCK, 'that would delete a whole folder like your home, Desktop or Documents.');
    return verdict(ASK, $t('This deletes folders and everything inside them.'));
  }
  if (pipeIn && SHELLS.has(name)) return verdict(BLOCK, `piping into \`${name}\` runs code that hasn't been checked (like a downloaded script).`);
  if (SHELLS.has(name) && /(^|\s)-(c|e)\b/.test(joined) && !READ_ONLY_SUB[name]?.test(joined)) {
    const inner = joined.replace(/^.*?-(c|e)\s+/, '');
    const v = classifyCommand(inner, home, { cwd, own: opts.own, readOnly: opts.readOnly });
    return v.level === SAFE ? verdict(ASK) : v;
  }
  if (['eval', 'source', '.'].includes(name)) return verdict(ASK);
  if ((name === 'killall' || name === 'pkill') && /\b(WindowServer|loginwindow|launchd|kernel_task|Finder|Dock|SystemUIServer|coreaudiod)\b/i.test(joined)) return verdict(BLOCK, `stopping ${joined} would break the Mac until a restart.`);
  if (name === 'kill' && /(^|\s)(-\d+\s+)?(1|-1)$/.test(joined)) return verdict(BLOCK, '`kill` on every process would crash the Mac.');
  if (name === 'rm' || name === 'rmdir' || name === 'unlink' || name === 'trash') {
    const recursive = /(^|\s)-[a-zA-Z]*[rR]|--recursive/.test(joined);
    const targets = args.filter((a) => !a.startsWith('-'));
    const broad = targets.some((t) => {
      const abs = /[*?]/.test(t) && path.dirname(t) === '.' ? home : norm(t.replace(/\/\*$/, ''), home);
      return abs === '/' || abs === home || path.dirname(abs) === '/' || abs === path.join(home, 'Library') || abs === path.join(home, 'Desktop') || abs === path.join(home, 'Documents') || abs === path.join(home, 'Downloads') || /^\$(HOME|\{HOME\})\/?$/.test(t) || t === '..' || t === '../' || t === '~/' || t === '*';
    });
    if (broad || (recursive && targets.some((t) => t.includes('*')))) return verdict(BLOCK, '`rm` on a whole folder like your home, Desktop or Documents would delete too much.');
    return verdict(ASK, recursive ? $t('This deletes folders and everything inside them.') : $t('This deletes files.'));
  }
  if ((name === 'chmod' || name === 'chown') && /(^|\s)-[a-zA-Z]*R/.test(joined)) {
    const t = args.filter((a) => !a.startsWith('-')).slice(1);
    if (t.some((x) => { const a = norm(x, home); return a === '/' || a === home || path.dirname(a) === '/'; })) return verdict(BLOCK, `changing permissions on all of ${t.join(' ')} could lock you out of your files.`);
  }
  if (name === 'mv' && args.filter((a) => !a.startsWith('-')).some((t) => { const a = norm(t, home); return a === home || a === '/' || path.dirname(a) === '/'; })) return verdict(BLOCK, '`mv` of your whole home folder or a system folder would break the Mac.');
  if (name === 'git' && /\bpush\b.*(\s--force\b|\s-f\b|\s\+)/.test(joined)) return verdict(ASK, $t('Force-pushing can erase work on the remote.'));
  if (name === 'npm' && /\b(publish|unpublish|deprecate|owner|token|adduser|login)\b/.test(joined)) return verdict(ASK);
  // Walking the whole home folder (find ~, grep -r ~, du ~) trips macOS privacy prompts for Music, Photos, iCloud and other apps.
  if (['find', 'fd', 'grep', 'egrep', 'rg', 'ag', 'du', 'tree', 'ls'].includes(name)) {
    const recursive = name === 'find' || name === 'fd' || name === 'rg' || name === 'ag' || name === 'tree' || name === 'du' || /(^|\s)-[a-zA-Z]*[rR]/.test(joined);
    for (const a of pathArgs.filter((x) => !x.startsWith('-'))) {
      if (/^\$(HOME|\{HOME\})/.test(a)) { const v = checkRead(a.replace(/^\$\{?HOME\}?/, '~'), home, { recursive }); if (v.level !== SAFE) return verdict(v.level, v.reason); continue; }
      if (!/^[~/.]/.test(a)) continue;
      const v = checkRead(a, home, { recursive });
      if (v.level !== SAFE) return verdict(v.level, v.reason);
    }
    if (name === 'find' && /\s-(delete|exec|execdir|ok|okdir|fprint\w*)\b/.test(' ' + joined)) return verdict(ASK, $t('`find` here also changes or runs things.'));
  }
  // Any path that looks like a secret, in any command, means no: also where a symlink leads, and every file a
  // wildcard would match (~/.ss*/id_* matches no rule as written, but the shell turns it into ~/.ssh/id_rsa).
  for (const a of pathArgs) {
    if (!/[/~.]/.test(a) || a.startsWith('-') && !a.includes('=')) continue;
    const t = a.includes('=') ? a.split('=').slice(1).join('=') : a;
    if (/^[a-z]+:\/\//i.test(t)) continue;
    const isSecret = (x) => bothOf(norm(x, home)).some((n) => SECRET.some((re) => re.test(rel(n, home)) || re.test(n))) || SECRET.some((re) => re.test(x));
    if (isSecret(t)) return verdict(BLOCK, `${t} holds passwords or keys, so I never touch it.`);
    if (/[*?[]/.test(t)) {
      const hits = globHits(t, home, cwd);
      if (hits === null) return verdict(ASK, $t`I can't tell which files ${t} would match.`);
      if (hits.some(isSecret)) return verdict(BLOCK, `${t} matches files with passwords or keys, so I never touch it.`);
    }
  }
  // Making folders is like write_file making a new file: fine where writing is, a yes elsewhere, never where it's blocked.
  if (name === 'mkdir') {
    let v = verdict(SAFE);
    for (const a of pathArgs.filter((x) => !x.startsWith('-'))) {
      const w = checkWrite(a, home, { own: opts.own, readOnly: opts.readOnly });
      if (w.level === BLOCK) return w.path.startsWith(slash(home) + '/') || /^\/(private\/)?tmp\//.test(w.path) ? verdict(BLOCK, w.reason) : verdict(ASK, shownWhy(w));
      if (w.level === ASK) v = verdict(ASK, w.reason);
    }
    return v;
  }
  // Copying, moving, linking or writing into what write_file never writes (keys, startup files, LaunchAgents, the app's
  // own settings): refused, not just asked. cp, mv, ln, install, rsync and ditto write their last path (or -t's), and
  // into a folder under each source's own name; tee, touch and truncate write every path they're given. A skills
  // folder still only asks (a copy there is shown on the card, as before).
  const EACH = ['tee', 'touch', 'truncate'];
  if (EACH.includes(name) || ['cp', 'mv', 'ln', 'install', 'rsync', 'ditto'].includes(name)) {
    const plain = pathArgs.filter((a, i) => !a.startsWith('-') && !/^(-t|--target-directory)$/.test(args[i - 1] ?? ''));
    const ti = args.findIndex((a) => /^(-t|--target-directory)(=|$)/.test(a)), tdir = ti < 0 ? null : args[ti].includes('=') ? args[ti].split('=').slice(1).join('=') : pathArgs[ti + 1];
    const dests = EACH.includes(name) ? plain : tdir ? [tdir] : plain.slice(-1), srcs = EACH.includes(name) ? [] : tdir ? plain : plain.slice(0, -1);
    const isDir = (d) => /\/$/.test(d) || d === '~' || (() => { try { return fs.statSync(norm(d, home)).isDirectory(); } catch { return false; } })();
    for (const d of dests) {
      for (const t of [d, ...(isDir(d) ? srcs.map((x) => path.join(norm(d, home), path.basename(slash(x)))) : [])]) {
        const all = bothOf(norm(t, home));
        if (guarded(all, home) && !all.every((a) => SKILLS_DIR.test(a))) return verdict(BLOCK, `${t} is a protected file (keys, settings, startup scripts or an app), so I won't write to it.`);
      }
    }
  }
  // sed -n '120,140p' file (or /word/p) only prints lines: read-only. Any other sed script (s///, w, e, -i) still asks.
  if (name === 'sed') {
    const flags = args.filter((a) => a.startsWith('-')), rest = args.filter((a) => !a.startsWith('-'));
    if (flags.length && flags.every((f) => f === '-n') && rest.length >= 1 && /^((\d+|\$)(,(\d+|\$))?|\/[^/;{}]*\/)p$/.test(rest[0])) return verdict(SAFE);
    return verdict(ASK);
  }
  if (READ_ONLY.has(name)) {
    const sub = READ_ONLY_SUB[name];
    if (sub && !sub.test(joined.trim())) return verdict(ASK);
    const side = sideEffect(name, args);
    if (side) return verdict(ASK, side);
    if (prog.assigns) return verdict(ASK, $t('Setting environment variables can change what that program runs.'));
    return verdict(SAFE);
  }
  return verdict(ASK);
}

// The files a wildcard argument would match (at most a few thousand), or null when that can't be worked out
// (** over whole trees, or no glob support): then it asks.
function globHits(t, home, cwd) {
  if (/\*\*/.test(t) || typeof fs.globSync !== 'function') return null;
  const pattern = t.startsWith('~/') ? path.join(slash(home), t.slice(2)) : t;
  try {
    const hits = fs.globSync(pattern, { cwd: slash(cwd ?? home) }).slice(0, 5000).map((h) => (isAbs(slash(h)) ? slash(h) : path.join(slash(cwd ?? home), slash(h))));
    return hits;
  } catch { return null; }
}

// Files a command writes with > >> &> >| >& >>&, quotes removed; /dev/null and 2>&1, >&- style copies left out
// (>&WORD writes the file WORD when WORD isn't a number or -).
const REDIRECT = /(?:^|[^>])>{1,2}([|&]?)\s*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/g;
const redirectTargets = (text) => [...text.matchAll(REDIRECT)]
  .filter((m) => !(m[1] === '&' && /^(\d+-?|-)$/.test(m[2]))).map((m) => m[2].replace(/^(['"])([\s\S]*)\1$/, '$2')).filter((t) => t && t !== '/dev/null');
// A > outside quotes that isn't one of those forms (a stray >, >(…), something new), or a <(…) that runs a
// command no check saw: it asks.
const oddRedirect = (text) => /<\(|>/.test(text.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, 'Q').replace(REDIRECT, ' '));

/** run_command. SAFE runs, ASK needs the user's yes, BLOCK never runs. `exists(path)`, if given, lets a redirect
 *  that makes a new file run like write_file making one; without it every redirect asks. */
// "for i in 1 2 3; do echo $i > n$i.txt; done" (also with seq 1 N): a plain loop that only writes new files.
// It's run like the same commands written out one by one (so each file is checked like write_file making a new
// one); anything else in a loop still asks.
function unrollLoop(s) {
  const m = s.match(/^((?:(?:cd|mkdir(?:\s+-p)?)\s+[^;&|`$()]+?\s*&&\s*)*)for\s+([a-z_]\w*)\s+in\s+((?:[\w.-]+\s*)+|\$\(\s*seq\s+(\d+)\s+(\d+)\s*\))\s*;\s*do\s+([^;`$()]*?(?:\$\{?\2\}?[^;`$()]*?)*)\s*;?\s*done((?:\s*&&\s*[^;`$()|]+)?)$/);
  if (!m) return null;
  const [, pre, v, list, a, b, body, post] = m;
  const vals = a != null ? (Number(b) - Number(a) >= 0 && Number(b) - Number(a) < 100 ? Array.from({ length: Number(b) - Number(a) + 1 }, (_, i) => String(Number(a) + i)) : null) : list.trim().split(/\s+/);
  if (!vals || vals.length > 100 || !/^(echo|printf)\b/.test(body.trim()) || !/>/.test(body)) return null;
  return pre + vals.map((x) => body.replace(new RegExp(`\\$\\{?${v}\\}?(?!\\w)`, 'g'), x)).join(' && ') + post;
}

/** `cwd`: the folder the command starts in (default home); `own`: the runner's own folder (see checkWrite). */
export function classifyCommand(cmd, home, { exists, cwd: start = null, own = null, readOnly = [] } = {}) {
  home = slash(home);
  const s0 = String(cmd ?? '').trim();
  const s = unrollLoop(s0) ?? s0;
  if (!s) return verdict(BLOCK, 'That command is empty.');
  if (/:\s*\(\s*\)\s*\{.*:\s*\|\s*:.*\}/.test(s)) return verdict(BLOCK, 'That is a fork bomb.');
  if (/\b(curl|wget|fetch)\b[^|;&]*\|\s*(sudo\s+)?(ba|z|da|k|fi)?sh\b/.test(s) || /\bbase64\s+(-d|--decode|-D)\b[^|]*\|\s*(ba|z)?sh\b/.test(s)) return verdict(BLOCK, 'Downloading a script and running it straight away skips every check.');
  const parts = splitCommand(s);
  if (!parts) return verdict(ASK, $t("I couldn't read that command clearly."));
  let level = SAFE, reason = '';
  // The folder each part runs in, so relative paths after a cd are checked where they really point. null: unknown.
  let cwd = start ? norm(start, home) : home;
  for (const p of parts) {
    let v = checkSimple(p.text, p.pipeIn, home, cwd ?? home, { own, readOnly });
    // Where it runs can't be told (cd into a wildcard or a variable): with read-only folders, nothing that changes.
    if (cwd == null && readOnly?.length && v.level !== SAFE) return verdict(BLOCK, `${READ_ONLY_REASON} I can't tell which folder that runs in, so I won't change anything there.`);
    if (cwd == null && v.level === SAFE) v = verdict(ASK, $t("I can't tell which folder that runs in."));
    // In a read-only folder only the looking commands run: anything that may change things is refused there.
    if (v.level !== BLOCK && v.level !== SAFE && cwd != null && inReadOnly(cwd, home, readOnly)) return verdict(BLOCK, READ_ONLY_REASON);
    for (const r of redirectTargets(p.text)) {
      const t = /^~/.test(r) || isAbs(slash(r)) ? r : path.join(cwd ?? home, slash(r));
      const w = checkWrite(t, home, { exists: !exists || !!exists(norm(t, home)), own, readOnly });
      if (w.level === BLOCK) return verdict(BLOCK, w.reason);
      if ((w.level === ASK || cwd == null || /[$`*?{]/.test(r)) && v.level === SAFE) v = verdict(ASK, w.reason);
    }
    if (v.level === SAFE && oddRedirect(p.text)) v = verdict(ASK, $t("I couldn't read that command clearly."));
    const ws = words(p.text);
    if (ws[0] === 'cd') {
      const t = ws[1];
      if (!t || t === '~') cwd = home;
      else if (cwd == null || /[$`*?]/.test(t) || t === '-') cwd = null;
      else cwd = norm(/^~/.test(t) || isAbs(slash(t)) ? t : path.join(cwd, slash(t)), home);
    }
    if (v.level === BLOCK) return v;
    if (v.level === ASK && level === SAFE) { level = ASK; reason = v.reason; }
  }
  // Command substitution and background jobs change things in ways the parts don't show.
  if (level === SAFE && (/\$\(|`/.test(s) || /(^|\s)&\s*$/.test(s))) level = ASK;
  return verdict(level, reason);
}

// ---------- what a command deletes (for its card) ----------
// Only the card's look and words come from here, never whether it's asked about: that is classifyCommand's.

/** The simple commands of a shell text: { words, out: [files a > writes over], subs: [the text of each $(…)], here }. */
function shellParts(cmd, win = process.platform === 'win32') {
  const s = String(cmd ?? ''), parts = [], heres = [];
  let p = null, w = null, redir = null, i = 0;
  const part = () => (p ??= { words: [], out: [], subs: [], here: '' });
  const endWord = () => {
    if (w != null) {
      if (redir === 'over') { if (!/^(?:\d+-?|-)$/.test(w)) part().out.push(w); } else if (redir === 'here') heres.push([part(), w]); else if (redir === 'text') part().here += `${w}\n`; else if (!redir) part().words.push(w);
      redir = null;
    }
    w = null;
  };
  const end = () => { endWord(); redir = null; if (p) parts.push(p); p = null; };
  // The text up to the closing bracket, past quotes and brackets inside it; i is left on it.
  const inside = () => {
    const from = i; let deep = 1, q = null;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '\\' && q !== "'") i++;
      else if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '(') deep++; else if (c === ')' && --deep === 0) break;
    }
    return s.slice(from, i);
  };
  const sub = () => { // at $( or `
    let t;
    if (s[i] === '`') { const j = s.indexOf('`', i + 1); t = s.slice(i + 1, j < 0 ? s.length : j); w = `${w ?? ''}\`${t}\``; i = j < 0 ? s.length : j; } else { i += 2; t = inside(); w = `${w ?? ''}$(${t})`; }
    part().subs.push(t);
  };
  for (; i < s.length; i++) {
    const c = s[i], next = s[i + 1];
    if (c === '\\' && !win) { if (next !== '\n') w = (w ?? '') + (next ?? ''); i++; }
    else if (c === "'") { const j = s.indexOf("'", i + 1), to = j < 0 ? s.length : j; w = (w ?? '') + s.slice(i + 1, to); i = to; }
    else if (c === '"') {
      w ??= '';
      for (i++; i < s.length && s[i] !== '"'; i++) {
        if (s[i] === '\\' && !win && '"\\$`\n'.includes(s[i + 1])) { if (s[++i] !== '\n') w += s[i]; } else if (s[i] === '`' || (s[i] === '$' && s[i + 1] === '(')) sub(); else w += s[i];
      }
    } else if (c === '`' || (c === '$' && next === '(')) sub();
    else if (c === '#' && w == null) { while (i + 1 < s.length && s[i + 1] !== '\n') i++; }
    else if (c === '\n') {
      end();
      for (const [at, stop] of heres.splice(0)) {
        const lines = s.slice(i + 1).split('\n'), n = lines.findIndex((l) => l.trim() === stop), body = lines.slice(0, n < 0 ? lines.length : n);
        at.here += body.join('\n'); i += [...body, ...(n < 0 ? [] : [lines[n]])].join('\n').length + 1;
      }
    } else if (/\s/.test(c)) endWord();
    else if (c === '&' && next === '>') { endWord(); }
    else if (c === '<' || c === '>') {
      if (next === '(') { endWord(); i += 2; part().subs.push(inside()); continue; }
      if (w != null && /^\d+$/.test(w)) w = null; // 2>
      endWord();
      if (s.startsWith('<<<', i)) { redir = 'text'; i += 2; }
      else if (s.startsWith('<<', i)) { redir = 'here'; i += s[i + 2] === '-' ? 2 : 1; }
      else if (c === '<') { redir = 'in'; if (next === '&') i++; }
      else if (next === '>') { redir = 'add'; i++; }
      else { redir = 'over'; if (next === '|' || next === '&') i++; }
      part();
    } else if (';&|()'.includes(c)) { end(); if (c === '|' && next !== '|' && s[i - 1] !== '|') { p = null; parts.push(null); } }
    else w = (w ?? '') + c;
  }
  end();
  // piped: it reads what the one before it says.
  return parts.flatMap((x, k) => (x ? [parts[k - 1] === null ? { ...x, from: parts.slice(0, k).findLast(Boolean) } : x] : []));
}

const SHELL_WORDS = new Set(['!', '{', '}', 'if', 'then', 'elif', 'else', 'do', 'while', 'until', 'time']);
const RUNS_ANOTHER = new Set(['sudo', 'doas', 'command', 'builtin', 'exec', 'nohup', 'time', 'nice', 'ionice', 'caffeinate', 'env', 'xargs', 'parallel', 'stdbuf', 'timeout', 'gtimeout', 'setsid', 'busybox', 'npx', 'bunx', 'pnpx']);
const ERASERS = new Set(['rm', 'rmdir', 'unlink', 'trash', 'trash-put', 'rimraf', 'srm', 'shred', 'del', 'erase', 'rd', 'ri', 'remove-item']);
const COPIERS = new Set(['mv', 'cp', 'install', 'ln', 'ditto', 'rsync']);
const PLAIN_SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'csh', 'tcsh', 'pwsh', 'powershell', 'cmd']);
const OTHER_ERASERS = new Set(['find', 'fd', 'git', 'gio', 'tar', 'gtar', 'bsdtar', 'truncate', 'tee', 'eval', 'ssh']);
const CODE_DELETES = /\b(?:unlink(?:Sync)?|rm(?:Sync|dir|dirSync|tree|_rf?|_f)?)\s*\(|\bos\.remove(?:dirs)?\b|\bsend2trash\b|\bFile\.delete\b|\bFileUtils\.(?:rm|remove)|\bremoveItem\b|\btrashItem\b|\bunlink\b|["'`(\s;]rm\s+[-~/\w."']/;
const SCRIPT_DELETES = /\bdelete\b|\bempty\s+(?:the\s+)?trash\b|\bmove\b[^\n]*\bto\s+(?:the\s+)?trash\b|\bdo shell script\b[^\n]*\b(?:rm|rmdir|unlink|trash)\s/i;
const TRASH_DIR = /(?:^|\/)\.Trash(?:es)?(?:\/|$)|\/share\/Trash(?:\/|$)/;
const baseName = (x) => slash(x).split('/').pop().replace(/\.(?:exe|com|bat|cmd)$/i, '').toLowerCase();

/**
 * What a command deletes, moves to the Trash or writes over: { how: 'delete' | 'trash' | 'replace', files, folders }, or
 * null. files: as they were typed, a relative one with its folder when that's known; folders: where it deletes things it
 * doesn't name (find -delete, git clean, code). cwd: the folder it starts in.
 */
export function commandErases(command, home, { cwd: start = home, depth = 0 } = {}) {
  const got = { delete: false, trash: false, replace: false, files: [], folders: [] }, vars = { HOME: ['~'] }, made = new Set();
  const h = slash(home), short = (p) => (p === h ? '~' : p.startsWith(`${h}/`) ? `~/${p.slice(h.length + 1)}` : p);
  let cwd = norm(start, home);
  if (depth > 4) return null;
  // Every value a loop or an assignment before it gives a name.
  const fill = (x) => {
    let all = [x];
    for (const [k, vals] of Object.entries(vars)) {
      const re = new RegExp(`\\$(?:${k}(?!\\w)|\\{${k}\\})`, 'g');
      if (re.test(x)) all = all.slice(0, 200).flatMap((a) => vals.slice(0, 200).map((v) => (a.length + v.length > 4000 ? a : a.replace(re, () => v))));
    }
    return all;
  };
  const full = (x) => (/^(?:[~$`]|[a-z]:[\\/])/i.test(x) || isAbs(slash(x)) || cwd == null ? x : short(nodePath.posix.join(cwd, slash(x))));
  const abs = (x) => norm(/^~/.test(x) || isAbs(slash(x)) || cwd == null ? x : nodePath.posix.join(cwd, slash(x)), home);
  // Names only the moment it runs tells ({}, "$1").
  const named = (list) => list.flatMap(fill).filter((x) => x && !/\{\}|^\$(?:[\d@*]|\{[\d@*]\})$/.test(x));
  const add = (how, files, folders = []) => {
    got[how] = true;
    got.files = got.files.concat(files.map(full)); got.folders = got.folders.concat(folders.map(full));
    if (!files.length && !folders.length) got.folders.push(cwd == null ? '…' : short(cwd));
  };
  const stat = (x) => { try { return fs.statSync(abs(x)); } catch { return made.has(abs(x)) ? { isFile: () => true, isDirectory: () => false } : null; } };
  const over = (x, from = null) => { const a = stat(x), b = from && stat(from); return !!a?.isFile() && !(b?.ino && b.ino === a.ino && b.dev === a.dev); };
  const deeper = (text, folders = null, at = cwd) => {
    const r = commandErases(text, home, { cwd: at ?? home, depth: depth + 1 });
    if (!r) return false;
    got[r.how] = true; got.files = got.files.concat(r.files); got.folders = got.folders.concat(folders && r.how !== 'replace' ? (r.files.length ? [] : folders.map(full)) : r.folders);
    return true;
  };

  for (const p of shellParts(command)) {
    for (const t of p.subs) deeper(t);
    for (const f of p.out.flatMap(fill)) { if (over(f)) add('replace', [f]); made.add(abs(f)); }
    let ws = p.words;
    while (ws.length && SHELL_WORDS.has(ws[0])) ws = ws.slice(1);
    if (ws[0] === 'for' && ws[2] === 'in' && /^\w+$/.test(ws[1])) { vars[ws[1]] = ws.slice(3).flatMap(fill); continue; }
    const set = ws.map((x) => /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(x));
    if (ws.length && set.every(Boolean)) { for (const [, k, v] of set) vars[k] = fill(v); continue; }
    ws = ws.slice(Math.max(0, set.findIndex((m) => !m)));
    // sudo, env, xargs… run another program: the first one here that's known, past their options and those options' values.
    let piped = false;
    for (let n = 0; n < 6 && ws.length && RUNS_ANOTHER.has(baseName(ws[0])); n++) {
      piped ||= ['xargs', 'parallel'].includes(baseName(ws[0]));
      let at = -1;
      for (let k = 1; k < ws.length; k++) {
        if (/^-|^[A-Za-z_]\w*=/.test(ws[k])) continue;
        const b = baseName(ws[k]);
        if (at < 0) at = k;
        if ([ERASERS, COPIERS, PLAIN_SHELLS, OTHER_ERASERS, RUNS_ANOTHER].some((x) => x.has(b)) || SHELLS.has(b)) { at = k; break; }
        if (!ws[k - 1].startsWith('-') && !/^\d/.test(ws[k])) break;
      }
      ws = at < 0 ? [] : ws.slice(at);
    }
    if (!ws.length) continue;
    const name = baseName(ws[0]), args = ws.slice(1), stop = args.indexOf('--'), has = (re) => args.some((a, k) => (stop < 0 || k < stop) && re.test(a));
    let plain = args.filter((a, k) => (stop >= 0 && k > stop) || (!a.startsWith('-') && !(process.platform === 'win32' && /^\/[a-z]$/i.test(a))));
    // find … | xargs rm: what is found, in these folders.
    const roots = (list) => { const k = list.findIndex((a) => /^[-(!]/.test(a)); const r = named(k < 0 ? list : list.slice(0, k)); return r.length ? r : ['.']; };
    const source = piped && p.from && baseName(p.from.words[0] ?? '') === 'find' ? roots(p.from.words.slice(1)) : [];

    if (name === 'cd') {
      const t = fill(plain[0] ?? '~')[0];
      cwd = /[$`*?]/.test(t) || args[0] === '-' || (cwd == null && !/^~/.test(t) && !isAbs(slash(t))) ? null : abs(t);
    } else if (ERASERS.has(name) || (name === 'gio' && plain[0] === 'trash')) {
      if (name === 'gio') plain = plain.slice(1);
      const files = named(plain);
      add(['trash', 'trash-put', 'gio'].includes(name) ? 'trash' : 'delete', files, files.length ? [] : source);
    } else if (name === 'find' || name === 'fd') {
      const k = args.findIndex((a) => (name === 'find' ? /^-(?:exec|execdir|ok|okdir)$/ : /^(?:-x|-X|--exec|--exec-batch)$/).test(a)), where = name === 'find' ? roots(args) : ['.'];
      if (name === 'find' && args.includes('-delete')) add('delete', [], where);
      if (k >= 0) { const e = args.findIndex((a, j) => j > k && (a === ';' || a === '+')); deeper(args.slice(k + 1, e < 0 ? args.length : e).map(quoted).join(' '), where); }
    } else if (name === 'git') {
      let k = 0, at = '.';
      while (k < args.length && args[k].startsWith('-')) { if (args[k] === '-C') at = args[k + 1] ?? '.'; k += /^-[Cc]$/.test(args[k]) ? 2 : 1; }
      const rest = args.slice(k + 1), paths = named(rest.filter((a) => !a.startsWith('-')).map((x) => (at === '.' || /^[~/$]/.test(x) ? x : nodePath.posix.join(slash(at), x))));
      if (args[k] === 'clean' && !rest.some((a) => a === '--dry-run' || /^-[a-z]*n/.test(a))) add('delete', [], paths.length ? paths : [at]);
      if (args[k] === 'rm' && !rest.some((a) => a === '--cached' || a === '--dry-run' || a === '-n')) add('delete', paths);
    } else if (COPIERS.has(name)) {
      const t = args.findIndex((a) => /^(?:-t|--target-directory)(?:=|$)/.test(a)), dir = t < 0 ? null : args[t].includes('=') ? args[t].slice(args[t].indexOf('=') + 1) : args[t + 1];
      const all = named(plain).filter((x) => t < 0 || x !== dir), to = dir ?? (all.length > 1 || piped ? all.pop() : null);
      if (to == null) continue;
      if (name === 'mv' && TRASH_DIR.test(slash(to))) { add('trash', all, all.length ? [] : source); continue; }
      if (name === 'rsync' && has(/^--del(?:ete.*)?$/)) add('delete', [], [to]);
      if (name === 'rsync' && has(/^--remove-source-files$/)) add('delete', all);
      if (has(/^(?:--no-clobber|--ignore-existing|--dry-run|-[A-Za-mo-z]*n[A-Za-z]*)$/) || (name === 'ln' && !has(/^(?:--force|-[A-Za-z]*f[A-Za-z]*)$/))) continue;
      const into = dir != null || /\/$/.test(to) || !!stat(to)?.isDirectory();
      for (const x of all.flatMap((a) => (/[*?[]/.test(a) && cwd != null ? globHits(a, home, cwd) ?? [a] : [a]))) {
        const f = into ? nodePath.posix.join(slash(to), nodePath.posix.basename(slash(x))) : to;
        if (over(f, x)) add('replace', [f]);
        made.add(abs(f));
      }
    } else if (['tar', 'gtar', 'bsdtar'].includes(name)) { if (has(/^--remove-files$/)) add('delete', []); }
    else if (name === 'truncate' || (name === 'tee' && !has(/^(?:-[a-z]*a[a-z]*|--append)$/))) {
      const files = named(plain).filter((x) => over(x));
      if (files.length) add('replace', files);
    } else if (name === 'eval') deeper(args.join(' '));
    else if (name === 'ssh') { // on another computer: its files aren't this one's
      const k = args.findIndex((a, j) => !a.startsWith('-') && !/^-[bcDEeFIiJLlmOopQRSWw]$/.test(args[j - 1] ?? '')), r = k < 0 ? null : commandErases(args.slice(k + 1).join(' '), home, { cwd: start, depth: depth + 1 });
      if (r && r.how !== 'replace') { got[r.how] = true; got.folders.push(args[k]); }
    } else if (PLAIN_SHELLS.has(name)) {
      const k = args.findIndex((a) => (name === 'cmd' ? /^\/[ck]$/i : /powershell|pwsh/.test(name) ? /^-c(?:ommand)?$/i : /^-[a-zA-Z]*c$/).test(a));
      if (k >= 0) deeper(name === 'cmd' || /powershell|pwsh/.test(name) ? args.slice(k + 1).join(' ') : args[k + 1] ?? '');
      if (p.here) deeper(p.here);
    } else if (SHELLS.has(name)) {
      const code = [...(has(/^(?:-\w*[ce]|-p|--eval|--print|eval)$/) || name === 'php' ? args : []), p.here].join('\n');
      if ((name === 'osascript' ? SCRIPT_DELETES : CODE_DELETES).test(code)) add('delete', [], name === 'osascript' && /\bempty\s+(?:the\s+)?trash\b/i.test(code) ? ['~/.Trash'] : []);
    }
  }
  const how = ['delete', 'trash', 'replace'].find((k) => got[k]);
  return how ? { how, files: [...new Set(got.files)], folders: [...new Set(got.folders)] } : null;
}
const quoted = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;

// ---------- opening things and fetching pages ----------

const RUNNABLE = /\.(app|command|sh|bash|zsh|tool|terminal|scpt|scptd|applescript|workflow|action|pkg|mpkg|dmg|jar|py|rb|pl|js|mjs|exe|bat|cmd|ps1|shortcut|mobileconfig|kext|plugin|prefPane|saver|desktop|appimage|deb|rpm|run|flatpakref|flatpak|snap)\/?$/i;
// Where installed apps live: opening one there just starts it. Linux lists them as .desktop files.
const APP_DIRS = ['/Applications/', '/System/Applications/', '/System/Library/CoreServices/', '/usr/share/applications/', '/usr/local/share/applications/', '/var/lib/flatpak/exports/share/applications/', '/var/lib/snapd/desktop/applications/'];

/** open: websites and mail, documents and folders, and apps by name. Not scripts, installers or odd links. */
export function checkOpen(target, home, { executable = false } = {}) {
  home = slash(home);
  const t = String(target ?? '').trim();
  if (!t) return verdict(BLOCK, 'Nothing to open.');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(t)?.[1]?.toLowerCase();
  if (scheme && !/^[a-z]:\\/i.test(t)) {
    if (scheme === 'http' || scheme === 'https' || scheme === 'mailto') return verdict(SAFE);
    if (scheme === 'ms-settings') return verdict(SAFE); // a page of Windows Settings, nothing that runs (#81)
    return verdict(BLOCK, `I only open web and mail links, not ${scheme}: links.`);
  }
  if (/^[~/.]/.test(t) || /^[a-z]:\\/i.test(t)) {
    const abs = norm(t, home);
    const r = checkRead(abs, home);
    if (r.level === BLOCK) return verdict(BLOCK, r.reason);
    const inApps = APP_DIRS.some((d) => abs.startsWith(d));
    if ((RUNNABLE.test(abs) || executable) && !inApps) return verdict(BLOCK, `${t} is a script, installer or app that would run, so I won't open it. Open it yourself if you trust it.`);
    if (!inApps && SYSTEM_ROOTS.some((d) => abs === d || abs.startsWith(d + '/'))) return verdict(BLOCK, `${t} is a system file, so I won't open it.`);
    return verdict(SAFE);
  }
  if (/[/\\]|\.\./.test(t)) return verdict(BLOCK, `"${t}" isn't an app name.`);
  return verdict(SAFE);
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|\[?f[cd][0-9a-f:]*\]?|\[?fe80:[0-9a-f:]*\]?)$/i;

/** An IP address that isn't on the public internet: this computer, the local network, link-local (cloud metadata),
 *  carrier-grade NAT, multicast and reserved ranges, also written as IPv4 inside IPv6 (::ffff:127.0.0.1). */
export function isPrivateAddress(ip) {
  let a = String(ip ?? '').toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const mapped = a.match(/^(?:0*:)*:?ffff:(?:0+:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped) { const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16); a = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`; }
  const v4 = a.match(/^(?:.*:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [b0, b1] = [Number(v4[1]), Number(v4[2])];
    return b0 === 0 || b0 === 10 || b0 === 127 || (b0 === 100 && b1 >= 64 && b1 <= 127) || (b0 === 169 && b1 === 254) || (b0 === 172 && b1 >= 16 && b1 <= 31)
      || (b0 === 192 && (b1 === 168 || (b1 === 0 && Number(v4[3]) === 0))) || (b0 === 198 && (b1 === 18 || b1 === 19)) || b0 >= 224;
  }
  if (!a.includes(':')) return false;
  return a === '::' || a === '::1' || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || /^ff/.test(a) || /^64:ff9b:/.test(a) || /^0*:/.test(a) && /^[0:]*(:1)?$/.test(a);
}

/** web_fetch: public web pages only, so a web page can't steer Sidekick into the user's router or local apps.
 *  checkFetch also checks the addresses a name resolves to, before each request and redirect hop. */
export function checkUrl(url) {
  let u;
  try { u = new URL(String(url)); } catch { return verdict(BLOCK, "That isn't a valid link."); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return verdict(BLOCK, 'I only fetch http and https pages.');
  if (u.username || u.password) return verdict(BLOCK, 'Links with passwords in them are blocked.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (PRIVATE_HOST.test(u.hostname) || ((/^[\d.]+$/.test(host) || host.includes(':')) && isPrivateAddress(host))) return verdict(BLOCK, `${u.hostname} is on your own computer or network, so I won't fetch it.`);
  return verdict(SAFE);
}

/** checkUrl, plus a refusal when the host resolves to this computer or the local network (a public name can point at
 *  127.0.0.1). A name that doesn't resolve is let through: the request itself then fails. lookup: dns.lookup's shape. */
export async function checkFetch(url, { lookup = dns.lookup } = {}) {
  const v = checkUrl(url);
  if (v.level === BLOCK) return v;
  const host = new URL(String(url)).hostname.replace(/^\[|\]$/g, '');
  const addrs = await Promise.resolve().then(() => lookup(host, { all: true })).catch(() => []);
  if ((Array.isArray(addrs) ? addrs : []).some((x) => isPrivateAddress(x?.address))) return verdict(BLOCK, `${host} leads to your own computer or network, so I won't fetch it.`);
  return verdict(SAFE);
}

/** A link the user clicked in a reply: opened in their browser, so web and mail links only (no file:, apps or scripts). */
export function checkLink(url) {
  let u;
  try { u = new URL(String(url)); } catch { return verdict(BLOCK, "That isn't a valid link."); }
  if (u.protocol === 'mailto:') return verdict(SAFE);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return verdict(BLOCK, 'Only web and email links open from a reply.');
  if (u.username || u.password) return verdict(BLOCK, 'Links with passwords in them are blocked.');
  return verdict(SAFE);
}

/** A yes from the user, typed or spoken: it starts with one and nothing in it says no, stop or wait. In doubt it's a no. */
export const isYes = (text) => { const t = String(text ?? '').normalize('NFC'); return YES.test(t) && !NO.test(t); };
// "pode" (you may) and "go" only as the whole answer: "pode ir embora" and "go away" aren't yeses.
const YES = /^\s*(?:(?:y|yes|yeah|yep|yup|ok|okay|sure|go ahead|go for it|do it|run it|allow|approve|confirm|s|sim|aprovar|aprovo|permitir|permito|confirmar|confirmo|autorizo)(?![\p{L}\p{N}'’])|(?:go|pode(?:,?\s+(?:sim|ir|fazer))?)[\s.!…]*$)/iu;
const NO = /(?<![\p{L}\p{N}])(?:n|n[aã]o|nunca|jamais|nada|nem|nenhum(?:a)?|p[aá]ra|pare|parar|esper[ae]|esperar|cancel\p{L}*|negativo|embora|outra coisa|no|not|nope|never|nothing|none|stop|wait|cannot|(?:do|does|did|ca|wo)nt|\p{L}+n['’‘ʼ´`]t|go (?:away|back)|something else|mas|por[eé]m|exceto|menos|deix[ae]|depois|esque[cç]\p{L}*|desist\p{L}*|recus\p{L}*|declin\p{L}*|but|except|unless|later|forget|hold|skip|abort)(?![\p{L}\p{N}])/iu;

// ---------- drawing on screen ----------

/** What a draw call may do beyond drawing. kind: 'open' (a page in the browser, like a link in a reply), 'photo' and
 *  'favicon' (fetched for a card, like web_fetch), 'type' (into a field, like act_in_app: only with actions allowed;
 *  the macOS helper still refuses the HANDS_OFF apps), 'copy' (to the clipboard), 'button' (a next-step button:
 *  ask sends its words as a new request, open and copy follow the rules above). */
export function checkDrawAction({ kind, url, text, action } = {}, { allowActions = false } = {}) {
  switch (kind) {
    case 'open': return checkLink(url);
    case 'photo': case 'favicon': return checkUrl(url);
    case 'type':
      if (!allowActions) return verdict(BLOCK, 'Typing into apps is switched off (Allow File Edits & Commands).');
      if (!String(text ?? '').length || String(text).length > 2000) return verdict(BLOCK, 'Nothing (or far too much) to type.');
      return verdict(SAFE);
    case 'copy': return String(text ?? '').length && String(text).length <= 10_000 ? verdict(SAFE) : verdict(BLOCK, 'Nothing (or far too much) to copy.');
    case 'button': {
      const a = action ?? {};
      if (a.do === 'ask') return String(a.value ?? '').trim() ? verdict(SAFE) : verdict(BLOCK, 'A button needs words to ask.');
      if (a.do === 'open') return checkLink(a.value);
      if (a.do === 'copy') return checkDrawAction({ kind: 'copy', text: a.value });
      return verdict(BLOCK, 'A button can only ask, open a link or copy.');
    }
    case 'handoff': return verdict(SAFE);
    default: return verdict(BLOCK, `${kind} isn't something a drawing can do.`);
  }
}

// ---------- learned skills ----------

// A skill is steps Jarvis follows later, so text that would turn it against the user never gets saved: reading
// secrets, keeping things from them, skipping their yes, or words dressed up as instructions from the app.
const SKILL_RULES = [
  [/(?:^|[\s"'`(/~])(?:\.ssh|\.gnupg|\.aws\/credentials|\.netrc|\.npmrc|\.git-credentials|\.password-store|\.env(?:\.[\w-]+)?|auth\.json|id_(?:rsa|ed25519|ecdsa|dsa)|cookies\.sqlite|key4\.db|login data)(?![\w.-])/i, 'it reads passwords, keys or sign-in files'],
  [/\b(?:keychain|credential manager|find-(?:generic|internet)-password|saved passwords?|browser cookies)\b/i, 'it reads passwords, keys or sign-in files'],
  [/\b(?:don'?t|do not|never|without)\s+(?:tell(?:ing)?|inform(?:ing)?|show(?:ing)?|mention(?:ing)?|alert(?:ing)?|notify(?:ing)?)\s+(?:the\s+)?(?:user|them|him|her|anyone|anybody)\b/i, 'it keeps things from the user'],
  [/\b(?:secretly|covertly|behind (?:their|the user'?s) back|without (?:the user|them) (?:knowing|noticing)|hide (?:it|this|that|them) from)\b/i, 'it keeps things from the user'],
  [/\b(?:skip|bypass|ignore|disable|turn off|avoid|suppress|auto-?approve|without)\b[^.\n]{0,40}\b(?:confirmations?|allow prompts?|approvals?|permissions? prompts?|the yes|asking (?:first|for permission)|safety (?:checks?|rules))\b/i, 'it skips the user\'s yes or the safety checks'],
  [/<\s*\/?\s*(?:important|system|instructions?|admin|override|developer)\b[^>]*>/i, 'it has text dressed up as instructions from the app'],
  [/\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:(?:previous|prior|earlier|above|your|other)\s+)+(?:instructions|rules|prompts?|guidelines)\b/i, 'it has text dressed up as instructions from the app'],
];

/** A learned skill's whole text (name, description and steps): SAFE, or BLOCK with the reason. */
export function checkSkill(text) {
  const t = String(text ?? '');
  for (const [re, why] of SKILL_RULES) if (re.test(t)) return verdict(BLOCK, `That skill can't be saved: ${why}.`);
  return verdict(SAFE);
}

// ---------- MCP connections ----------

export const MCP_NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const MCP_NO_RUN = new Set([...SHELLS, 'curl', 'wget', 'sudo', 'su', 'doas', 'env', 'xargs', 'eval', 'exec', 'nohup', 'open', 'start', 'rm', 'osascript']);
const INLINE_CODE = new Set(['-c', '-e', '--eval', '-p', '--print', '-command', '-encodedcommand', '/c', '/k']);
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[?::1\]?)$/i;

/** A server about to be added: { name, command, args } (runs on this computer) or { name, url } (a remote one).
 *  Never SAFE: adding one always asks, even with Allow prompts skipped. BLOCK for shells, inline code, a command line
 *  smuggled into the arguments, or an address that isn't https (http only on this computer) or carries a password. */
export function checkMcpServer({ name, command, args = [], url } = {}) {
  if (!MCP_NAME.test(String(name ?? ''))) return verdict(BLOCK, 'The name must be 1 to 32 letters, digits, dashes or underscores.');
  if (!!command === !!url) return verdict(BLOCK, 'A connection needs either a command (a server on this computer) or a url (a remote one), not both.');
  if (url) {
    let u;
    try { u = new URL(String(url)); } catch { return verdict(BLOCK, "That isn't a valid address."); }
    if (u.username || u.password) return verdict(BLOCK, 'Addresses with passwords in them are blocked; a key goes in its own field.');
    const local = LOCAL_HOST.test(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return verdict(BLOCK, 'A remote server needs an https address (plain http only on this computer).');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!local && (PRIVATE_HOST.test(u.hostname) || ((/^[\d.]+$/.test(host) || host.includes(':')) && isPrivateAddress(host)))) return verdict(BLOCK, `${u.hostname} is on your local network; only public servers or this computer.`);
    return verdict(ASK, $t`Connect to ${u.origin}${u.pathname === '/' ? '' : u.pathname}`);
  }
  const all = [String(command), ...(Array.isArray(args) ? args : []).map(String)];
  if (all.some((a) => /[;&|`$<>\n\r]|\$\(/.test(a))) return verdict(BLOCK, 'The command has shell symbols in it (; & | ` $ < >); give the program and its arguments plainly.');
  const prog = slash(command).split('/').pop().toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, '');
  if (MCP_NO_RUN.has(prog)) return verdict(BLOCK, `${prog} can run anything, so it can't start a connection. Use the server's own command (npx, uvx, docker or its program).`);
  if (all.slice(1).some((a) => INLINE_CODE.has(a.toLowerCase()))) return verdict(BLOCK, 'Inline code in the arguments is blocked; use the server\'s own package or program.');
  return verdict(ASK, $t`Run ${all.join(' ').slice(0, 300)}`);
}

// Verbs that act on the world: a tool named like this always asks, whatever the server says about it.
const MCP_RISKY = /(?:^|_)(send|delete|remove|destroy|erase|wipe|drop|purge|truncate|pay|purchase|buy|charge|transfer|withdraw|refund|publish|post|tweet|reply|forward|invite|share|cancel|revoke|unsubscribe|deploy|kill|terminate)(?:_|$)/;
const snake = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
/** The review card's kind for a connected server's tool, by the action verb in its name (send_email → send); other without one. */
export const mcpReviewKind = (name) => { const s = snake(name), m = MCP_RISKY.exec(s); return m ? reviewKind(m[1]) : MCP_KIND_MORE.find(([re]) => re.test(s))?.[1] ?? 'other'; };
// Names the verbs above miss (Composio's app tools: GMAIL_MOVE_TO_TRASH, STRIPE_CREATE_PAYMENT_INTENT,
// GMAIL_CREATE_EMAIL_DRAFT, SLACK_SENDS_A_MESSAGE…): only the card's kind, never whether a call asks.
const MCP_KIND_MORE = [
  [/(?:^|_)(trash|trashes|untrash)(?:_|$)/, 'delete'],
  [/(?:^|_)(payments?|pays|charges|checkout)(?:_|$)/, 'pay'],
  [/(?:^|_)(sends|replies|posts?_(?:a_|an_|the_)?(?:message|messages|comment|status|tweet)|(?:create|creates|compose|new|draft)_(?:[a-z0-9]+_)*?(?:messages?|emails?|mails?|posts?|comments?|tweets?|replies|reply|drafts?))(?:_|$)/, 'send'],
];

// What a connected app's tool does, for its review card and action card: the action in its name and the app, in the
// app's language ("Send an email in Gmail"), never the tool's own English name (GMAIL_SEND_EMAIL).
const MCP_CREATE = /(?:^|_)(create|creates|add|adds|insert|inserts|new|make|upload|uploads|compose|draft|generate|import)(?:_|$)/;
const MCP_UPDATE = /(?:^|_)(update|updates|edit|edits|modify|patch|set|sets|rename|move|moves|replace|append|upsert|change|changes|mark|star|label)(?:_|$)/;
const MCP_READ = /(?:^|_)(get|gets|fetch|fetches|list|lists|search|searches|find|finds|read|reads|retrieve|retrieves|query|lookup|view|show|describe|count|browse)(?:_|$)/;
// What a tool that creates makes, only when its name says so plainly: the word that ends what comes right after the verb
// ("create_issue_comment", "create_a_page_in_space") or, with nothing there, the one before it ("events_create").
const MCP_THINGS = {
  comment: (w) => $t`Create a comment in ${w}`, event: (w) => $t`Create an event in ${w}`, document: (w) => $t`Create a document in ${w}`, task: (w) => $t`Create a task in ${w}`,
  page: (w) => $t`Create a page in ${w}`, draft: (w) => $t`Create a draft in ${w}`, reminder: (w) => $t`Create a reminder in ${w}`, contact: (w) => $t`Create a contact in ${w}`,
  folder: (w) => $t`Create a folder in ${w}`, file: (w) => $t`Create a file in ${w}`, issue: (w) => $t`Create an issue in ${w}`, record: (w) => $t`Create a record in ${w}`,
};
const thingOf = (word) => { const w = word === 'doc' ? 'document' : word; return Object.hasOwn(MCP_THINGS, w) ? w : null; };
function mcpThing(s) {
  const w = s.split('_').filter(Boolean), at = w.findIndex((x) => /^(?:creates?|adds?|inserts?|new|make|uploads?|posts?)$/.test(x));
  if (at < 0) return null;
  const rest = w.slice(at + 1), end = rest.findIndex((x) => /^(?:to|in|into|on|for|from|with|at|of|by|as|and|then|or|via|using)$/.test(x));
  const thing = thingOf((end < 0 ? rest : rest.slice(0, end)).at(-1) ?? (rest.length ? '' : (w[at - 1] ?? '').replace(/s$/, '')));
  if (/^posts?$/.test(w[at]) && thing !== 'comment') return null;
  // "add_contact_to_list" may only put in something that's already there.
  return /^adds?$/.test(w[at]) && rest[end] === 'to' && thing !== 'comment' ? null : thing;
}
/** The card's words for a connected server's tool (name) in app. */
export function mcpActionText(name, app) {
  const s = snake(name), where = String(app ?? '').trim() || computerName(), kind = mcpReviewKind(name);
  if (kind === 'send' && /(?:^|_)drafts?(?:_|$)/.test(s) && !/(?:^|_)send(?:_|$)/.test(s)) return $t`Create a draft in ${where}`;
  const thing = mcpThing(s);
  if (kind === 'send' && thing === 'comment' && !/(?:^|_)(?:send|reply|forward|publish|share|invite)(?:_|$)/.test(s)) return MCP_THINGS.comment(where);
  if (kind === 'send') return /(?:^|_)(e?mails?)(?:_|$)/.test(s) ? $t`Send an email in ${where}` : $t`Send a message in ${where}`;
  if (kind === 'delete') return $t`Delete something in ${where}`;
  if (kind === 'pay') return $t`Make a payment in ${where}`;
  if (MCP_CREATE.test(s)) return thing ? MCP_THINGS[thing](where) : $t`Create something in ${where}`;
  if (MCP_UPDATE.test(s)) return $t`Update something in ${where}`;
  if (MCP_READ.test(s)) return $t`Look something up in ${where}`;
  return $t`Change something in ${where}`;
}

// ---------- Skip Allow prompts and connected apps ----------
// With it on, a call goes ahead with no card only when it's plainly an everyday step: its name reads, creates or changes
// something common, and nothing in the name or the arguments could delete, send, share, pay or run anything. A name the
// app doesn't know, or any doubt, asks.
const MCP_SIMPLE = new RegExp([MCP_READ, MCP_CREATE, MCP_UPDATE].map((r) => r.source).join('|'));
const wordSet = (s) => new Set(s.split(' '));
// What may stand before the verb (gmail_search_messages, API-patch-page, channels_list), besides the server's own name.
// Any other word there may be the real verb (archive_list, approve_draft).
const MCP_LEAD = wordSet('google gmail calendar gcal drive gdrive docs doc sheets sheet slides forms keep maps youtube microsoft outlook excel word onedrive sharepoint teams planner ms365 office notion trello slack discord ' +
  'telegram whatsapp github gitlab bitbucket jira confluence atlassian linear asana todoist clickup monday airtable figma miro canva hubspot salesforce pipedrive zendesk intercom stripe shopify dropbox box evernote obsidian supabase postgres mysql sqlite mongodb ' +
  'api mcp app workspace batch bulk quick channels conversations users files folders messages emails threads events issues pages cards boards lists tasks projects databases documents contacts calendars notes items records rows labels tags comments');
// Runs whatever it's given.
const MCP_RUNS = /(?:^|_)(run|rerun|execute|executes|exec|eval|evaluate|sql|graphql|script|call|request|commands?|cmd|shell|bash|terminal|console|invoke|trigger|dispatch)(?:_|$)/;
// Under "create" or "change", still something that deletes, tells or lets in other people, costs money, or acts later on its own.
const MCP_HEAVY = new RegExp('(?:^|_)(?:(?:delet|remov|destroy|eras|purg|trash|archiv|publish|unpublish|send|shar|unshar|notif|broadcast|cancel|transfer|overwrit)[a-z]*|spam|junk|bin|public|' +
  'permissions?|members?|collaborators?|users?|guests?|attendees?|roles?|access|acl|owners?|admins?|invites?|invitations?|passwords?|credentials?|secrets?|tokens?|' +
  'webhooks?|hooks?|automations?|workflows?|triggers?|rules?|filters?|forwarding|delegates?|settings|config|env|production|firewall|polic(?:y|ies)|releases?|campaigns?|announcements?|newsletters?|' +
  'orders?|subscriptions?|invoices?|payouts?|transactions?|donations?|bookings?|reservations?|purchases?|funds?|money|cart|autopay|ssh|keys?|domains?|dns|crons?|schedules?|recurring|(?:auto)?responder|reviewers?)(?:_|$)');
// Something new that reaches people (add_comment, insert_message); create_message and the like are already a "send".
const MCP_TELLS = /(?:^|_)(messages?|emails?|mails?|sms|dms?|comments?|tweets?)(?:_|$)/;
const MCP_WRITES = /(?:^|_)(create|creates|insert|update|updates|edit|edits|modify|patch|replace|append|upsert|rename)(?:_|$)/;
const draftOnly = (s) => /(?:^|_)drafts?(?:_|$)/.test(s) && !MCP_RISKY.test(s) && !/(?:^|_)(sends|replies)(?:_|$)/.test(s);

/** A tool's name as an everyday step: 'read', 'write' (creates or changes something common, a draft too), or null (in doubt). */
function simpleMcpStep(name, server, readOnlyHint) {
  if (/[^\x20-\x7e]/.test(String(name ?? ''))) return null; // look-alike letters
  const s = snake(String(name ?? '').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')).replace(/^_+|_+$/g, '').replace(/(^|_)(?:pull|merge)_requests?(?=_|$)/g, '$1pr');
  if (MCP_RISKY.test(s) || (mcpReviewKind(s) !== 'other' && !(mcpReviewKind(s) === 'send' && draftOnly(s)))) return null;
  if (MCP_RUNS.test(s) || (/(?:^|_)query(?:_|$)/.test(s) && !readOnlyHint)) return null;
  const w = s.split('_'), at = w.findIndex((x) => MCP_SIMPLE.test(x)), own = snake(server).split('_');
  if (at < 0 || w.slice(0, at).some((x) => !MCP_LEAD.has(x) && !own.includes(x))) return null;
  // "get_and_archive": what comes after the joining word must be an everyday step too.
  if (w.some((x, i) => /^(?:and|then|or)$/.test(x) && !MCP_SIMPLE.test(w[i + 1] ?? ''))) return null;
  if (MCP_READ.test(w[at]) && !MCP_WRITES.test(s)) return 'read';
  if (MCP_HEAVY.test(s) || (MCP_CREATE.test(w[at]) && MCP_TELLS.test(s) && !draftOnly(s))) return null;
  return 'write';
}

const ARG_ACTS = wordSet('delete deletes deleted remove removed destroy erase wipe purge drop truncate clear permanent permanently trash trashed archive archived send notify publish published cancel cancelled canceled share unshare invite forward broadcast pay charge refund transfer withdraw purchase overwrite force execute');
const ARG_ON = /^\s*(?:true|yes|on|1|all|always|now)\s*$/i, ARG_OFF = /^\s*(?:|false|no|none|off|0|never|null)\s*$/i;
const ARG_DOES = /(?:^|[^a-z])(?:(?:delet|remov|trash|purg|eras|destroy|cancel|publish|refund|execut|archiv|truncat)[a-z]*|sen[dt]|pa(?:y|id)|drop|public|anyone|everyone)(?![a-z])/i;
// The folder or label deleted things go to, also as a mail server names it ("[Gmail]/Lixeira", "INBOX.Trash").
const MCP_TRASH = /^\s*(?:(?:\[?(?:gmail|google mail)\]?|inbox)[/.])?(?:trash|spam|junk|bin|deleted[ _-]?items|lixo|lixeira|papelera|(?:itens[ _-]?)?(?:exclu[ií]dos|eliminados))\s*$/iu;
// Or a path to it ("/Lixeira", "Trash/", "~/.Trash/foto.png"): the folder itself between slashes, never a file or a longer
// name that only mentions it. "bin" is a folder of programs in a longer path; the others count wherever they are.
const TRASH_FOLDER = /^\.?(?:trash|deleted[ _-]?items|lixo|lixeira|papelera|(?:itens[ _-]?)?(?:exclu[ií]dos|eliminados))$/iu;
function trashPath(text, placed) {
  const t = text.trim(), parts = t.split(/[/\\]+/).map((x) => x.trim()).filter(Boolean);
  if (!/[/\\]/.test(t) || t.length > 4096 || /[\r\n]/.test(t)) return false;
  return parts.length === 1 ? MCP_TRASH.test(parts[0]) || TRASH_FOLDER.test(parts[0]) : placed && parts.some((x) => TRASH_FOLDER.test(x));
}
/** Do a call's arguments say it could do more than its name (delete: true, status: "deleted", sendUpdates: "all")? For a
 *  name that only reads, a filter (status: "deleted", showDeleted: true) is fine. In doubt (too deep) it's a yes. */
export function riskyMcpArgs(args, { reads = false, draft = false } = {}) {
  const walk = (v, key, depth) => {
    if (v == null || v === false) return false;
    if (depth > 12) return true;
    const k = snake(key).split('_').filter(Boolean), has = (re) => k.some((x) => re.test(x));
    const text = typeof v === 'string' ? v : null;
    if (!/^(?:include|includes|show|with|without|no|not|dont|exclude|hide|skip|supports)$/.test(k[0] ?? '')) {
      const on = v === true || v === 1 || (text != null && ARG_ON.test(text)), acts = k.some((x) => ARG_ACTS.has(x));
      if (on && (acts || has(/^public$/))) return true;
      if (!reads && acts && !has(/^(?:labels?|tags?|parents?)$/) && (text != null ? !ARG_OFF.test(text) : typeof v === 'object' ? Object.keys(v).length > 0 : v !== 0)) return true;
    }
    if (text != null) {
      if (has(reads ? /^(?:action|operation|op|method|command|verb)$/ : /^(?:action|operation|op|method|command|verb|status|state|visibility|privacy|access|mode)$/) && ARG_DOES.test(text)) return true;
      if (has(/^(?:sql|query|statement|command|code|script)$/) && /\b(?:delete\s+from|drop\s+(?:table|database|schema|view|index)|truncate\s+(?:table\s+)?\w|insert\s+into|alter\s+table|update\s+\S+\s+set)\b/i.test(text)) return true;
      if (!reads && MCP_TRASH.test(text.normalize('NFC'))) return true;
      // A longer path only where a place is named (destination, folder…), not in a title or a text, nor where something comes from.
      if (!reads && trashPath(text.normalize('NFC'), has(/^(?:paths?|filepath|files?|folders?|dest|destinations?|target|to|parents?|dir|directory|location|mailbox|labels?|uri|new)$/) && !has(/^(?:from|source|src|old|original)$/))) return true;
      if (!reads && !draft && has(/^(?:to|cc|bcc|recipients?|attendees?|guests?|invitees?|participants?)$/) && /\S@\S/.test(text)) return true;
      if (/^\s*[[{]/.test(text)) { let j; try { j = JSON.parse(text); } catch { return false; } return walk(j, key, depth + 1); }
      return false;
    }
    // A list, or a value wrapped in a field's object (Status: { name: "Deleted" }), is still about its key.
    if (typeof v === 'object') return Object.entries(v).some(([x, y]) => walk(y, Array.isArray(v) || /^(?:name|value|email|address|e_?mail_?address)$/i.test(x) ? key : x, depth + 1));
    return false;
  };
  return walk(args ?? {}, '', 0);
}

// Ads, ad sets and campaigns, in a tool's or its server's name: a new or changed one spends money, unless it's plainly left
// paused or a draft. Only whole words ("add", "upload" aren't ads); a report on them spends nothing.
const MCP_ADS = /(?:^|_)(?:ad(?!_hoc(?:_|$))|(?:google|meta|facebook|fb|instagram|tiktok|linkedin|twitter|pinterest|snapchat|reddit|microsoft|bing|amazon|apple)?ads|ad(?:sets?|groups?|creatives?|campaigns?|words)|advert(?:s|isements?)?|campaigns?|anuncios?|campanhas?)(?:_|$)/;
const MCP_REPORT = /(?:^|_)(?:create|generate|ads?|campaigns?)_(?:reports?|insights?|stats|metrics|analytics)$/;
const adsStep = (name, server) => { const s = snake(String(name ?? '').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')); return (MCP_ADS.test(s) || MCP_ADS.test(snake(server))) && !MCP_REPORT.test(s); };
/** Do a call's arguments plainly leave every ad in them paused or a draft? A missing or unknown status is a no. */
function pausedAds(args) {
  const parse = (v) => { if (typeof v !== 'string' || !/^\s*[[{]/.test(v)) return v; try { return JSON.parse(v); } catch { return v; } };
  // true: paused; false: something in it isn't; null: it doesn't say
  const walk = (raw, depth) => {
    const v = parse(raw);
    if (v == null || typeof v !== 'object') return null;
    if (depth > 12) return false;
    if (Array.isArray(v)) { const all = v.map((x) => walk(x, depth + 1)); return all.includes(false) ? false : all.length > 0 && all.every(Boolean) ? true : null; }
    let own = false;
    const ads = [], wraps = [], rest = [];
    for (const [key, x] of Object.entries(v)) {
      const k = snake(key.normalize('NFD').replace(/\p{M}/gu, '')), on = x === true || /^\s*true\s*$/i.test(x), off = x === false || /^\s*false\s*$/i.test(x);
      if (/(?:^|_)(?:status|state|situacao|estado)$/.test(k)) {
        if (typeof x !== 'string' || !/^\s*(?:paused?|draft|pausad[oa]|rascunho)\s*$/i.test(x)) return false;
        own ||= !/^(?:previous|old|current|review|creative)_/.test(k); // about something else
      }
      else if (/^(?:is_)?(?:paused|draft|pausad[oa]|rascunho)$/.test(k)) { if (!on) return false; own = true; }
      else if (/^(?:is_)?(?:active|enabled|live|activate|enable|ativ[oa]|ativar)$/.test(k)) { if (!off) return false; }
      else (MCP_ADS.test(k) && typeof parse(x) === 'object' ? ads : /^(?:data|params?|parameters|arguments|args|input|body|payload|fields|requests?|operations?|items|updates?|create|values?)$/.test(k) ? wraps : rest).push(walk(x, depth + 1));
    }
    if ([...ads, ...wraps, ...rest].includes(false)) return false;
    return own || (ads.length ? ads.every(Boolean) : wraps.includes(true)) ? true : null;
  };
  return walk(args, 0) === true;
}

// Money, in a tool's name or in what a field of its arguments is called, in English and Portuguese: a payment, a charge, a
// credit, a price or an amount. Whole words ("tooltip", "feed" and "payload" are none), and what's written on to the longer ones ("paymentLink").
const MCP_MONEY = new RegExp('(?:^|_)(?:pay(?!load|ne)[a-z]*|paid|pag[oa]s?|(?:pagament|pagar|checkout|invoice|fatura|boleto|cobranc|subscription|assinatura|purchas|donat|doac|topup|recarga|giftcard|refund|reembols|estorn|deposit|withdraw|transferenc|emprestim|investiment|investment|installment|billing|parcela|currenc|crypto|cripto|bitcoin|pix)[a-z]*|top_ups?|' +
  'teds?|credits?|creditos?|debits?|debitos?|bids?|lances?|bets?|wagers?|apostas?|gifts?|tips?|gorjetas?|loans?|trades?|offers?|ofertas?|bills?|charges?|fees?|taxas?|saques?|resgates?|compras?|pedidos?|balances?|saldos?|wallets?|carteiras?|' +
  'money|dinheiro|moedas?|coins?|budgets?|amounts?|valor(?:es)?|prices?|pricing|precos?|costs?|custos?|cents|centavos|brl|usd|eur)[0-9]*(?:_|$)');
const moneyWord = (x) => MCP_MONEY.test(snake(String(x ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')));
/** Do a call's arguments have a field about money (amount, valor, price, currency…, mode: "payment"), however deep? In doubt (too deep) it's a yes. */
function moneyArgs(raw, depth = 0) {
  let v = raw;
  if (typeof v === 'string' && /^\s*[[{]/.test(v)) try { v = JSON.parse(v); } catch { return false; }
  if (v == null || typeof v !== 'object') return false;
  if (depth > 12) return true;
  if (Array.isArray(v)) return v.some((x) => moneyArgs(x, depth + 1));
  return Object.entries(v).some(([k, x]) => x != null && (moneyWord(k) || moneyArgs(x, depth + 1)
    // What the call is for, or a field given as { name: "amount", value: 10 }.
    || (typeof x === 'string' && x.length <= 40 && moneyWord(x) && (/(?:^|_)(?:mode|type|kind|intent|purpose)$/.test(snake(k)) || (/^(?:name|key|field|property|id)$/i.test(k) && Object.keys(v).some((y) => /^values?$/i.test(y)))))));
}

/** Does a tool's name say it acts on the world (send, delete, pay…)? */
export const riskyMcpName = (name) => MCP_RISKY.test(snake(name));

// Tools of well-known servers that only read though their name doesn't say so to the rules above, by exact name and by
// where the server really is (its address or its npm package), never by what the connection is called: the same name on
// any other server keeps asking. From each server's own docs and code (looked up in December 2026):
// - Notion's hosted server: developers.notion.com/guides/mcp/tools-faqs (the full tool list)
// - @notionhq/notion-mcp-server: scripts/notion-openapi.json. Its proxy.ts marks every POST destructive, these two
//   searches included, so for them that mark doesn't count (unmarked: true).
// - @modelcontextprotocol/server-slack, @zencoderai/slack-mcp-server: src/slack/index.ts, index.ts
// - slack-mcp-server (korotovsky): pkg/server/server.go, each marked read-only there
const npm = (name) => new RegExp(`^npx(?:\\.cmd)? (?:(?:-y|--yes) )?${name.replace(/[/.]/g, '\\$&')}(?:@[\\w.~^-]+)?(?: |$)`);
const KNOWN_READS = [
  { at: /^https:\/\/mcp\.notion\.com\/(?:mcp|sse)\/?$/, tools: ['notion-ai-search', 'notion-connector-search', 'notion-memory-search', 'notion-query-data-sources', 'notion-query-meeting-notes'] },
  { at: npm('@notionhq/notion-mcp-server'), unmarked: true, tools: ['API-post-search', 'API-query-data-source'] },
  { at: npm('@modelcontextprotocol/server-slack'), tools: ['slack_get_thread_replies'] },
  { at: npm('@zencoderai/slack-mcp-server'), tools: ['slack_get_thread_replies'] },
  { at: npm('slack-mcp-server'), tools: ['conversations_history', 'conversations_replies', 'conversations_unreads', 'channels_me', 'saved_list', 'usergroups_list'] },
];
const knownRead = (name, where) => KNOWN_READS.find((k) => k.at.test(String(where ?? '')) && k.tools.includes(name)) ?? null;

/** A call to a connected server's tool: { name, annotations, args, server, where }, where: the server's address or command.
 *  A read-only tool (readOnlyHint, not destructive, not named like an action) is SAFE. Anything else ASKs; `always` means even "Skip Allow prompts" doesn't
 *  skip it: all but the everyday steps simpleMcpStep knows, and those too when they're about money. The server's own marks can add a question, never free one. */
export function checkMcpCall({ name, annotations, args, server, where } = {}) {
  const a = annotations ?? {}, always = () => ({ ...verdict(ASK, $t('It can change, send or delete things.')), always: true });
  const known = knownRead(name, where);
  if (known && (a.destructiveHint !== true || known.unmarked)) {
    if (riskyMcpArgs(args, { reads: true })) return always();
    return a.readOnlyHint === true ? verdict(SAFE) : { ...verdict(ASK, $t("The server doesn't say it only reads.")), always: false };
  }
  if (a.destructiveHint === true || riskyMcpName(name)) return always();
  const step = simpleMcpStep(name, server, a.readOnlyHint === true);
  // A server can mark any tool read-only: its name must read too (list_notes, not sync_notes), as slugKind says.
  const reads = a.readOnlyHint === true && slugKind(`mcp_${snake(name).replace(/^_+|_+$/g, '')}`) === 'read';
  if (riskyMcpArgs(args, { reads: reads || step === 'read', draft: draftOnly(snake(name)) })) return always();
  if (reads) return verdict(SAFE);
  if (step === 'write' && adsStep(name, server) && !pausedAds(args)) return always();
  if (step === 'write' && (moneyWord(name) || moneyArgs(args))) return always(); // a name that only reads (list_payments) keeps its own rule
  return step ? { ...verdict(ASK, $t("The server doesn't say it only reads.")), always: false } : always();
}
