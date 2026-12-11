package com.focusflow.desktop

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.graphics.drawable.IconCompat
import com.focusflow.desktop.widget.Palette
import kotlin.math.ceil
import kotlin.math.max

/**
 * The running-timer notification: FocusFlow's Live Update.
 *
 * Android 16+ (API 36): a promoted progress notification. The lock screen and the shade show the whole
 * focus cycle as coloured segments (focus, breaks, long break) with a tracker at "now", a live
 * countdown, and Pause/Resume and Skip buttons; the status bar shows a chip with the minutes left.
 * Older versions: the same countdown with a plain progress bar and the same buttons. The small icon is
 * always drawn with the minutes left ("24"), since a status-bar icon cannot hold text otherwise.
 */
object TimerNotification {
    const val CHANNEL_ID = "focusflow-timer-live"
    const val NOTIFICATION_ID = 7002
    /** Refresh period for the progress tracker (the countdown text runs by itself). */
    const val PROGRESS_REFRESH_MS = 15_000L

    /** The latest Live Update the app asked for. Kept in memory so the service can redraw it. */
    @Volatile var spec: LiveSpec = LiveSpec()

    fun manager(context: Context): NotificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Running timer", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Live countdown while a focus block or break is running"
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            manager(context).createNotificationChannel(channel)
        }
    }

    /** Whole minutes left, rounded up (24:01 shows 25, 0:30 shows 1), never negative. */
    fun minutesLeft(endsAt: Long, now: Long = System.currentTimeMillis()): Int =
        max(0.0, ceil((endsAt - now) / 60000.0)).toInt()

    /** White digits on a transparent square: status-bar icons are alpha masks. */
    fun numberBitmap(minutes: Int): Bitmap {
        val size = 96
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val text = minutes.coerceIn(0, 999).toString()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
            textSize = when (text.length) { 1 -> 84f; 2 -> 72f; else -> 54f }
        }
        val y = size / 2f - (paint.descent() + paint.ascent()) / 2f
        canvas.drawText(text, size / 2f, y, paint)
        return bitmap
    }

    fun numberIcon(minutes: Int): IconCompat = IconCompat.createWithBitmap(numberBitmap(minutes))

    private fun openApp(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /** A button press goes to [TimerActionReceiver], which hands it to the app. Explicit and immutable. */
    private fun action(context: Context, id: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, TimerActionReceiver::class.java)
            .setAction(TimerActionReceiver.ACTION)
            .putExtra(TimerActionReceiver.EXTRA_ID, id)
        return PendingIntent.getBroadcast(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    fun build(context: Context, title: String, text: String, endsAt: Long, paused: Boolean, now: Long = System.currentTimeMillis()): Notification {
        val s = spec
        return if (Build.VERSION.SDK_INT >= 36 && s.hasTrack) buildLive(context, title, text, endsAt, paused, s, now)
        else buildCompat(context, title, text, endsAt, paused, s, now)
    }

    @RequiresApi(36)
    private fun buildLive(context: Context, title: String, text: String, endsAt: Long, paused: Boolean, s: LiveSpec, now: Long): Notification {
        val running = !paused && endsAt > now
        val accent = Palette.accent(s.theme, s.kind)
        val style = Notification.ProgressStyle()
            .setStyledByProgress(true)
            .setProgressSegments(
                s.segmentKinds.indices.map { i ->
                    Notification.ProgressStyle.Segment(max(1, s.segmentSeconds[i])).setColor(Palette.accent(s.theme, s.segmentKinds[i]))
                },
            )
            .setProgress(LiveLogic.position(s, endsAt, paused, now))
            .setProgressTrackerIcon(Icon.createWithResource(context, R.drawable.ic_live_tracker))
        val builder = Notification.Builder(context, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openApp(context))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColor(accent)
            .setStyle(style)
            .addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
        if (running) {
            builder.setSmallIcon(Icon.createWithBitmap(numberBitmap(minutesLeft(endsAt, now))))
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setWhen(endsAt)
                .setShortCriticalText(LiveLogic.chipText(endsAt - now))
        } else {
            builder.setSmallIcon(R.drawable.ic_stat_timer).setShowWhen(false)
        }
        if (s.toggleLabel.isNotEmpty()) {
            val icon = Icon.createWithResource(context, if (running) R.drawable.ic_action_pause else R.drawable.ic_action_play)
            builder.addAction(Notification.Action.Builder(icon, s.toggleLabel, action(context, "toggle", 1)).build())
        }
        if (s.skipLabel.isNotEmpty()) {
            builder.addAction(Notification.Action.Builder(Icon.createWithResource(context, R.drawable.ic_action_skip), s.skipLabel, action(context, "skip", 2)).build())
        }
        return builder.build()
    }

    private fun buildCompat(context: Context, title: String, text: String, endsAt: Long, paused: Boolean, s: LiveSpec, now: Long): Notification {
        val running = !paused && endsAt > now
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openApp(context))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setColor(Palette.accent(s.theme, s.kind))
        if (s.plannedSeconds > 0 || s.hasTrack) {
            builder.setProgress(s.totalSeconds, LiveLogic.position(s, endsAt, paused, now), false)
        }
        if (running) {
            builder.setSmallIcon(numberIcon(minutesLeft(endsAt, now)))
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setWhen(endsAt)
        } else {
            builder.setSmallIcon(R.drawable.ic_stat_timer).setShowWhen(false)
        }
        if (s.toggleLabel.isNotEmpty()) {
            builder.addAction(if (running) R.drawable.ic_action_pause else R.drawable.ic_action_play, s.toggleLabel, action(context, "toggle", 1))
        }
        if (s.skipLabel.isNotEmpty()) {
            builder.addAction(R.drawable.ic_action_skip, s.skipLabel, action(context, "skip", 2))
        }
        return builder.build()
    }
}
