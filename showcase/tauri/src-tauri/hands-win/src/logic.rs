// The parts of the hands helper that don't touch Windows: which window to use, how text matches, what's risky to
// click, key names, fitting a guessed box to the pixels. Ported from hands/main.swift; checked by `cargo test` on
// any system and by `jarvis-hands --self-test`.

use serde_json::{json, Value};

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub const fn new(x: f64, y: f64, w: f64, h: f64) -> Rect {
        Rect { x, y, w, h }
    }
    pub fn max_x(&self) -> f64 {
        self.x + self.w
    }
    pub fn max_y(&self) -> f64 {
        self.y + self.h
    }
    pub fn mid_x(&self) -> f64 {
        self.x + self.w / 2.0
    }
    pub fn mid_y(&self) -> f64 {
        self.y + self.h / 2.0
    }
    pub fn area(&self) -> f64 {
        self.w * self.h
    }
    pub fn is_empty(&self) -> bool {
        !(self.w > 0.0 && self.h > 0.0)
    }
    pub fn intersection(&self, o: &Rect) -> Option<Rect> {
        let (x0, y0) = (self.x.max(o.x), self.y.max(o.y));
        let (x1, y1) = (self.max_x().min(o.max_x()), self.max_y().min(o.max_y()));
        (x1 > x0 && y1 > y0).then(|| Rect::new(x0, y0, x1 - x0, y1 - y0))
    }
    pub fn intersects(&self, o: &Rect) -> bool {
        self.intersection(o).is_some()
    }
    pub fn union(&self, o: &Rect) -> Rect {
        let (x0, y0) = (self.x.min(o.x), self.y.min(o.y));
        Rect::new(x0, y0, self.max_x().max(o.max_x()) - x0, self.max_y().max(o.max_y()) - y0)
    }
    pub fn contains(&self, px: f64, py: f64) -> bool {
        px >= self.x && px < self.max_x() && py >= self.y && py < self.max_y()
    }
    pub fn inset(&self, dx: f64, dy: f64) -> Rect {
        Rect::new(self.x + dx, self.y + dy, self.w - 2.0 * dx, self.h - 2.0 * dy)
    }
    pub fn ints(&self) -> [i64; 4] {
        [self.x as i64, self.y as i64, self.w as i64, self.h as i64]
    }
    pub fn tenths(&self) -> [f64; 4] {
        [self.x, self.y, self.w, self.h].map(|v| (v * 10.0).round() / 10.0)
    }
}

/// One app window. `id` is its HWND, `exe` the program's file name without ".exe".
#[derive(Clone, Debug, Default)]
pub struct Win {
    pub id: i64,
    pub pid: u32,
    pub app: String,
    pub exe: String,
    pub title: String,
    pub r: Rect,
}

/// An app's window to use, from its windows front to back: the frontmost one, passing over small untitled ones
/// floating above a much bigger window (CapCut's EditPilot button).
pub fn main_window(wins: &[Win]) -> Option<&Win> {
    let big = wins.iter().map(|w| w.r.area()).fold(0.0, f64::max);
    wins.iter().find(|w| !w.title.is_empty() || w.r.area() >= big * 0.05).or(wins.first())
}

// The same app's windows that opened over the plan's window (a new document, a dialog), front first, at most 3;
// all of that app's windows when the plan's window has closed. Never the older windows behind it.
pub fn newer_windows(all: &[Win], pinned: &Win) -> Vec<Win> {
    let own: Vec<&Win> = all.iter().filter(|w| w.pid == pinned.pid).collect();
    let end = own.iter().position(|w| w.id == pinned.id).unwrap_or(own.len());
    own[..end].iter().take(3).map(|w| (*w).clone()).collect()
}

// The plan's window as it is now (it may have moved or been resized); once it has closed, that app's front window.
// None: the app has no window open.
pub fn current_window(all: &[Win], pinned: &Win) -> Option<Win> {
    all.iter().find(|w| w.id == pinned.id).cloned().or_else(|| {
        let own: Vec<Win> = all.iter().filter(|w| w.pid == pinned.pid).cloned().collect();
        main_window(&own).cloned()
    })
}

const BROWSER_EXES: &[&str] = &["chrome", "msedge", "brave", "firefox", "opera", "vivaldi", "chromium", "arc", "zen", "librewolf", "waterfox", "floorp", "thorium"];

pub fn is_browser(exe: &str) -> bool {
    BROWSER_EXES.contains(&exe.to_lowercase().as_str())
}

/// Fuzzy app match: "browser" finds a known browser; otherwise a case-insensitive match on the app's name or its
/// program's file name ("notepad", "msedge").
pub fn app_matches(app: &str, exe: &str, want: &str) -> bool {
    let w = want.trim().to_lowercase();
    let w = w.strip_suffix(".exe").unwrap_or(&w);
    if w.is_empty() {
        return false;
    }
    if ["browser", "web browser", "my browser"].contains(&w) {
        return is_browser(exe);
    }
    [app.to_lowercase(), exe.to_lowercase()].iter().any(|a| !a.is_empty() && (a == w || a.contains(w) || w.contains(a.as_str())))
}

/// Apps Sidekick may point at but never type or click in (by program file name): typing into a terminal would run
/// commands past every check, and the others hold passwords or security settings.
pub fn hands_off(exe: &str) -> Option<&'static str> {
    Some(match exe.to_lowercase().as_str() {
        "cmd" => "Command Prompt",
        "powershell" | "powershell_ise" | "pwsh" => "PowerShell",
        "windowsterminal" | "openconsole" => "Windows Terminal",
        "conhost" => "Console",
        "mintty" => "mintty",
        "wsl" | "wslhost" | "wslg" => "WSL",
        "alacritty" => "Alacritty",
        "wezterm-gui" | "wezterm" => "WezTerm",
        "hyper" => "Hyper",
        "tabby" => "Tabby",
        "warp" => "Warp",
        "putty" => "PuTTY",
        "regedit" => "Registry Editor",
        "mmc" => "Management Console",
        "taskmgr" => "Task Manager",
        "systemsettings" => "Settings",
        "consent" => "User Account Control",
        "credentialuibroker" => "Windows Security",
        "1password" => "1Password",
        "bitwarden" => "Bitwarden",
        "keepass" => "KeePass",
        "keepassxc" => "KeePassXC",
        "devenv" => "Visual Studio",
        _ => return None,
    })
}

// ---------- UI Automation control types, named like the macOS helper names roles ----------

pub const CT_BUTTON: i32 = 50000;
pub const CT_CHECKBOX: i32 = 50002;
pub const CT_COMBOBOX: i32 = 50003;
pub const CT_EDIT: i32 = 50004;
pub const CT_HYPERLINK: i32 = 50005;
pub const CT_IMAGE: i32 = 50006;
pub const CT_LISTITEM: i32 = 50007;
pub const CT_LIST: i32 = 50008;
pub const CT_MENU: i32 = 50009;
pub const CT_MENUBAR: i32 = 50010;
pub const CT_MENUITEM: i32 = 50011;
pub const CT_RADIO: i32 = 50013;
pub const CT_SLIDER: i32 = 50015;
pub const CT_SPINNER: i32 = 50016;
pub const CT_TABITEM: i32 = 50019;
pub const CT_TEXT: i32 = 50020;
pub const CT_TREE: i32 = 50023;
pub const CT_TREEITEM: i32 = 50024;
pub const CT_CUSTOM: i32 = 50025;
pub const CT_GROUP: i32 = 50026;
pub const CT_DATAITEM: i32 = 50029;
pub const CT_DOCUMENT: i32 = 50030;
pub const CT_SPLITBUTTON: i32 = 50031;
pub const CT_WINDOW: i32 = 50032;
pub const CT_PANE: i32 = 50033;
pub const CT_TABLE: i32 = 50036;

/// The role word for a control, as the macOS helper words it ("button", "text field"…). None: not a control.
/// `editable`: a combo box you can type in, or a document you can edit (a text area, not a web page).
pub fn role_word(ct: i32, editable: bool, password: bool) -> Option<&'static str> {
    Some(match ct {
        CT_BUTTON => "button",
        CT_CHECKBOX => "checkbox",
        CT_COMBOBOX if editable => "combo box",
        CT_COMBOBOX => "dropdown",
        CT_EDIT if password => "password field",
        CT_EDIT => "text field",
        CT_DOCUMENT if editable => "text area",
        CT_HYPERLINK => "link",
        CT_RADIO => "radio",
        CT_SLIDER => "slider",
        CT_SPINNER => "stepper",
        CT_TABITEM => "tab",
        CT_SPLITBUTTON => "menu button",
        CT_MENUITEM => "menu item",
        CT_LISTITEM => "list item",
        CT_TREEITEM => "tree item",
        CT_DATAITEM => "item",
        _ => return None,
    })
}

/// Any element's role in find-text results: its control word, else its kind ("text", "image", "group").
pub fn kind_word(ct: i32) -> &'static str {
    match ct {
        CT_TEXT => "statictext",
        CT_IMAGE => "image",
        CT_GROUP => "group",
        CT_LIST => "list",
        CT_MENU => "menu",
        CT_DOCUMENT => "webarea",
        CT_WINDOW => "window",
        CT_PANE => "pane",
        CT_CUSTOM => "custom",
        CT_TABLE => "table",
        _ => "element",
    }
}

/// One character's key events for KEYEVENTF_UNICODE as (UTF-16 unit, key up): both halves of an emoji go down
/// before either comes up, so apps join them into one character.
pub fn unicode_strokes(ch: char) -> Vec<(u16, bool)> {
    let mut buf = [0u16; 2];
    let units = ch.encode_utf16(&mut buf);
    units.iter().map(|&u| (u, false)).chain(units.iter().map(|&u| (u, true))).collect()
}

/// Whether a type step may go ahead. Typing outside a text field fires page shortcuts, so normally the focused thing
/// must be editable. Apps that don't show their fields to UI Automation report only the window or a pane as focused:
/// there, right after a click at a spot, the typing goes into what was clicked.
pub fn may_type(editable: bool, focus_ct: Option<i32>, clicked_spot: bool) -> bool {
    editable || (clicked_spot && focus_ct.is_none_or(|c| c == CT_WINDOW || c == CT_PANE))
}

// ---------- text ----------

/// Text as click_text compares it: lowercased, with "…" (one character) spelled as the three dots a model writes.
pub fn text_fold(s: &str) -> String {
    s.to_lowercase().replace('\u{2026}', "...")
}

#[derive(Debug, PartialEq, Eq)]
pub enum TypeVerdict {
    Took,
    Dropped,
    Unconfirmed,
}
/// Whether typed text landed, from the focused field's readable value before and after (None: it gives none). Like the
/// Mac helper, an empty value counts as nothing to read: typing there is unconfirmed (check the screen), never a stop.
pub fn type_verdict(before: Option<&str>, now: Option<&str>, text: &str) -> TypeVerdict {
    let Some(now) = now.filter(|v| !v.is_empty()) else { return TypeVerdict::Unconfirmed };
    let before = before.unwrap_or("");
    let want: String = fold(text).chars().take(40).collect();
    if now == before && !fold(now).contains(&want) { TypeVerdict::Dropped } else { TypeVerdict::Took }
}
/// The done line for typing that couldn't be read back (the same words as the Mac helper's TYPED_UNCONFIRMED).
pub const TYPED_UNCONFIRMED: &str = "typed text, but couldn't confirm the field took it (check the screen)";

pub fn fold(s: &str) -> String {
    // "…" (one character) on the page and "..." typed from a screenshot are the same words.
    s.to_lowercase().replace('\u{2026}', "...").replace(['*', ':'], "").split_whitespace().collect::<Vec<_>>().join(" ")
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}
const JOINERS: &[char] = &['.', '/', ':', '@', '\\'];

/// How text (lowercased, trimmed) holds the query: 0 the whole text, 1 a whole word or phrase in it, 2 only inside
/// other words. Joined by . : _ / @ or \ isn't a word of its own: "speed" in "MTLSVideoP:speed.mp4" is part of a name.
pub fn match_score(low: &str, q: &str) -> usize {
    if low == q {
        return 0;
    }
    let (l, qc): (Vec<char>, Vec<char>) = (low.chars().collect(), q.chars().collect());
    let n = qc.len();
    if n == 0 || n > l.len() {
        return 2;
    }
    for i in 0..=l.len() - n {
        if l[i..i + n] != qc[..] {
            continue;
        }
        let before = i == 0 || !(is_word(l[i - 1]) || JOINERS.contains(&l[i - 1]));
        let j = i + n;
        let after = j == l.len() || (!is_word(l[j]) && !(JOINERS.contains(&l[j]) && j + 1 < l.len() && l[j + 1].is_alphanumeric()));
        if before && after {
            return 1;
        }
    }
    2
}

pub const MATCH_NAMES: [&str; 3] = ["exact", "word", "partial"];

/// What click_text may click: the words as a whole label or a whole word in one, never inside other words.
pub fn click_match(m: &str) -> bool {
    m != "partial"
}

/// A whole label or heading, not the same words buried in a paragraph.
pub fn whole_match(m: &str, text: &str, q: &str) -> bool {
    m != "partial" || text.chars().count() <= 40.max(q.chars().count() * 3)
}

