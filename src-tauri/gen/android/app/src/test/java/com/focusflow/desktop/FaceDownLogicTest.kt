package com.focusflow.desktop

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.sin

class FaceDownLogicTest {
    private val logic = FaceDownLogic()
    private val step = 60L

    /** Feeds samples from [from] for [ms] and returns the first change. `shake` is the wobble in m/s². */
    private fun feed(from: Long, ms: Long, z: Float, covered: Boolean, shake: Float = 0.03f): FaceDownLogic.Change? {
        var t = from
        while (t <= from + ms) {
            val w = (sin(t / 40.0) * shake / 2).toFloat()
            logic.sample(w, w, z + w, covered, t)?.let { return it }
            t += step
        }
        return null
    }

    @Test fun coveredAndStillIsFaceDownQuickly() {
        val change = feed(1000, 900, -9.8f, covered = true)!!
        assertTrue(change.down)
        assertEquals("counts from when it was laid down", 1000L, change.at)
    }

    @Test fun withoutAProximitySensorItMustLieStillLonger() {
        assertNull(feed(0, 1300, -9.8f, covered = false))
        assertTrue(feed(1320, 400, -9.8f, covered = false)!!.down)
    }

    @Test fun heldAboveTheFaceInBedIsNotFaceDown() {
        assertNull(feed(0, 20_000, -9.8f, covered = false, shake = 0.6f))
        assertFalse(logic.isDown)
    }

    @Test fun faceUpUprightAndTiltedAreNotFaceDown() {
        assertNull(feed(0, 5000, 9.8f, covered = true))
        assertNull(feed(6000, 5000, 0f, covered = true))
        assertNull(feed(12_000, 5000, -8f, covered = true))
    }

    @Test fun pickingItUpIsNoticedWithTheMomentItBegan() {
        feed(0, 900, -9.8f, covered = true)
        assertNull(feed(10_000, 5000, -9.8f, covered = true))
        val change = feed(20_000, 1000, 2f, covered = false)!!
        assertFalse(change.down)
        assertEquals(20_000L, change.at)
    }

    @Test fun aBumpOnTheTableIsNotAPickUp() {
        feed(0, 900, -9.8f, covered = true)
        assertNull(feed(5000, 120, -5f, covered = true))
        assertNull(feed(5180, 3000, -9.8f, covered = true))
        assertTrue(logic.isDown)
    }

    @Test fun canBeLaidDownAgain() {
        feed(0, 900, -9.8f, covered = true)
        feed(5000, 1000, 9f, covered = false)
        assertTrue(feed(10_000, 900, -9.8f, covered = true)!!.down)
    }
}
