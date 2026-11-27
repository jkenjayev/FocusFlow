//! File access to an Obsidian vault the user picked. Every path from the UI is confined to
//! that vault: relative paths only, no `..`, no hidden files, only `.md`, symlinks never
//! followed outside, sizes capped, and writes are atomic (temp file + rename).

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const MAX_NOTE_BYTES: u64 = 256 * 1024;
const MAX_FILES: usize = 50_000;
const MAX_DEPTH: usize = 6;
const MAX_REL_LEN: usize = 300;

#[derive(Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub exists: bool,
    pub is_dir: bool,
    pub has_obsidian: bool,
}

#[derive(Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultFile {
    pub rel: String,
    pub modified_ms: u64,
}

pub fn check(root: &str) -> VaultStatus {
    let p = Path::new(root);
    let is_dir = p.is_absolute() && p.is_dir();
    VaultStatus { exists: p.exists(), is_dir, has_obsidian: is_dir && p.join(".obsidian").is_dir() }
}

fn canonical_root(root: &str) -> Result<PathBuf, String> {
    let p = Path::new(root);
    if !p.is_absolute() {
        return Err("vault path must be absolute".into());
    }
    let c = fs::canonicalize(p).map_err(|_| "vault folder not found".to_string())?;
    if c.is_dir() { Ok(c) } else { Err("vault path is not a folder".into()) }
}

/// A relative path made only of plain segments. `md_only` adds the `.md` requirement for files.
pub fn validate_rel(rel: &str, md_only: bool) -> Result<(), String> {
    if rel.is_empty() || rel.len() > MAX_REL_LEN || rel.starts_with('/') || rel.contains('\\') || rel.contains('\0') {
        return Err("invalid vault path".into());
    }
    for seg in rel.split('/') {
        let bad = seg.is_empty()
            || seg == "."
            || seg == ".."
            || seg.starts_with('.')
            || seg.len() > 120
            || seg.chars().any(|c| c.is_control() || c == ':');
        if bad {
            return Err("invalid vault path".into());
        }
    }
    if md_only && !rel.ends_with(".md") {
        return Err("only .md notes are allowed".into());
    }
    Ok(())
}

/// Joins and checks that the real location (after resolving symlinks) is still inside the vault.
fn confine(root: &Path, full: &Path) -> Result<(), String> {
    // The target may not exist yet: check its nearest existing ancestor.
    let mut probe = full;
    loop {
        if probe.exists() {
            let real = fs::canonicalize(probe).map_err(|e| e.to_string())?;
            return if real.starts_with(root) { Ok(()) } else { Err("path escapes the vault".into()) };
        }
        match probe.parent() {
            Some(p) => probe = p,
            None => return Err("path escapes the vault".into()),
        }
    }
}

pub fn list(root: &str, dir: &str) -> Result<Vec<VaultFile>, String> {
    validate_rel(dir, false)?;
    let root = canonical_root(root)?;
    let start = root.join(dir);
    if !start.exists() {
        return Ok(Vec::new());
    }
    confine(&root, &start)?;
    let mut out = Vec::new();
    walk(&start, dir.to_string(), 0, &mut out)?;
    Ok(out)
}

