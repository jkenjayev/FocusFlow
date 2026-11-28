package com.focusflow.desktop

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class TimerNoticeArgs {
    var title: String = ""
    var text: String = ""
    /** Epoch milliseconds when the running phase ends. 0 when paused. */
    var endsAt: Long = 0
    var paused: Boolean = false
}

/**
 * The Android counterpart of the Mac menu-bar timer.
 * Running: a foreground service keeps the status-bar icon showing the minutes left, and the
 * notification counts down live (system-drawn). Paused: a plain notice with the time left.
 */
@TauriPlugin
class TimerPlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun show(invoke: Invoke) {
        val args = invoke.parseArgs(TimerNoticeArgs::class.java)
        TimerNotification.ensureChannel(activity)
        if (!args.paused && args.endsAt > System.currentTimeMillis()) {
            TimerService.start(activity, args.title, args.text, args.endsAt)
        } else {
            TimerService.stop(activity)
            TimerNotification.manager(activity).notify(
                TimerNotification.NOTIFICATION_ID,
                TimerNotification.build(activity, args.title, args.text, 0, true),
            )
        }
        invoke.resolve()
    }

    @Command
    fun hide(invoke: Invoke) {
        TimerService.stop(activity)
        TimerNotification.manager(activity).cancel(TimerNotification.NOTIFICATION_ID)
        invoke.resolve()
    }
}
