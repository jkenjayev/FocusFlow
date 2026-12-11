package com.focusflow.desktop.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetLogicTest {
    private val now = 1_000_000L

    @Test fun runningNeedsAFutureEndTime() {
        assertTrue(WidgetLogic.isRunning(WidgetState(status = "running", endsAt = now + 1), now))
        assertFalse(WidgetLogic.isRunning(WidgetState(status = "running", endsAt = now), now))
        assertFalse(WidgetLogic.isRunning(WidgetState(status = "paused", endsAt = now + 5000), now))
        assertFalse(WidgetLogic.isRunning(WidgetState(status = "idle"), now))
    }

    @Test fun aRunningTimerThatHasPassedIsTimeUpNotNegative() {
        val s = WidgetState(status = "running", endsAt = now - 5000, plannedSeconds = 1500)
        assertTrue(WidgetLogic.isTimeUp(s, now))
        assertEquals(0L, WidgetLogic.remainingMs(s, now))
        assertEquals(1f, WidgetLogic.progress(s, now), 0.0001f)
        assertFalse(WidgetLogic.isTimeUp(WidgetState(status = "idle", endsAt = 0), now))
        assertFalse(WidgetLogic.isTimeUp(WidgetState(status = "paused", endsAt = now - 1), now))
    }

    @Test fun progressFollowsTheClock() {
        val run = WidgetState(status = "running", endsAt = now + 750_000, plannedSeconds = 1500)
        assertEquals(0.5f, WidgetLogic.progress(run, now), 0.0001f)
        val paused = WidgetState(status = "paused", remainingMs = 375_000, plannedSeconds = 1500)
        assertEquals(0.75f, WidgetLogic.progress(paused, now), 0.0001f)
        assertEquals(0f, WidgetLogic.progress(WidgetState(status = "idle", remainingMs = 1_500_000, plannedSeconds = 1500), now), 0.0001f)
        assertEquals(0f, WidgetLogic.progress(WidgetState(plannedSeconds = 0), now), 0.0001f)
    }

    @Test fun goalProgressIsClamped() {
        assertEquals(0.5f, WidgetLogic.goalProgress(WidgetState(sessionsToday = 4, goal = 8)), 0.0001f)
        assertEquals(1f, WidgetLogic.goalProgress(WidgetState(sessionsToday = 12, goal = 8)), 0.0001f)
        assertEquals(0f, WidgetLogic.goalProgress(WidgetState(sessionsToday = 3, goal = 0)), 0.0001f)
    }

    @Test fun clockFormats() {
        assertEquals("25:00", WidgetLogic.clock(1_500_000))
        assertEquals("00:01", WidgetLogic.clock(1))
        assertEquals("00:00", WidgetLogic.clock(-50))
        assertEquals("1:05:00", WidgetLogic.clock(3_900_000))
    }

    @Test fun hoursAndMinutesSplit() {
        assertEquals(Pair(1, 40), WidgetLogic.hoursMinutes(100))
        assertEquals(Pair(0, 25), WidgetLogic.hoursMinutes(25))
        assertEquals(Pair(0, 0), WidgetLogic.hoursMinutes(-3))
    }

    @Test fun dotsShowProgressInTheCycle() {
        assertEquals("◉○○○", WidgetLogic.dots(WidgetState(cycleDone = 0, cycleLength = 4)).joinToString(""))
        assertEquals("●●◉○", WidgetLogic.dots(WidgetState(cycleDone = 2, cycleLength = 4)).joinToString(""))
        assertEquals("●●○○", WidgetLogic.dots(WidgetState(kind = "shortBreak", cycleDone = 2, cycleLength = 4)).joinToString(""))
        assertEquals("●●●●", WidgetLogic.dots(WidgetState(cycleDone = 9, cycleLength = 4)).joinToString(""))
        assertEquals(12, WidgetLogic.dots(WidgetState(cycleLength = 99)).size)
        assertEquals(1, WidgetLogic.dots(WidgetState(cycleLength = 0)).size)
    }

    @Test fun goalLinePrefersTheBlockGoal() {
        assertEquals("Genitive case", WidgetLogic.goalLine(WidgetState(blockGoal = " Genitive case ", cycleGoal = "Grammar")))
        assertEquals("Grammar", WidgetLogic.goalLine(WidgetState(blockGoal = "  ", cycleGoal = "Grammar")))
        assertEquals("", WidgetLogic.goalLine(WidgetState()))
    }

    @Test fun aLongGoalIsTrimmedWithAnEllipsis() {
        val long = "Finish the quarterly report draft and send it to the team"
        val line = WidgetLogic.goalLine(WidgetState(blockGoal = long))
        assertEquals(WidgetLogic.MAX_GOAL_CHARS, line.length)
        assertTrue(line.endsWith("…"))
        assertTrue(long.startsWith(line.dropLast(1)))
    }

    @Test fun aGoalThatFitsIsKeptWholeOnOneLine() {
        assertEquals("Read chapter 3", WidgetLogic.goalLine(WidgetState(blockGoal = "Read\nchapter   3")))
        val exact = "x".repeat(WidgetLogic.MAX_GOAL_CHARS)
        assertEquals(exact, WidgetLogic.goalLine(WidgetState(blockGoal = exact)))
    }

    @Test fun trimLineNeverEndsWithASpaceBeforeTheEllipsis() {
        assertEquals("ab…", WidgetLogic.trimLine("ab cdef", 4))
        assertEquals("", WidgetLogic.trimLine("   ", 10))
    }

    @Test fun everyThemeHasAnAccentForEveryPhase() {
        for (theme in listOf("aurora", "ocean", "forest", "sunset", "rose", "graphite")) {
            for (kind in listOf("focus", "shortBreak", "longBreak")) {
                val c = Palette.accent(theme, kind)
                assertEquals("opaque", 0xFF, (c ushr 24) and 0xFF)
            }
        }
        assertEquals(0xFF7C5CFF.toInt(), Palette.accent("aurora", "focus"))
        assertEquals(Palette.accent("aurora", "focus"), Palette.accent("nope", "focus"))
        assertEquals(Palette.accent("aurora", "focus"), Palette.accent("aurora", "weird"))
    }

    @Test fun barHeightsScaleToTheBusiestDayButNeverFromLessThanThirtyMinutes() {
        assertEquals(listOf(10, 50, 100, 25), WidgetLogic.barHeights(listOf(0, 30, 60, 15), 100, 10).let { listOf(it[0], it[1], it[2], it[3]) }.map { it })
        // one short day does not fill the chart
        assertEquals(listOf(10, 50), WidgetLogic.barHeights(listOf(0, 15), 100, 10))
        // an empty week is all stubs, never zero-height or a crash
        assertEquals(List(7) { 10 }, WidgetLogic.barHeights(List(7) { 0 }, 100, 10))
        assertEquals(emptyList<Int>(), WidgetLogic.barHeights(emptyList(), 100, 10))
        // a tiny day still gets a visible bar
        assertEquals(10, WidgetLogic.barHeights(listOf(1, 600), 100, 10)[0])
    }

    @Test fun weekdayLabelsRunFromSixDaysAgoToToday() {
        val cal = java.util.Calendar.getInstance()
        cal.clear()
        cal.set(2026, java.util.Calendar.NOVEMBER, 28, 12, 0) // a Saturday
        assertEquals(listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"), WidgetLogic.weekdayLabels(cal.timeInMillis, java.util.Locale.ENGLISH))
    }

    @Test fun weekdayLabelsAreAlwaysSevenShortNonBlankNames() {
        for (tag in listOf("ru", "uz", "en", "de")) {
            val labels = WidgetLogic.weekdayLabels(1_700_000_000_000L, java.util.Locale.forLanguageTag(tag))
            assertEquals(7, labels.size)
            assertTrue(tag, labels.all { it.isNotBlank() && it.length <= 3 && it.first().isUpperCase() })
        }
    }

    @Test fun anEmptyWeekIsSevenZeros() {
        val w = Week()
        assertEquals(List(7) { 0 }, w.days)
        assertEquals(0, WidgetState().week.minutes)
    }
}
