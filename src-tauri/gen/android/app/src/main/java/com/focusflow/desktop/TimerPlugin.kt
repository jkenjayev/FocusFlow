package com.focusflow.desktop

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import com.focusflow.desktop.widget.DashboardWidget
import com.focusflow.desktop.widget.TimerWidget
import com.focusflow.desktop.widget.TodayWidget
import com.focusflow.desktop.widget.WidgetRenderer
import com.focusflow.desktop.widget.WidgetStore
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

@InvokeArg
class WidgetArgs {
    /** The app's summary as JSON (the same one the Mac popover gets). */
    var state: String = ""
}

@InvokeArg
class PinArgs {
    /** "timer", "today" or "dashboard". */
    var kind: String = "timer"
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

    /** The app's latest summary: store it and redraw the home-screen widgets. */
    @Command
    fun widget(invoke: Invoke) {
        val args = invoke.parseArgs(WidgetArgs::class.java)
        if (args.state.isNotEmpty() && args.state.length <= 8000) {
            WidgetStore.save(activity, args.state)
            WidgetRenderer.updateAll(activity)
        }
        invoke.resolve()
    }

    /** Asks the launcher to add a widget to the home screen (the user confirms in a system dialog). */
    @Command
    fun pinWidget(invoke: Invoke) {
        val args = invoke.parseArgs(PinArgs::class.java)
        val mgr = AppWidgetManager.getInstance(activity)
        val target = ComponentName(
            activity,
            when (args.kind) {
                "today" -> TodayWidget::class.java
                "dashboard" -> DashboardWidget::class.java
                else -> TimerWidget::class.java
            },
        )
        val ok = mgr.isRequestPinAppWidgetSupported && mgr.requestPinAppWidget(target, null, null)
        val result = app.tauri.plugin.JSObject()
        result.put("requested", ok)
        invoke.resolve(result)
    }
}
