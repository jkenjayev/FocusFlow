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

fn main() {
    build_widget_bridge();
    align_android_pages();
    // The `timer` plugin lives in Kotlin on Android; its commands still need permissions.
    tauri_build::try_build(
        tauri_build::Attributes::new().plugin(
            "timer",
            tauri_build::InlinedPlugin::new()
                .commands(&["show", "hide", "widget", "pinWidget", "insets", "registerListener", "remove_listener"])
                .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
        ),
    )
    .expect("failed to run tauri-build");
}
