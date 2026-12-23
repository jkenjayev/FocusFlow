package com.focusflow.desktop

import kotlin.math.abs

/**
 * Decides, from motion samples, when the phone was laid on its face and when it was picked up again.
 * Plain Kotlin, no Android types, so it can be tested.
 *
 * "Screen towards the ground" is not enough: a phone held above your face in bed looks the same. So it
 * must also lie still. A hand always trembles a little, a table does not. When the proximity sensor says
 * the screen is covered, a short and rough stillness will do. Many phones have no real proximity sensor
 * (or one that only works during calls), so without it the phone must lie very still for longer.
 */
class FaceDownLogic {
    companion object {
        const val FLAT_Z = -9.0f
        const val LIFTED_Z = -7.5f
        const val COVERED_MS = 700L
        const val COVERED_WOBBLE = 0.8f
        const val UNCOVERED_MS = 1500L
        const val UNCOVERED_WOBBLE = 0.25f
        const val LIFT_MS = 250L
    }

    /** A change of posture and when it began (same clock as the samples). */
    data class Change(val down: Boolean, val at: Long)

    var isDown = false
        private set
    private var since = -1L
    private val min = FloatArray(3)
    private val max = FloatArray(3)

    /** One accelerometer reading (m/s², Android axes: z is about -9.8 with the screen on the table). */
    fun sample(x: Float, y: Float, z: Float, covered: Boolean, t: Long): Change? = if (isDown) lifted(z, t) else laid(x, y, z, covered, t)

    fun reset() {
        isDown = false
        since = -1L
    }

    private fun laid(x: Float, y: Float, z: Float, covered: Boolean, t: Long): Change? {
        if (z > FLAT_Z || abs(x) > 2.5f || abs(y) > 2.5f) {
            since = -1L
            return null
        }
        val v = floatArrayOf(x, y, z)
        if (since < 0) return restart(v, t)
        var wobble = 0f
        for (i in v.indices) {
            min[i] = minOf(min[i], v[i])
            max[i] = maxOf(max[i], v[i])
            wobble = maxOf(wobble, max[i] - min[i])
        }
        if (wobble > (if (covered) COVERED_WOBBLE else UNCOVERED_WOBBLE)) return restart(v, t)
        if (t - since < (if (covered) COVERED_MS else UNCOVERED_MS)) return null
        return change(true)
    }

    private fun lifted(z: Float, t: Long): Change? {
        if (z < LIFTED_Z) {
            since = -1L
            return null
        }
        if (since < 0) since = t
        return if (t - since < LIFT_MS) null else change(false)
    }

    private fun restart(v: FloatArray, t: Long): Change? {
        since = t
        v.copyInto(min)
        v.copyInto(max)
        return null
    }

    private fun change(down: Boolean): Change {
        val at = since
        isDown = down
        since = -1L
        return Change(down, at)
    }
}
