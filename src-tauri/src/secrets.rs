//! The Notion token.
//! * macOS and iOS: the Keychain (never written to a file).
//! * Android: a file in the app's private storage (unreadable to other apps, removed on uninstall).
//!   Hardening to the Android Keystore is a planned follow-up.
//! * Other platforms: refuse, rather than silently store a secret in plain text.

use std::path::Path;

const SERVICE: &str = "com.focusflow.desktop";
const ACCOUNT: &str = "notion-token";
#[cfg(any(target_os = "android", test))]
const FILE: &str = "notion.token";

/// Notion tokens are short; this stops accidental huge pastes.
pub fn validate_token(token: &str) -> Result<String, String> {
    let t = token.trim();
    if t.is_empty() || t.len() > 512 || t.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("That does not look like a Notion token.".into());
    }
    Ok(t.to_string())
}

// ---- file store (Android) ---------------------------------------------------------------

#[cfg(any(target_os = "android", test))]
fn file_set(dir: &Path, token: &str) -> Result<(), String> {
    use std::io::Write;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!(".{FILE}.tmp"));
    {
        let mut f = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(token.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, dir.join(FILE)).map_err(|e| e.to_string())
}

#[cfg(any(target_os = "android", test))]
fn file_get(dir: &Path) -> Result<Option<String>, String> {
    match std::fs::read_to_string(dir.join(FILE)) {
        Ok(s) if !s.trim().is_empty() => Ok(Some(s.trim().to_string())),
        Ok(_) => Ok(None),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(any(target_os = "android", test))]
fn file_delete(dir: &Path) -> Result<(), String> {
    match std::fs::remove_file(dir.join(FILE)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

// ---- public API -----------------------------------------------------------------------------

#[cfg(any(target_os = "macos", target_os = "ios"))]
fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn set(_dir: &Path, token: &str) -> Result<(), String> {
    let t = validate_token(token)?;
    entry()?.set_password(&t).map_err(|e| e.to_string())
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn get(_dir: &Path) -> Result<Option<String>, String> {
    match entry()?.get_password() {
        Ok(p) => Ok(Some(p)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn delete(_dir: &Path) -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(target_os = "android")]
pub fn set(dir: &Path, token: &str) -> Result<(), String> {
    file_set(dir, &validate_token(token)?)
}
#[cfg(target_os = "android")]
pub fn get(dir: &Path) -> Result<Option<String>, String> {
    file_get(dir)
}
#[cfg(target_os = "android")]
pub fn delete(dir: &Path) -> Result<(), String> {
    file_delete(dir)
}

#[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
pub fn set(_dir: &Path, _token: &str) -> Result<(), String> {
    Err("Secure storage is not implemented on this platform yet".into())
}
#[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
pub fn get(_dir: &Path) -> Result<Option<String>, String> {
    Ok(None)
}
#[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
pub fn delete(_dir: &Path) -> Result<(), String> {
    Ok(())
}

#[allow(dead_code)]
const _KEYCHAIN_NAMES: (&str, &str) = (SERVICE, ACCOUNT);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_and_trims_normal_tokens() {
        assert_eq!(validate_token("  abc123_DEF  ").unwrap(), "abc123_DEF");
    }

    #[test]
    fn rejects_empty_spaces_control_and_huge() {
        assert!(validate_token("").is_err());
        assert!(validate_token("   ").is_err());
        assert!(validate_token("a b").is_err());
        assert!(validate_token("a\nb").is_err());
        assert!(validate_token(&"x".repeat(513)).is_err());
    }

    fn temp(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("focusflow-secret-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn file_store_round_trip_overwrite_and_delete() {
        let d = temp("rt");
        assert_eq!(file_get(&d).unwrap(), None);
        file_set(&d, "ntn_one").unwrap();
        assert_eq!(file_get(&d).unwrap().as_deref(), Some("ntn_one"));
        file_set(&d, "ntn_two").unwrap();
        assert_eq!(file_get(&d).unwrap().as_deref(), Some("ntn_two"));
        file_delete(&d).unwrap();
        assert_eq!(file_get(&d).unwrap(), None);
        file_delete(&d).unwrap();
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn file_store_is_private_and_leaves_no_temp_file() {
        use std::os::unix::fs::PermissionsExt;
        let d = temp("perm");
        file_set(&d, "ntn_secret").unwrap();
        let mode = std::fs::metadata(d.join("notion.token")).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        let names: Vec<_> = std::fs::read_dir(&d).unwrap().flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
        assert_eq!(names, vec!["notion.token"]);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn an_empty_file_counts_as_no_token() {
        let d = temp("empty");
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("notion.token"), "  \n").unwrap();
        assert_eq!(file_get(&d).unwrap(), None);
        std::fs::remove_dir_all(&d).unwrap();
    }
}
