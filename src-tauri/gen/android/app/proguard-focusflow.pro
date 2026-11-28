# FocusFlow: classes Tauri / Android load by name must survive code shrinking in release builds.
-keep class com.focusflow.desktop.** { *; }
-keepclassmembers class * {
    @app.tauri.annotation.Command *;
}
-keep @app.tauri.annotation.TauriPlugin class * { *; }
-keep @app.tauri.annotation.InvokeArg class * { *; }
