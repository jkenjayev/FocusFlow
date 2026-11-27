//! Notion token in the macOS Keychain. It is never written to disk files or logged.

const SERVICE: &str = "com.focusflow.desktop";
const ACCOUNT: &str = "notion-token";

/// Notion tokens are short; this stops accidental huge pastes.
pub fn validate_token(token: &str) -> Result<String, String> {
    let t = token.trim();
    if t.is_empty() || t.len() > 512 || t.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("That does not look like a Notion token.".into());
    }
    Ok(t.to_string())
}

#[cfg(target_os = "macos")]
fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
pub fn set(token: &str) -> Result<(), String> {
    let t = validate_token(token)?;
    entry()?.set_password(&t).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
pub fn get() -> Result<Option<String>, String> {
    match entry()?.get_password() {
        Ok(p) => Ok(Some(p)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(target_os = "macos")]
pub fn delete() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

// Other platforms get their own secure store in later phases (Windows Credential
// Manager, libsecret). Until then they fail loudly instead of storing in plain text.
#[cfg(not(target_os = "macos"))]
pub fn set(_token: &str) -> Result<(), String> {
    Err("Secure storage is not implemented on this platform yet".into())
}
#[cfg(not(target_os = "macos"))]
pub fn get() -> Result<Option<String>, String> {
    Ok(None)
}
#[cfg(not(target_os = "macos"))]
pub fn delete() -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::validate_token;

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
}
