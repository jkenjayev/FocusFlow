package com.focusflow.desktop

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.content.ContextCompat
import com.focusflow.desktop.widget.WidgetRenderer

/**
 * Keeps the status-bar minutes up to date while a phase runs, even with the app in the background
 * (a foreground service is what lets Android allow the once-a-minute updates). It stops itself when
 * the phase ends; pausing or resetting stops it from the app.
 */
class TimerService : Service() {
    companion object {
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_TEXT = "text"
        private const val EXTRA_ENDS_AT = "endsAt"

        fun start(context: Context, title: String, text: String, endsAt: Long) {
            val intent = Intent(context, TimerService::class.java)
                .putExtra(EXTRA_TITLE, title)
                .putExtra(EXTRA_TEXT, text)
                .putExtra(EXTRA_ENDS_AT, endsAt)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, TimerService::class.java))
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var title = ""
    private var text = ""
    private var endsAt = 0L
    private var shownMinutes = -1
    private var lastWidgetRefresh = 0L
    private var lastProgressRefresh = 0L

    private val tick = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            if (now >= endsAt) {
                // One last redraw so the widget says "Time's up" instead of counting below zero.
                WidgetRenderer.updateAll(this@TimerService, now)
                Silence.stopIfOver(this@TimerService, now)
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return
            }
            // Keep the widgets' progress ring moving while the app is in the background.
            if (now - lastWidgetRefresh >= 15_000) {
                lastWidgetRefresh = now
                WidgetRenderer.updateAll(this@TimerService, now)
            }
            val minutes = TimerNotification.minutesLeft(endsAt)
            // Redraw when the minute changes (status-bar icon, chip) and every few seconds so the
            // Live Update's tracker keeps moving along the cycle bar.
            if (minutes != shownMinutes || now - lastProgressRefresh >= TimerNotification.PROGRESS_REFRESH_MS) {
                shownMinutes = minutes
                lastProgressRefresh = now
                TimerNotification.manager(this@TimerService)
                    .notify(TimerNotification.NOTIFICATION_ID, TimerNotification.build(this@TimerService, title, text, endsAt, false))
            }
            handler.postDelayed(this, 1000)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        title = intent?.getStringExtra(EXTRA_TITLE) ?: ""
        text = intent?.getStringExtra(EXTRA_TEXT) ?: ""
        endsAt = intent?.getLongExtra(EXTRA_ENDS_AT, 0L) ?: 0L
        if (endsAt <= System.currentTimeMillis()) {
            stopSelf()
            return START_NOT_STICKY
        }
        TimerNotification.ensureChannel(this)
        val notification = TimerNotification.build(this, title, text, endsAt, false)
        shownMinutes = TimerNotification.minutesLeft(endsAt)
        lastProgressRefresh = System.currentTimeMillis()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(TimerNotification.NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(TimerNotification.NOTIFICATION_ID, notification)
        }
        handler.removeCallbacks(tick)
        handler.postDelayed(tick, 1000)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        // Leave the notification in place: the app replaces it (e.g. with the paused notice) or cancels it.
        stopForeground(STOP_FOREGROUND_DETACH)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
