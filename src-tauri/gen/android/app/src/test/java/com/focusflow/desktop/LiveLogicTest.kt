package com.focusflow.desktop

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveLogicTest {
    private val cycle = LiveSpec(
        kind = "focus",
        plannedSeconds = 1500,
        segmentKinds = listOf("focus", "shortBreak", "focus", "shortBreak", "focus", "shortBreak", "focus", "longBreak"),
        segmentSeconds = listOf(1500, 300, 1500, 300, 1500, 300, 1500, 900),
        index = 2,
    )

    @Test fun totalIsTheWholeCycle() {
        assertEquals(7800, cycle.totalSeconds)
    }

    @Test fun trackerStartsAtTheCurrentPhase() {
        val now = 1_000_000L
        assertEquals(1800, LiveLogic.position(cycle, now + 1_500_000, false, now))
    }

    @Test fun trackerMovesWithTime() {
        val now = 1_000_000L
        assertEquals(1800 + 900, LiveLogic.position(cycle, now + 600_000, false, now))
        assertEquals(3300, LiveLogic.position(cycle, now - 1, false, now))
    }

    @Test fun pausedUsesTheRemainingTime() {
        val paused = cycle.copy(remainingMs = 1_000_000)
        assertEquals(1800 + 500, LiveLogic.position(paused, 0, true, 5_000_000))
        assertEquals(1_000_000L, LiveLogic.remainingMs(paused, 0, true, 5_000_000))
    }

    @Test fun neverPointsBeforeThePhase() {
        val now = 0L
        assertEquals(1800, LiveLogic.position(cycle, now + 99_000_000, false, now))
    }

    @Test fun brokenTrackFallsBackToThePhaseAlone() {
        val broken = cycle.copy(segmentSeconds = listOf(1500), index = 2)
        assertFalse(broken.hasTrack)
        assertEquals(1500, broken.totalSeconds)
        assertEquals(500, LiveLogic.position(broken, 1_000_000, false, 0))
        assertTrue(cycle.hasTrack)
    }

    @Test fun chipTextFitsTheStatusBar() {
        assertEquals("0s", LiveLogic.chipText(-5))
        assertEquals("45s", LiveLogic.chipText(45_000))
        assertEquals("1m", LiveLogic.chipText(60_000))
        assertEquals("18m", LiveLogic.chipText(17 * 60_000L + 1))
        assertEquals("1h 5m", LiveLogic.chipText(65 * 60_000L))
    }
}
