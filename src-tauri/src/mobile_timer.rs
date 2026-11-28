//! Registers the native Android plugin (`TimerPlugin.kt`) that shows the running timer as a live
//! countdown notification. The commands (`show`, `hide`) are implemented in Kotlin.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::Runtime;

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("timer")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("com.focusflow.desktop", "TimerPlugin")?;
            Ok(())
        })
        .build()
}
