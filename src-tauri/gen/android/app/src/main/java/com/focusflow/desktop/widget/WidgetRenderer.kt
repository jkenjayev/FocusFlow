package com.focusflow.desktop.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.os.SystemClock
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.View
import android.widget.RemoteViews
import com.focusflow.desktop.MainActivity
import com.focusflow.desktop.R
import java.util.Locale

/** Draws the two home-screen widgets (timer, today) from the app's latest summary. */
object WidgetRenderer {
    private const val RING_PX = 360

    fun updateAll(context: Context, now: Long = System.currentTimeMillis()) {
        val mgr = AppWidgetManager.getInstance(context)
        val state = WidgetStore.load(context)
        for (id in mgr.getAppWidgetIds(ComponentName(context, TimerWidget::class.java))) {
            mgr.updateAppWidget(id, timer(context, state, now))
        }
        for (id in mgr.getAppWidgetIds(ComponentName(context, TodayWidget::class.java))) {
            mgr.updateAppWidget(id, today(context, state, now))
        }
        for (id in mgr.getAppWidgetIds(ComponentName(context, DashboardWidget::class.java))) {
            mgr.updateAppWidget(id, dashboard(context, state, now))
        }
    }

    fun hasWidgets(context: Context): Boolean {
        val mgr = AppWidgetManager.getInstance(context)
        return listOf(TimerWidget::class.java, TodayWidget::class.java, DashboardWidget::class.java)
            .any { mgr.getAppWidgetIds(ComponentName(context, it)).isNotEmpty() }
    }

    /** Text in the language the user chose in the app (the system language when the app has not said yet). */
    private fun localized(context: Context, lang: String?): Context {
        if (lang == null) return context
        val cfg = Configuration(context.resources.configuration)
        cfg.setLocale(Locale.forLanguageTag(lang))
        return context.createConfigurationContext(cfg)
    }

