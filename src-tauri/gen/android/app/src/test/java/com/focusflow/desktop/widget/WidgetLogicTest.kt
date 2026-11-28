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
}