// Clicks that delete, pay, send or sign out run only when the sidecar has asked the user ("confirmed").
// RISKY_CLICK in sidecar/safety.mjs, word for word, minus its lookarounds, checked in code (this crate has no
// regex). risky() reads it itself: groups, [classes], ?, {0,2}, \s+ and |, and a few signs. "<…>" is not before those
// words when they end the label. "§" is any one word and its space, and "¬" the same but not one of NOT_WORD. "«" is what
// may stand from a verb to its price: nothing, or a character that isn't a letter, any spaces and up to 80 characters.
// "»" is the way back: nothing, or up to 80 characters with no price among them and one that isn't a letter. A test holds
// the two equal.
const RISKY_RE: &str = concat!(
    r"in\s+(?:den\s+)?papierkorb\s+(?:legen|verschieben|bewegen|werfen)|naar\s+(?:de\s+)?prullen(?:mand|bak)\s+verplaatsen|",
    r#"vaciar\s+(?:(?:la|mi|tu|su|esta)\s+)?[“”‘’'"]?(?:papelera|basura)|vider\s+(?:(?:la|ma|votre)\s+)?[“”‘’'"]?(?:corbeille|poubelle)|svuota(?:re)?\s+(?:(?:il|mio|tuo)\s+){0,2}[“”‘’'"]?cestino|"#,
    r#"papierkorb\s+(?:leeren|entleeren)|prullen(?:mand|bak)\s+(?:legen|leegmaken)|leeg\s+(?:de\s+)?[“”‘’'"]?prullen(?:mand|bak)|kosongkan\s+[“”‘’'"]?(?:tong\s+)?sampah|"#,
    r"mover?|(?:colocar|jogar|put|throw)|limpar\s+(?:todo\s+)?(?:o\s+)?(?:(?:meu|seu)\s+)?hist[oó]rico|clear\s+(?:(?:the|my|your|this|all)\s+){0,2}(?:(?:(?:browsing|browser|search)\s+)?history|(?:cache\s+and\s+)?(?:(?:browsing|browser|site|website|app|cached|third(?:[-‑–]|\s+)party)\s+)?(?:data<\s+filters>|storage|cookies)|chats|chat<\s+filters>|conversations?|messages)|",
    r#"(?:empty|clear)\s+(?:(?:the|my|your|this|all)\s+){0,2}[“”‘’'"]?(?:trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bins?|deleted\s+items|spam|junk)|"#,
    r#"(?:esvaziar|limpar)\s+(?:tod[oa]s?\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:(?:(?:pasta|caixa)\s+(?:d[aeo]s?\s+)?)?[“”‘’'"]?(?:spam|lixos?|lixeiras?|(?:itens\s+)?(?:exclu[ií]dos|eliminados))|conversas?|mensagens|(?:cache\s+e\s+)?(?:dados<\s+d[eo]\s+formul[aá]rio>|cookies|armazenamento))|"#,
    r"jogar\s+fora<\s+de\s+casa>|trash\s+this|clear\s+all<\s+(?:(?:the|my)\s+)?(?:filters|notifications)>|",
    r"(?:leave|exit)\s+(?:(?:the|this|my|your)\s+)?(?:group|channel)|",
    r"start\s+(?:(?:a|the|my|your|this)\s+)?(?:free\s+)?(?:[0123456789]{0,2}[0123456789](?:[-‑–]|\s+)days?\s+)?(?:free\s+)?trial|(?:iniciar|come[cç]ar)\s+(?:(?:o|um)\s+)?(?:(?:meu|seu)\s+)?teste\s+(?:gr[aá]tis|gratuito)|(?:iniciar|come[cç]ar)\s+(?:(?:a|uma)\s+)?(?:(?:minha|sua)\s+)?avalia[cç][aã]o\s+(?:gr[aá]tis|gratuita)|",
    r"(?:submit|make<\s+(?:(?:the|my|your|this|it)\s+){0,2}default\s+payment\s+method>|complete|authori[sz]e|approve|process|finali[sz]e|schedule|send|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}§?payments?<\s+method\s+(?:as\s+)?default>|(?:submit|complete<\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}offers?\s+form>|finali[sz]e|finish|place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}¬?(?:orders?|purchases?|bids?|bookings?|reservations?<\s+details>|offers?)|(?:make|accept)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}¬?offers?|(?:concluir|confirmar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}reservas?|",
    r"(?:autorizar|aprovar|agendar|enviar|submeter|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pagamentos?|submeter\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}pedidos?|(?:dar|fazer|enviar|aceitar|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:lances?|ofertas?)|(?:fazer|confirmar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}apostas?|autorizar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}d[eé]bitos?|aceitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:proposta<\s+de\s+hor[aá]rio>|propostas)|(?:aplicar|liberar|mover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}dinheiro|(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:pix|transfer[eê]ncias?|transfers?|pagamentos?|payments?|boletos?|saques?|withdrawals?|bills?)|(?:programar|(?:re)?agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|boletos?|saques?|resgates?<\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)>|investimentos?|dep[oó]sitos?)|(?:autorizar|aprovar|agendar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}faturas?|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar|processar|submeter|executar|iniciar|repetir|aceitar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?<\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)>|investimentos?|dep[oó]sitos?|empr[eé]stimos?)|(?:enviar|mandar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|docs?|transfer[eê]ncias?|pagamentos?|dinheiro)|(?:cancelar|confirmar|finalizar|concluir|fazer|efetuar|efetivar|realizar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}docs?|efetivar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:compras?|pedidos?)|devolver\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:pix|teds?|transfer[eê]ncias?|pagamentos?|dinheiro|valor(?:es)?|r?[$€£¥])|(?:efetivar|efetuar|realizar|finalizar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|estornar|reembolsar|(?:fazer|efetuar|efetivar|realizar|emitir|confirmar|finalizar|concluir|autorizar|aprovar|liberar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:estornos?|reembolsos?)|refund\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?|pix|transfers?|transactions?|charges?|deposits?|orders?|purchases?|sales?|customers?|buyers?|clients?|money)|(?:issue|give|make|process|approve|authori[sz]e|confirm|complete|finish|finali[sz]e|release|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?<\s+forms?>|submit\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:full|partial)\s+)?refunds?<\s+(?:requests?|forms?)>|return\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:payments?<\s+methods?>|pix<\s+keys?>|transfers?|money|funds)|(?:confirmar|autorizar|aprovar|liberar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:boletos?|d[eé]bitos?)|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:teds?|transfer[eê]ncias?<\s+de\s+titularidade>|saques?|resgates?<\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)>|investimentos?|empr[eé]stimos?)|(?:cancel|finish|release|start|repeat|accept|initiate)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}payments?<\s+methods?>|(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?\s+(?:to|of|for|now)|withdrawals?|deposits?|loans?|investments?<\s+profiles?>|redemptions?<\s+(?:codes?|of\s+(?:(?:an?|the|your|my)\s+)?(?:coupon|code|points|gift\s+card))>|pix<\s+keys?>)|send\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:(?:(?:wire|bank)\s+)?transfers?|wires?|money|funds|pix<\s+keys?>)|(?:wire|release|move)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:money|funds)|redeem\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:investments?|shares?|funds)|(?:confirm|approve|authori[sz]e)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}bills?|(?:place|confirm)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}bets?|pedir\s+de\s+novo|order\s+again|confirm(?:ar)?\s+uberx?|solicitar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}viage(?:m|ns)|request\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}rides?|",
    r"(?:pe[cç]a|pedir|doe|alugue|alugar|reserve|reservar|renove|renovar|recarregue|recarregar|adquira|adquirir|encomende|encomendar|garanta|invista|investir|venda|vender|aposte|apostar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:j[aá]|agora)|(?:order|rent|book|reserve|bid|hire|upgrade|renew|subscribe|donate|invest|sell|trade|recharge)\s+now|",
    r"pague\s+(?:n[oa]|via)|(?:compre|pague)\s+com|(?:alugar|alugue|rent|obter<\s+cupo(?:m|ns)\s+de\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}>|obtenha|get<\s+(?:r|us)?[$€£¥](?:\s+)?[0123456789.,]{0,6}\s+off>)«[$€£¥]|(?:r|us)?[$€£¥]»(?:alugar|alugue|rent|obter|obtenha|get)|(?:assine<\s+(?:(?:a|nossa|minha|sua)\s+)?newsletter\s+agora>|compre|contrate|pague)\s+§{0,5}(?:j[aá]|agora)|(?:fazer\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:up|down)grade<\s+do\s+navegador>|(?:alterar|mudar|trocar|atualizar)\s+(?:de\s+)?(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:plano<\s+de\s+(?:fundo(?:\s+da\s+(?:mesa|[aá]rea\s+de\s+trabalho))?|aula|estudos|projeto)>|planos|assinatura<\s+d[eo]\s+e(?:[-‑–]|\s+)?mail>|assinaturas)|change\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}plan|(?:go|get|seja)\s+premium|top(?:[-‑–]|\s+)up<\s+history>|upgrade\s+to\s+§?(?:pro|premium|plus|max|business))|recarregar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:saldos?|celular|cr[eé]ditos?|contas?|moedas?)|(?:boost|promote)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:posts?|ads?)|(?:turbinar|promover)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:posts?|publica[cç](?:[aã]o|[oõ]es)|an[uú]ncios?)|",
    r"(?:start|(?:re)?activate|renew|resume|upgrade)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:subscriptions?|memberships?|plan)|(?:ativar|efetivar|iniciar|come[cç]ar|retomar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?<\s+de\s+(?:fundo|treinos?|leitura|aulas?|estudos?)>|assinaturas?)|(?:reativar|renovar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}(?:planos?|assinaturas?)|",
    r"(?:add|deposit)\s+(?:(?:more|some|the|your|my)\s+){0,2}(?:funds?|money|credits?<\s+cards?>|balance)|(?:adicionar|colocar|depositar)\s+(?:(?:mais|[oa]s?|meus?|seus?)\s+){0,2}(?:saldos?|fundos|dinheiro|cr[eé]ditos?)|",
    r"(?:start|(?:re)?activate|launch)\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}campaigns?|(?:(?:re)?ativar|iniciar|come[cç]ar|lan[cç]ar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?)\s+){0,2}campanhas?|",
    r"(?:concluir|executar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}boletos?|(?:fazer|efetuar|efetivar|realizar|confirmar|finalizar|concluir|autorizar|aprovar|processar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:devolu[cç](?:[aã]o|[oõ]es)\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|valor(?:es)?|dinheiro)|transa[cç](?:[aã]o|[oõ]es)|valor(?:es)?\s+d[aeo]s?\s+(?:pix|teds?|transfer[eê]ncias?|pagamentos?|saques?|resgates?|boletos?))|(?:confirm|authori[sz]e|approve|release|submit|process|complete|finish|finali[sz]e|accept|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}transactions?|(?:request|apply\s+for)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:withdrawals?|redemptions?|loans?)|pedir\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:empr[eé]stimos?|saques?|resgates?<\s+d[eo]s?\s+(?:cupom|c[oó]digo|pontos)>)|(?:quitar|parcelar|antecipar)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:faturas?|parcelas?|d[ií]vidas?|empr[eé]stimos?|financiamentos?|boletos?|contas?|pagamentos?|compras?|saldos?|d[eé]bitos?|valor(?:es)?|tota(?:l|is)|restantes?|cart(?:[aã]o|[oõ]es)|cr[eé]ditos?|carn[eê]s?|contratos?|acordos?|multas?|juros|impostos?|hipotecas?|mensalidades?|presta[cç](?:[aã]o|[oõ]es)|pend[eê]ncias?|pix)|prepay|settle\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:bills?|invoices?|debts?|loans?|balances?)|vender\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:a[cç](?:[aã]o|[oõ]es)|ativos?|cotas?|fundos?|t[ií]tulos?|moedas?|cripto(?:moedas?)?|bitcoins?|tudo)|sell\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shares?|stocks?|assets?|bonds?|funds?|coins?|crypto|bitcoins?|positions?|all|everything)|",
    r"reenviar<\s+(?:(?:o|um)\s+)?c[oó]digo(?:\s+(?:de\s+(?:verifica[cç][aã]o|seguran[cç]a|confirma[cç][aã]o|acesso)|por\s+(?:sms|e[-‑–]?mail)))?>|resend<\s+(?:(?:the|a|my)\s+)?(?:(?:verification|security|confirmation|access)\s+)?code>|",
    r"zerar|resetar|limpar\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|outr[oa]s?|est[ea]s?|ess[ea]s?|nov[oa]s?)\s+){0,3}(?:carrinhos?|cestas?|sacolas?)|(?:clear|empty)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}(?:shopping\s+)?(?:carts?|baskets?|bags?)|",
    r"doar|donate|impulsionar|",
    r"assinar|subscribe|contratar|",
    r"(?:programar|(?:re)?agendar|(?:re)?schedule)\s+(?:(?:tod[oa]s?|[oa]s?|uma?|meus?|minhas?|seus?|suas?|est[ea]s?|ess[ea]s?|an|the|your|my|our|this|all)\s+){0,2}(?:nov[oa]s?\s+|new\s+)?(?:envios?|sends?|mensage(?:m|ns)|messages?|e[-‑–]?mails?|publica[cç](?:[aã]o|[oõ]es)|posts?|postage(?:m|ns)|tweets?|campanhas?|campaigns?|respostas?|repl(?:y|ies)|sms|newsletters?|stor(?:y|ies)|reels?)|post\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}(?:comment|reply)|submit\s+(?:(?:an?|the|your|my|our|this|all)\s+){0,2}forms?|(?:re)?schedule\s+for\s+later|",
    r"delete|remove|erase|destroy|wipe|reset|deactivate|close (my |your )?account|cancel (my |your |the )?(subscription|plan|membership|account|order)|",
    r"unsubscribe|pay|purchase|buy|place (the |your )?order|checkout|check out|confirm (payment|order|purchase|transfer)|",
    r"send|transfer|withdraw|uninstall|discard|sign out|log out|logout|format|revoke|publish|(?:excluir|apagar|deletar|remover|eliminar|desativar|cancelar|encerrar|finalizar|terminar|fechar|sair\s+d[ae]s?)\s+(?:tod[oa]s\s+)?(?:[oa]s?\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:contas?|sess(?:[aã]o|[oõ]es)|dispositivos)|",
    r"(?:cancelar|encerrar|confirmar|finalizar|concluir|fechar|fazer|efetuar|realizar)\s+(?:tod[oa]s\s+)?(?:(?:[oa]s?|uma?)\s+)?(?:(?:minhas?|meus?|suas?|seus?|outr[oa]s|est[ea]|ess[ea])\s+)?(?:assinaturas?|planos?|inscri[cç](?:[aã]o|[oõ]es)|pedidos?|compras?|pagamentos?|transfer[eê]ncias?|saques?|pix)|",
    r"confirmar\s+(?:a\s+)?exclus[aã]o|",
    r"restaurar\s+(?:[oa]s?\s+)?(?:padr(?:[aã]o|[oõ]es)|configura[cç](?:[aã]o|[oõ]es))\s+d[ae]\s+f[aá]brica|restore\s+(?:(?:the|my|your|all)\s+){0,2}factory\s+(?:defaults?|settings)|",
    r"limpar\s+tudo|sair|formatar|deletar|remover|publicar|postar|transferir|sacar|desinstalar|esvaziar|descartar|",
    r"redefinir|desativar|revogar|desconectar|deslogar|desinscrever|descadastrar|eliminar|borrar|pagar|comprar|",
    r"enviar|cerrar sesi[oó]n|supprimer|effacer|payer|acheter|envoyer|se d[eé]connecter|d[eé]connexion|l[oö]schen|",
    r"entfernen|bezahlen|kaufen|senden|abmelden|excluir|apagar|elimina|cancella|paga|acquista|invia|esci|verwijderen|",
    r"betalen|kopen|verzenden|uitloggen|afmelden|padam|hapus|bayar|beli|hantar|kirim|log keluar|nyahlanggan",
);
// "Move … to Trash", the pattern's first words, not before an "@". "~" is a space, then up to 300 characters of
// anything that end at a word's start, or nothing.
const TO_TRASH: &str = concat!(
    r"(?:(?:(?:mover|enviar|mandar|move|send)~(?:para|pra|pro|ao|à|to|into)|(?:colocar|jogar|put|throw)~(?:para|pra|pro|ao|à|n[oa]|to|into|in))\s+",
    r#"(?:(?:[oa]s?|meus?|minha|seus?|sua|the|my|your|this)\s+){0,2}(?:pasta\s+(?:d[aeo]\s+)?)?[“”‘’'"]?"#,
    r"(?:lixo|lixeira|(?:itens\s+)?(?:exclu[ií]dos|eliminados)|trash|(?:(?:recycle|recycling|rubbish|waste)\s+)?bin|deleted\s+items)|",
    r"(?:mover|mueve|enviar|mandar|poner|tirar|echar|pasar|d[eé]placer|placer|mettre|envoyer|jeter|sposta|spostare|metti|verschieben?|bewegen?|legen?|verplaats|verplaatsen|zet|gooi|pindahkan|pindah|alihkan|alih|buang)~",
    r#"(?:a|à|al|dans|vers|en|nel|in|naar|ke)\s+(?:(?:la|mi|tu|su|ma|votre|mio|tuo|den|de)\s+)?[“”‘’'"]?(?:papelera|basura|corbeille|poubelle|papierkorb|cestino|prullenmand|prullenbak|(?:tong\s+)?sampah))"#,
);
// Risky only as the whole label. The second ones, also with an ellipsis or dots at the end.
const RISKY_WHOLE: &str = "substituir|replace|sobrescrever|overwrite";
const RISKY_WHOLE_DOTS: &str = "upgrade|renovar|renew|reservar|reserve|depositar|deposit|refund|quitar|parcelar|empty|programar|agendar|schedule|post|tweet|repost|repostar|submit|clear|limpar|sell|vender";
// The same, and dots may follow: a wire ("Confirm wire"), not what only begins like one ("Start wire drawing").
const WIRE: &str = r"(?:cancel|confirm|complete|finish|finali[sz]e|authori[sz]e|approve|release|submit|process|start|repeat|accept|initiate|(?:re)?schedule|make)\s+(?:(?:an?|the|your|my|our|this|all|new)\s+){0,3}wires?|(?:full|partial|total)\s+refund|(?:reembolso|estorno|devolu[cç][aã]o)\s+(?:total|parcial|integral)|(?:full|total|early|partial)\s+(?:redemption|withdrawal)|confirmar\s+(?:(?:os?|este|esse|meu|seu)\s+)?valor(?:es)?(?:\s+total)?|confirm\s+(?:(?:the|this|your|my)\s+)?(?:total\s+)?amounts?";
// And closing without saving. "Não salvar senha" isn't it.
const NOT_SAVED: &str = r"(?:n[aã]o\s+(?:salvar|guardar)|(?:don['’]?t|do\s+not)\s+save|(?:fechar|sair|continuar|encerrar|prosseguir)\s+sem\s+(?:salvar|guardar)|(?:close|exit|quit|leave|continue)\s+without\s+saving)(?:\s+(?:(?:todas|as|suas|minhas|all|the|my|your)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as|changes))?|reverter\s+(?:(?:todas|as|suas|minhas)\s+){0,3}(?:altera[cç][oõ]es|mudan[cç]as)|revert\s+(?:(?:all|the|my|your)\s+){0,3}changes";
// Risky only as the label's first words.
const BET: &str = r"apostar|bet\s+(?:now|r?[$€£¥]|[0123456789])|refund\s+(?:now|all|r?[$€£¥]|[0123456789])|(?:finalizar|concluir|dobrar|aumentar|registrar)\s+(?:(?:as?|uma|minhas?|suas?)\s+){0,2}apostas?|(?:place|submit|confirm|make|double|raise)\s+(?:(?:an?|the|my|your|all)\s+){0,2}(?:bets?|wagers?)|cash(?:[-‑–]|\s+)?out|investir|resgatar<\s+(?:(?:os?|um)\s+)?(?:cupom|c[oó]digo|pontos)>|redeem<\s+(?:(?:an?|the|your|my)\s+)?(?:coupons?|codes?|points|vouchers?|gift\s+cards?)>|resgate\s+(?:total|parcial|antecipado)|(?:sell|vender)\s+(?:r?[$€£¥]|[0123456789])|(?:quitar|parcelar)\s+(?:tudo|agora|j[aá]|hoje|antes|antecipad(?:[oa]s?|amente)|(?:integral|total|parcial)(?:mente)?|[aà]\s+vista|com|sem|em|e|nas?|pel[oa]s?|via|(?:nos?|por)\s+(?:(?:meu|seu)\s+)?(?:pix|boletos?|cart(?:[aã]o|[oõ]es)|cr[eé]dito|d[eé]bito|carn[eê]|dinheiro|saldo|banco|app|aplicativo|site)|de\s+uma\s+(?:s[oó]\s+)?vez|(?:(?:o|[oa]s|at[eé])\s+)?(?:(?:r|us)?[$€£¥]|[0123456789]x|[0123456789]<[0123456789]{0,6}\s+(?:filtros?|favoritos?|elementos?|art[ií]culos?|productos?|etiquetas?|archivos?|fotos?)>))|confirmar\s+(?:o\s+)?valor\s+(?:de\s+)?(?:r?[$€£¥]|[0123456789])";
// Left out after "sair": "Sair da tela cheia". After "formatar": "Formatar texto". Both only before a non-letter.
const SAIR_NOT: &str = r"\s+d[aeo]s?\s+(?:telas?|modo|apresenta[cç][aã]o|visualiza[cç][aã]o)";
const FORMATAR_NOT: &str = r"\s+(?:[oa]s?\s+)?(?:textos?|par[aá]grafos?|c[eé]lulas?|fontes?)";
// A sort order, a work order or a job offer pays nothing.
const NOT_WORD: [&str; 3] = ["job", "work", "sort"];
// Left out after "auto-renew" when the label ends right there: a switch's name.
const AUTO_RENEW_NOT: &str = r"\s+subscription";
// Risky anywhere, even inside a word.
const RISKY_CJK: &str = concat!(
    "删除|刪除|移除|清空|支付|付款|购买|購買|发送|發送|退出登录|登出|注销|削除|消去|支払|購入|送信|ログアウト|退会|삭제|결제|구매|전송|보내기|로그아웃|",
    "(?:移到|移至|移入|移动到|移動到|放入|放到|丢到|丟到|扔到)(?:废纸篓|廢紙簍|回收站|垃圾桶|垃圾箱|資源回收筒)|",
    r"(?:ゴミ箱|ごみ箱)(?:に入れる|に移動|へ移動|に移す|に捨てる|を空にする)|휴지통(?:으로|에)\s+(?:이동|옮기기|버리기|넣기)|휴지통을?\s+비우기",
);

