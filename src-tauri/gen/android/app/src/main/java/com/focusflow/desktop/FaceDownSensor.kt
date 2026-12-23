package com.focusflow.desktop

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Reads the motion sensor for "put it down to focus". It only listens while the app is on the screen, or
 * while the phone already lies face down, so it costs nothing the rest of the time.
 *
 * While the phone lies down and a phase runs, it is kept awake with its screen dark (as during a phone
 * call), so picking it up is noticed at once and lights the screen.
 */
class FaceDownSensor(context: Context, private val onChange: (down: Boolean, at: Long) -> Unit) : SensorEventListener {
    companion object {
        /** Kept awake a little past the end of the phase, so the app can start the next one. */
        private const val GRACE_MS = 60_000L
        private const val MAX_HOLD_MS = 4 * 3600_000L
    }

    private val app = context.applicationContext
    private val sensors = app.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val motion: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val proximity: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY)
    private val logic = FaceDownLogic()
    private val locks = createLocks()
    private var enabled = false
    private var visible = true
    private var listening = false
    private var covered = false
    private var holdUntil = 0L

    fun setEnabled(on: Boolean) {
        enabled = on
        if (!on) logic.reset()
        update()
    }

    /** The app came to the screen or left it. */
    fun setVisible(on: Boolean) {
        visible = on
        update()
    }

    /** Epoch ms when the running phase ends; 0 = nothing runs. */
    fun hold(until: Long) {
        // The screen cannot be seen: a short buzz says "it is running".
        if (holdUntil == 0L && until > 0L && logic.isDown) buzz()
        holdUntil = until
        update()
    }

    fun close() = setEnabled(false)

    private fun update() {
        val listen = enabled && (visible || logic.isDown)
        if (listen != listening) {
            listening = listen
            if (listen) {
                motion?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
                proximity?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL) }
            } else {
                sensors.unregisterListener(this)
                covered = false
            }
        }
        val left = holdUntil - System.currentTimeMillis()
        val awake = enabled && logic.isDown && left > 0
        for (lock in locks) {
            if (awake) lock.acquire((left + GRACE_MS).coerceAtMost(MAX_HOLD_MS)) else if (lock.isHeld) lock.release()
        }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type == Sensor.TYPE_PROXIMITY) {
            covered = event.values[0] < minOf(event.sensor.maximumRange, 5f)
            return
        }
        // Sensor time counts from boot: turn it into the time of day.
        val at = System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - event.timestamp) / 1_000_000
        val change = logic.sample(event.values[0], event.values[1], event.values[2], covered, at) ?: return
        update()
        onChange(change.down, change.at)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun createLocks(): List<PowerManager.WakeLock> {
        val power = app.getSystemService(Context.POWER_SERVICE) as PowerManager
        val levels = listOf(PowerManager.PARTIAL_WAKE_LOCK, PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)
        return levels.filter { power.isWakeLockLevelSupported(it) }.map { level ->
            power.newWakeLock(level, "FocusFlow:face-down").apply { setReferenceCounted(false) }
        }
    }

    private fun buzz() {
        val vibrator = if (Build.VERSION.SDK_INT >= 31) {
            (app.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        } else {
            @Suppress("DEPRECATION") (app.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
        }
        if (Build.VERSION.SDK_INT >= 26) {
            vibrator.vibrate(VibrationEffect.createOneShot(45, VibrationEffect.DEFAULT_AMPLITUDE))
        } else {
            @Suppress("DEPRECATION") vibrator.vibrate(45)
        }
    }
}
