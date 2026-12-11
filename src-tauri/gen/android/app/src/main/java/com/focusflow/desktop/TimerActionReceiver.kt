package com.focusflow.desktop

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * The Live Update's buttons (Pause / Resume, Skip). Not exported: only this app's own notification can
 * reach it. The press goes to the app's timer engine (in the web view) as the same action the Mac menu
 * bar sends. The buttons only exist while the timer's foreground service keeps the app alive; if the
 * engine is gone anyway, the press is dropped (Android 12+ forbids opening an activity from here).
 */
class TimerActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION = "com.focusflow.desktop.TIMER_ACTION"
        const val EXTRA_ID = "id"
        /** The only actions a notification button may send. */
        val ALLOWED = setOf("toggle", "skip")
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return
        val id = intent.getStringExtra(EXTRA_ID) ?: return
        if (id !in ALLOWED) return
        TimerPlugin.emit(id)
    }
}
