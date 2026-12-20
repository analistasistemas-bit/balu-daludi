// The app was called "Jarvis - Daludi" before it became the name in tauri.conf.json. Its folders are copied, once, to
// the new ones before anything reads them (settings, at setup) or makes them (the logs, when a helper starts): never
// moved or deleted, so the old copy stays as it was. The copy goes into a temporary sibling and is renamed into place
// at the end, so a crash halfway leaves no half folder that would look done next time. Same rules as
// sidecar/migrate.mjs, which covers the sidecar run on its own; here, it has always run first.
use std::fs;
use std::io;
use std::path::Path;

/// The old visible folder and sign-in folder (in the home folder, or JARVIS_DATA_DIR for the first).
const OLD_FOLDER: &str = "Jarvis-Daludi";
const OLD_LOGIN: &str = ".jarvis-daludi";
const TMP: &str = ".migrating-";

/// Copies both, where the new one isn't there yet. Never fails: a failed copy is logged and the app starts empty.
pub fn old_folders(base: &Path, home: &Path) {
    let login = format!(".{}", env!("APP_FOLDER").to_lowercase());
    let pairs = [
        ("data folder", base.join(OLD_FOLDER), base.join(env!("APP_FOLDER"))),
        ("sign-in folder", home.join(OLD_LOGIN), home.join(login)),
    ];
    for (what, from, to) in pairs {
        // The same folder (the name went back, or a file system that ignores case): nothing to do.
        if from.file_name().map(|n| n.to_ascii_lowercase()) == to.file_name().map(|n| n.to_ascii_lowercase()) {
            continue;
        }
        match copy_once(&from, &to) {
            Ok(true) => eprintln!("migrate: copied {what}"),
            Ok(false) => {}
            Err(e) => eprintln!("migrate: couldn't copy {what} ({:?}); starting with an empty one", e.kind()),
        }
    }
}

/// Copies the folder `from` to `to` if `to` isn't there and `from` is: true when it did. Leaves nothing behind on error.
pub fn copy_once(from: &Path, to: &Path) -> io::Result<bool> {
    if fs::symlink_metadata(to).is_ok() {
        return Ok(false);
    }
    // The old folder may be a link to the real one: its contents are copied, not the link.
    let Ok(src) = fs::canonicalize(from) else { return Ok(false) };
    if !src.is_dir() {
        return Ok(false);
    }
    let (Some(dir), Some(name)) = (to.parent(), to.file_name()) else { return Ok(false) };
    let prefix = format!("{}{TMP}", name.to_string_lossy());
    // A copy a crash left behind. This runs first thing in the one instance the app allows, so no one else is copying.
    for e in fs::read_dir(dir)?.flatten() {
        if e.file_name().to_string_lossy().starts_with(&prefix) {
            let _ = fs::remove_dir_all(e.path());
        }
    }
    let tmp = dir.join(format!("{prefix}{}", std::process::id()));
    let done = copy_tree(&src, &tmp).and_then(|_| {
        if fs::symlink_metadata(to).is_ok() {
            return Ok(false);
        }
        fs::rename(&tmp, to).map(|_| true)
    });
    if !matches!(done, Ok(true)) {
        let _ = fs::remove_dir_all(&tmp);
    }
    done
}

/// Folders, files (with their modes) and links (as links, not followed); each keeps its times. Sockets and pipes are skipped.
fn copy_tree(src: &Path, dst: &Path) -> io::Result<()> {
    let meta = fs::symlink_metadata(src)?;
    let kind = meta.file_type();
    if kind.is_symlink() {
        return copy_link(src, dst);
    }
    if kind.is_dir() {
        fs::create_dir(dst)?;
        for e in fs::read_dir(src)? {
            let e = e?;
            copy_tree(&e.path(), &dst.join(e.file_name()))?;
        }
        // After its contents, so a read-only folder can still be filled.
        fs::set_permissions(dst, meta.permissions())?;
    } else if kind.is_file() {
        fs::copy(src, dst)?;
    } else {
        return Ok(());
    }
    keep_times(dst, &meta);
    Ok(())
}

#[cfg(unix)]
fn copy_link(src: &Path, dst: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(fs::read_link(src)?, dst)
}

// Windows lets only some users make links; one that can't be made is left out rather than failing the whole copy.
#[cfg(windows)]
fn copy_link(src: &Path, dst: &Path) -> io::Result<()> {
    let target = fs::read_link(src)?;
    let _ = if fs::metadata(src).is_ok_and(|m| m.is_dir()) {
        std::os::windows::fs::symlink_dir(target, dst)
    } else {
        std::os::windows::fs::symlink_file(target, dst)
    };
    Ok(())
}

/// Best effort: the copy is still good without them (Windows can't open a folder this way).
fn keep_times(dst: &Path, meta: &fs::Metadata) {
    let mut times = fs::FileTimes::new();
    if let Ok(t) = meta.modified() {
        times = times.set_modified(t);
    }
    if let Ok(t) = meta.accessed() {
        times = times.set_accessed(t);
    }
    // Unix sets them through any handle of the owner's; Windows needs one opened for writing.
    if fs::File::open(dst).and_then(|f| f.set_times(times)).is_err() {
        let _ = fs::OpenOptions::new().write(true).open(dst).and_then(|f| f.set_times(times));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("jarvis-migrate-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn copies_the_old_folders_once_and_leaves_them_as_they_were() {
        let home = tmp("copy");
        let old = home.join(OLD_FOLDER);
        fs::create_dir_all(old.join("Data")).unwrap();
        fs::write(old.join("Data").join("settings.json"), "{\"appLang\":\"pt-BR\"}").unwrap();
        fs::create_dir_all(home.join(OLD_LOGIN)).unwrap();
        fs::write(home.join(OLD_LOGIN).join("auth.json"), "{}").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("Data/settings.json", old.join("link")).unwrap();
        // A copy a crash left behind doesn't stop this one.
        fs::create_dir_all(home.join(format!("{}{TMP}1", env!("APP_FOLDER"))).join("half")).unwrap();
        let when = fs::metadata(old.join("Data").join("settings.json")).unwrap().modified().unwrap();

        old_folders(&home, &home);
        let new = home.join(env!("APP_FOLDER"));
        assert_eq!(fs::read_to_string(new.join("Data").join("settings.json")).unwrap(), "{\"appLang\":\"pt-BR\"}");
        assert_eq!(fs::metadata(new.join("Data").join("settings.json")).unwrap().modified().unwrap(), when, "its times kept");
        #[cfg(unix)]
        assert_eq!(fs::read_link(new.join("link")).unwrap(), Path::new("Data/settings.json"), "a link stays a link");
        let login = home.join(format!(".{}", env!("APP_FOLDER").to_lowercase()));
        assert!(login.join("auth.json").is_file());
        assert!(old.join("Data").join("settings.json").is_file() && home.join(OLD_LOGIN).join("auth.json").is_file(), "the old ones are kept");
        let left: Vec<_> = fs::read_dir(&home).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains(TMP)).collect();
        assert!(left.is_empty(), "no temporary copy left");

        // Done once: a newer settings file in the new folder isn't replaced.
        fs::write(new.join("Data").join("settings.json"), "{}").unwrap();
        old_folders(&home, &home);
        assert_eq!(fs::read_to_string(new.join("Data").join("settings.json")).unwrap(), "{}");
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn nothing_to_copy_makes_nothing() {
        let home = tmp("none");
        old_folders(&home, &home);
        assert_eq!(fs::read_dir(&home).unwrap().count(), 0);
        let _ = fs::remove_dir_all(&home);
    }
}
