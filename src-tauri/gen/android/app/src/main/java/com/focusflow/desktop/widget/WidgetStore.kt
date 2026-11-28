package com.focusflow.desktop.widget

import android.content.Context
import org.json.JSONObject

/** Keeps the app's latest summary so the widgets can draw themselves even when the app is closed. */
object WidgetStore {
    private const val PREFS = "focusflow_widget"
    private const val KEY = "state"

    fun save(context: Context, json: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
    }

    fun load(context: Context): WidgetState? {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
        return parse(raw)
    }

    /** Tolerant parser: a missing or wrong-typed field falls back to its default, bad JSON gives null. */
    fun parse(raw: String): WidgetState? = try {
        val o = JSONObject(raw)
        val d = WidgetState()
        WidgetState(
            kind = o.optString("kind", d.kind).takeIf { it in setOf("focus", "shortBreak", "longBreak") } ?: d.kind,
            status = o.optString("status", d.status).takeIf { it in setOf("idle", "running", "paused") } ?: d.status,
            endsAt = if (o.isNull("endsAt")) 0L else o.optLong("endsAt", 0L),
            remainingMs = o.optLong("remainingMs", d.remainingMs),
            plannedSeconds = o.optInt("plannedSeconds", d.plannedSeconds),
            theme = o.optString("theme", d.theme),
            lang = o.optString("lang", d.lang).takeIf { it in setOf("en", "ru", "uz") } ?: d.lang,
            sessionsToday = o.optInt("sessionsToday", d.sessionsToday),
            goal = o.optInt("goal", d.goal),
            skippedToday = o.optInt("skippedToday", d.skippedToday),
            cycleDone = o.optInt("cycleDone", d.cycleDone),
            cycleLength = o.optInt("cycleLength", d.cycleLength),
            focusMinutesToday = o.optInt("focusMinutesToday", d.focusMinutesToday),
            streakDays = o.optInt("streakDays", d.streakDays),
            blockGoal = o.optString("blockGoal", ""),
            cycleGoal = o.optString("cycleGoal", ""),
            week = parseWeek(o.optJSONObject("week")),
        )
    } catch (e: Exception) {
        null
    }

    /** Seven non-negative minutes (padded or cut), counts clamped; anything unreadable gives an empty week. */
    private fun parseWeek(o: org.json.JSONObject?): Week {
        if (o == null) return Week()
        val arr = o.optJSONArray("days")
        val days = MutableList(7) { 0 }
        if (arr != null) {
            val n = minOf(7, arr.length())
            for (i in 0 until n) days[7 - n + i] = maxOf(0, arr.optInt(arr.length() - n + i, 0))
        }
        return Week(
            days = days,
            minutes = maxOf(0, o.optInt("minutes", 0)),
            sessions = maxOf(0, o.optInt("sessions", 0)),
            skipped = maxOf(0, o.optInt("skipped", 0)),
            completion = o.optInt("completion", 0).coerceIn(0, 100),
        )
    }
}
