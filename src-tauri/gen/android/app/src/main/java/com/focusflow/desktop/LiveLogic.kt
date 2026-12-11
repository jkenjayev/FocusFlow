package com.focusflow.desktop

import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * What the Live Update shows, as sent by the app (see `timerShowArgs` in src/platform/android.ts).
 * No Android classes here: the arithmetic is unit tested on the JVM.
 */
data class LiveSpec(
    val kind: String = "focus",
    val theme: String = "aurora",
    val plannedSeconds: Int = 0,
    /** Time left when paused (the running time comes from `endsAt`). */
    val remainingMs: Long = 0L,
    val segmentKinds: List<String> = emptyList(),
    val segmentSeconds: List<Int> = emptyList(),
    val index: Int = 0,
    val toggleLabel: String = "",
    val skipLabel: String = "",
) {
    /** A usable track: same number of kinds and lengths, at least one, index inside it. */
    val hasTrack: Boolean
        get() = segmentKinds.isNotEmpty() && segmentKinds.size == segmentSeconds.size && index in segmentKinds.indices

    val totalSeconds: Int get() = if (hasTrack) segmentSeconds.sumOf { max(1, it) } else max(1, plannedSeconds)
}

object LiveLogic {
    /** Milliseconds left: from the end time while running, else what the app said when it paused. Never negative. */
    fun remainingMs(spec: LiveSpec, endsAt: Long, paused: Boolean, now: Long): Long =
        if (!paused && endsAt > 0) max(0L, endsAt - now) else max(0L, spec.remainingMs)

    /** Seconds into the whole cycle track: where the tracker sits on the lock-screen progress bar. */
    fun position(spec: LiveSpec, endsAt: Long, paused: Boolean, now: Long): Int {
        val current = currentSeconds(spec)
        val left = min(current.toLong(), ceil(remainingMs(spec, endsAt, paused, now) / 1000.0).toLong()).toInt()
        return offset(spec) + (current - left)
    }

    /** "18m", "1h 5m", "45s": what a status-bar chip has room for. Rounded up. */
    fun chipText(ms: Long): String {
        val total = max(0L, ceil(ms / 1000.0).toLong())
        if (total < 60) return "${total}s"
        val minutes = ceil(total / 60.0).toLong()
        if (minutes < 60) return "${minutes}m"
        return "${minutes / 60}h ${minutes % 60}m"
    }

    private fun currentSeconds(spec: LiveSpec): Int =
        if (spec.hasTrack) max(1, spec.segmentSeconds[spec.index]) else max(1, spec.plannedSeconds)

    private fun offset(spec: LiveSpec): Int =
        if (spec.hasTrack) spec.segmentSeconds.take(spec.index).sumOf { max(1, it) } else 0
}
