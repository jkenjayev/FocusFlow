package com.focusflow.desktop

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings

/**
 * "Silence notifications" during a focus block: Android's Do Not Disturb in priority mode, so alarms and
 * the people the user lets through still reach them.
 *
 * It must never stay on by accident. The app lifts it when the block ends or pauses; the timer service
 * lifts it if the web app is asleep; and an alarm lifts it if the whole app was closed. If Do Not Disturb
 * was already on, or the user changes it during the block, it is theirs and is left alone.
 */
object Silence {
    private const val PREFS = "focusflow-silence"
    /** Set only while FocusFlow itself keeps Do Not Disturb on: when it has to end (epoch ms). */
    private const val UNTIL = "until"
    private const val ALERTS_CHANNEL = "focusflow-alerts"
    private const val MAX_MS = 4 * 3600_000L
    private const val SAFETY_MS = 15_000L

    private fun manager(c: Context) = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun allowed(c: Context): Boolean = manager(c).isNotificationPolicyAccessGranted

    fun settingsIntent(): Intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** False when the user has not allowed it. */
    fun start(c: Context, until: Long, now: Long = System.currentTimeMillis()): Boolean {
        if (!allowed(c)) return false
        val ours = prefs(c).contains(UNTIL)
        if (!ours && manager(c).currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL) return true
        val end = if (until > now) minOf(until, now + MAX_MS) else now + MAX_MS
        prefs(c).edit().putLong(UNTIL, end).apply()
        letAlertsThrough(c)
        manager(c).setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        alarms(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end + SAFETY_MS, alarmIntent(c))
        return true
    }

    fun stop(c: Context) {
        if (!prefs(c).contains(UNTIL)) return
        prefs(c).edit().remove(UNTIL).apply()
        alarms(c).cancel(alarmIntent(c))
        if (allowed(c) && manager(c).currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_PRIORITY) {
            manager(c).setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
        }
    }

    /** Ends it if its block is over. Safe to call at any time. */
    fun stopIfOver(c: Context, now: Long = System.currentTimeMillis()) {
        val until = prefs(c).getLong(UNTIL, Long.MAX_VALUE)
        if (now >= until) stop(c)
    }

    /** "Your block is over" must be heard even in Do Not Disturb. */
    private fun letAlertsThrough(c: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val old = manager(c).getNotificationChannel(ALERTS_CHANNEL) ?: return
        if (old.canBypassDnd()) return
        manager(c).createNotificationChannel(
            NotificationChannel(old.id, old.name, old.importance).apply {
                description = old.description
                setBypassDnd(true)
            },
        )
    }

    private fun alarms(c: Context) = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun alarmIntent(c: Context): PendingIntent = PendingIntent.getBroadcast(
        c, 0, Intent(c, SilenceEndReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}

/** The safety alarm. Not exported: only our own alarm reaches it. */
class SilenceEndReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = Silence.stopIfOver(context)
}
