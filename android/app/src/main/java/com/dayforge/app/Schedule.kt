package com.dayforge.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

const val RING_FOR = 10 * 60_000L

/** Hands entries to Android's own alarm clock. The stored list and the scheduled alarms always change together. */
object Schedule {
    private fun intent(c: Context, key: String) = PendingIntent.getBroadcast(
        c, 0, Intent(c, FireReceiver::class.java).setData(Uri.parse("dayforge:$key")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    fun exactAllowed(c: Context) = Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

    private fun set(c: Context, e: Entry) {
        val manager = c.getSystemService(AlarmManager::class.java)
        val fire = intent(c, e.key)
        when {
            !exactAllowed(c) -> manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, e.at, fire)
            // Never delayed by battery saving, and shows the alarm icon in the status bar.
            e.kind == ALARM -> manager.setAlarmClock(AlarmManager.AlarmClockInfo(e.at, Notify.open(c, "/reminders")), fire)
            else -> manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, e.at, fire)
        }
    }

    @Synchronized fun replace(c: Context, next: List<Entry>) {
        val store = Store(c)
        val keep = next.map { it.key }.toSet()
        store.entries.filter { it.key !in keep }.forEach { c.getSystemService(AlarmManager::class.java).cancel(intent(c, it.key)) }
        store.entries = next
        next.forEach { set(c, it) }
    }

    @Synchronized fun put(c: Context, e: Entry) = replace(c, Store(c).entries.filter { it.key != e.key } + e)

    /** Takes a due entry and moves it to its next repeat, or drops it. Null if it was changed or already taken. */
    @Synchronized fun take(c: Context, key: String): Entry? {
        val store = Store(c)
        val now = System.currentTimeMillis()
        val due = store.entries.find { it.key == key && it.at <= now + 1000 } ?: return null
        replace(c, store.entries.filter { it.key != key } + listOfNotNull(due.next(store.zone, now + 1000)))
        return due
    }

    /** Android forgets alarms on restart. Anything that came due meanwhile rings now if it is recent, or is reported as missed. */
    @Synchronized fun restore(c: Context) {
        val now = System.currentTimeMillis()
        val (late, ahead) = Store(c).entries.partition { it.at <= now }
        val (recent, missed) = late.partition { now - it.at < RING_FOR }
        missed.forEach { Notify.show(c, it, missed = true) }
        val zone = Store(c).zone
        // Services can't start straight from a restart, so recent ones go through the alarm clock.
        replace(c, ahead + recent.map { it.copy(at = now + 2000) } + missed.mapNotNull { it.next(zone, now) })
    }
}

class FireReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        val e = Schedule.take(c, intent.data?.schemeSpecificPart ?: return) ?: return
        if (e.kind == ALARM) c.startForegroundService(RingService.intent(c, RingService.RING).putExtra("entry", e.toJson().toString()))
        else Notify.show(c, e)
    }
}

class RestoreReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        Schedule.restore(c)
        if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Notify.updated(c)
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Sync.plan(c)
    }
}
