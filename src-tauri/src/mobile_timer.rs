//! Registers the native `timer` plugin: `TimerPlugin.kt` on Android, `ios-timer/` (Swift) on iOS.
//! It shows the running timer live (Android Live Update; iOS Live Activity on the lock screen and
//! in the Dynamic Island) and feeds the home-screen widgets. The commands are implemented natively.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::Runtime;

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_ff_timer);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("timer")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("com.focusflow.desktop", "TimerPlugin")?;
            #[cfg(target_os = "ios")]
            _api.register_ios_plugin(init_plugin_ff_timer)?;
            Ok(())
        })
        .build()
}
