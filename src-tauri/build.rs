/// macOS: compiles the tiny Swift bridge (`macos-widget/Bridge.swift`) that lets the app ask WidgetKit to
/// redraw the widgets, and links it in. Without Xcode's command-line tools the app still builds; the
/// widgets then refresh on their own schedule instead of the moment something changes.
fn build_widget_bridge() {
    use std::{env, path::PathBuf, process::Command};
    println!("cargo:rustc-check-cfg=cfg(ff_widget_bridge)");
    println!("cargo:rerun-if-changed=../macos-widget/Bridge.swift");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("macos") {
        return;
    }
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
        Ok("aarch64") => "arm64",
        Ok("x86_64") => "x86_64",
        _ => return,
    };
    let out = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR"));
    let lib = out.join("libffwidget.a");
    let sdk = Command::new("xcrun").args(["--show-sdk-path"]).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    let built = Command::new("xcrun")
        .args(["swiftc", "-emit-library", "-static", "-parse-as-library", "-O", "-target", &format!("{arch}-apple-macos11.0"), "-module-name", "FFWidgetBridge", "-runtime-compatibility-version", "none", "-Xfrontend", "-disable-autolinking-runtime-compatibility-concurrency", "../macos-widget/Bridge.swift", "-o"])
        .arg(&lib)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if !built {
        println!("cargo:warning=Swift widget bridge not built (needs Xcode command-line tools): widgets refresh on their own schedule");
        return;
    }
    println!("cargo:rustc-cfg=ff_widget_bridge");
    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-lib=static=ffwidget");
    if let Some(sdk) = sdk {
        println!("cargo:rustc-link-search=native={sdk}/usr/lib/swift");
    }
    println!("cargo:rustc-link-search=native=/usr/lib/swift");
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
    println!("cargo:rustc-link-lib=framework=WidgetKit");
}

/// Android 15+ devices may use 16 KB memory pages, and Google Play requires native libraries aligned
/// for them; otherwise the app runs in "page size compatibility mode" and warns on launch. NDK r28+
/// aligns by default, r27 needs the flag. Set here rather than in `.cargo/config.toml`, because the
/// Tauri CLI sets RUSTFLAGS, which makes cargo ignore target rustflags from config files.
fn align_android_pages() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384");
    }
}

/// iOS: builds the Swift side of the `timer` plugin (`ios-timer/`, the Live Activity and widget data)
/// and links it in, the way Tauri plugins do: Tauri's Swift API is copied next to the package first.
#[cfg(target_os = "macos")]
fn link_ios_timer() {
    use std::path::{Path, PathBuf};
    println!("cargo:rerun-if-changed=ios-timer/Package.swift");
    println!("cargo:rerun-if-changed=ios-timer/Sources");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("ios") {
        return;
    }
    fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
        std::fs::create_dir_all(to)?;
        for entry in std::fs::read_dir(from)? {
            let entry = entry?;
            let name = entry.file_name();
            if [".build", "Package.resolved", "Tests"].iter().any(|skip| name == *skip) {
                continue;
            }
            let target = to.join(&name);
            if entry.file_type()?.is_dir() {
                copy_dir(&entry.path(), &target)?;
            } else {
                std::fs::copy(entry.path(), target)?;
            }
        }
        Ok(())
    }
    let api = std::env::var("DEP_TAURI_IOS_LIBRARY_PATH").expect("DEP_TAURI_IOS_LIBRARY_PATH (tauri must be a dependency)");
    let pkg = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR")).join("ios-timer");
    let dest = pkg.join(".tauri").join("tauri-api");
    let _ = std::fs::remove_dir_all(&dest);
    copy_dir(Path::new(&api), &dest).expect("copy Tauri's Swift API into ios-timer/.tauri");
    tauri_utils::build::link_apple_library("ff-timer", &pkg);
}
#[cfg(not(target_os = "macos"))]
fn link_ios_timer() {}

fn main() {
    build_widget_bridge();
    align_android_pages();
    link_ios_timer();
    // The `timer` plugin lives in Kotlin on Android and Swift on iOS; its commands still need permissions.
    tauri_build::try_build(
        tauri_build::Attributes::new().plugin(
            "timer",
            tauri_build::InlinedPlugin::new()
                .commands(&["show", "hide", "widget", "pinWidget", "insets", "watchPosture", "holdPosture", "silenceAccess", "silenceSettings", "silence", "registerListener", "remove_listener"])
                .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
        ),
    )
    .expect("failed to run tauri-build");
}
