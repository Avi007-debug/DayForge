package com.dayforge.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.UserManager

object Notify {
    private const val RINGING = "ringing"
    private const val REMINDERS = "reminders"
    private const val MESSAGES = "messages"
    private const val UPDATES = "updates"
    const val RINGING_ID = 1

    private fun manager(c: Context): NotificationManager {
        val m = c.getSystemService(NotificationManager::class.java)
        m.createNotificationChannels(listOf(
            // Silent, because the app plays the alarm sound itself.
            NotificationChannel(RINGING, "Ringing alarms", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null); setBypassDnd(true); lockscreenVisibility = Notification.VISIBILITY_PUBLIC },
            NotificationChannel(REMINDERS, "Reminders", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(MESSAGES, "Groups and messages", NotificationManager.IMPORTANCE_DEFAULT),
            NotificationChannel(UPDATES, "App updates", NotificationManager.IMPORTANCE_DEFAULT),
        ))
        return m
    }

    /** Opens a page of the site in the app. */
    fun open(c: Context, path: String): PendingIntent = PendingIntent.getActivity(
        c, 0, Intent(c, MainActivity::class.java).setData(Uri.parse("dayforge:$path")).putExtra("path", path), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun post(c: Context, tag: String, channel: String, title: String, body: String, tap: PendingIntent) {
        // The app itself can't open before the first unlock.
        val unlocked = c.getSystemService(UserManager::class.java).isUserUnlocked
        val n = Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_notify).setColor(c.getColor(R.color.brand))
            .setContentTitle(title).setContentText(body).setStyle(Notification.BigTextStyle().bigText(body)).setAutoCancel(true)
        if (unlocked) n.setContentIntent(tap)
        manager(c).notify(tag, 2, n.build())
    }

    fun show(c: Context, e: Entry, missed: Boolean = false) = post(
        c, e.key, REMINDERS, if (missed) "Missed: ${e.title}" else e.title,
        if (e.kind == TASK) e.body else "${if (e.kind == ALARM) "Alarm" else "Reminder"} for ${clock(e.time)}",
        open(c, if (e.kind == TASK) "/?task=${e.id}" else "/reminders"),
    )
    fun message(c: Context, id: String, title: String, body: String, path: String) = post(c, id, MESSAGES, title, body, open(c, path))

    /** Tapping it downloads the APK in the browser. */
    fun update(c: Context, version: String, url: String) = post(
        c, "update", UPDATES, "DayForge $version is ready", "Tap to download it, then open the file. Your sign-in and alarms are kept.",
        PendingIntent.getActivity(c, 0, Intent(Intent.ACTION_VIEW, Uri.parse(url)), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
    )
    fun updated(c: Context) = manager(c).cancel("update", 2)

    fun ringing(c: Context, e: Entry): Notification {
        manager(c)
        val screen = PendingIntent.getActivity(c, 0, Intent(c, RingActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        fun action(name: String, label: String) = Notification.Action.Builder(null, label, PendingIntent.getService(c, 0, RingService.intent(c, name), PendingIntent.FLAG_IMMUTABLE)).build()
        return Notification.Builder(c, RINGING).setSmallIcon(R.drawable.ic_notify).setColor(c.getColor(R.color.brand))
            .setContentTitle(e.title).setContentText("Alarm for ${clock(e.time)}").setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true).setContentIntent(screen).setFullScreenIntent(screen, true)
            .addAction(action(RingService.SNOOZE, "Snooze ${e.snooze} min")).addAction(action(RingService.DISMISS, "Dismiss")).build()
    }

    fun clock(time: String): String {
        val (h, m) = time.split(":").map(String::toInt)
        return "%d:%02d %s".format(if (h % 12 == 0) 12 else h % 12, m, if (h < 12) "AM" else "PM")
    }
}
