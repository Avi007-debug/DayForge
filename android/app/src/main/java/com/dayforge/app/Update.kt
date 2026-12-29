package com.dayforge.app

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Looks for a newer release on GitHub twice a day, and tells the user once per version. */
object Update {
    private const val EVERY = 12 * 60 * 60_000L

    /** 1.10 is newer than 1.9. */
    fun newer(a: String, b: String): Boolean {
        val x = a.split(".").map { it.toIntOrNull() ?: 0 }
        val y = b.split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(x.size, y.size)) { val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }; if (d != 0) return d > 0 }
        return false
    }

    @Synchronized fun check(c: Context) {
        val prefs = Access.prefs(c)
        val now = System.currentTimeMillis()
        if (now - prefs.getLong("updateCheckedAt", 0) in 0 until EVERY || !Access.notifications(c)) return
        try {
            val con = URL("https://api.github.com/repos/${BuildConfig.REPO}/releases/latest").openConnection() as HttpURLConnection
            val release = try {
                con.connectTimeout = 15_000; con.readTimeout = 15_000
                JSONObject(con.inputStream.bufferedReader().use { it.readText() })
            } finally { con.disconnect() }
            prefs.edit().putLong("updateCheckedAt", now).apply()
            val version = release.getString("tag_name").removePrefix("v")
            val url = release.getJSONArray("assets").objects().map { it.getString("browser_download_url") }
                .find { it.endsWith(".apk") && it.startsWith("https://github.com/${BuildConfig.REPO}/") } ?: return
            if (!newer(version, BuildConfig.VERSION_NAME) || version == prefs.getString("updateTold", null)) return
            Notify.update(c, version, url)
            prefs.edit().putString("updateTold", version).apply()
        } catch (e: Exception) {
            // Tries again in an hour.
            prefs.edit().putLong("updateCheckedAt", now - EVERY + 60 * 60_000L).apply()
            Log.w(RingService.TAG, "Update check: $e")
        }
    }
}