enum Re {
    Set(Vec<char>),
    Ws,
    Gap,
    Word(bool), // any, or not one of NOT_WORD
    Price(bool), // from the verb to its price, or back
    Alt(Vec<Vec<Re>>),
    Opt(Box<Re>, u32), // none, or up to this many
    NotLast(Vec<Vec<Re>>), // not before these words when only spaces and dots follow them
}
// \s and \p{L} as JavaScript reads them: Rust's own also count U+0085 and, as letters, numerals (Ⅷ) and circled letters (ⓘ).
fn is_space(c: char) -> bool {
    c == '\u{feff}' || (c != '\u{85}' && c.is_whitespace())
}
fn is_letter(c: char) -> bool {
    c.is_alphabetic() && !c.is_numeric() && !matches!(c, '\u{24b6}'..='\u{24e9}' | '\u{1f130}'..='\u{1f189}')
}
// [\s….], what may follow a label's last word.
fn is_dot(c: char) -> bool {
    is_space(c) || c == '…' || c == '.'
}
// The branches of a pattern written in the subset above (up to the `)` or `>` that closes the group it's in).
fn re_parse(p: &mut std::iter::Peekable<std::str::Chars>) -> Vec<Vec<Re>> {
    let (mut alts, mut seq) = (vec![], vec![]);
    while let Some(c) = p.next() {
        let atom = match c {
            '|' => {
                alts.push(std::mem::take(&mut seq));
                continue;
            }
            ')' | '>' => break,
            '<' => Re::NotLast(re_parse(p)),
            '(' => {
                if p.peek() == Some(&'?') {
                    p.nth(1); // (?:
                }
                Re::Alt(re_parse(p))
            }
            '[' => Re::Set(p.by_ref().take_while(|&c| c != ']').collect()),
            '\\' => {
                p.nth(1); // \s+, the only escape used
                Re::Ws
            }
            '~' => Re::Gap,
            '§' | '¬' => Re::Word(c == '§'),
            '«' | '»' => Re::Price(c == '«'),
            '?' | '{' => {
                let a = seq.pop().expect("? after something");
                let most = if c == '?' { Some('1') } else { p.nth(2) }; // the 2 of {0,2}
                if c == '{' {
                    p.next(); // }
                }
                Re::Opt(Box::new(a), most.and_then(|n| n.to_digit(10)).expect("a count"))
            }
            c => Re::Set(vec![c]),
        };
        seq.push(atom);
    }
    alts.push(seq);
    alts
}
// Can `seq` start at i, by its first letter? Saves trying most branches.
fn re_may(seq: &[Re], l: &[char], i: usize) -> bool {
    match seq.first() {
        Some(Re::Set(cs)) => l.get(i).is_some_and(|c| cs.contains(c)),
        Some(Re::Alt(bs)) => bs.iter().any(|b| re_may(b, l, i)),
        _ => true,
    }
}
// Every place `seq` can end when it starts at i.
fn re_ends(seq: &[Re], l: &[char], i: usize, out: &mut Vec<usize>) {
    let Some((first, rest)) = seq.split_first() else { return out.push(i) };
    let mut here = vec![];
    match first {
        // Straight on, with no list: nearly every place in a long text ends here.
        Re::Set(cs) => {
            if l.get(i).is_some_and(|c| cs.contains(c)) {
                re_ends(rest, l, i + 1, out);
            }
            return;
        }
        // All of them: in the pattern no space follows \s+.
        Re::Ws => here.extend(Some(i + l[i..].iter().take_while(|&&c| is_space(c)).count()).filter(|&j| j > i)),
        Re::Alt(bs) => bs.iter().filter(|b| re_may(b, l, i)).for_each(|b| re_ends(b, l, i, &mut here)),
        Re::Gap if l.get(i).is_some_and(|&c| is_space(c)) => {
            here.push(i + 1);
            here.extend((i + 2..l.len().min(i + 303)).filter(|&j| !is_letter(l[j - 1]) && "ptaàindevk".contains(l[j])));
        }
        Re::Gap => {}
        Re::Word(any) => {
            let w = i + l[i..].iter().take(30).take_while(|&&c| !is_space(c)).count();
            let end = w + l[w..].iter().take_while(|&&c| is_space(c)).count();
            here.extend(Some(end).filter(|&j| w > i && j > w && (*any || !NOT_WORD.iter().any(|n| n.chars().eq(l[i..w].iter().copied())))));
        }
        // Only the places where a price (or a verb: alugar, rent, obter, get) can start.
        Re::Price(from_verb) => {
            let next = if *from_verb { "$€£¥" } else { "arog" };
            let end = if *from_verb {
                i + 82 + l[i..].iter().skip(1).take_while(|&&c| is_space(c)).count()
            } else {
                i + 2 + l[i..].iter().take(80).take_while(|&&c| !"$€£¥".contains(c)).count()
            };
            here.push(i);
            here.extend((i + 1..l.len().min(end)).filter(|&j| next.contains(l[j]) && !is_letter(l[if *from_verb { i } else { j - 1 }])));
        }
        Re::NotLast(bs) => here.extend((!ends_with(bs, l, i)).then_some(i)),
        Re::Opt(a, most) => {
            here.push(i);
            let mut from = 0;
            for _ in 0..*most {
                for k in std::mem::replace(&mut from, here.len())..here.len() {
                    re_ends(std::slice::from_ref(&**a), l, here[k], &mut here);
                }
            }
        }
    }
    here.sort_unstable();
    here.dedup();
    here.into_iter().filter(|&j| re_may(rest, l, j)).for_each(|j| re_ends(rest, l, j, out));
}
fn re_ends_all(alts: &[Vec<Re>], l: &[char], i: usize) -> Vec<usize> {
    let mut out = vec![];
    alts.iter().filter(|b| re_may(b, l, i)).for_each(|b| re_ends(b, l, i, &mut out));
    out
}
// Are these words at i the label's last?
fn ends_with(alts: &[Vec<Re>], l: &[char], i: usize) -> bool {
    re_ends_all(alts, l, i).into_iter().any(|k| l[k..].iter().all(|&c| is_dot(c)))
}

// Lowercased, with the accents the pattern spells composed as NFC does ("e" + U+0301 is "é"): no Unicode tables here,
// so only these marks on Latin letters (enough for every word in the pattern).
fn composed_lower(s: &str) -> Vec<char> {
    const MARKS: [(char, &str, &str); 6] = [
        ('\u{300}', "aeinouwy", "àèìǹòùẁỳ"),
        ('\u{301}', "acegiklmnoprsuwyz", "áćéǵíḱĺḿńóṕŕśúẃýź"),
        ('\u{302}', "aceghijosuwyz", "âĉêĝĥîĵôŝûŵŷẑ"),
        ('\u{303}', "aeinouvy", "ãẽĩñõũṽỹ"),
        ('\u{308}', "aehiotuwxy", "äëḧïöẗüẅẍÿ"),
        ('\u{327}', "cdeghklnrst", "çḑȩģḩķļņŗşţ"),
    ];
    let mut out: Vec<char> = vec![];
    // As JavaScript folds case: "ſ" is an s, "İ" isn't an i.
    let lower = |c: char| match c {
        'ſ' => 's',
        'İ' => c,
        _ => c.to_lowercase().next().unwrap_or(c),
    };
    for c in s.chars().map(lower) {
        let mark = MARKS.iter().find(|m| m.0 == c);
        match (mark, out.last_mut()) {
            (Some((_, base, done)), Some(last)) if base.contains(*last) => *last = done.chars().nth(base.chars().position(|b| b == *last).unwrap()).unwrap(),
            _ => out.push(c),
        }
    }
    out
}

/// A longer name (counted as JavaScript does) isn't read through: it asks.
pub const NAME_MAX: usize = 2000;

// What a name can hold that nobody sees: soft hyphens, zero-width characters and direction marks. Same as UNSEEN in
// sidecar/safety.mjs.
fn is_unseen(c: char) -> bool {
    matches!(c, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
}

/// Read as it's seen, and with a space for each unseen character: one may be all that parts two words.
pub fn risky(s: &str) -> bool {
    s.encode_utf16().nth(NAME_MAX).is_some() || risky_words(&s.replace(is_unseen, "")) || (s.contains(is_unseen) && risky_words(&s.replace(is_unseen, " ")))
}
fn risky_words(s: &str) -> bool {
    use std::sync::OnceLock;
    static RES: OnceLock<[Vec<Vec<Re>>; 9]> = OnceLock::new();
    let [main, to_trash, cjk, sair_not, formatar_not, not_saved, bet, auto_renew_not, wire] = RES.get_or_init(|| {
        [RISKY_RE, TO_TRASH, RISKY_CJK, SAIR_NOT, FORMATAR_NOT, NOT_SAVED, BET, AUTO_RENEW_NOT, WIRE].map(|p| re_parse(&mut p.chars().peekable()))
    });
    let l = composed_lower(s);
    if (0..l.len()).any(|i| l[i] >= '\u{3000}' && !re_ends_all(cjk, &l, i).is_empty()) {
        return true;
    }
    let whole: String = l.iter().collect();
    if RISKY_WHOLE.split('|').any(|w| w == whole.trim_matches(is_space)) || RISKY_WHOLE_DOTS.split('|').any(|w| w == whole.trim_start_matches(is_space).trim_end_matches(is_dot)) {
        return true;
    }
    let letter = |j: usize| l.get(j).is_some_and(|&c| is_letter(c));
    let first = l.iter().take_while(|&&c| is_space(c)).count();
    if [not_saved, wire].into_iter().flat_map(|p| re_ends_all(p, &l, first)).any(|e| l[e..].iter().all(|&c| is_space(c) || c == '.' || c == '…')) || re_ends_all(bet, &l, first).into_iter().any(|e| !letter(e)) {
        return true;
    }
    let before = |alts: &[Vec<Re>], j: usize| re_ends_all(alts, &l, j).into_iter().any(|k| !letter(k));
    let auto = |i: usize| i == 5 && l[..4] == ['a', 'u', 't', 'o'] && ("-‑–".contains(l[4]) || is_space(l[4]));
    // Every branch starts with a letter or a price's sign.
    (0..l.len()).filter(|&i| (letter(i) || "$€£¥".contains(l[i])) && (i == 0 || !letter(i - 1))).any(|i| {
        re_ends_all(to_trash, &l, i).into_iter().any(|e| !letter(e) && l.get(e) != Some(&'@')) || re_ends_all(main, &l, i).into_iter().any(|e| {
            let w: String = l[i..e].iter().collect();
            !letter(e)
                && match w.as_str() {
                    // A label cut at 80 characters, or too long for the 300 looked through: its destination maybe missing.
                    "move" | "mover" => i == 0 && matches!(l.len() - e, 74..=90 | 300..),
                    "colocar" | "jogar" | "put" | "throw" => i == 0 && matches!(l.len() - e, 72..=90 | 300..),
                    // (?<!\p{L}[^\p{L}]sair): not the second word ("Salvar e sair").
                    "sair" => !(i >= 2 && letter(i - 2)) && !before(sair_not, e),
                    "formatar" => !before(formatar_not, e),
                    w if w.starts_with("renew") => !(auto(i) && ends_with(auto_renew_not, &l, i + 5)),
                    _ => true,
                }
        })
    })
}

/// What a control is called, as it goes out: at most 80 characters under `key`, and when that may have cut it, the whole
/// name beside them (up to NAME_MAX, with "cut" when even that isn't all of it).
pub fn name_info(key: &str, full: &str) -> Value {
    let short: String = full.chars().take(80).collect();
    let whole = short.chars().count() < 80;
    let mut d = json!({ key: short });
    if !whole {
        d["name"] = full.chars().take(NAME_MAX).collect::<String>().into();
        if full.chars().nth(NAME_MAX).is_some() {
            d["cut"] = true.into();
        }
    }
    d
}
/// The name for a message, with "…" when it was shortened.
pub fn shown_name(d: &Value, key: &str) -> String {
    let short = d[key].as_str().unwrap_or("");
    let more = d["cut"] == true || d["name"].as_str().is_some_and(|n| n != short);
    format!("{short}{}", if more { "…" } else { "" })
}
/// Does clicking this control need the user's yes? By its whole name, never only the 80 characters shown; one that came
/// cut asks. In a field a click only puts the cursor there, so what's shown is enough. Same as isRiskyControl in
/// sidecar/safety.mjs.
pub fn risky_control(d: &Value, key: &str, field: bool) -> bool {
    let short = d[key].as_str().unwrap_or("");
    risky(short) || (!field && (d["cut"] == true || risky(d["name"].as_str().unwrap_or(short))))
}

/// A key that answers a dialog without a click: Enter presses its default button, Space the focused one, and Alt+letter
/// (or a letter alone, or Cmd+D on the Mac) the button it stands for ("Don't Save").
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum DialogKey {
    Enter,
    Space,
    CmdD,
    Letter,
    Other,
}
pub fn dialog_key(key: &str) -> DialogKey {
    let k: String = key.to_lowercase().chars().filter(|c| !c.is_whitespace()).collect();
    if key == " " || ["space", "spacebar", "shift+space", "shift+spacebar"].contains(&k.as_str()) {
        return DialogKey::Space;
    }
    let mut mods: Vec<&str> = k.split('+').collect();
    let last = mods.pop().unwrap_or("");
    let only = |of: &[&str]| mods.iter().all(|m| of.contains(m));
    if !only(&["cmd", "command", "ctrl", "control", "shift", "opt", "option", "alt", "meta", "super", "win", "cmdorctrl"]) {
        DialogKey::Other
    } else if ["return", "enter", "kpenter", "kp_enter", "keypadenter", "numpadenter", "numenter"].contains(&last) {
        DialogKey::Enter
    } else if last == "d" && !mods.is_empty() && only(&["cmd", "command", "meta", "super", "cmdorctrl"]) {
        DialogKey::CmdD
    } else if last.chars().count() == 1 && last.chars().all(is_letter) && only(&["alt", "opt", "option"]) {
        DialogKey::Letter
    } else {
        DialogKey::Other
    }
}
#[derive(Clone, PartialEq, Debug)]
pub enum DialogVerdict {
    Go,
    Unknown,
    Ask(Value),
}
/// Does this key need the user's yes with this dialog open (null: none is)? By the same list as a click on the button it
/// would press; a button nobody can name asks. d (dialog_now): web, button (the default one), focus (field: text or a
/// list, which it doesn't press) and buttons. Same as dialogAsks in sidecar/safety.mjs.
pub fn dialog_verdict(key: &str, d: &Value) -> DialogVerdict {
    use DialogVerdict::*;
    let kind = dialog_key(key);
    if d.is_null() || kind == DialogKey::Other {
        return Go;
    }
    let web = d["web"] == true;
    let (focus, button) = (&d["focus"], &d["button"]);
    let field = focus["field"] == true;
    let named = |c: &Value| c["label"].as_str().is_some_and(|l| !l.trim().is_empty());
    match kind {
        DialogKey::CmdD | DialogKey::Letter => {
            // In a web page these are the browser's; a letter alone in a field is only typed.
            if web || (kind == DialogKey::Letter && field && !key.contains('+')) {
                return Go;
            }
            let all: Vec<&Value> = d["buttons"].as_array().into_iter().flatten().filter(|b| named(b)).collect();
            return match all.iter().find(|b| risky_control(b, "label", false)) {
                Some(b) => Ask((*b).clone()),
                None if all.is_empty() => Unknown,
                None => Go,
            };
        }
        DialogKey::Space if field => return Go,
        DialogKey::Space => {}
        _ => {
            if risky_control(button, "label", false) {
                return Ask(button.clone());
            }
            if !field && risky_control(focus, "label", false) {
                return Ask(focus.clone());
            }
            if named(button) || (web && field) {
                return Go;
            }
        }
    }
    if field || !named(focus) {
        Unknown
    } else if risky_control(focus, "label", false) {
        Ask(focus.clone())
    } else {
        Go
    }
}

/// The waits (by index) that come right after a click or key, so they can end once the page has reacted.
pub fn react_waits(dos: &[&str]) -> Vec<usize> {
    let reacts = ["click", "click_text", "press_button", "key", "click_at", "choose"];
    (1..dos.len()).filter(|&i| dos[i] == "wait" && reacts.contains(&dos[i - 1])).collect()
}

/// Of many matches (every post's "Reply" button), the one that belongs with the anchor text: the first one at or
/// below the anchor's top, nearest first; if none is below, the nearest one above.
pub fn nearest_after(anchor: &Rect, cands: &[Rect]) -> Option<usize> {
    let cost = |r: &Rect| (r.y - anchor.y) + (r.x - anchor.x).abs() * 0.2;
    let below = (0..cands.len()).filter(|&i| cands[i].y >= anchor.y - 4.0).min_by(|&a, &b| cost(&cands[a]).total_cmp(&cost(&cands[b])));
    below.or_else(|| (0..cands.len()).min_by(|&a, &b| (anchor.y - cands[a].max_y()).total_cmp(&(anchor.y - cands[b].max_y()))))
}

/// A field with text that isn't a password (the sidecar's isField, typedbefore.mjs).
pub fn text_field(item: &Value) -> bool {
    let role = item["role"].as_str().unwrap_or("");
    !role.contains("password") && ["field", "area", "combo"].iter().any(|w| role.contains(w))
}
/// A short sum of a text (FNV-1a, 32 bits, over its UTF-8), as the sidecar makes it (typedbefore.mjs sumOf).
pub fn text_sum(s: &str) -> u32 {
    s.bytes().fold(0x811c_9dc5, |h, b| (h ^ b as u32).wrapping_mul(0x0100_0193))
}
/// Is the window as the sidecar just read it (typedbefore.mjs expectOf)? Its title, its fields in order (role, label,
/// the start of their text, and the sum of a long one) and the words it had. fields: the ones in view now, each with all
/// of its text.
pub fn as_expected(x: &Value, title: &str, lines: &std::collections::HashSet<String>, fields: &[(Value, String)]) -> bool {
    let (Some(want), Some(said)) = (x["fields"].as_array(), x["lines"].as_array()) else { return false };
    x["title"].as_str() == Some(title)
        && said.iter().all(|l| l.as_str().is_some_and(|l| lines.contains(l)))
        && fields.len() == want.len()
        && fields.iter().zip(want).all(|((item, text), w)| {
            ["role", "label", "value"].iter().enumerate().all(|(i, k)| w[i].as_str() == Some(item[*k].as_str().unwrap_or("")))
                && w.get(3).map_or(true, |h| h.as_u64() == Some(text_sum(text) as u64))
        })
}

/// On-screen text lines (y, x, text), top to bottom, capped.
pub fn page_text(mut found: Vec<(f64, f64, String)>, cap: usize) -> Vec<String> {
    found.sort_by(|a, b| if (a.0 - b.0).abs() > 4.0 { a.0.total_cmp(&b.0) } else { a.1.total_cmp(&b.1) });
    let (mut out, mut total) = (vec![], 0);
    for (k, (_, _, t)) in found.iter().enumerate() {
        let n = t.chars().count();
        if total + n > cap {
            out.push(format!("…({} more lines further down this screen; read_window shows them all)", found.len() - k));
            break;
        }
        out.push(t.clone());
        total += n + 1;
    }
    out
}

/// Text scrolled out of view, top to bottom. When it's long, the start and the end are kept, with a note between.
pub fn offscreen_text(mut found: Vec<(f64, String)>, cap: usize) -> Vec<String> {
    found.sort_by(|a, b| a.0.total_cmp(&b.0));
    let lines: Vec<String> = found.into_iter().map(|f| f.1).collect();
    if lines.iter().map(|l| l.chars().count() + 1).sum::<usize>() <= cap {
        return lines;
    }
    let (mut head, mut tail, mut h, mut t) = (vec![], vec![], 0, 0);
    for l in &lines {
        if h + l.chars().count() > cap / 2 {
            break;
        }
        head.push(l.clone());
        h += l.chars().count() + 1;
    }
    for l in lines.iter().rev() {
        if t + l.chars().count() > cap / 2 {
            break;
        }
        tail.insert(0, l.clone());
        t += l.chars().count() + 1;
    }
    let mid = lines.len() - head.len() - tail.len();
    head.push(format!("…({mid} more lines in between; point_at or click_text with their words scrolls there)"));
    head.extend(tail);
    head
}

// ---------- keys ----------

pub const MOD_CTRL: u8 = 1;
pub const MOD_SHIFT: u8 = 2;
pub const MOD_ALT: u8 = 4;
pub const MOD_WIN: u8 = 8;

fn key_alias(k: &str) -> Option<&'static str> {
    Some(match k {
        "*" | "multiply" | "times" => "shift+8",
        "+" | "plus" | "add" => "shift+=",
        "minus" | "subtract" => "-",
        "divide" | "slash" => "/",
        "equals" | "equal" => "=",
        "period" | "dot" | "decimal" => ".",
        "comma" => ",",
        "%" | "percent" => "shift+5",
        "(" => "shift+9",
        ")" => "shift+0",
        "!" => "shift+1",
        "@" => "shift+2",
        "#" => "shift+3",
        "$" => "shift+4",
        "^" => "shift+6",
        "&" => "shift+7",
        "_" => "shift+-",
        "?" => "shift+/",
        ":" => "shift+;",
        "\"" => "shift+'",
        "<" => "shift+,",
        ">" => "shift+.",
        "{" => "shift+[",
        "}" => "shift+]",
        "|" => "shift+\\",
        "~" => "shift+`",
        "page_up" | "pgup" => "pageup",
        "page_down" | "pgdn" => "pagedown",
        "arrowleft" => "left",
        "arrowright" => "right",
        "arrowup" => "up",
        "arrowdown" => "down",
        "spacebar" => "space",
        "back" => "backspace",
        "del" | "forwarddelete" => "delete",
        "ins" => "insert",
        _ => return None,
    })
}

