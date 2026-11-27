//! Opens a Notion page in the default browser. The URL is built here from a validated id,
//! so the webview can never make us open an arbitrary address or run a command.

use std::process::Command;

/// Accepts a UUID (with or without hyphens) and returns the 32 lowercase hex digits.
pub fn normalise_page_id(id: &str) -> Result<String, String> {
    let hex: String = id.chars().filter(|c| *c != '-').collect();
    if hex.len() == 32 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(hex.to_ascii_lowercase())
    } else {
        Err("invalid Notion page id".into())
    }
}

pub fn page_url(id: &str) -> Result<String, String> {
    Ok(format!("https://www.notion.so/{}", normalise_page_id(id)?))
}

pub fn open_notion_page(id: &str) -> Result<(), String> {
    let url = page_url(id)?;
    Command::new("/usr/bin/open")
        .arg(&url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_uuid_and_plain_hex() {
        assert_eq!(
            page_url("1429989f-e8ac-4eff-bc8f-57f56486db54").unwrap(),
            "https://www.notion.so/1429989fe8ac4effbc8f57f56486db54"
        );
        assert_eq!(
            page_url("1429989FE8AC4EFFBC8F57F56486DB54").unwrap(),
            "https://www.notion.so/1429989fe8ac4effbc8f57f56486db54"
        );
    }

    #[test]
    fn rejects_anything_that_is_not_an_id() {
        for bad in ["", "abc", "https://evil.example", "../etc", "1429989f e8ac4effbc8f57f56486db5", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz", "1429989fe8ac4effbc8f57f56486db54;rm"] {
            assert!(page_url(bad).is_err(), "{bad:?}");
        }
    }
}
