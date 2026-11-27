//! Atomic file storage in the app data directory (the JS side has no filesystem access).

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

const MAX_BYTES: usize = 20 * 1024 * 1024;

/// Only plain file names: blocks `../`, absolute paths and hidden files.
pub fn validate_name(name: &str) -> Result<(), String> {
    let ok = !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-');
    if ok {
        Ok(())
    } else {
        Err("invalid storage name".into())
    }
}

pub fn write_atomic(dir: &Path, name: &str, contents: &str) -> Result<(), String> {
    validate_name(name)?;
    if contents.len() > MAX_BYTES {
        return Err("value too large".into());
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp: PathBuf = dir.join(format!("{name}.tmp"));
    let target = dir.join(name);
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    }
    fs::rename(&tmp, &target).map_err(|e| e.to_string())
}

pub fn read(dir: &Path, name: &str) -> Result<Option<String>, String> {
    validate_name(name)?;
    match fs::read_to_string(dir.join(name)) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn remove(dir: &Path, name: &str) -> Result<(), String> {
    validate_name(name)?;
    match fs::remove_file(dir.join(name)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("focusflow-test-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn rejects_path_traversal_and_odd_names() {
        for bad in ["", "../x", "a/b", ".hidden", "a b", "x\0y", &"a".repeat(65), "/etc/passwd"] {
            assert!(validate_name(bad).is_err(), "{bad:?} should be rejected");
        }
        for good in ["data.json", "device-settings.json", "a_b-1.txt"] {
            assert!(validate_name(good).is_ok());
        }
    }

    #[test]
    fn write_then_read_roundtrip_and_overwrite() {
        let d = temp_dir("rw");
        write_atomic(&d, "data.json", "{\"a\":1}").unwrap();
        assert_eq!(read(&d, "data.json").unwrap().as_deref(), Some("{\"a\":1}"));
        write_atomic(&d, "data.json", "{\"a\":2}").unwrap();
        assert_eq!(read(&d, "data.json").unwrap().as_deref(), Some("{\"a\":2}"));
        assert!(!d.join("data.json.tmp").exists(), "temp file must not linger");
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn missing_file_is_none_and_remove_is_idempotent() {
        let d = temp_dir("missing");
        assert_eq!(read(&d, "nope.json").unwrap(), None);
        remove(&d, "nope.json").unwrap();
    }

    #[test]
    fn remove_deletes_file() {
        let d = temp_dir("rm");
        write_atomic(&d, "x.json", "1").unwrap();
        remove(&d, "x.json").unwrap();
        assert_eq!(read(&d, "x.json").unwrap(), None);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn refuses_oversized_values() {
        let d = temp_dir("big");
        let big = "x".repeat(MAX_BYTES + 1);
        assert!(write_atomic(&d, "big.json", &big).is_err());
    }
}