/// A key's Windows virtual-key code. "delete" is the Delete key, as on Windows keyboards.
pub fn vk(name: &str) -> Option<u16> {
    let b = name.as_bytes();
    if b.len() == 1 && (b[0].is_ascii_lowercase() || b[0].is_ascii_digit()) {
        return Some(b[0].to_ascii_uppercase() as u16);
    }
    if let Some(n) = name.strip_prefix('f').and_then(|n| n.parse::<u16>().ok()).filter(|n| (1..=24).contains(n)) {
        return Some(0x6F + n);
    }
    Some(match name {
        "return" | "enter" => 0x0D,
        "tab" => 0x09,
        "space" => 0x20,
        "backspace" => 0x08,
        "delete" => 0x2E,
        "insert" => 0x2D,
        "escape" | "esc" => 0x1B,
        "left" => 0x25,
        "up" => 0x26,
        "right" => 0x27,
        "down" => 0x28,
        "home" => 0x24,
        "end" => 0x23,
        "pageup" => 0x21,
        "pagedown" => 0x22,
        "=" => 0xBB,
        "-" => 0xBD,
        "/" => 0xBF,
        "." => 0xBE,
        "," => 0xBC,
        ";" => 0xBA,
        "'" => 0xDE,
        "[" => 0xDB,
        "]" => 0xDD,
        "\\" => 0xDC,
        "`" => 0xC0,
        _ => return None,
    })
}

/// Keys that need the "extended" flag when sent (arrows and the block above them).
pub fn is_extended(vk: u16) -> bool {
    (0x21..=0x28).contains(&vk) || vk == 0x2D || vk == 0x2E
}

/// "cmd+a", "shift+tab", "return", "*": the modifiers (cmd is Ctrl on Windows) and the key's code.
pub fn parse_combo(combo: &str) -> Option<(u8, u16)> {
    let mut c = combo.trim().to_lowercase().replace(' ', "");
    if let Some(a) = key_alias(&c) {
        c = a.to_string();
    }
    // "+" alone, or "cmd++": the last + is the key itself.
    let mut parts: Vec<String> = c.split('+').filter(|p| !p.is_empty()).map(String::from).collect();
    if c.ends_with("++") || c == "+" {
        parts.extend(["shift".into(), "=".into()]);
    }
    let parts: Vec<String> = parts.into_iter().flat_map(|p| key_alias(&p).map_or(vec![p.clone()], |a| a.split('+').map(String::from).collect())).collect();
    let (mut mods, mut key) = (0u8, None);
    for p in &parts {
        match p.as_str() {
            "cmd" | "command" | "ctrl" | "control" => mods |= MOD_CTRL,
            "opt" | "option" | "alt" => mods |= MOD_ALT,
            "shift" => mods |= MOD_SHIFT,
            "win" | "windows" | "meta" | "super" => mods |= MOD_WIN,
            other => key = vk(other),
        }
    }
    key.map(|k| (mods, k))
}

// ---------- precise places: a guess fitted to the pixels ----------

/// Grows `m` by `r` pixels (square), so nearby ink counts as one piece: a word's letters, an icon's strokes.
fn dilate(m: &[bool], w: usize, h: usize, r: usize) -> Vec<bool> {
    if r == 0 {
        return m.to_vec();
    }
    let mut a = vec![false; w * h];
    for y in 0..h {
        let mut d = r + 1;
        for x in 0..w {
            d = if m[y * w + x] { 0 } else { d + 1 };
            if d <= r {
                a[y * w + x] = true;
            }
        }
        d = r + 1;
        for x in (0..w).rev() {
            d = if m[y * w + x] { 0 } else { d + 1 };
            if d <= r {
                a[y * w + x] = true;
            }
        }
    }
    let mut b = vec![false; w * h];
    for x in 0..w {
        let mut d = r + 1;
        for y in 0..h {
            d = if a[y * w + x] { 0 } else { d + 1 };
            if d <= r {
                b[y * w + x] = true;
            }
        }
        d = r + 1;
        for y in (0..h).rev() {
            d = if a[y * w + x] { 0 } else { d + 1 };
            if d <= r {
                b[y * w + x] = true;
            }
        }
    }
    b
}

/// The tight box of what's drawn in `px` (RGBA, w×h, top row first) that the guessed box `g` (pixels) was meant for.
/// The background is read off the edges; whatever differs from it is ink; ink within `join` px counts as one piece;
/// the pieces centred in the guess make the box. Else the nearest piece of about the right size, else None.
pub fn fit_box(px: &[u8], w: usize, h: usize, g: Rect, join: usize) -> Option<Rect> {
    if w < 3 || h < 3 || px.len() < w * h * 4 || g.is_empty() {
        return None;
    }
    let (mut rs, mut gs, mut bs) = (vec![], vec![], vec![]);
    let mut edge = |x: usize, y: usize| {
        let i = (y * w + x) * 4;
        rs.push(px[i]);
        gs.push(px[i + 1]);
        bs.push(px[i + 2]);
    };
    for x in 0..w {
        edge(x, 0);
        edge(x, h - 1);
    }
    for y in 1..h - 1 {
        edge(0, y);
        edge(w - 1, y);
    }
    let median = |a: &mut Vec<u8>| {
        a.sort_unstable();
        a[a.len() / 2] as i32
    };
    let bg = (median(&mut rs), median(&mut gs), median(&mut bs));
    let mut ink = vec![false; w * h];
    let mut count = 0;
    for i in 0..w * h {
        let d = (px[i * 4] as i32 - bg.0).abs().max((px[i * 4 + 1] as i32 - bg.1).abs()).max((px[i * 4 + 2] as i32 - bg.2).abs());
        if d > 38 {
            ink[i] = true;
            count += 1;
        }
    }
    if count == 0 || count as f64 > 0.6 * (w * h) as f64 {
        return None;
    }
    let joined = dilate(&ink, w, h, join);
    let mut label = vec![-1i32; w * h];
    let (mut pieces, mut sizes, mut stack): (Vec<Option<Rect>>, Vec<usize>, Vec<usize>) = (vec![], vec![], vec![]);
    for start in 0..w * h {
        if !joined[start] || label[start] >= 0 {
            continue;
        }
        let id = pieces.len() as i32;
        let (mut x0, mut y0, mut x1, mut y1, mut n) = (usize::MAX, usize::MAX, 0usize, 0usize, 0usize);
        label[start] = id;
        stack.push(start);
        while let Some(i) = stack.pop() {
            let (x, y) = (i % w, i / w);
            if ink[i] {
                x0 = x0.min(x);
                y0 = y0.min(y);
                x1 = x1.max(x);
                y1 = y1.max(y);
                n += 1;
            }
            let near = [(x > 0).then(|| i - 1), (x < w - 1).then(|| i + 1), (y > 0).then(|| i - w), (y < h - 1).then(|| i + w)];
            for j in near.into_iter().flatten() {
                if joined[j] && label[j] < 0 {
                    label[j] = id;
                    stack.push(j);
                }
            }
        }
        pieces.push((n > 0).then(|| Rect::new(x0 as f64, y0 as f64, (x1 - x0 + 1) as f64, (y1 - y0 + 1) as f64)));
        sizes.push(n);
    }
    let area = g.area();
    let roomy = g.inset(-g.w * 0.15, -g.h * 0.15);
    let mut pick: Option<Rect> = None;
    // Specks (anti-aliasing) and panels far bigger than the guess don't count.
    for (r, &n) in pieces.iter().zip(&sizes) {
        if let Some(r) = r {
            if n >= 3 && r.area() <= 6.0 * area && roomy.contains(r.mid_x(), r.mid_y()) {
                pick = Some(pick.map_or(*r, |p| p.union(r)));
            }
        }
    }
    if pick.is_none() {
        let mut best = f64::MAX;
        for (r, &n) in pieces.iter().zip(&sizes) {
            if let (Some(r), true) = (r, n >= 3) {
                let ratio = r.area() / area;
                let d = (r.mid_x() - g.mid_x()).hypot(r.mid_y() - g.mid_y());
                if ratio > 0.08 && ratio < 6.0 && d <= g.w.max(g.h) * 0.75 && d < best {
                    best = d;
                    pick = Some(*r);
                }
            }
        }
    }
    let p = pick?;
    let ratio = p.area() / area;
    (ratio > 0.04 && ratio < 6.0).then_some(p)
}

/// A guessed box (screen points) fitted to what's drawn around it in `img` (RGBA, iw×ih), a capture of `area`
/// (screen points). Letter-sized guesses join nothing, so neighbouring letters stay apart; bigger ones join ink
/// up to 3 points apart.
pub fn fit_rect(img: &[u8], iw: usize, ih: usize, area: Rect, g: Rect) -> Option<Rect> {
    let scale = iw as f64 / area.w.max(1.0);
    let pad = 12f64.max(0.6 * g.w.max(g.h));
    let want = g.inset(-pad, -pad).intersection(&area)?;
    let cut = Rect::new(((want.x - area.x) * scale).floor(), ((want.y - area.y) * scale).floor(), (want.w * scale).ceil(), (want.h * scale).ceil())
        .intersection(&Rect::new(0.0, 0.0, iw as f64, ih as f64))?;
    let (cx, cy, w, h) = (cut.x as usize, cut.y as usize, cut.w as usize, cut.h as usize);
    let mut buf = Vec::with_capacity(w * h * 4);
    for y in cy..cy + h {
        buf.extend_from_slice(&img[(y * iw + cx) * 4..(y * iw + cx + w) * 4]);
    }
    let (ox, oy) = (area.x + cut.x / scale, area.y + cut.y / scale);
    let gp = Rect::new((g.x - ox) * scale, (g.y - oy) * scale, g.w * scale, g.h * scale);
    let side = g.w.min(g.h);
    let join = if side < 16.0 { 0 } else { (3f64.min(side * 0.1) * scale).round() as usize };
    let r = fit_box(&buf, w, h, gp, join)?;
    Some(Rect::new(ox + r.x / scale, oy + r.y / scale, r.w / scale, r.h / scale))
}

// ---------- text read off the screen ----------

/// Where `q` is in one OCR'd line, given its words and their boxes. Phrases match whole words, ignoring case; a
/// single character matches anywhere, case and all, with a box cut from its word by position (refined later).
pub fn ocr_matches(words: &[(String, Rect)], q: &str) -> Vec<Rect> {
    let qc: Vec<char> = q.trim().chars().collect();
    if qc.is_empty() {
        return vec![];
    }
    if qc.len() == 1 {
        let mut out = vec![];
        for (t, r) in words {
            let cs: Vec<char> = t.chars().collect();
            for (i, c) in cs.iter().enumerate() {
                if *c == qc[0] {
                    let cw = r.w / cs.len() as f64;
                    out.push(Rect::new(r.x + cw * i as f64, r.y, cw, r.h));
                }
            }
        }
        return out;
    }
    // The line as one string, with where each word starts and ends in it.
    let (mut line, mut spans) = (Vec::<char>::new(), vec![]);
    for (t, _) in words {
        if !line.is_empty() {
            line.push(' ');
        }
        let s = line.len();
        line.extend(t.chars().flat_map(char::to_lowercase));
        spans.push((s, line.len()));
    }
    let ql: Vec<char> = qc.iter().flat_map(|c| c.to_lowercase()).collect();
    let mut out = vec![];
    let mut i = 0;
    while i + ql.len() <= line.len() {
        let end = i + ql.len();
        let edge = |c: Option<&char>| c.is_none_or(|c| !c.is_alphanumeric());
        if line[i..end] == ql[..] && edge(i.checked_sub(1).and_then(|j| line.get(j))) && edge(line.get(end)) {
            let r = spans.iter().zip(words).filter(|((s, e), _)| *s < end && *e > i).map(|(_, (_, r))| *r).reduce(|a, b| a.union(&b));
            out.extend(r);
            i = end;
        } else {
            i += 1;
        }
    }
    out
}

// ---------- checks shared by `cargo test` and `--self-test` ----------

