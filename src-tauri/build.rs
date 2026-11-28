fn main() {
    // The `timer` plugin lives in Kotlin on Android; its commands still need permissions.
    tauri_build::try_build(
        tauri_build::Attributes::new().plugin(
            "timer",
            tauri_build::InlinedPlugin::new()
                .commands(&["show", "hide"])
                .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
        ),
    )
    .expect("failed to run tauri-build");
}