fn walk(path: &Path, rel: String, depth: usize, out: &mut Vec<VaultFile>) -> Result<(), String> {
    if depth > MAX_DEPTH {
        return Ok(());
    }
    let entries = match fs::read_dir(path) {
        Ok(e) => e,
        Err(_) => return Ok(()),
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_FILES {
            return Ok(());
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let Ok(ft) = entry.file_type() else { continue };
        if ft.is_symlink() {
            continue; // never follow links
        }
        let child_rel = format!("{rel}/{name}");
        if ft.is_dir() {
            walk(&entry.path(), child_rel, depth + 1, out)?;
        } else if ft.is_file() && name.ends_with(".md") {
            let ms = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(VaultFile { rel: child_rel, modified_ms: ms });
        }
    }
    Ok(())
}

pub fn read(root: &str, rel: &str) -> Result<String, String> {
    validate_rel(rel, true)?;
    let root = canonical_root(root)?;
    let full = root.join(rel);
    confine(&root, &full)?;
    let meta = fs::metadata(&full).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > MAX_NOTE_BYTES {
        return Err("note is not readable".into());
    }
    fs::read_to_string(&full).map_err(|e| e.to_string())
}

pub fn write(root: &str, rel: &str, content: &str) -> Result<(), String> {
    validate_rel(rel, true)?;
    if content.len() as u64 > MAX_NOTE_BYTES {
        return Err("note too large".into());
    }
    let root = canonical_root(root)?;
    let full = root.join(rel);
    // Creating folders first, then re-checking, so a symlinked folder cannot redirect the write.
    let parent = full.parent().ok_or("invalid vault path")?;
    confine(&root, parent)?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    confine(&root, parent)?;
    if full.exists() {
        confine(&root, &full)?;
        if fs::symlink_metadata(&full).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
            return Err("refusing to write through a link".into());
        }
    }
    let name = full.file_name().and_then(|n| n.to_str()).ok_or("invalid vault path")?;
    let tmp = parent.join(format!(".{name}.tmp"));
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &full).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("focusflow-vault-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join(".obsidian")).unwrap();
        fs::canonicalize(&d).unwrap()
    }

    fn s(p: &Path) -> String {
        p.to_string_lossy().to_string()
    }

    #[test]
    fn check_reports_vault_state() {
        let v = vault("check");
        assert_eq!(check(&s(&v)), VaultStatus { exists: true, is_dir: true, has_obsidian: true });
        let plain = v.join("plain");
        fs::create_dir_all(&plain).unwrap();
        assert!(!check(&s(&plain)).has_obsidian);
        assert_eq!(check("/definitely/not/here"), VaultStatus { exists: false, is_dir: false, has_obsidian: false });
        assert!(!check("relative/path").is_dir);
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn rejects_unsafe_relative_paths() {
        for bad in [
            "", "/etc/passwd.md", "../x.md", "a/../../x.md", "a//b.md", "./a.md", "a/./b.md", ".hidden/x.md", "a/.x.md",
            "a\\b.md", "a/b:c.md", "x.txt", "a/b\0.md", &"a/".repeat(200),
        ] {
            assert!(validate_rel(bad, true).is_err(), "{bad:?} should be rejected");
        }
        for good in ["FocusFlow/Sessions/2026-03-15/1000 Focus ab12cd34.md", "FocusFlow/Liked quotes.md", "Папка/заметка.md"] {
            assert!(validate_rel(good, true).is_ok(), "{good:?}");
        }
        assert!(validate_rel("FocusFlow/Sessions", false).is_ok());
        assert!(validate_rel("FocusFlow/../x", false).is_err());
    }

    #[test]
    fn write_then_read_creates_folders_and_overwrites_atomically() {
        let v = vault("rw");
        let rel = "FocusFlow/Sessions/2026-03-15/1000 Focus a.md";
        write(&s(&v), rel, "one").unwrap();
        assert_eq!(read(&s(&v), rel).unwrap(), "one");
        write(&s(&v), rel, "two").unwrap();
        assert_eq!(read(&s(&v), rel).unwrap(), "two");
        let leftovers: Vec<_> = fs::read_dir(v.join("FocusFlow/Sessions/2026-03-15")).unwrap().flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
        assert_eq!(leftovers, vec!["1000 Focus a.md"], "no temp file may remain");
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn unicode_notes_roundtrip() {
        let v = vault("uni");
        write(&s(&v), "FocusFlow/Заметка.md", "Грамматика · 文法").unwrap();
        assert_eq!(read(&s(&v), "FocusFlow/Заметка.md").unwrap(), "Грамматика · 文法");
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn list_returns_only_markdown_with_modification_times_and_skips_hidden() {
        let v = vault("list");
        write(&s(&v), "FocusFlow/Sessions/d1/a.md", "a").unwrap();
        write(&s(&v), "FocusFlow/Sessions/d2/b.md", "b").unwrap();
        fs::write(v.join("FocusFlow/Sessions/d1/notes.txt"), "x").unwrap();
        fs::write(v.join("FocusFlow/Sessions/.hidden.md"), "x").unwrap();
        fs::create_dir_all(v.join("FocusFlow/Sessions/.trash")).unwrap();
        fs::write(v.join("FocusFlow/Sessions/.trash/c.md"), "x").unwrap();
        let mut files = list(&s(&v), "FocusFlow/Sessions").unwrap();
        files.sort_by(|a, b| a.rel.cmp(&b.rel));
        assert_eq!(files.iter().map(|f| f.rel.as_str()).collect::<Vec<_>>(), vec!["FocusFlow/Sessions/d1/a.md", "FocusFlow/Sessions/d2/b.md"]);
        assert!(files.iter().all(|f| f.modified_ms > 1_600_000_000_000));
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn listing_a_missing_folder_is_empty_not_an_error() {
        let v = vault("missing");
        assert_eq!(list(&s(&v), "FocusFlow/Sessions").unwrap(), vec![]);
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn relative_or_missing_vault_roots_are_rejected() {
        assert!(list("relative", "x").is_err());
        assert!(read("/definitely/not/here", "a.md").is_err());
        assert!(write("", "a.md", "x").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_symlinked_folder_cannot_redirect_reads_or_writes_outside_the_vault() {
        let v = vault("link");
        let outside = std::env::temp_dir().join(format!("focusflow-outside-{}", std::process::id()));
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.md"), "secret").unwrap();
        std::os::unix::fs::symlink(&outside, v.join("FocusFlow")).unwrap();

        assert!(write(&s(&v), "FocusFlow/evil.md", "x").is_err());
        assert!(!outside.join("evil.md").exists());
        assert!(read(&s(&v), "FocusFlow/secret.md").is_err());
        assert!(list(&s(&v), "FocusFlow").is_err());
        fs::remove_dir_all(&outside).unwrap();
        fs::remove_dir_all(&v).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_symlinked_note_is_not_followed_in_listings_nor_written_through() {
        let v = vault("linkfile");
        write(&s(&v), "FocusFlow/Sessions/real.md", "real").unwrap();
        let outside = std::env::temp_dir().join(format!("focusflow-outfile-{}.md", std::process::id()));
        fs::write(&outside, "outside").unwrap();
        std::os::unix::fs::symlink(&outside, v.join("FocusFlow/Sessions/link.md")).unwrap();
        let files = list(&s(&v), "FocusFlow/Sessions").unwrap();
        assert_eq!(files.len(), 1);
        assert!(write(&s(&v), "FocusFlow/Sessions/link.md", "overwrite").is_err());
        assert_eq!(fs::read_to_string(&outside).unwrap(), "outside");
        fs::remove_file(&outside).unwrap();
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn oversized_notes_are_refused() {
        let v = vault("big");
        let big = "x".repeat(MAX_NOTE_BYTES as usize + 1);
        assert!(write(&s(&v), "FocusFlow/big.md", &big).is_err());
        fs::create_dir_all(v.join("FocusFlow")).unwrap();
        fs::write(v.join("FocusFlow/huge.md"), &big).unwrap();
        assert!(read(&s(&v), "FocusFlow/huge.md").is_err());
        fs::remove_dir_all(&v).unwrap();
    }
}
