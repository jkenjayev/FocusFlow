package com.focusflow.desktop

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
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
    // The Live Update (see timerShowArgs in src/platform/android.ts). All optional.
    var kind: String = "focus"
    var theme: String = "aurora"
    var plannedSeconds: Int = 0
    var remainingMs: Long = 0
    var segmentKinds: Array<String> = emptyArray()
    var segmentSeconds: IntArray = IntArray(0)
    var index: Int = 0
    var toggleLabel: String = ""
    var skipLabel: String = ""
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

@InvokeArg
class WatchArgs {
    var on: Boolean = false
}

@InvokeArg
class SilenceArgs {
    var on: Boolean = false
    /** Epoch milliseconds when the focus block ends. 0 = unknown. */
    var until: Long = 0
}

@InvokeArg
class HoldArgs {
    /** Epoch milliseconds when the running phase ends. 0 = nothing runs. */
    var until: Long = 0
}

/**
 * The Android counterpart of the Mac menu-bar timer.
 * Running: a foreground service keeps the status-bar icon showing the minutes left, and the
 * notification counts down live (system-drawn). Paused: a plain notice with the time left.
 */
@TauriPlugin
class TimerPlugin(private val activity: Activity) : Plugin(activity) {
    companion object {
        @Volatile private var instance: TimerPlugin? = null

        /** Hands a Live Update button press to the app. False when the app's engine is not running. */
        fun emit(id: String): Boolean {
            val plugin = instance ?: return false
            val payload = app.tauri.plugin.JSObject()
            payload.put("id", id)
            plugin.trigger("action", payload)
            return true
        }

        /** Labels and lengths are shown on the lock screen: keep them short and sane. */
        private fun clip(text: String, max: Int = 40): String = if (text.length <= max) text else text.take(max)
    }

    private val faceDown = FaceDownSensor(activity) { down, at ->
        val payload = app.tauri.plugin.JSObject()
        payload.put("posture", if (down) "down" else "up")
        payload.put("at", at)
        trigger("posture", payload)
    }

    init {
        instance = this
        // The app may have been closed in the middle of a silent block.
        Silence.stopIfOver(activity)
    }

    override fun onPause(activity: AppCompatActivity) = faceDown.setVisible(false)
    override fun onResume(activity: AppCompatActivity) = faceDown.setVisible(true)
    override fun onDestroy(activity: AppCompatActivity) = faceDown.close()

    /** Start or stop noticing that the phone is laid face down or picked up (event "posture"). */
    @Command
    fun watchPosture(invoke: Invoke) {
        val on = invoke.parseArgs(WatchArgs::class.java).on
        activity.runOnUiThread { faceDown.setEnabled(on) }
        invoke.resolve()
    }

    /** Keep a phone that lies face down awake, with its screen dark, until the phase ends. */
    @Command
    fun holdPosture(invoke: Invoke) {
        val until = invoke.parseArgs(HoldArgs::class.java).until
        activity.runOnUiThread { faceDown.hold(until) }
        invoke.resolve()
    }

    @Command
    fun silenceAccess(invoke: Invoke) {
        val result = app.tauri.plugin.JSObject()
        result.put("granted", Silence.allowed(activity))
        invoke.resolve(result)
    }

    @Command
    fun silenceSettings(invoke: Invoke) {
        try {
            activity.startActivity(Silence.settingsIntent())
            invoke.resolve()
        } catch (e: android.content.ActivityNotFoundException) {
            invoke.reject("This phone has no Do Not Disturb settings")
        }
    }

    /** Do Not Disturb for a focus block, on or off. Rejected when the user has not allowed it. */
    @Command
    fun silence(invoke: Invoke) {
        val args = invoke.parseArgs(SilenceArgs::class.java)
        if (!args.on) Silence.stop(activity)
        else if (!Silence.start(activity, args.until)) return invoke.reject("not allowed")
        invoke.resolve()
    }

    @Command
    fun show(invoke: Invoke) {
        val args = invoke.parseArgs(TimerNoticeArgs::class.java)
        val count = minOf(args.segmentKinds.size, args.segmentSeconds.size, 24)
        TimerNotification.spec = LiveSpec(
            kind = args.kind,
            theme = args.theme,
            plannedSeconds = args.plannedSeconds.coerceIn(0, 24 * 3600),
            remainingMs = args.remainingMs.coerceIn(0, 24 * 3600_000L),
            segmentKinds = args.segmentKinds.take(count),
            segmentSeconds = args.segmentSeconds.take(count).map { it.coerceIn(1, 24 * 3600) },
            index = args.index,
            toggleLabel = clip(args.toggleLabel),
            skipLabel = clip(args.skipLabel),
        )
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

    /**
     * Status-bar and navigation-bar heights in CSS pixels. The app is drawn edge to edge and Android's
     * web view does not fill in `env(safe-area-inset-*)`, so the page asks here and pads itself.
     */
    @Command
    fun insets(invoke: Invoke) {
        val result = app.tauri.plugin.JSObject()
        val view = activity.window.decorView
        val bars = ViewCompat.getRootWindowInsets(view)?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val density = activity.resources.displayMetrics.density.takeIf { it > 0f } ?: 1f
        result.put("top", ((bars?.top ?: 0) / density).toDouble())
        result.put("bottom", ((bars?.bottom ?: 0) / density).toDouble())
        invoke.resolve(result)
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
