//! What tauri-plugin-updater 2.14.1 (src/updater.rs) does to decide on an update and to accept its download, copied
//! as is so it can be tested here against our real public key (src-tauri/tauri.conf.json, plugins.updater.pubkey).
//! Our app uses the plugin's defaults: no custom version comparator, allowDowngrades and requireSignedVersion off.

use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use semver::Version;
use std::str::FromStr;

#[derive(Debug)]
pub enum Error {
    Base64(base64::DecodeError),
    SignatureUtf8(String),
    Minisign(minisign_verify::Error),
    Semver(semver::Error),
    MissingSignedVersion,
    SignedVersionMismatch { signed: String, announced: String },
}
impl From<base64::DecodeError> for Error {
    fn from(e: base64::DecodeError) -> Self { Error::Base64(e) }
}
impl From<minisign_verify::Error> for Error {
    fn from(e: minisign_verify::Error) -> Self { Error::Minisign(e) }
}
pub type Result<T> = std::result::Result<T, Error>;

/// latest.json's `version`, as the plugin reads it (parse_version): a leading `v` is dropped, then semver.
pub fn parse_version(s: &str) -> Result<Version> {
    Version::from_str(s.trim_start_matches('v')).map_err(Error::Semver)
}

/// The default comparator (update_from_release, no comparator set and allowDowngrades off): newer only.
pub fn should_update(current: &Version, release: &Version) -> bool {
    release > current
}

/// verify_signature: both the pubkey and the signature are base64 of minisign's text form.
pub fn verify_signature(
    data: &[u8],
    release_signature: &str,
    pub_key: &str,
    announced_version: &str,
    require_signed_version: bool,
) -> Result<()> {
    // we need to convert the pub key
    let pub_key_decoded = base64_to_string(pub_key)?;
    let public_key = PublicKey::decode(&pub_key_decoded)?;
    let signature_base64_decoded = base64_to_string(release_signature)?;
    let signature = Signature::decode(&signature_base64_decoded)?;

    // Validate signature or bail out
    public_key.verify(data, &signature, true)?;

    verify_signed_version(signature.trusted_comment(), announced_version, require_signed_version)
}

fn verify_signed_version(trusted_comment: &str, announced_version: &str, require_signed_version: bool) -> Result<()> {
    let Some(signed_version) = signed_version(trusted_comment) else {
        return if require_signed_version { Err(Error::MissingSignedVersion) } else { Ok(()) };
    };
    let matches = match (
        Version::from_str(signed_version.trim_start_matches('v')),
        Version::from_str(announced_version.trim_start_matches('v')),
    ) {
        (Ok(signed), Ok(announced)) => signed == announced,
        _ => signed_version == announced_version,
    };
    if matches {
        Ok(())
    } else {
        Err(Error::SignedVersionMismatch { signed: signed_version.to_string(), announced: announced_version.to_string() })
    }
}

fn signed_version(trusted_comment: &str) -> Option<&str> {
    trusted_comment.split('\t').find_map(|field| field.strip_prefix("version:"))
}

pub fn base64_to_string(base64_string: &str) -> Result<String> {
    let decoded_string = &base64::engine::general_purpose::STANDARD.decode(base64_string)?;
    let result = std::str::from_utf8(decoded_string)
        .map_err(|_| Error::SignatureUtf8(base64_string.into()))?
        .to_string();
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn here(p: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(p)
    }
    fn conf() -> serde_json::Value {
        serde_json::from_str(&fs::read_to_string(here("../src-tauri/tauri.conf.json")).unwrap()).unwrap()
    }
    /// Our real public key, as the app reads it.
    fn our_pubkey() -> String {
        conf()["plugins"]["updater"]["pubkey"].as_str().unwrap().to_string()
    }
    /// The app's own version (tauri.conf.json), what the plugin compares against.
    fn current() -> Version {
        parse_version(conf()["version"].as_str().unwrap()).unwrap()
    }
    fn fixture(name: &str) -> Vec<u8> {
        fs::read(here("fixtures").join(name)).unwrap()
    }
    fn fixture_str(name: &str) -> String {
        String::from_utf8(fixture(name)).unwrap().trim().to_string()
    }

    #[test]
    fn newer_version_is_an_update() {
        assert_eq!(current(), Version::new(1, 0, 0));
        for v in ["1.0.1", "v1.0.1", "1.1.0", "2.0.0", "1.0.1-beta.1"] {
            assert!(should_update(&current(), &parse_version(v).unwrap()), "{v} is newer");
        }
    }

    #[test]
    fn equal_or_older_version_is_not() {
        for v in ["1.0.0", "v1.0.0", "0.9.9", "0.2.12", "1.0.0-rc.1"] {
            assert!(!should_update(&current(), &parse_version(v).unwrap()), "{v} is not newer");
        }
    }

    #[test]
    fn our_pubkey_decodes_as_key_7298ccb62eaf9d7b() {
        let text = base64_to_string(&our_pubkey()).unwrap();
        assert!(text.starts_with("untrusted comment: minisign public key: 7298CCB62EAF9D7B\n"));
        PublicKey::decode(&text).expect("a minisign public key");
    }

    #[test]
    fn valid_signature_passes() {
        let sig = fixture_str("artifact.txt.sig");
        verify_signature(&fixture("artifact.txt"), &sig, &fixture_str("test.key.pub"), "1.0.1", false).expect("valid signature");
    }

    #[test]
    fn tampered_artifact_is_refused() {
        let sig = fixture_str("artifact.txt.sig");
        let mut data = fixture("artifact.txt");
        data[0] ^= 1;
        let e = verify_signature(&data, &sig, &fixture_str("test.key.pub"), "1.0.1", false).unwrap_err();
        assert!(matches!(e, Error::Minisign(_)), "{e:?}");
        let mut longer = fixture("artifact.txt");
        longer.push(b'x');
        assert!(verify_signature(&longer, &sig, &fixture_str("test.key.pub"), "1.0.1", false).is_err());
    }

    #[test]
    fn signature_from_another_key_is_refused_by_our_pubkey() {
        let sig = fixture_str("artifact.txt.sig");
        let e = verify_signature(&fixture("artifact.txt"), &sig, &our_pubkey(), "1.0.1", false).unwrap_err();
        assert!(matches!(e, Error::Minisign(_)), "{e:?}");
    }
}
