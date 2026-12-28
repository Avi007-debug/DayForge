package com.dayforge.app

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import org.json.JSONObject

/** Rings until answered, for up to ten minutes. */
class RingService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var sound: AlarmSound? = null
    private var wake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            RING -> ring(Entry.from(JSONObject(intent.getStringExtra("entry")!!)))
            SNOOZE -> answer("snooze")
            DISMISS -> answer("dismiss")
        }
        if (current == null) stopSelf()
        return START_NOT_STICKY
    }

    private fun ring(e: Entry) {
        // A second alarm takes over; the first is kept as a notification.
        current?.let { silence(); Notify.show(this, it, missed = true); Sync.answer(this, it.id, "dismiss") }
        current = e
        val n = Notify.ringing(this, e)
        if (Build.VERSION.SDK_INT >= 29) startForeground(Notify.RINGING_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(Notify.RINGING_ID, n)
        wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dayforge:ring").apply { acquire(RING_FOR + 10_000) }
        sound = runCatching { AlarmSound(e.sound, e.volume).also { it.play() } }.onFailure { Log.e(TAG, "No alarm sound", it) }.getOrNull()
        @Suppress("DEPRECATION")
        getSystemService(Vibrator::class.java).vibrate(
            VibrationEffect.createWaveform(longArrayOf(0, 500, 300, 500, 900), 0), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build(),
        )
        val started = System.currentTimeMillis()
        handler.post(object : Runnable {
            override fun run() { sound?.level(((System.currentTimeMillis() - started) / 1000).toInt()); handler.postDelayed(this, 1000) }
        })
        handler.postDelayed({ Notify.show(this, e, missed = true); answer("dismiss") }, RING_FOR)
        Log.i(TAG, "Ringing ${e.key}")
        onChange?.invoke()
    }

    private fun answer(action: String) {
        val e = current ?: return
        silence()
        current = null
        if (action == "snooze") Schedule.put(this, e.copy(at = System.currentTimeMillis() + e.snooze * 60_000L))
        Sync.answer(this, e.id, action)
        Log.i(TAG, "Answered ${e.key}: $action")
        stopForeground(STOP_FOREGROUND_REMOVE)
        getSystemService(NotificationManager::class.java).cancel(Notify.RINGING_ID)
        onChange?.invoke()
    }

    private fun silence() {
        handler.removeCallbacksAndMessages(null)
        sound?.stop(); sound = null
        @Suppress("DEPRECATION") getSystemService(Vibrator::class.java).cancel()
        wake?.takeIf { it.isHeld }?.release(); wake = null
    }

    override fun onDestroy() { silence(); current = null; onChange?.invoke(); super.onDestroy() }

    companion object {
        const val RING = "ring"; const val SNOOZE = "snooze"; const val DISMISS = "dismiss"
        const val TAG = "DayForge"
        /** Both are used on the main thread only. */
        var current: Entry? = null
        var onChange: (() -> Unit)? = null
        fun intent(c: Context, action: String): Intent = Intent(c, RingService::class.java).setAction(action)
    }
}