    private fun openApp(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    fun phaseLabel(ctx: Context, kind: String): String = ctx.getString(
        when (kind) {
            "shortBreak" -> R.string.widget_short_break
            "longBreak" -> R.string.widget_long_break
            else -> R.string.widget_focus
        },
    )

    // ---- timer ---------------------------------------------------------------------------

    fun timer(context: Context, state: WidgetState?, now: Long): RemoteViews {
        val ctx = localized(context, state?.lang)
        val v = RemoteViews(context.packageName, R.layout.widget_timer)
        v.setOnClickPendingIntent(R.id.root, openApp(context))
        val track = ctx.getColor(R.color.widget_track)
        val muted = ctx.getColor(R.color.widget_text_2)

        if (state == null) {
            v.setImageViewBitmap(R.id.ring, ring(Palette.accent("aurora", "focus"), track, 0f))
            v.setTextViewText(R.id.phase, ctx.getString(R.string.app_name_widget))
            showStatic(v, "FocusFlow")
            v.setTextViewText(R.id.dots, "")
            v.setTextViewText(R.id.goal, ctx.getString(R.string.widget_open_app))
            return v
        }

        val accent = Palette.accent(state.theme, state.kind)
        val running = WidgetLogic.isRunning(state, now)
        val timeUp = WidgetLogic.isTimeUp(state, now)
        val label = phaseLabel(ctx, state.kind)

        v.setImageViewBitmap(R.id.ring, ring(accent, track, WidgetLogic.progress(state, now)))
        v.setTextColor(R.id.phase, accent)
        when {
            running -> {
                v.setTextViewText(R.id.phase, label)
                v.setViewVisibility(R.id.clock, View.VISIBLE)
                v.setViewVisibility(R.id.clock_static, View.GONE)
                // The system counts down by itself; the app only has to say when it ends.
                val base = SystemClock.elapsedRealtime() + (state.endsAt - now)
                v.setChronometerCountDown(R.id.clock, true)
                v.setChronometer(R.id.clock, base, null, true)
            }
            timeUp -> {
                v.setTextViewText(R.id.phase, label)
                showStatic(v, ctx.getString(R.string.widget_time_up), small = true)
            }
            else -> {
                val suffix = if (state.status == "paused") ctx.getString(R.string.widget_paused) else ctx.getString(R.string.widget_ready)
                v.setTextViewText(R.id.phase, "$label · $suffix")
                showStatic(v, WidgetLogic.clock(WidgetLogic.remainingMs(state, now)))
            }
        }
        v.setTextViewText(R.id.dots, dotsText(state, accent, muted))
        v.setTextViewText(R.id.goal, WidgetLogic.goalLine(state))
        v.setViewVisibility(R.id.goal, if (WidgetLogic.goalLine(state).isEmpty()) View.GONE else View.VISIBLE)
        return v
    }

    private fun showStatic(v: RemoteViews, text: String, small: Boolean = false) {
        v.setViewVisibility(R.id.clock, View.GONE)
        v.setViewVisibility(R.id.clock_static, View.VISIBLE)
        v.setTextViewText(R.id.clock_static, text)
        v.setTextViewTextSize(R.id.clock_static, android.util.TypedValue.COMPLEX_UNIT_SP, if (small) 18f else 30f)
    }

    private fun dotsText(s: WidgetState, accent: Int, muted: Int): CharSequence {
        val sb = SpannableStringBuilder()
        for ((i, c) in WidgetLogic.dots(s).withIndex()) {
            if (i > 0) sb.append(' ')
            val start = sb.length
            sb.append(c)
            sb.setSpan(ForegroundColorSpan(if (c == '○') muted else accent), start, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        return sb
    }

    // ---- today ---------------------------------------------------------------------------

    fun today(context: Context, state: WidgetState?, now: Long): RemoteViews {
        val ctx = localized(context, state?.lang)
        val v = RemoteViews(context.packageName, R.layout.widget_today)
        v.setOnClickPendingIntent(R.id.root, openApp(context))
        val track = ctx.getColor(R.color.widget_track)
        v.setTextViewText(R.id.caption, ctx.getString(R.string.widget_today))

        if (state == null) {
            v.setImageViewBitmap(R.id.goal_ring, ring(Palette.accent("aurora", "focus"), track, 0f))
            v.setTextViewText(R.id.focus_time, "0${ctx.getString(R.string.widget_unit_m)}")
            v.setTextViewText(R.id.focus_label, ctx.getString(R.string.widget_open_app))
            v.setTextViewText(R.id.goal_text, "0")
            v.setViewVisibility(R.id.chip_streak, View.GONE)
            v.setViewVisibility(R.id.chip_skipped, View.GONE)
            return v
        }

        val accent = Palette.accent(state.theme, "focus")
        val (h, m) = WidgetLogic.hoursMinutes(state.focusMinutesToday)
        val hUnit = ctx.getString(R.string.widget_unit_h)
        val mUnit = ctx.getString(R.string.widget_unit_m)
        v.setTextViewText(R.id.focus_time, if (h > 0) "$h$hUnit $m$mUnit" else "$m$mUnit")
        v.setTextViewText(R.id.focus_label, ctx.getString(R.string.widget_focus_time))
        v.setImageViewBitmap(R.id.goal_ring, ring(accent, track, WidgetLogic.goalProgress(state)))
        v.setTextViewText(R.id.goal_text, "${state.sessionsToday}/${state.goal}")

        if (state.streakDays > 0) {
            v.setViewVisibility(R.id.chip_streak, View.VISIBLE)
            v.setTextViewText(R.id.chip_streak, ctx.resources.getQuantityString(R.plurals.widget_streak, state.streakDays, state.streakDays))
        } else {
            v.setViewVisibility(R.id.chip_streak, View.GONE)
        }
        if (state.skippedToday > 0) {
            v.setViewVisibility(R.id.chip_skipped, View.VISIBLE)
            v.setTextViewText(R.id.chip_skipped, ctx.resources.getQuantityString(R.plurals.widget_skipped, state.skippedToday, state.skippedToday))
        } else {
            v.setViewVisibility(R.id.chip_skipped, View.GONE)
        }
        return v
    }

    // ---- dashboard -----------------------------------------------------------------------

    fun dashboard(context: Context, state: WidgetState?, now: Long): RemoteViews {
        val ctx = localized(context, state?.lang)
        val v = RemoteViews(context.packageName, R.layout.widget_dashboard)
        v.setOnClickPendingIntent(R.id.root, openApp(context))
        val s = state ?: WidgetState()
        val accent = Palette.accent(s.theme, "focus")
        val week = s.week
        val h = week.minutes / 60
        val m = week.minutes % 60
        val gap = if (s.lang == "en") "" else "\u202F"
        val hUnit = ctx.getString(R.string.widget_unit_h)
        val mUnit = ctx.getString(R.string.widget_unit_m)

        v.setTextViewText(R.id.caption, ctx.getString(R.string.widget_week))
        v.setTextViewText(R.id.focus_time, if (h > 0) "$h$gap$hUnit $m$gap$mUnit" else "$m$gap$mUnit")
        v.setTextViewText(R.id.focus_label, if (state == null) ctx.getString(R.string.widget_open_app) else ctx.getString(R.string.widget_focus_time))
        v.setTextViewText(R.id.stat1_value, week.sessions.toString())
        v.setTextViewText(R.id.stat1_label, ctx.getString(R.string.widget_sessions))
        v.setTextViewText(R.id.stat2_value, s.streakDays.toString())
        v.setTextViewText(R.id.stat2_label, ctx.getString(R.string.widget_streak_label))
        v.setTextViewText(R.id.stat3_value, "${week.completion}%")
        v.setTextViewText(R.id.stat3_label, ctx.getString(R.string.widget_completed))
        v.setImageViewBitmap(R.id.chart, chart(ctx, s, now, accent))
        v.setTextViewText(R.id.today_text, ctx.getString(R.string.widget_today_progress, s.sessionsToday, s.goal, ctx.getString(R.string.widget_sessions)))
        if (week.skipped > 0) {
            v.setViewVisibility(R.id.chip_skipped, View.VISIBLE)
            v.setTextViewText(R.id.chip_skipped, ctx.resources.getQuantityString(R.plurals.widget_skipped, week.skipped, week.skipped))
        } else {
            v.setViewVisibility(R.id.chip_skipped, View.GONE)
        }
        return v
    }

    /** Seven bars, today in the full accent and the earlier days softer, with the weekday names underneath. */
    fun chart(ctx: Context, s: WidgetState, now: Long, accent: Int): Bitmap {
        val w = 960
        val h = 330
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val slot = w / 7f
        val barW = slot * 0.56f
        val labelBand = 58f
        val topBand = 44f
        val heights = WidgetLogic.barHeights(s.week.days, (h - labelBand - topBand).toInt(), 10)
        val labels = WidgetLogic.weekdayLabels(now, Locale.forLanguageTag(s.lang))
        val soft = (accent and 0x00FFFFFF) or 0x55000000
        val bar = Paint(Paint.ANTI_ALIAS_FLAG)
        val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; textSize = 30f }
        for (i in 0 until 7) {
            val today = i == 6
            val left = i * slot + (slot - barW) / 2f
            val top = h - labelBand - heights[i]
            bar.color = if (today) accent else soft
            c.drawRoundRect(RectF(left, top, left + barW, h - labelBand), 12f, 12f, bar)
            if (today && s.week.days[i] > 0) {
                text.color = ctx.getColor(R.color.widget_text_2)
                text.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                c.drawText(s.week.days[i].toString(), left + barW / 2f, top - 10f, text)
            }
            text.color = ctx.getColor(if (today) R.color.widget_text else R.color.widget_text_2)
            text.typeface = Typeface.create(if (today) "sans-serif-medium" else "sans-serif", Typeface.NORMAL)
            c.drawText(labels[i], left + barW / 2f, h - 14f, text)
        }
        return bmp
    }

    // ---- drawing -------------------------------------------------------------------------

    /** A progress ring: a faint track and a round-capped arc starting at the top. */
    fun ring(accent: Int, track: Int, progress: Float): Bitmap {
        val bmp = Bitmap.createBitmap(RING_PX, RING_PX, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val stroke = RING_PX * 0.075f
        val pad = stroke / 2f + 2f
        val box = RectF(pad, pad, RING_PX - pad, RING_PX - pad)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = stroke
            strokeCap = Paint.Cap.ROUND
        }
        paint.color = track
        c.drawArc(box, 0f, 360f, false, paint)
        val p = progress.coerceIn(0f, 1f)
        if (p > 0f) {
            paint.color = accent
            c.drawArc(box, -90f, 360f * p, false, paint)
        }
        return bmp
    }
}
