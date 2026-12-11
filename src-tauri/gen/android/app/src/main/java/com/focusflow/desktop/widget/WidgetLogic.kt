package com.focusflow.desktop.widget

import java.text.DateFormatSymbols
import java.util.Calendar
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The last seven days for the Dashboard widget. `days` are focus minutes, oldest first, today last. */
data class Week(
    val days: List<Int> = List(7) { 0 },
    val minutes: Int = 0,
    val sessions: Int = 0,
    val skipped: Int = 0,
    val completion: Int = 0,
)

/** What the widgets show, taken from the app's summary (the same one the Mac popover gets). No Android classes: unit tested on the JVM. */
data class WidgetState(
    val kind: String = "focus", // focus | shortBreak | longBreak
    val status: String = "idle", // idle | running | paused
    val endsAt: Long = 0L,
    val remainingMs: Long = 0L,
    val plannedSeconds: Int = 1500,
    val theme: String = "aurora",
    val lang: String = "en",
    val sessionsToday: Int = 0,
    val goal: Int = 8,
    val skippedToday: Int = 0,
    val cycleDone: Int = 0,
    val cycleLength: Int = 4,
    val focusMinutesToday: Int = 0,
    val streakDays: Int = 0,
    val blockGoal: String = "",
    val cycleGoal: String = "",
    val week: Week = Week(),
)

/** Accent colours per theme, the same as the app's palettes (ARGB). */
object Palette {
    private val focus = mapOf(
        "aurora" to 0xFF7C5CFF, "ocean" to 0xFF0284C7, "forest" to 0xFF15803D,
        "sunset" to 0xFFEA580C, "rose" to 0xFFE11D48, "graphite" to 0xFF64748B,
    )
    private val short = mapOf(
        "aurora" to 0xFF14B8A6, "ocean" to 0xFF14B8A6, "forest" to 0xFFCA8A04,
        "sunset" to 0xFFDB2777, "rose" to 0xFF0D9488, "graphite" to 0xFF0F766E,
    )
    private val long = mapOf(
        "aurora" to 0xFF38BDF8, "ocean" to 0xFF6366F1, "forest" to 0xFF0E7490,
        "sunset" to 0xFF7C3AED, "rose" to 0xFF4F46E5, "graphite" to 0xFF1D4ED8,
    )

    /** Accent for a phase; an unknown theme or phase falls back to Aurora focus purple. */
    fun accent(theme: String, kind: String): Int {
        val table = when (kind) {
            "shortBreak" -> short
            "longBreak" -> long
            else -> focus
        }
        return (table[theme] ?: table["aurora"]!!).toInt()
    }
}

object WidgetLogic {
    /** The timer shown as running: the app says so and the end time is still ahead. */
    fun isRunning(s: WidgetState, now: Long): Boolean = s.status == "running" && s.endsAt > now

    /** The app said "running" but the time has passed (the app was asleep): show "time's up", never a negative clock. */
    fun isTimeUp(s: WidgetState, now: Long): Boolean = s.status == "running" && s.endsAt in 1..now

    /** Milliseconds left, never negative. */
    fun remainingMs(s: WidgetState, now: Long): Long =
        if (s.status == "running") max(0L, s.endsAt - now) else max(0L, s.remainingMs)

    /** 0..1 of the phase that has passed. */
    fun progress(s: WidgetState, now: Long): Float {
        val total = s.plannedSeconds * 1000L
        if (total <= 0) return 0f
        val left = remainingMs(s, now)
        return min(1f, max(0f, 1f - left.toFloat() / total))
    }

    /** 0..1 of today's goal. */
    fun goalProgress(s: WidgetState): Float =
        if (s.goal <= 0) 0f else min(1f, max(0f, s.sessionsToday.toFloat() / s.goal))

    /** "24:59" or "1:05:00". */
    fun clock(ms: Long): String {
        val total = ceil(max(0L, ms) / 1000.0).toLong()
        val h = total / 3600
        val m = (total % 3600) / 60
        val sec = total % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%02d:%02d".format(m, sec)
    }

    /** "1h 40m", "25m", "0m" (unit letters are localised in the layout, this is the number parts). */
    fun hoursMinutes(totalMinutes: Int): Pair<Int, Int> {
        val t = max(0, totalMinutes)
        return Pair(t / 60, t % 60)
    }

    /** Cycle dots: done "●", the one in progress "◉", the rest "○". Breaks show all done so far. */
    fun dots(s: WidgetState): List<Char> {
        val n = max(1, min(12, s.cycleLength))
        val done = max(0, min(n, s.cycleDone))
        return List(n) { i ->
            when {
                i < done -> '●'
                i == done && s.kind == "focus" -> '◉'
                else -> '○'
            }
        }
    }

    /** Longest goal the ring shows; the layout also ellipsizes by width, this is the backstop. */
    const val MAX_GOAL_CHARS = 28

    /** The goal line under the clock: the block goal, else the cycle goal, else empty; one line, trimmed with "…". */
    fun goalLine(s: WidgetState): String = trimLine(s.blockGoal.ifBlank { s.cycleGoal }, MAX_GOAL_CHARS)

    /** Collapses whitespace and newlines to single spaces and cuts at [max] characters, ending in "…". */
    fun trimLine(text: String, max: Int): String {
        val flat = text.split(Regex("\\s+")).filter { it.isNotEmpty() }.joinToString(" ")
        if (flat.length <= max || max < 2) return flat
        return flat.take(max - 1).trimEnd() + "…"
    }

    /**
     * Bar heights in pixels for the chart. The tallest day is scaled to `maxPx`, but never from less than
     * 30 minutes (one short day must not look like a full bar); an empty day still shows a small stub.
     */
    fun barHeights(days: List<Int>, maxPx: Int, stubPx: Int): List<Int> {
        val peak = max(30, days.maxOrNull() ?: 0)
        return days.map { if (it <= 0) stubPx else max(stubPx, (it.toFloat() / peak * maxPx).roundToInt()) }
    }

    /** Seven short weekday names, the last seven days ending at `endMillis` (oldest first), first letter capital, at most three letters. */
    fun weekdayLabels(endMillis: Long, locale: Locale): List<String> {
        val names = DateFormatSymbols.getInstance(locale).shortWeekdays // 1 = Sunday
        val cal = Calendar.getInstance()
        return (6 downTo 0).map { back ->
            cal.timeInMillis = endMillis
            cal.add(Calendar.DAY_OF_YEAR, -back)
            val name = names[cal.get(Calendar.DAY_OF_WEEK)].trim('.', ' ')
            name.take(3).replaceFirstChar { it.uppercase() }
        }
    }
}