pub fn self_test() -> Vec<(&'static str, bool)> {
    let win = |id: i64, title: &str, w: f64, h: f64| Win { id, pid: 1, app: "App".into(), exe: "app".into(), title: title.into(), r: Rect::new(0.0, 0.0, w, h) };
    let mw = |v: Vec<Win>| main_window(&v).map(|w| w.id);
    let pw = |id: i64, pid: u32| Win { id, pid, ..Default::default() };
    let nw = |v: Vec<Win>| newer_windows(&v, &pw(2, 1)).iter().map(|w| w.id).collect::<Vec<_>>();
    let cw = |v: Vec<Win>| current_window(&v, &pw(2, 1)).map(|w| (w.id, w.r.x as i64, w.r.y as i64));
    let moved = Win { id: 2, pid: 1, r: Rect::new(40.0, 60.0, 600.0, 400.0), ..Default::default() };
    let canvas = |w: usize, h: usize, rects: &[Rect]| {
        let mut b = vec![0u8; w * h * 4];
        for i in 0..w * h {
            b[i * 4..i * 4 + 4].copy_from_slice(&[22, 24, 29, 255]);
        }
        for r in rects {
            for y in r.y as usize..r.max_y() as usize {
                for x in r.x as usize..r.max_x() as usize {
                    b[(y * w + x) * 4..(y * w + x) * 4 + 3].copy_from_slice(&[230, 230, 230]);
                }
            }
        }
        b
    };
    let img = canvas(100, 60, &[Rect::new(30.0, 10.0, 20.0, 20.0), Rect::new(70.0, 40.0, 6.0, 6.0)]);
    let strokes = canvas(80, 40, &[Rect::new(20.0, 10.0, 6.0, 20.0), Rect::new(28.0, 10.0, 6.0, 20.0)]);
    let words = |ws: &[(&str, f64)]| ws.iter().map(|(t, x)| (t.to_string(), Rect::new(*x, 0.0, 10.0 * t.chars().count() as f64, 12.0))).collect::<Vec<_>>();
    let line = words(&[("Harbor", 0.0), ("harbors", 70.0), ("Open", 150.0), ("now", 200.0)]);
    vec![
        ("a small untitled button over the main window is passed over", mw(vec![win(1, "", 183.0, 88.0), win(2, "CapCut", 1800.0, 1066.0)]) == Some(2)),
        ("even when the main window is untitled", mw(vec![win(1, "", 183.0, 88.0), win(2, "", 1800.0, 1066.0)]) == Some(2)),
        ("a titled small window in front is kept", mw(vec![win(1, "Export", 300.0, 200.0), win(2, "Doc", 1800.0, 1066.0)]) == Some(1)),
        ("a sizeable untitled window in front is kept", mw(vec![win(1, "", 900.0, 600.0), win(2, "Doc", 1800.0, 1066.0)]) == Some(1)),
        ("an app with only a small window still has it", mw(vec![win(1, "", 183.0, 88.0)]) == Some(1)),
        // Regression: click_text "Delete" searched the window the plan started on, not the document it had opened since.
        ("a window in front of the plan's window is searched", nw(vec![pw(5, 1), pw(2, 1)]) == vec![5]),
        ("windows behind the plan's window are not", nw(vec![pw(2, 1), pw(1, 1)]).is_empty()),
        ("another app's window in front is not", nw(vec![pw(9, 7), pw(5, 1), pw(2, 1)]) == vec![5]),
        ("the plan's window gone: that app's windows", nw(vec![pw(9, 7), pw(5, 1), pw(4, 1)]) == vec![5, 4]),
        ("at most 3, front first", nw(vec![pw(8, 1), pw(7, 1), pw(6, 1), pw(5, 1), pw(2, 1)]) == vec![8, 7, 6]),
        // Regression: the plan's window had closed, and click_text "Delete" still looked inside its old rectangle, so it
        // picked the dialog's sentence containing "delete" over the Delete button beside it.
        ("the plan's window still open: as it is now", cw(vec![pw(5, 1), moved]) == Some((2, 40, 60))),
        ("the plan's window gone: that app's front window", cw(vec![pw(9, 7), pw(5, 1), pw(4, 1)]) == Some((5, 0, 0))),
        ("the plan's window gone and none left: nothing", cw(vec![]).is_none()),
        ("another app's windows are never taken", cw(vec![pw(9, 7), pw(8, 7)]).is_none()),
        ("an app is found by its program name", app_matches("Microsoft Edge", "msedge", "msedge") && app_matches("Notepad", "notepad", "notepad.exe")),
        ("an app is found by its own name", app_matches("Microsoft Edge", "msedge", "edge") && !app_matches("Microsoft Edge", "msedge", "")),
        ("'browser' finds a browser, not other apps", app_matches("Google Chrome", "chrome", "browser") && !app_matches("Notepad", "notepad", "browser")),
        ("typing after a click in an app that hides its fields", may_type(false, Some(CT_WINDOW), true) && may_type(false, Some(CT_PANE), true)),
        ("a character types as one key down and up", unicode_strokes('ü') == vec![(0xFC, false), (0xFC, true)]),
        ("an emoji's two halves go down together, then up", unicode_strokes('\u{1F600}') == vec![(0xD83D, false), (0xDE00, false), (0xD83D, true), (0xDE00, true)]),
        ("no typing in such an app without a click first", !may_type(false, Some(CT_WINDOW), false)),
        ("no typing on a web page outside a field, even after a click", !may_type(false, Some(CT_DOCUMENT), true)),
        ("typing in a real text field", may_type(true, Some(CT_EDIT), false)),
        ("a word inside a file name isn't a word match", match_score("mtlsvideop:speed.mp4", "speed") == 2),
        ("so click_text won't click it", !click_match(MATCH_NAMES[match_score("mtlsvideop:speed.mp4", "speed")])),
        ("inside a longer word isn't clickable", !click_match(MATCH_NAMES[match_score("following", "follow")])),
        ("the whole label matches", match_score("speed", "speed") == 0),
        ("a whole word in a label matches", match_score("save changes", "save") == 1 && match_score("speed:", "speed") == 1 && match_score("next \u{2192}", "next") == 1),
        ("an amount with symbols matches", match_score("total $1,250", "$1,250") == 1),
        ("wait after a click, before a screenshot, can end early", react_waits(&["click_at", "wait", "take_screenshot"]) == vec![1]),
        ("wait at the end after a key can end early", react_waits(&["fill", "key", "wait"]) == vec![2]),
        ("a wait first or after typing runs in full", react_waits(&["wait", "type", "wait", "read_window"]).is_empty()),
        ("each wait after a click counts", react_waits(&["click_at", "wait", "click_at", "wait", "take_screenshot"]) == vec![1, 3]),
        ("risky labels need a yes", risky("Delete account") && risky("Place your order") && risky("Cancel my subscription") && risky("Löschen") && risky("削除する")),
        ("everyday labels don't", !risky("Save") && !risky("Undelete") && !risky("Sender name") && !risky("Cancel") && !risky("Payment details")),
        ("cmd is Ctrl on Windows", parse_combo("cmd+a") == Some((MOD_CTRL, 0x41)) && parse_combo("Cmd + S") == Some((MOD_CTRL, 0x53))),
        ("named and symbol keys", parse_combo("return") == Some((0, 0x0D)) && parse_combo("shift+tab") == Some((MOD_SHIFT, 0x09)) && parse_combo("*") == Some((MOD_SHIFT, 0x38)) && parse_combo("+") == Some((MOD_SHIFT, 0xBB))),
        ("cmd++ zooms in, ctrl+end goes to the end", parse_combo("cmd++") == Some((MOD_CTRL | MOD_SHIFT, 0xBB)) && parse_combo("ctrl+end") == Some((MOD_CTRL, 0x23))),
        ("unknown keys fail", parse_combo("cmd+banana").is_none() && parse_combo("").is_none()),
        ("terminals and password apps are hands-off", hands_off("cmd") == Some("Command Prompt") && hands_off("WindowsTerminal").is_some() && hands_off("KeePassXC").is_some()),
        ("everyday apps aren't", hands_off("notepad").is_none() && hands_off("msedge").is_none()),
        ("a guess a few pixels off fits the square", fit_box(&img, 100, 60, Rect::new(25.0, 5.0, 20.0, 20.0), 0) == Some(Rect::new(30.0, 10.0, 20.0, 20.0))),
        ("a loose guess round a small dot fits the dot", fit_box(&img, 100, 60, Rect::new(63.0, 33.0, 20.0, 20.0), 0) == Some(Rect::new(70.0, 40.0, 6.0, 6.0))),
        ("a guess on empty space fits nothing", fit_box(&canvas(100, 60, &[Rect::new(2.0, 2.0, 4.0, 4.0)]), 100, 60, Rect::new(60.0, 30.0, 20.0, 20.0), 0).is_none()),
        ("an icon's strokes join", fit_box(&strokes, 80, 40, Rect::new(18.0, 8.0, 18.0, 24.0), 3) == Some(Rect::new(20.0, 10.0, 14.0, 20.0))),
        ("a letter-sized guess keeps neighbours apart", fit_box(&strokes, 80, 40, Rect::new(19.0, 9.0, 8.0, 22.0), 0) == Some(Rect::new(20.0, 10.0, 6.0, 20.0))),
        ("a fitted rect maps back to screen points", fit_rect(&img, 100, 60, Rect::new(500.0, 300.0, 50.0, 30.0), Rect::new(512.0, 302.0, 10.0, 10.0)) == Some(Rect::new(515.0, 305.0, 10.0, 10.0))),
        ("OCR words match whole words only", ocr_matches(&line, "harbor") == vec![Rect::new(0.0, 0.0, 60.0, 12.0)]),
        ("an OCR phrase spans its words", ocr_matches(&line, "open now") == vec![Rect::new(150.0, 0.0, 80.0, 12.0)]),
        ("one character is cut from its word, case and all", ocr_matches(&line, "O") == vec![Rect::new(150.0, 0.0, 10.0, 12.0)]),
        ("the item below the anchor wins", nearest_after(&Rect::new(0.0, 100.0, 50.0, 10.0), &[Rect::new(0.0, 50.0, 20.0, 10.0), Rect::new(0.0, 130.0, 20.0, 10.0), Rect::new(0.0, 300.0, 20.0, 10.0)]) == Some(1)),
        ("click_text \"Add a reply...\" finds \"Add a reply…\"", text_fold("Add a reply…").contains(&text_fold("Add a reply...")) && match_score(&text_fold("Add a reply…"), &text_fold("Add a reply...")) == 0),
        // Regression (v0.2.10, 2026-11-27): a field that gives no value to read stopped every typing as not typed; like the
        // Mac helper it's unconfirmed (typed, check the screen). A readable field that kept its old text still stops.
        ("a field with nothing to read back is unconfirmed", type_verdict(None, None, "Thank you") == TypeVerdict::Unconfirmed && type_verdict(Some(""), Some(""), "Thank you") == TypeVerdict::Unconfirmed),
        ("a field that shows the text after typing took it", type_verdict(Some(""), Some("Thank you"), "Thank you") == TypeVerdict::Took),
        ("a field that kept its old text stops", type_verdict(Some("old search"), Some("old search"), "new") == TypeVerdict::Dropped),
        ("a label's … matches three typed dots", fold("Add a reply…") == fold("Add a reply...") && fold("Add a reply…").contains(&fold("Add a reply..."))),
        ("long scrolled-off text keeps its start and end", offscreen_text((0..50).map(|i| (i as f64, format!("line number {i}"))).collect(), 100).last().map(String::as_str) == Some("line number 49")),
    ]
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    // The sums and the cases of sidecar/test/last-look-swift.test.mjs.
    #[test]
    fn last_look() {
        use super::{as_expected, text_sum};
        assert_eq!((text_sum(""), text_sum("a"), text_sum("Olá, Ana 👩‍👩‍👧")), (2166136261, 3826002220, 1421645657));
        let x = json!({ "title": "WhatsApp - Ana", "fields": [["text field", "Pesquisar", ""], ["text field", "Mensagem", "oi", text_sum("oi, tudo")]], "lines": ["Ana"] });
        let f = |a: &str, label: &str, v: &str, all: &str| vec![(json!({ "role": "text field", "label": "Pesquisar", "value": a }), a.to_string()), (json!({ "role": "text field", "label": label, "value": v }), all.to_string())];
        let same = |title: &str, l: &[&str], f: &[(Value, String)]| as_expected(&x, title, &l.iter().map(|s| s.to_string()).collect(), f);
        let ok = f("", "Mensagem", "oi", "oi, tudo");
        assert!(same("WhatsApp - Ana", &["Ana", "Nova"], &ok));
        assert!(!same("WhatsApp - Bia", &["Ana"], &ok));
        assert!(!same("WhatsApp - Ana", &["Bia"], &ok));
        assert!(!same("WhatsApp - Ana", &["Ana"], &ok[..1]));
        assert!(!same("WhatsApp - Ana", &["Ana"], &f("b", "Mensagem", "oi", "oi, tudo")));
        assert!(!same("WhatsApp - Ana", &["Ana"], &f("", "Bia", "oi", "oi, tudo")));
        assert!(!same("WhatsApp - Ana", &["Ana"], &f("", "Mensagem", "oi", "oi, tudo!")));
        assert!(!as_expected(&json!({}), "", &Default::default(), &[]));
    }

    #[test]
    fn self_test_passes() {
        let bad: Vec<_> = super::self_test().into_iter().filter(|c| !c.1).map(|c| c.0).collect();
        assert!(bad.is_empty(), "failed: {bad:?}");
    }

    // The labels of sidecar/test/confirm-pt.test.mjs, as typed, in capitals and with accents decomposed.
    fn cases(s: &str) -> Vec<String> {
        let nfd: String = s.chars().flat_map(|c| match c {
            'à' => vec!['a', '\u{300}'], 'á' => vec!['a', '\u{301}'], 'í' => vec!['i', '\u{301}'], 'ã' => vec!['a', '\u{303}'], 'ç' => vec!['c', '\u{327}'], 'é' => vec!['e', '\u{301}'], 'ú' => vec!['u', '\u{301}'],
            'ê' => vec!['e', '\u{302}'], 'ó' => vec!['o', '\u{301}'], 'õ' => vec!['o', '\u{303}'],
            c => vec![c],
        }).collect();
        vec![s.to_string(), s.to_uppercase(), nfd.clone(), nfd.to_uppercase()]
    }
    const RISKY: &[&str] = &[
        "Quitar", "Quitar…", " Quitar ", "Quitar agora", "Quitar já", "Quitar tudo", "Quitar tudo agora", "Quitar empréstimo", "Quitar o financiamento", "Quitar minha dívida", "Quitar divida", "Quitar parcela", "Quitar boleto", "Quitar saldo", "Quitar o meu saldo", "Quitar débito", "Quitar debito", "Quitar conta", "Quitar R$ 100", "Quitar 100",
        "Parcelar", "Parcelar…", "Parcelar agora", "Parcelar pagamento", "Parcelar dívida", "Parcelar o boleto", "Parcelar saldo", "Parcelar em 3x", "Parcelar em 12 vezes", "Parcelar em até 12x sem juros", "Parcelar 3x", "Confirmar valor", "Confirmar valor…", "Confirmar o valor", "Confirmar valores", "Confirmar os valores", "Confirmar valor total", "Confirmar valor e pagar", "Confirmar valor de R$ 100", "Pay off", "Pay off now", "Pay in installments", "Pay in 3 installments", "Confirm amount", "Confirm the amount", "Confirm total amount", "Confirm amount and pay", "Enviar formulário", "Enviar o formulário", "Enviar formulario", "Submit form", "Submit the form", "Submit this form…", "Send form",
        "Quitar com desconto", "Quitar com 10% de desconto", "Quitar à vista", "Quitar a vista", "Quitar hoje", "Quitar antecipado", "Quitar antecipadamente", "Quitar integralmente", "Quitar total", "Quitar valor", "Quitar o valor total", "Quitar minha compra", "Quitar contrato", "Quitar multa", "Quitar pix", "Quitar no cartão", "Quitar no meu cartão", "Quitar com cartão",
        "Quitar com o cartão", "Quitar no crédito", "Quitar no débito", "Quitar no boleto", "Quitar no pix", "Quitar via Pix", "Quitar por boleto", "Quitar pelo app", "Quitar em 3x", "Quitar em até 12x", "Quitar 3x", "Quitar até 12x", "Quitar 12 vezes", "Quitar sem juros", "Quitar de uma vez", "Quitar US$ 100", "Quitar e continuar", "Parcelar com desconto",
        "Parcelar com 10% de desconto", "Parcelar à vista", "Parcelar a vista", "Parcelar hoje", "Parcelar antecipado", "Parcelar antecipadamente", "Parcelar integralmente", "Parcelar total", "Parcelar valor", "Parcelar o valor total", "Parcelar minha compra", "Parcelar contrato", "Parcelar multa", "Parcelar pix", "Parcelar no cartão", "Parcelar no meu cartão", "Parcelar com cartão", "Parcelar com o cartão",
        "Parcelar no crédito", "Parcelar no débito", "Parcelar no boleto", "Parcelar no pix", "Parcelar via Pix", "Parcelar por boleto", "Parcelar pelo app", "Parcelar em 3x", "Parcelar em até 12x", "Parcelar 3x", "Parcelar até 12x", "Parcelar 12 vezes", "Parcelar sem juros", "Parcelar de uma vez", "Parcelar US$ 100", "Parcelar e continuar", "Quitar 100 reais", "Quitar 3 parcelas",
        "Quitar as 3 parcelas", "Quitar os R$ 100", "Quitar restante",
        "Concluir boleto", "Executar boleto", "Processar o boleto", "Fazer devolução do Pix", "Fazer devolucao do Pix", "Fazer a devolução de Pix", "Realizar devolução do valor", "Confirmar devolução do pagamento", "Full refund", "Partial refund", "Partial refund…", "Total refund", "Reembolso total", "Reembolso parcial",
        "Estorno parcial", "Devolução total", "Autorizar transação", "Autorizar transacao", "Confirmar transação", "Confirmar a transação", "Aprovar transações", "Approve transaction", "Approve this transaction", "Confirm transaction", "Authorize transactions", "Confirmar valor do Pix", "Confirmar o valor da transferência", "Resgate total",
        "Resgate antecipado", "Resgate parcial", "Resgate total…", "Full redemption", "Early redemption", "Early withdrawal", "Partial withdrawal", "Redeem", "Redeem…", "Redeem now", "Redeem code and pay", "Request withdrawal", "Request a withdrawal", "Request redemption",
        "Pedir empréstimo", "Pedir um emprestimo", "Pedir saque", "Request loan", "Request a loan", "Apply for a loan", "Quitar fatura", "Quitar a fatura", "Quitar dívida", "Parcelar fatura", "Parcelar a minha fatura", "Parcelar compra", "Pay off loan", "Settle balance",
        "Settle the bill", "Antecipar parcelas", "Antecipar todas as parcelas", "Antecipar parcela", "Prepay", "Prepay loan", "Vender ações", "Vender acoes", "Vender minhas ações", "Vender cotas", "Vender tudo", "Vender", "Vender…", "Vender 10 ações",
        "Vender R$ 100", "Sell", "Sell…", "Sell shares", "Sell all", "Sell all shares", "Sell 10", "Sell $100", "Submit", "Submit…", " Submit ", "Reenviar", "Reenviar…", "Reenviar mensagem",
        "Reenviar o e-mail", "Reenviar convite", "Reenviar código do boleto", "Resend", "Resend email", "Resend the message", "Resend code to everyone", "Clear", "Clear…", " Clear ", "Limpar", "Limpar…", "Zerar", "Zerar tudo",
        "Zerar contador", "Resetar", "Resetar tudo", "Resetar configurações", "Limpar carrinho", "Limpar o carrinho", "Limpar meu carrinho", "Limpar a sacola", "Clear cart", "Clear the cart", "Clear shopping cart", "Empty cart", "Empty your cart", "Empty basket",
        "Efetivar boleto", "Efetuar o boleto", "Realizar boletos", "Finalizar meu boleto", "Devolver dinheiro", "Devolver o valor", "Devolver R$ 50", "Devolver pagamento", "Devolver a transferência", "Estornar", "Estornar…", "Estornar Pix", "Reembolsar", "Reembolsar cliente", "Reembolsar R$ 50,00", "Fazer um estorno", "Emitir reembolso", "Confirmar o reembolso", "Refund", " Refund… ", "Refund payment", "Refund the customer", "Refund now", "Refund $50", "Refund R$ 50", "Issue refund", "Issue a full refund", "Approve refund request", "Submit refund", "Return Pix", "Return the payment", "Return money",
        "Efetivar Pix", "Efetivar o Pix", "Efetivar TED", "Efetivar a transferência", "Efetivar transferencia", "Efetivar pagamento", "Efetivar o pagamento",
        "Efetivar compra", "Efetivar o pedido", "Efetivar assinatura", "Devolver Pix", "Devolver o Pix", "Devolver meu Pix",
        "Enviar DOC", "Enviar docs", "Enviar os docs", "Mandar docs", "Send docs",
        "Realizar resgate", "Realizar um investimento", "Confirmar resgate", "Confirmar um investimento", "Concluir resgate", "Concluir um investimento", "Autorizar resgate", "Autorizar um investimento", "Aprovar resgate", "Aprovar um investimento", "Agendar resgate", "Agendar um investimento", "Solicitar resgate", "Solicitar um investimento", "Fazer investimento", "Realizar depósito", "Concluir o depósito", "Autorizar depósito", "Agendar um depósito", "Autorizar empréstimo", "Aprovar empréstimo", "Liberar o empréstimo", "Solicitar saque", "Mandar dinheiro", "Enviar dinheiro", "Transferir dinheiro", "Liberar dinheiro", "Realizar resgate de R$ 100", "Agendar todos os meus boletos", "Pagar fatura", "Autorizar fatura", "Aprovar a fatura", "Agendar fatura", "Wire money", "Send money", "Send funds", "Release the money", "Approve loan", "Accept a loan", "Approve Pix", "Authorize Pix", "Confirm Pix", "Schedule deposit", "Pay bill", "Authorize bill", "Schedule the bill", "Confirm investment", "Make an investment", "Submit investment", "Approve redemption", "Schedule a redemption", "Redeem investment", "Redeem my shares", "Move money", "Move all my funds", "Mover dinheiro", "Mover o meu dinheiro", "Solicitar transferência", "Solicitar uma TED",
        "Autorizar Pix", "Aprovar uma TED", "Liberar DOC", "Processar pagamento", "Submeter o Pix", "Executar TED", "Iniciar uma nova transferência", "Repetir a transferência", "Aceitar novo saque", "Autorizar débito automático", "Confirmar boleto", "Aprovar todos os meus boletos", "Contratar empréstimo", "Solicitar um empréstimo", "Fazer um depósito", "Enviar boleto",
        "Release the wire", "Start wire…", "Repeat withdrawal", "Accept payment", "Initiate a new wire transfer", "Reschedule my wire", "Finish payments", "Cancel payment", "Make a deposit", "Confirm deposit", "Approve bill", "Authorise the bill",
        "Fazer novo Pix", "Fazer um novo Pix", "Fazer nova TED", "Efetuar uma nova transferência", "Efetuar nova transferencia", "Realizar novo pagamento", "Confirmar novo DOC", "Autorizar novo pagamento", "Mandar Pix", "Mandar um Pix", "Mandar TED", "Mandar um DOC", "Mandar uma transferência", "Mandar novo Pix…", "Enviar Pix", "Enviar um Pix", "Enviar o Pix", "Enviar TED", "Enviar DOC", "Enviar transferência", "Enviar uma nova transferência", "Send wire", "Send a wire", "Send transfer", "Send transfers", "Send payment", "Send a new payment", "Send a wire transfer", "Make a wire", "Make wire transfers", "Make payments", "Make a new transfer", "Make bank transfers", "Confirm wire", "Enviar documento", "Enviar um documento", "Enviar comprovante do Pix", "Enviar chave Pix", "Send file", "Send wireframe",
        "Fazer TED", "Fazer um TED", "Fazer uma TED", "Fazer a TED…", "Fazer meu TED", "Fazer DOC", "Fazer um DOC", "Efetuar TED", "Realizar uma TED", "Confirmar TED", "Confirmar o DOC", "Finalizar TED", "Concluir a TED", "Cancelar TED", "Cancelar todos os TEDs", "Transferir via TED", "Transferir por DOC", "Pagar via TED", "Make a wire transfer", "Wire transfer", "Confirm wire transfer",
        "Agendar boleto", "Agendar o boleto", "Programar boletos", "Reagendar boleto", "Agendar TED", "Agendar uma TED", "Programar TEDs", "Reagendar a TED", "Agendar DOC", "Programar um DOC", "Reagendar DOCs", "Agendar saque", "Programar saques", "Reagendar o saque", "Agendar novo Pix", "Agendar uma nova transferência", "Programar novos pagamentos", "Agendar novo boleto", "Agendar nova TED", "Schedule withdrawal", "Schedule a withdrawal", "Reschedule withdrawals", "Schedule bill", "Schedule bills", "Schedule bill payment", "Schedule a new bill payment", "Reschedule the bill", "Schedule new transfer", "Schedule a new payment", "Resgatar o meu cupom", "Resgatar cupom e pagar", "Resgatar cupom de R$ 20", "Resgatar cupons", "Resgatar cupom agora", "Atualizar plano de aula por R$ 10", "Atualizar plano de aula e pagar", "Atualizar plano de aulas", "Alterar plano de aula premium", "Atualizar plano de treino", "Mudar plano de leitura", "Aceitar proposta de horário e pagar", "Aceitar proposta de horário por R$ 50", "Aceitar proposta de crédito", "Aceitar propostas de horário", "Aceitar proposta de horários", "Alterar plano de fundo premium", "Alterar plano de fundo da mesa por R$ 5", "Alterar plano de fundos", "Trocar plano de saúde", "Resgatar código e pagar", "Resgatar pontos por R$ 10", "Resgatar os pontos agora", "Atualizar plano de estudos e pagar", "Atualizar plano de projeto por R$ 10", "Alterar assinatura de e-mail premium", "Alterar assinatura do plano", "Alterar assinatura de e-mail por R$ 10", "Alterar plano de fundo da área de trabalho e pagar",
        "Agendar campanha", "Agendar a campanha", "Programar campanhas", "Reagendar campanha", "Agendar resposta", "Programar uma resposta", "Reagendar respostas", "Agendar SMS", "Programar SMS", "Reagendar o SMS", "Agendar newsletter", "Programar a newsletter", "Reagendar newsletter", "Agendar stories", "Agendar story", "Programar um story", "Reagendar stories", "Agendar reels", "Programar reel", "Reagendar reels", "Schedule reply", "Schedule replies", "Schedule SMS", "Schedule newsletter", "Schedule the newsletter", "Schedule campaign", "Schedule your campaigns", "Reschedule reply", "Reschedule SMS", "Reschedule newsletter", "Reschedule the campaign", "Agendar novo post", "Agendar um novo post", "Agendar novos posts", "Agendar uma nova mensagem", "Agendar nova mensagem", "Programar novo envio", "Programar nova publicação", "Agendar novo e-mail", "Reagendar nova campanha", "Schedule new post", "Schedule a new post", "Schedule new message", "Schedule new email", "Reschedule new campaign", "Agendar novo post…", "Post comment", "Post a comment", "Post your comment", "Post comment…", "Post reply", "Post a reply", "Post the reply", "Schedule for later", "Schedule for later…", "Reschedule for later",
        "Finalizar pedido", "Finalizar o pedido", "Fazer pedido", "Fazer um pedido", "Upgrade plan", "Upgrade your plan", "Upgrade subscription", "Go Premium", "Go premium…", "Assine o plano agora", "Assine o seu plano agora", "Retomar assinatura", "Retomar a minha assinatura", "Retomar plano", "Resume subscription", "Começar campanha", "Começar a campanha", "Top up", "Top-up", "Top up now", "Top up your account", "Add credit card and pay", "Make payment method default and submit payment", "Ativar plano de fundo premium agora mesmo", "Renovar plano de treino", "Ativar plano de treino pago", "Restaurar padrões de fábrica", "Restaurar os padrões de fábrica", "Restaurar padrao de fabrica", "Restaurar configurações de fábrica", "Restore factory defaults", "Restore factory settings", "Sobrescrever", " Sobrescrever ", "Overwrite", "Clear data filters and history", "Clear all data filters", "Limpar dados do formulário e da conta", "Limpar dados do site",
        "Submit payment", "Submit Payment…", "Submit your payment", "Submit the payment", "Make payment", "Make a payment", "Make your payment", "Complete payment", "Complete my payment", "Authorize payment", "Authorise this payment",
        "Approve payment", "Approve the payment", "Approve all payments", "Process payment", "Finalize payment", "Finalise payment", "Schedule payment", "Schedule a payment", "Schedule payments", "Send payment", "Send the payment",
        "Confirm your payment", "Autorizar pagamento", "Autorizar o pagamento", "Aprovar pagamento", "Aprovar este pagamento", "Aprovar todos os pagamentos", "Agendar pagamento", "Agendar um pagamento", "Enviar pagamento", "Enviar o meu pagamento", "Processar pagamento",
        "Submeter pagamento", "Fazer um pagamento", "Complete order", "Complete your order", "Submit order", "Submit your order", "Submit the order", "Finalize order", "Finalise your order", "Place your order", "Place my order",
        "Place this order", "Place an order", "Complete purchase", "Complete your purchase", "Submit this purchase", "Confirm your order", "Submeter pedido", "Submeter o pedido", "Compre agora", "Compre já", "Pague agora",
        "Pague já", "Peça agora", "Peca agora", "Peça já", "Peça o seu agora", "Doe agora", "Doe já", "Assine agora", "Contrate agora", "Contrate já", "Alugue agora",
        "Reserve agora", "Reserve já", "Renove agora", "Renove já", "Recarregue agora", "Recarregue ja", "Order now", "Order Now!", "Rent now", "Book now", "Reserve now",
        "Bid now", "Hire now", "Upgrade now", "Renew now", "Subscribe now", "Donate now", "Pague com Pix", "Pague com cartão", "Pague no boleto", "Pague na loja", "Pague via Pix",
        "Alugar por R$ 9,90", "Alugar por R$9,90", "Alugar por apenas R$ 9,90", "Alugar por 3,99 €", "Alugar R$ 9,90", "Rent for $3.99", "Rent for US$3.99", "Rent for only $3.99", "Rent from $3.99", "Rent for £4", "Rent $3.99",
        "Place bid", "Place a bid", "Place your bid", "Submit bid", "Submit a bid", "Submit your bid", "Dar lance", "Dar um lance", "Dar o meu lance", "Fazer lance", "Fazer um lance",
        "Enviar lance", "Enviar meu lance", "Start subscription", "Start your subscription", "Start a subscription", "Start membership", "Start my membership", "Start plan", "Activate subscription", "Activate your membership", "Activate plan",
        "Activate the plan", "Activate my plan", "Reactivate subscription", "Ativar plano", "Ativar o plano", "Ativar meu plano", "Ativar assinatura", "Ativar a minha assinatura", "Iniciar plano", "Iniciar sua assinatura", "Começar plano",
        "Começar o seu plano", "Começar assinatura", "Reativar assinatura", "Renew membership", "Renew your plan", "Renovar plano", "Renovar o meu plano", "Add funds", "Add more funds", "Add money", "Add credits",
        "Add more credits", "Add credit", "Add balance", "Add funds now", "Deposit funds", "Adicionar saldo", "Adicionar mais saldo", "Adicionar fundos", "Adicionar dinheiro", "Adicionar créditos", "Adicionar mais creditos",
        "Colocar saldo", "Colocar mais créditos", "Depositar dinheiro", "Depositar fundos", "Activate campaign", "Activate your campaign", "Launch campaign", "Launch the campaign", "Launch my campaign", "Start campaign", "Start this campaign",
        "Ativar campanha", "Ativar a campanha", "Ativar minha campanha", "Iniciar campanha", "Iniciar esta campanha", "Lançar campanha", "Lancar a sua campanha", "Lançar a campanha", "Limpar dados", "Limpar os dados", "Limpar todos os dados",
        "Limpar todos os meus dados", "Limpar meus dados", "Limpar seus dados", "Limpar dados do site", "Limpar dados do app…", "Clear data", "Clear Data…", "Clear all data", "Clear the data", "Clear my data", "Clear your data",
        "Clear site data", "Clear the site data", "Clear app data", "Clear all app data", "Clear cached data", "Empty Spam", "Empty spam folder", "Empty the Spam folder", "Empty “Spam”", "Empty junk", "Empty Junk Mail",
        "Empty junk folder", "Clear spam", "Clear all spam", "Clear junk mail", "Esvaziar spam", "Esvaziar o Spam", "Esvaziar caixa de spam", "Esvaziar lixo eletrônico", "Limpar spam", "Limpar o spam", "Limpar a pasta Spam",
        "Limpar caixa de spam", "Limpar a caixa de spam", "Limpar lixo eletrônico",
        "Deletar", "Remover", "Excluir", "Apagar", "Enviar", "Finalizar compra", "Finalizar pedido", "Fechar pedido", "Fazer pedido", "Confirmar pagamento",
        "Confirmar pedido", "Confirmar o pedido", "Confirmar compra", "Confirmar transferência", "Confirmar transferencia", "Publicar", "Postar", "Transferir",
        "Sacar", "Sair", " Sair\u{2026} ", "Sair da conta", "Sair da minha conta", "Sair de todas as contas", "Encerrar sessão", "Encerrar sessao",
        "Encerrar a sessão", "Encerrar todas as outras sessões", "Terminar sessão", "Encerrar conta", "Encerrar sua conta", "Excluir conta",
        "Excluir a minha conta", "Fechar conta", "Desativar conta", "Desativar", "Cancelar assinatura", "Cancelar a assinatura", "Cancelar meu plano",
        "Cancelar plano", "Cancelar conta", "Cancelar pedido", "Cancelar seu pedido", "Cancelar inscrição", "Cancelar inscricao", "Desinstalar",
        "Esvaziar Lixo", "Esvaziar o Lixo\u{2026}", "Esvaziar Lixeira", "Descartar", "Redefinir", "Formatar", "Formatar disco", "Limpar tudo", "Revogar",
        "Desconectar", "Cancelar\u{a0} assinatura", "Sair do Google", "Sair do grupo", "SAIR DO WHATSAPP",
        "Delete", "Delete account", "Format", "Close my account", "Cancel subscription", "Place order", "Send", "Transfer", "Sign out", "Reset",
        "Empty Trash", "Publish",
        "Mover para o Lixo", "Mover para a Lixeira\u{2026}", "Mover “foto.png” para o Lixo", "Mover 3 itens para a pasta do Lixo", "Enviar à lixeira", "Mandar pro lixo",
        "Colocar no Lixo", "Jogar relatório na lixeira", "Mover para Itens Excluídos", "Mover para os Itens eliminados", "Move to Trash", "Move “foto.png” to the Trash",
        "Move to Recycle Bin", "Move to my \"Trash\"", "Put Back in the Trash", "Throw into the bin", "Move to Deleted Items",
        "Limpar histórico", "Limpar todo o meu histórico", "Clear history", "Clear all my browsing history", "Clear all", "Leave group", "Leave the group",
        "Assinar", "Assinar agora", "Subscribe", "Contratar", "Substituir", " Replace ",
        "Empty the Trash", "Empty “Trash”", "Empty my \"Trash\"", "Empty Bin", "Empty the Bin\u{2026}", "Empty all the bins", "Empty Recycle Bin", "Empty Recycling Bin", "Empty Rubbish Bin",
        "Empty waste bin", "Empty Deleted Items", "Clear Trash", "Clear the Trash", "Clear your Bin", "Clear Recycle Bin", "Clear Deleted Items",
        "Esvaziar Itens Excluídos", "Esvaziar a pasta Lixo", "Limpar lixeira", "Limpar a Lixeira", "Limpar o Lixo", "Limpar o meu Lixo", "Limpar toda a sua Lixeira", "Limpar todas as lixeiras",
        "Limpar “Lixeira”", "Limpar o \"Lixo\"", "Limpar a pasta do Lixo", "Limpar Itens Excluídos", "Limpar todos os Itens Eliminados", "Limpar Lixeira de reciclagem",
        "Limpar dados de navegação", "Limpar os meus dados de navegação", "Clear browsing data", "Clear my browsing data", "Limpar conversa", "Limpar a conversa", "Limpar todas as conversas",
        "Clear chat", "Clear this chat", "Clear conversation", "Jogar fora", "Trash this", "Mover para Excluídos", "Mover para os Excluídos",
        "Exit group", "Exit the group", "Leave channel", "Leave the channel", "Sair do canal",
        "Start free trial", "Start your free trial", "Iniciar teste grátis", "Iniciar o seu teste grátis", "Renovar assinatura", "Renovar a sua assinatura", "Renew subscription", "Renew my subscription",
        "Assine já", "Doar", "Donate",
        "Start trial", "Start your trial", "Start 7-day free trial", "Start 7 day free trial", "Start 7-day trial", "Start your 14\u{2011}day free trial", "Start a 365 days trial", "Start free 7-day trial",
        "Iniciar teste gratuito", "Iniciar avaliação gratuita", "Iniciar a sua avaliação gratuita", "Começar teste grátis", "Começar o seu teste gratuito", "Assine agora",
        "Clear browser data", "Clear my browser data", "Limpar Excluídos", "Limpar a pasta Excluídos", "Esvaziar Excluídos", "Mover para Eliminados", "Mover para os Eliminados",
        "Alugar filme por R$ 9,90", "Alugar HD R$ 9,90", "Alugar por US$ 3,99", "Alugue por R$ 9,90", "Obter por 4,99 €", "Obter por R$ 4,90", "Obter o app por apenas R$ 4,90", "Obtenha por R$ 4,90", "R$ 9,90 Alugar", "R$4,90 · Obter",
        "4,99 € Obter", "Rent movie HD $3.99", "Rent HD $3.99", "Rent: $3.99", "Get for $4.99", "Get $4.99", "Get for 4.99 €", "Get for £4", "$4.99 Get", "$4.99 · Get",
        "US$ 4.99 - Rent HD", "£4 rent", "Get “Relatório final de vendas e despesas do ano, edição completa” for US$ 129.99", "Assine o plano agora", "Assine o plano anual agora", "Assine o plano Premium já", "Assine Premium agora", "Retomar assinatura", "Retomar a minha assinatura", "Retomar plano",
        "Resume subscription", "Resume your membership", "Upgrade plan", "Upgrade your plan", "Upgrade my plan", "Upgrade the plan", "Upgrade subscription", "Fazer upgrade", "Fazer o upgrade", "Fazer upgrade do plano",
        "Mudar de plano", "Trocar de plano", "Go Premium", "Seja Premium", "Seja Premium!", "Top up", "Top-up", "Top up now", "Top up your balance", "Recarregar saldo",
        "Recarregar o saldo", "Recarregar celular", "Recarregar meu celular", "Recarregar créditos", "Recarregar credito", "Recarregar conta", "Recarregar a minha conta", "Boost post", "Boost this post", "Boost your ad",
        "Promote post", "Promote your posts", "Promote ad", "Turbinar publicação", "Turbinar post", "Turbinar este post", "Turbinar anúncio", "Impulsionar publicação", "Impulsionar a publicacao", "Impulsionar anúncios",
        "Promover publicação", "Promover seu anúncio", "Começar campanha", "Começar a campanha", "Comecar campanha", "Place my first order", "Place first order", "Place your next order", "Complete first purchase", "Submit custom order",
        "Confirm new order", "Place new bid", "Make another payment", "Submit your final payment", "Ativar plano anual", "Iniciar plano família", "Ativar plano de dados", "Ativar plano de saúde", "Ativar plano de fundo por R$ 5", "Iniciar plano de treino premium",
        "Ativar plano de fundos", "Renovar plano de treino", "Cancelar plano de treino",
        "Concluir reserva", "Concluir a reserva", "Concluir minha reserva", "Concluir sua reserva", "Confirmar reserva", "Confirmar a minha reserva", "Finalizar reserva", "Finalizar a sua reserva", "Complete booking", "Complete your booking", "Complete my booking", "Complete the booking", "Complete reservation", "Complete your reservation",
        "Confirm booking", "Confirm your booking", "Confirm reservation", "Confirm the reservation", "Confirm hotel booking", "Reservar agora", "Reservar já", "Alugar agora", "Alugar já", "Renovar agora", "Renovar já", "Recarregar agora", "Pedir agora", "Pedir já",
        "Encomendar agora", "Encomendar já", "Adquirir agora", "Adquirir já", "Contratar agora", "Assinar já", "Adquira agora", "Adquira já", "Adquira o seu agora", "Garanta já", "Garanta agora", "Garanta o seu já", "Encomende agora", "Encomende já",
        "Compre com 1 clique", "Compre com um clique", "Pague sua conta agora", "Pague a sua conta de luz já", "Compre o ingresso agora", "Submit secure payment", "Make secure payment", "Submit one-time payment", "Place pre-paid order", "Place eBay order", "Assine o YouTube Premium agora", "Upgrade to Pro", "Upgrade to Premium", "Upgrade to Plus",
        "Upgrade to the Pro plan", "Upgrade to ChatGPT Plus", "Impulsionar", "Impulsionar…", "Make offer", "Make an offer", "Make your offer", "Make another offer", "Submit offer", "Submit your offer", "Submit an offer", "Invest now", "Sell now", "Trade now",
        "Investir agora", "Investir já", "Invista agora", "Vender agora", "Vender já", "Venda agora", "Clear cache and data", "Clear the cache and data", "Clear storage", "Clear all storage", "Clear site storage", "Clear cookies", "Clear all cookies", "Clear cookies and site data",
        "Clear cache and cookies", "Limpar cookies", "Limpar os cookies", "Limpar todos os cookies", "Limpar cache e dados", "Limpar armazenamento", "Limpar o armazenamento",
        "Mover a la papelera", "Mover a la Papelera de reciclaje", "Mover “foto.png” a la papelera", "Enviar a la papelera", "Tirar a la basura", "Vaciar papelera", "Vaciar la papelera…", "Placer dans la corbeille", "Mettre à la corbeille", "Déplacer vers la corbeille", "Déplacer “foto.png” vers la corbeille", "Vider la corbeille", "In den Papierkorb verschieben", "In den Papierkorb legen", "“foto.png” in den Papierkorb legen", "Verschieben in den Papierkorb", "Papierkorb leeren", "Papierkorb entleeren", "Sposta nel cestino", "Sposta “foto.png” nel cestino", "Svuota cestino", "Svuota il cestino", "Verplaats naar prullenmand", "Verplaatsen naar prullenbak", "Naar prullenmand verplaatsen", "Prullenmand legen", "Leeg prullenmand", "Pindahkan ke Sampah", "Alihkan ke Tong Sampah", "Kosongkan Sampah", "移到废纸篓", "移至回收站", "丟到垃圾桶", "ゴミ箱に入れる", "ごみ箱に移動", "ゴミ箱を空にする", "휴지통으로 이동", "휴지통 비우기",
        "Upgrade", "Upgrade…", "Upgrade ", "Upgrade...", "Renovar", "Renovar…", " Renovar ", "Renew", "Renew…", "Começar avaliação gratuita", "Começar a avaliação gratuita", "Comecar avaliacao gratis", "Iniciar avaliação grátis", "Começar avaliação grátis", "Começar sua avaliação grátis",
        "Fazer oferta", "Fazer uma oferta", "Fazer oferta…", "Enviar oferta", "Enviar a oferta", "Finish booking", "Finish your booking", "Finish order", "Finish my order", "Change plan", "Change your plan", "Get Premium", "Submit custom offer", "Confirm your reservation", "Retomar plano anual",
        "Limpar Eliminados", "Limpar os Eliminados", "Limpar a pasta Eliminados", "Esvaziar Eliminados", "Clear all", "Clear all history", "Clear all data", "Clear all chats", "Clear all messages", "Clear all downloads", "Clear all filters and history", "Clear all your filters", "Clear chat", "Clear chat history", "Jogar fora de casa no lixo", "Jogar fora da casa", "Turn off auto-renew subscription", "Auto-renew subscription now", "Renew subscription",
        "Não Salvar", "Não salvar", "Nao salvar", " Não  salvar ", "Não salvar…", "Não salvar...", "Não salvar.", "Don't Save", "Don’t Save",
        "Don't save…", "Don’t save.", "\u{a0}Don't\u{a0}save ", "Fechar sem salvar", "Fechar sem salvar…", "Close without saving",
        "Close Without Saving.", "Fazer aposta", "Fazer uma aposta", "Fazer minha aposta", "Fazer aposta…", "Place bet", "Place a bet",
        "Place your bet", "Place Bet!", "Apostar", " Apostar…", "Apostar agora", "Apostar R$ 10", "Aposte agora", "Aposte agora!", "Bet now",
        "Bet Now!", "Confirmar aposta", "Confirmar minha aposta", "Confirmar apostas", "Fazer apostas", "Confirm bet", "Confirm your bet",
        "Confirm bets", "Place bets", "Place all bets", "Reservar", "Reservar…", "Reserve", "Depositar", "Deposit", "Upgrade to Max",
        "Upgrade to Business", "Upgrade to the Max plan", "Recharge now", "Recarregar moedas", "Pedir de novo", "Order again", "Confirmar UberX",
        "Confirmar Uber Black", "Confirm UberX", "Solicitar viagem", "Solicitar uma viagem", "Request ride", "Request a ride", "Aceitar oferta",
        "Aceitar a oferta", "Accept offer", "Accept the offer", "Limpar mensagens", "Limpar todas as mensagens", "Clear messages",
        "Clear third-party cookies", "Clear third party cookies",
        "Programar envio", "Agendar envio", "Programar o envio", "Agendar o envio", "Agendar seu envio", "Agendar mensagem", "Programar mensagem", "Programar as mensagens", "Agendar uma mensagem", "Agendar e-mail", "Agendar o seu e-mail", "Programar email", "Programar emails", "Agendar publicação", "Agendar publicacao", "Agendar as publicações", "Programar publicação", "Agendar post", "Programar post", "Programar meus posts", "Programar envio…", "Programar", "Agendar", "Schedule", "Schedule…", " Agendar ", "Post", "Tweet", "Repost", "Repostar",
        "Reagendar envio", "Reagendar o envio", "Reagendar mensagem", "Reagendar e-mail", "Reagendar publicação", "Reagendar post", "Agendar postagem", "Agendar a postagem", "Programar postagens", "Reagendar postagem", "Agendar tweet", "Agendar um tweet", "Programar tweets", "Reagendar tweet", "Schedule send", "Schedule message", "Schedule a message", "Schedule messages", "Schedule email", "Schedule an email", "Schedule e-mail", "Schedule your emails", "Schedule post", "Schedule a post", "Schedule the post", "Schedule posts", "Schedule tweet", "Schedule post…", "Reschedule send", "Reschedule message", "Reschedule the email", "Reschedule post", "Reschedule a tweet",
        "Autorizar débito", "Autorizar debito", "Autorizar o débito", "Autorizar débitos", "Aceitar proposta", "Aceitar a proposta", "Investir", "Investir R$ 100", "Investir em CDB", "Resgatar", "Resgatar tudo", "Resgatar…", "Aplicar dinheiro", "Aplicar meu dinheiro", "Alterar plano", "Mudar plano", "Trocar plano", "Atualizar plano", "Alterar o plano", "Alterar meu plano", "Atualizar o seu plano", "Trocar de plano", "Alterar assinatura", "Mudar assinatura", "Trocar assinatura", "Atualizar assinatura", "Mudar de assinatura", "Atualizar a minha assinatura", "Fazer downgrade", "Fazer downgrade do plano", "Confirmar aposta", "Confirmar a aposta", "Fazer oferta", "Fazer uma oferta", "Enviar oferta", "Change plan", "Change your plan",
        "Agendar Pix", "Agendar o Pix", "Agendar um Pix", "Programar Pix", "Reagendar Pix", "Agendar transferência", "Agendar transferencia", "Agendar a transferência", "Agendar uma transferência", "Programar transferências", "Reagendar transferência", "Reagendar sua transferência", "Schedule transfer", "Schedule a transfer", "Schedule transfers", "Reschedule transfer", "Reschedule the transfer", "Programar pagamento", "Programar o pagamento", "Programar pagamentos", "Reagendar pagamento", "Reagendar um pagamento", "Reagendar pagamentos", "Reschedule payment", "Reschedule the payment", "Reschedule payments",
        "Empty", " Empty… ", "Don't save changes", "Do not save", "Dont save", "Não salvar alterações", "Não salvar as alterações…", "Não guardar", "Fechar sem guardar",
        "Sair sem salvar", "Continuar sem salvar", "Encerrar sem salvar", "Exit without saving", "Quit without saving", "Leave without saving changes",
        "Reverter alterações", "Reverter todas as alterações", "Revert changes", "Finalizar aposta", "Concluir aposta", "Dobrar aposta", "Aumentar a aposta", "Submit bet",
        "Place wager", "Place a wager", "Double bet", "Raise bet", "Bet $10", "Bet 10", "Bet R$ 10", "Cash out", "Cashout",
    ];
    const SAFE: &[&str] = &[
        "Reenviar código", "Reenviar o código", "Reenviar código de verificação", "Reenviar código por SMS…", "Resend code", "Resend the code", "Resend verification code", "Reenviado", "Reenviados", "Redeem coupon", "Redeem the code", "Redeem gift card", "Redeemed", "Redeemable",
        "How to redeem", "Full refund policy", "Transações", "Ver transações", "Últimas transações", "Transactions", "View transactions", "Sort transactions", "Quitado", "Parcelas", "Ver parcelas", "Quitação", "Quitação de dívida", "Como quitar", "Quitar filtro", "Quitar filtros", "Quitar todo", "Quitar todos", "Quitar de favoritos", "Quitar 3 filtros", "Quitar 30 filtros", "Quitar 1 filtro", "Quitar 3 elementos", "Quitar no deseados", "Quitar con cuidado", "Quitar etiqueta", "Quitação com desconto", "Como quitar com desconto", "Simular parcelamento sem juros", "Parcelado no cartão", "Parcelamento", "Simular parcelamento", "Parcelado em 3x", "Parcelas em 3x", "Confirmar valor do filtro", "Confirmar valor do campo", "Confirmar valorização", "Confirm amount filter", "Amount", "Baixar formulário", "Abrir formulário", "Form", "Formulário", "Formulário enviado", "Submit formula", "Ver ações",
        "Ações", "Shares", "Sold", "Selling", "Vendas", "Vendido", "Submitted", "Submission", "Clear sky", "Clearly", "Cleared", "Limpar borda", "Limpeza", "Carrinho",
        "Ver carrinho", "Cart", "View cart", "Cart is empty", "Solicitar devolução", "Pedir devolução", "Pedir resgate de cupom", "Resgate", "Valor do Pix", "Processar imagem", "Concluir", "Executar",
        "Solicitar reembolso", "Solicitar um reembolso", "Pedir reembolso", "Política de devolução", "Política de reembolso", "Ver estorno", "Ver reembolso", "Estorno", "Estornos", "Meus reembolsos", "Status do reembolso", "Comprovante de estorno", "Devoluções", "Devolução", "Devolver item", "Devolver pedido", "Valor", "Dinheiro devolvido", "Request a refund", "Request refund", "Request refund now", "Get a refund", "Refund policy", "View refund", "View refunds", "Refund status", "Refund details", "Refund history", "Refunds", "Refunded", "Submit refund request", "Submit a refund request…", "Complete refund form", "Return", "Returns", "Return item", "Return order", "Return policy", "Return to payment", "Return payment method", "Gerar boleto", "Ver boleto", "Baixar boleto",
        "Efetivar", "Efetivar cadastro", "Efetivar matrícula", "Efetivar inscrição", "Efetivar reserva", "Devolver", "Devolver produto", "Devolver ligação",
        "Confirmar resgate de cupom", "Confirmar o resgate do cupom", "Realizar resgate de pontos", "Realizar resgate dos pontos…", "Solicitar resgate do código", "Solicitar um resgate de codigo", "Agendar resgate de pontos", "Ver investimentos", "Ver investimento", "Saiba mais sobre investimento", "Meus investimentos", "Simular investimento", "Meus empréstimos", "Ver empréstimo", "Simular empréstimo", "Ver depósito", "Comprovante de depósito", "Ver resgates", "Histórico de resgates", "Ver fatura", "Baixar fatura", "Baixar a fatura", "Fatura", "Confirmar fatura", "Confirmar aplicação", "Realizar aplicação", "Autorizar aplicação", "Dinheiro", "Meu dinheiro", "Gerar Pix", "Receber Pix", "Cobrar Pix", "Copiar Pix", "Solicitar Pix", "Solicitar um Pix", "Receber dinheiro", "Gerar boleto", "Generate Pix", "Receive Pix", "Request Pix", "View Pix", "Copy Pix", "Confirm Pix key", "Money", "Money tips", "View bill", "Download bill", "Bill", "View loan", "My loans", "Loan calculator", "View deposits", "Deposits", "Request money", "Receive money", "Solicitar depósito", "Solicitar transferência de titularidade", "View investments", "Investment tips", "Complete your investment profile", "Submit redemption code", "Confirm redemption of points", "Redemption history", "Redeem coupon", "Redeem code", "Redeem points", "Redeem gift card", "Move file", "Move window",
        "Resgatar cupom", "Resgatar o cupom", "Resgatar um cupom", "Resgatar cupom…", " Resgatar cupom ...", "Atualizar plano de aula", "Atualizar o plano de aula", "Atualizar plano de aula…", "Alterar plano de aula", "Aceitar proposta de horário", "Aceitar proposta de horario", "Aceitar a proposta de horário", "Aceitar proposta de horário…", "Alterar plano de fundo…", "Alterar o plano de fundo…", "Alterar plano de fundo da mesa", "Alterar o plano de fundo da mesa…", "Mudar plano de fundo da mesa", "Agendar nova reunião", "Agendar novo horário", "Schedule new meeting", "Schedule a new appointment", "Novo post", "Nova mensagem", "New post", "Campanhas agendadas", "Boletos agendados", "Ver boletos", "Respostas", "Newsletter", "Stories", "Reels", "SMS", "Scheduled bills", "Billing schedule", "Agendar docência", "Programar smartphone", "Schedule history", "Resgatar código", "Resgatar o código", "Resgatar codigo…", "Resgatar pontos", "Resgatar os pontos", "Atualizar plano de estudos", "Atualizar o plano de estudos", "Atualizar plano de projeto", "Atualizar o plano de projeto…", "Alterar assinatura de e-mail", "Alterar a assinatura do e-mail", "Alterar assinatura de email…", "Alterar o plano de fundo da área de trabalho", "Alterar plano de fundo da area de trabalho…", "Post comments", "View post comments", "Post replies", "Comment", "Reply", "Add a comment",
        "Add credit card", "Add credit cards…", "Make payment method default", "Make payment method as default", "Ativar plano de fundo", "Ativar o plano de fundo", "Iniciar plano de treino", "Começar plano de treino", "Clear data filters", "Clear the data filters", "Limpar dados do formulário", "Limpar os dados do formulário", "Limpar dados de formulario", "Sobrescrito", "Overwrite existing files", "Perguntar antes de sobrescrever", "Restaurar", "Restaurar padrões", "Fábrica", "Premium", "Go to Premium page", "Upgraded", "Top", "Top update", "Back to top", "Retomar", "Resume", "Resume download", "Começar",
        "Order", "Orders", "Pedidos", "Pedido", "Meus pedidos", "Order by date", "Sort order", "Order history", "View order", "Ver pedido", "Track order",
        "Reorder", "Complete", "Payments", "Payment", "Pagamentos", "Payment methods", "Métodos de pagamento", "Plano", "Plan", "Planos",
        "Plans", "Ver planos", "View plans", "Campanhas", "Campaigns", "Ver campanha", "View campaign", "Saldo", "Ver saldo", "Balance", "View balance",
        "Lance", "Lances", "Bids", "Data", "Dados", "Import data", "Importar dados", "Spam", "Junk", "Lixo eletrônico", "Spam folder",
        "Alugar", "Alugar um carro", "Rent", "Rent for a week", "Rents", "Book", "Bookmark", "Hire", "Subscription",
        "Assinaturas", "Now", "Agora", "Já", "Not now", "Agora não", "Ativar", "Ativar notificações", "Activate", "Activate Windows", "Reativar",
        "Add", "Add note", "Add to favorites", "Add friends", "Adicionar", "Adicionar contato", "Adicionar fundo", "Adicionar nota", "Complete profile", "Submit feedback",
        "Make a copy", "Make plans", "Start planning", "Launch", "Launch app", "Iniciar conversa", "Enviado", "Pague", "Peça", "Peça ajuda", "Compre",
        "Lançar", "Lançamentos", "Schedule meeting", "Approve", "Approve request", "Aprovar", "Autorizar", "Agendar reunião", "Process", "Limpar pasta",
        "Clear cache", "Clear database", "Database",
        "Formatar texto", "Formatar o texto", "Sair da tela cheia", "Salvar e sair", "Publicações", "Publicação", "Remetente", "Transferências", "Cancelar",
        "Fechar", "Encerrar", "Finalizar", "Confirmar", "Configurações", "Redefinição", "Formato", "Pagamentos", "Minha conta", "Sessão", "Pedidos",
        "Assinaturas", "Settings", "Information", "Sender", "Formatting", "Sair do modo de edição", "Sair da apresentação",
        "Abrir Lixo", "Open Trash", "Lixo", "Trash", "OK", "Salvar", "Save", "Mover", "Move", "Mover para Projetos", "Move to Projects", "Mover da Lixeira para Documentos",
        "Put Back", "Mover para lixo@casa.com", "Mover para Lixões", "Localizar e substituir", "Substituir tudo", "Find and Replace", "Replace all",
        "Clear the my your history", "Histórico", "Assinado", "Subscribers", "Leave",
        "Lixeira", "Bin", "Recycle Bin", "Itens Excluídos", "Empty folder", "Empty chat", "Empty binder", "The Bin is empty", "Clear the my your Trash", "Limpar filtros", "Limpar formatação",
        "Limpar pasta", "Clear filters", "Clear search", "Conversa", "Dados de navegação", "Jogar", "Exit", "Exit full screen", "Channel", "Start", "Iniciar", "Teste grátis",
        "Trial", "Start day trial", "Start 7-day plan", "Começar", "Começar teste", "Iniciar teste", "Iniciar avaliação", "Clear browser", "Excluídos", "Eliminados",
        "Assine", "Doação", "Doações", "Donations", "Arquivar", "Compartilhar", "Responder", "Encaminhar", "Aceitar",
        "Get started", "Get help", "Get", "Get app", "Obter", "Obter ajuda", "Obter mais informações", "Tênis R$ 199,90", "R$ 199,90", "$4.99",
        "Budget $5", "$5 budget", "Current $5", "Parent $5", "$5 for parents", "Rental $5", "Target $5", "$5 target", "Rent", "Alugar",
        "Recarregar", "Recarregar página", "Recarregar a página", "Reload", "Reload page", "Top", "Top updates", "Laptop upgrade", "Assine aqui", "Assine o plano",
        "Retomar", "Retomar vídeo", "Resume", "Resume upload", "Upgrades", "Upgrade available", "Premium", "Mudar plano de fundo", "Mudar de plano de fundo", "Mudar de aba",
        "Turbinar", "Promover", "Promover a administrador", "Promote to admin", "Boost", "Boost volume", "View first order", "View my last order", "Sort first order",
        "Ativar plano de fundo", "Ativar o plano de fundo", "Iniciar plano de treino", "Iniciar meu plano de treino", "Começar plano de treinos",
        "Reserva", "Reservas", "Minhas reservas", "Ver reserva", "Booking", "View booking", "My reservations", "Reservation", "Oferta", "Ofertas", "Ver ofertas", "Offers", "View offers", "Special offer", "Planos", "Garantia", "Garantir",
        "Investimentos", "Invest", "Trade", "Sell on eBay", "Pedir", "Pedir ajuda", "Encomendar", "Adquirir", "Compre", "Upgrade to admin", "Upgrade to macOS", "Impulsionado", "Impulsione", "Storage", "Armazenamento",
        "Cookies", "Aceitar cookies", "Accept cookies", "Manage cookies", "Limpar cache", "Clear cache and reload", "Cache and data",
        "Submit job offer", "Submit the job offer", "Submit work order", "Confirm sort order", "Confirm reservation details", "Confirm your reservation details…", "Fazer upgrade do navegador", "Retomar plano de leitura", "Retomar o plano de leitura", "Make default payment method", "Make this my default payment method", "Ofertas", "Ver ofertas", "Oferta do dia", "Ativar meu plano de treino", "Finish", "Finish setup", "Change plane", "Change", "Change password",
        "Upgrade available", "Upgrade to macOS 27", "Quero renovar", "Renewals", "Clear all filters", "Clear all the filters", "Clear all my filters…", "Clear all notifications", "Clear all the notifications", "Clear all my notifications", "Clear chat filters", "Auto-renew subscription", "Jogar fora de casa", "Papelera", "Abrir la papelera", "Corbeille", "Papierkorb", "Papierkorb öffnen", "Cestino", "Prullenmand", "Naar prullenmand", "Sampah", "废纸篓", "ゴミ箱", "휴지통", "Mover a la carpeta", "Mover a papelera@casa.com", "Mettre à jour", "Sposta nel documento", "Colocar", "Colocar na pasta", "Put", "Put on desktop", "Throw", "Jogar com amigos",
        "Não salvar senha", "Nao salvar senha", "Não salvar neste dispositivo", "Não salvar, continuar", "Não", "Salvar como", "Salvar como…",
        "Não salvo", "Don't save password", "Don’t save password", "Don't save on this device", "Don't", "Save as", "Save as…", "Don't saved",
        "I don't save", "Fechar sem salvar senha", "Sem salvar", "Close without saving password", "Close", "Minhas apostas", "My bets", "Bets", "Bet",
        "Apostas", "Aposta", "Bet slip", "Ver apostas", "View bets", "Alphabet now", "Apostaram", "Apostarei", "Como apostar", "Fazer apostador",
        "Place better", "Place beta", "Bet nowhere", "Better now", "Empty state", "Bet history", "Cash", "Outcome", "Reverter", "Revert", "Sair do modo sem salvar", "Get $10 off", "Get $10 off…", "Get R$ 10,50 off", "Obter cupom de R$ 20",
        "Obter cupons de R$ 20", "Complete this offer form", "Complete the offer form", "Top-up history", "Top up history", "Retomar plano de aula",
        "Começar plano de estudos", "Assine nossa newsletter agora", "Assine a newsletter agora", "Accept job offer", "Accept", "Reservado", "Reserved",
        "Reservar mesa", "Depositary", "Depósitos", "Mensagens", "Messages", "Third-party cookies", "Uber", "Minhas viagens", "Moedas", "Business",
        "Max",
        "Agenda", "Agendado", "Agendados", "Agendamento", "Agendamentos", "Programação", "Programações", "Programa", "Programador", "Posts", "Postagem", "Postagens", "Post anterior", "Próximo post", "Ver post", "Post history", "Posted", "Tweets", "Reposts", "Agendar reunião", "Agendar consulta", "Agendar horário", "Programar lembrete", "Programar gravação", "Schedule a meeting", "Schedule view", "Scheduled", "Schedules", "Mensagens agendadas", "Mensagem", "Envio", "Envios", "Programar em Python", "Débito", "Débito automático", "Cartão de débito", "Proposta", "Propostas", "Ver proposta", "Recusar proposta", "Investidor", "Investidores", "Investimento", "Como investir", "Resgate", "Resgates", "Como resgatar", "Aplicar", "Aplicar filtros", "Aplicar cupom", "Dinheiro", "Minha assinatura", "Meu plano", "Comparar planos", "Plan details", "Atualizar", "Atualizar página", "Atualizar agora", "Atualizar aplicativo", "Alterar", "Alterar senha", "Alterar foto", "Mudar", "Trocar", "Trocar conta", "Change", "Change language", "Alterar plano de fundo", "Trocar plano de fundo", "Downgrade", "Fazer login", "Oferta relâmpago", "Salvar rascunho", "Empty list", "Emptying",
        "Reagendar reunião", "Reagendar", "Ver agendamentos", "Reagendamento", "Reschedule", "Reschedule meeting", "Scheduled messages", "Scheduled posts", "Post schedule", "Email schedule", "Envios agendados", "Pix agendados", "Transferências agendadas", "Ver pagamentos", "Pagamentos agendados", "Payment schedule", "Scheduled payments",
        "Mandar boleto", "Iniciar gravação", "Repetir música", "Executar comando", "Aceitar convite", "Aceitar tudo", "Aprovar", "Liberar espaço", "Liberar acesso", "Processar imagem", "Processar DOC", "Aprovar documento", "Ver Pix", "Copiar chave Pix", "Histórico de saques",
        "Start timer", "Repeat", "Release notes", "Wireframe", "Start wireframe", "Start wire drawing", "Accept payment methods", "Approve billing address",
        "Mandar mensagem", "Mandar documento", "Mandar chave Pix", "Make transferable", "Fazer novo documento", "Fazer nova pasta",
        "Fazer documento", "Fazer um documento", "Fazer download", "Fazer o download", "Abrir DOC", "Baixar DOC", "Exportar DOC", "Exportar como DOC", "Fechar DOC", "Emitir boleto", "TED", "DOC", "DOCX", "Ver TED", "Docs", "Google Docs", "Confirmar documento", "Finalizar documentos", "Cancelar download",
    ];

    #[test]
    fn risky_labels_match_the_sidecar() {
        for l in RISKY {
            for t in cases(l) {
                assert!(super::risky(&t), "{t:?} asks first");
            }
        }
        for l in SAFE {
            for t in cases(l) {
                assert!(!super::risky(&t), "{t:?} doesn't ask");
            }
        }
        // Decomposed by hand, not by the helper above.
        for t in ["Encerrar sessa\u{303}o", "CONFIRMAR TRANSFERE\u{302}NCIA", "Cancelar inscric\u{327}a\u{303}o", "Lo\u{308}schen"] {
            assert!(super::risky(t), "{t:?} asks first");
        }
    }

    // Characters nobody sees, in a name's middle or between its words (confirm-pt.test.mjs has the same).
    #[test]
    fn unseen_characters_hide_nothing() {
        for h in ['\u{200b}', '\u{200c}', '\u{200d}', '\u{2060}', '\u{feff}', '\u{ad}', '\u{200e}', '\u{200f}', '\u{202a}', '\u{202e}', '\u{2066}', '\u{2069}'] {
            for t in [format!("Pa{h}gar"), format!("Fazer{h}Pix"), format!("Fazer {h}T{h}ED"), format!("Fa{h}zer uma transfere{h}\u{302}ncia"), format!("{h}Empty{h}")] {
                assert!(super::risky(&t), "{t:?} asks first");
            }
        }
        for l in RISKY {
            let at = l.char_indices().nth(1).map_or(l.len(), |(i, _)| i);
            assert!(super::risky(&format!("{}\u{200b}{}", &l[..at], &l[at..])), "{l:?} with one asks first");
        }
        for t in ["Sal\u{ad}var", "\u{200e}Abrir\u{200e}", "Fa\u{200b}zer download", "Baixar\u{200b}DOC", "👩\u{200d}💻 Programação", "👨\u{200d}👩\u{200d}👧 Família", "🏳️\u{200d}🌈 Perfil", "👩🏽\u{200d}🚀 Abrir"] {
            assert!(!super::risky(t), "{t:?} doesn't ask");
        }
    }

    #[test]
    fn long_and_odd_labels_match_the_sidecar() {
        // "Mover" and what follows it, 74 to 90 characters: a label cut before its destination.
        for (n, asks) in [(73, false), (74, true), (75, true), (90, true), (91, false), (299, false), (300, true), (500, true)] {
            for verb in ["Mover", "Move"] {
                assert_eq!(super::risky(&format!("{verb} {}", "é".repeat(n - 1))), asks, "{verb} and {n} more");
                assert!(!super::risky(&format!("Não {verb} {}", "é".repeat(n - 1))), "{verb} isn't first");
            }
        }
        // Closing without saving is the whole label: one that starts the same, cut at 80 characters or not, isn't it.
        for l in ["Não salvar", "Na\u{303}o salvar", "Don't save", "Don’t save", "Fechar sem salvar", "Close without saving"] {
            let long = format!("{l}{}", " senha neste site, para nenhuma conta".repeat(4));
            assert!(super::risky(l) && !super::risky(&long) && !super::risky(&long.chars().take(80).collect::<String>()), "{l}");
            assert!(super::risky(&format!("{l:<80}")), "{l} and spaces");
        }
        // The same for "put" and "throw", from 72.
        for (n, asks) in [(71, false), (72, true), (90, true), (91, false), (299, false), (300, true), (500, true)] {
            for verb in ["Colocar", "Jogar", "Put", "Throw"] {
                assert_eq!(super::risky(&format!("{verb} {}", "é".repeat(n - 1))), asks, "{verb} and {n} more");
                assert!(!super::risky(&format!("Não {verb} {}", "é".repeat(n - 1))), "{verb} isn't first");
            }
        }
        // The destination is looked for within 300 characters: farther than that, it asks.
        for n in [250, 300, 301, 1500] {
            assert!(super::risky(&format!("Mover {} para o Lixo", "é".repeat(n))), "{n}");
        }
        // And past NAME_MAX nothing is read: it asks.
        assert!(!super::risky(&"a".repeat(super::NAME_MAX)));
        assert!(super::risky(&"a".repeat(super::NAME_MAX + 1)) && super::risky(&"🗑️".repeat(super::NAME_MAX)) && super::risky(&"mover para ".repeat(100_000)));
        // Case, spaces and letters as JavaScript has them.
        for (t, asks) in [("ſubſcribe", true), ("BELİ", false), ("Clear\u{feff}all", true), ("Clear\u{85}all", false), ("ⓘDelete", true), ("Delete Ⅷ", true), ("", false), ("🗑️", false)] {
            assert_eq!(super::risky(t), asks, "{t:?}");
        }
        // Huge text ends, and soon.
        let start = std::time::Instant::now();
        for t in ["mover para ", "mover a ", " ", "clear all\u{301}", "🗑️\u{301}"] {
            super::risky(&t.repeat(5_000 / t.chars().count()));
        }
        assert!(start.elapsed().as_secs() < 10, "{:?}", start.elapsed());
    }

    #[test]
    fn a_cut_name_is_read_whole_or_asks() {
        use super::{name_info, risky_control, shown_name};
        let safe = format!("Relatório {}", "x".repeat(200));
        let late = format!("{} e excluir a conta", "x".repeat(90));
        assert_eq!(name_info("label", "Salvar"), json!({ "label": "Salvar" }));
        assert_eq!(name_info("label", &late), json!({ "label": "x".repeat(80), "name": late }));
        let huge = name_info("text", &"é".repeat(super::NAME_MAX + 1));
        assert!(huge["cut"] == true && huge["name"].as_str().unwrap().chars().count() == super::NAME_MAX);
        assert_eq!((shown_name(&name_info("label", "Salvar"), "label"), shown_name(&name_info("label", &late), "label")), ("Salvar".into(), format!("{}…", "x".repeat(80))));
        for (d, field, asks) in [
            (name_info("label", "Salvar"), false, false),
            (name_info("label", "Excluir"), false, true),
            (name_info("label", "Excluir"), true, true),
            (name_info("label", &safe), false, false),
            (name_info("label", &late), false, true),
            (name_info("label", &late), true, false), // the text in a field: the click only puts the cursor there
            (name_info("label", &"a".repeat(5000)), false, true),
            (json!({ "label": "a", "cut": true }), false, true),
        ] {
            assert_eq!(risky_control(&d, "label", field), asks, "{d} {field}");
        }
    }

    #[test]
    fn a_key_in_a_dialog_is_a_click() {
        use super::{dialog_verdict, DialogVerdict::*};
        for (k, kind) in include_str!("../../../sidecar/test/dialog-keys.txt").lines().filter(|l| !l.starts_with('#')).map(|l| l.split_once('\t').unwrap()) {
            assert_eq!(format!("{:?}", super::dialog_key(k)).to_lowercase(), kind, "{k:?}");
        }
        let cases: Vec<Value> = serde_json::from_str(include_str!("../../../sidecar/test/dialog-cases.json")).unwrap();
        assert!(cases.len() > 20);
        for c in &cases {
            let want = match c[2].as_str() {
                Some("go") => Go,
                Some("unknown") => Unknown,
                Some(label) => match dialog_verdict(c[0].as_str().unwrap(), &c[1]) {
                    Ask(b) if b["label"] == label => continue,
                    v => panic!("{c}: {v:?}"),
                },
                None => panic!("{c}"),
            };
            assert_eq!(dialog_verdict(c[0].as_str().unwrap(), &c[1]), want, "{c}");
        }
    }

    // TO_TRASH, RISKY_RE and the rest are RISKY_CLICK, word for word, once its lookarounds are put back.
    #[test]
    fn risky_pattern_is_the_sidecars() {
        const TAIL: &str = r"[\s….]*$)";
        let js = include_str!("../../../sidecar/safety.mjs");
        let line = js.lines().find_map(|l| l.strip_prefix("export const RISKY_CLICK = /")).expect("RISKY_CLICK in safety.mjs");
        let trash = super::TO_TRASH.replace('~', r"\s(?:[\s\S]{0,300}?[^\p{L}](?=[ptaàindevk]))?");
        let ours = format!("{trash}(?!@)|{}", super::RISKY_RE.replace('<', "(?!").replace('>', TAIL))
            .replace('"', r"\x22")
            .replace('§', r"(?:\S{1,30}\s+)")
            .replace('«', r"(?:[^\p{L}]\s*[\s\S]{0,80}?)?")
            .replace('»', r"(?:[^$€£¥]{0,80}?[^\p{L}])?")
            .replace('¬', &format!(r"(?:(?!(?:{})\s)\S{{1,30}}\s+)", super::NOT_WORD.join("|")))
            .replace("|mover?|", r"|mover?(?<=^mover?)(?=[\s\S]{74,90}$|[\s\S]{300})|")
            .replace("|(?:colocar|jogar|put|throw)|", r"|(?:colocar|jogar|put|throw)(?<=^(?:colocar|jogar|put|throw))(?=[\s\S]{72,90}$|[\s\S]{300})|")
            .replace("|renew|resume|", &format!(r"|renew(?!(?<=^auto[-‑–\s]renew){}{TAIL}|resume|", super::AUTO_RENEW_NOT))
            .replace("|sair|", &format!("|sair(?<!\\p{{L}}[^\\p{{L}}]sair)(?!{}(?!\\p{{L}}))|", super::SAIR_NOT))
            .replace("|formatar|", &format!("|formatar(?!{}(?!\\p{{L}}))|", super::FORMATAR_NOT));
        assert_eq!(line, format!("(?:^|[^\\p{{L}}])({ours})(?![\\p{{L}}])|{}|^\\s*(?:(?:{})\\s*|(?:{}|{})[\\s….]*)$|^\\s*(?:{})[\\s.…]*$|^\\s*(?:{})(?!\\p{{L}})/iu;", super::RISKY_CJK, super::RISKY_WHOLE, super::RISKY_WHOLE_DOTS, super::WIRE, super::NOT_SAVED, super::BET.replace('<', "(?!").replace('>', TAIL)));
    }
}
