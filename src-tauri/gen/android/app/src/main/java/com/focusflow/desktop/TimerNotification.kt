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
import android.os.Build
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.core.graphics.drawable.IconCompat
import kotlin.math.ceil
import kotlin.math.max

/**
 * The running-timer notification. The status bar can only show a small icon (not text), so the
 * icon itself is drawn with the minutes left ("24"); the notification body counts down live with a
 * system-drawn chronometer. Android 16 can promote it to a status-bar chip showing the full time.
 */
object TimerNotification {
    const val CHANNEL_ID = "focusflow-timer-live"
    const val NOTIFICATION_ID = 7002

    fun manager(context: Context): NotificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Running timer", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Live countdown while a focus block or break is running"
                setShowBadge(false)
            }
            manager(context).createNotificationChannel(channel)
        }
    }

    /** Whole minutes left, rounded up (24:01 shows 25, 0:30 shows 1), never negative. */
    fun minutesLeft(endsAt: Long, now: Long = System.currentTimeMillis()): Int =
        max(0.0, ceil((endsAt - now) / 60000.0)).toInt()

    /** White digits on a transparent square: status-bar icons are alpha masks. */
    fun numberIcon(minutes: Int): IconCompat {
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
        return IconCompat.createWithBitmap(bitmap)
    }

    private fun openApp(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    fun build(context: Context, title: String, text: String, endsAt: Long, paused: Boolean): Notification {
        val running = !paused && endsAt > 0
        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openApp(context))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        if (running) {
            builder.setSmallIcon(numberIcon(minutesLeft(endsAt)))
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setWhen(endsAt)
            if (Build.VERSION.SDK_INT >= 36) {
                builder.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) })
            }
        } else {
            builder.setSmallIcon(R.drawable.ic_stat_timer).setShowWhen(false)
        }
        return builder.build()
    }
}
