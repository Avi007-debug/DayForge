package com.dayforge.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.verify.domain.DomainVerificationManager
import android.content.pm.verify.domain.DomainVerificationUserState
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

/** What Android must allow for alarms to ring, and how to ask for each. */
object Access {
    /** Survives signing out, unlike Store. */
    fun prefs(c: Context) = c.getSharedPreferences("app", Context.MODE_PRIVATE)

    fun notifications(c: Context) = c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
    fun fullScreen(c: Context) = Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager::class.java).canUseFullScreenIntent()
    fun battery(c: Context) = c.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(c.packageName)
    fun ready(c: Context) = notifications(c) && Schedule.exactAllowed(c) && fullScreen(c) && battery(c)

    /** Whether DayForge links open here instead of in the browser. */
    private fun links(c: Context): Boolean {
        if (Build.VERSION.SDK_INT < 31) return true
        val state = c.getSystemService(DomainVerificationManager::class.java).getDomainVerificationUserState(c.packageName) ?: return true
        return state.isLinkHandlingAllowed && state.hostToStateMap.values.all { it != DomainVerificationUserState.DOMAIN_STATE_NONE }
    }

    /** [done] is null when Android doesn't say. */
    class Step(val title: String, val why: String, val done: Boolean?, val ask: () -> Unit)

    @SuppressLint("BatteryLife", "InlinedApi")
    fun steps(a: Activity): List<Step> {
        val me = Uri.parse("package:${a.packageName}")
        fun open(action: String) = { a.startActivity(Intent(action, me)) }
        return listOfNotNull(
            Step("Notifications", "For alarms, reminders and group messages.", notifications(a)) { askNotifications(a) },
            if (Schedule.exactAllowed(a)) null else Step("Exact alarms", "So alarms ring on the minute.", false, open(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)),
            if (Build.VERSION.SDK_INT < 34) null else Step("Full-screen alarms", "Shows a ringing alarm over the lock screen.", fullScreen(a), open(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)),
            Step("Run in the background", "Stops battery saving from holding up alarms and updates.", battery(a), open(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)),
            if (Build.VERSION.SDK_INT < 31) null else Step("Open DayForge links here", "Optional. Group invites open in the app, not the browser.", links(a), open(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS)),
            if (Build.MANUFACTURER.lowercase() !in AUTOSTART) null else Step("Autostart", "${Build.MANUFACTURER} phones may close apps. If you see Autostart in the settings, turn it on.", null, open(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)),
        )
    }
    private val AUTOSTART = setOf("xiaomi", "redmi", "poco", "oppo", "vivo", "realme", "oneplus", "huawei", "honor")

    /** Android shows its own question at most twice. After that, only the settings page works. */
    private fun askNotifications(a: Activity) {
        val permission = Manifest.permission.POST_NOTIFICATIONS
        val asked = prefs(a).getBoolean("askedNotifications", false)
        if (Build.VERSION.SDK_INT >= 33 && a.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED && (!asked || a.shouldShowRequestPermissionRationale(permission))) {
            prefs(a).edit().putBoolean("askedNotifications", true).apply()
            a.requestPermissions(arrayOf(permission), 1)
        } else a.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.packageName))
    }
}
