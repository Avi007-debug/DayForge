package com.dayforge.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

const val ALARM = "alarm"
const val REMINDER = "reminder"
const val TASK = "task"

/** Something this phone will ring or show at [at]. */
data class Entry(
    val kind: String, val id: String, val title: String, val at: Long,
    val body: String = "", val time: String = "", val repeat: List<Int> = emptyList(),
    val sound: String = "anvil", val volume: Int = 80, val snooze: Int = 5,
) {
    val key get() = "$kind/$id"

    fun toJson(): JSONObject = JSONObject().put("kind", kind).put("id", id).put("title", title).put("at", at).put("body", body)
        .put("time", time).put("repeat", JSONArray(repeat)).put("sound", sound).put("volume", volume).put("snooze", snooze)

    /** The next repeat after [now], or null if it happens once. Weekdays count from Sunday = 0, as on the server. */
    fun next(zone: ZoneId, now: Long): Entry? {
        if (repeat.isEmpty()) return null
        val clock = LocalTime.parse(time)
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        for (i in 0L..8L) {
            val day = today.plusDays(i)
            val at = day.atTime(clock).atZone(zone).toInstant().toEpochMilli()
            if (at > now && day.dayOfWeek.value % 7 in repeat) return copy(at = at)
        }
        return null
    }

    companion object {
        fun from(j: JSONObject) = Entry(
            j.getString("kind"), j.getString("id"), j.getString("title"), j.getLong("at"), j.optString("body"), j.optString("time"),
            j.optJSONArray("repeat").ints(), j.optString("sound", "anvil"), j.optInt("volume", 80), j.optInt("snooze", 5),
        )
    }
}

fun JSONArray?.ints(): List<Int> = if (this == null) emptyList() else List(length()) { getInt(it) }
fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

/** Kept in device-protected storage, which can be read after a restart before the phone is unlocked. */
class Store(context: Context) {
    private val prefs: SharedPreferences = context.createDeviceProtectedStorageContext().getSharedPreferences("dayforge", Context.MODE_PRIVATE)

    var entries: List<Entry>
        get() = JSONArray(prefs.getString("entries", "[]")).objects().map(Entry::from)
        set(v) { prefs.edit().putString("entries", JSONArray(v.map { it.toJson() }).toString()).commit() }

    /** Answers to alarms that the server hasn't received yet. */
    var pending: List<JSONObject>
        get() = JSONArray(prefs.getString("pending", "[]")).objects()
        set(v) { prefs.edit().putString("pending", JSONArray(v).toString()).commit() }

    /** Tasks for today and the next few days, for the widget. */
    var days: List<DayTask>
        get() = JSONArray(prefs.getString("days", "[]")).objects().map { DayTask(it.getString("id"), it.getString("title"), it.getString("date"), it.optString("time"), it.getBoolean("done")) }
        set(v) { prefs.edit().putString("days", JSONArray(v.map { JSONObject().put("id", it.id).put("title", it.title).put("date", it.date).put("time", it.time).put("done", it.done) }).toString()).commit() }

    /** Tasks ticked on the widget that the server hasn't heard about yet. */
    var ticks: List<JSONObject>
        get() = JSONArray(prefs.getString("ticks", "[]")).objects()
        set(v) { prefs.edit().putString("ticks", JSONArray(v).toString()).commit() }

    var zone: ZoneId
        get() = runCatching { ZoneId.of(prefs.getString("zone", null)) }.getOrDefault(ZoneId.systemDefault())
        set(v) { prefs.edit().putString("zone", v.id).apply() }
    var syncedAt: Long
        get() = prefs.getLong("syncedAt", 0)
        set(v) { prefs.edit().putLong("syncedAt", v).apply() }
    /** Server time of the newest message already shown. */
    var noticeAt: Long
        get() = prefs.getLong("noticeAt", 0)
        set(v) { prefs.edit().putLong("noticeAt", v).apply() }
    var askedSignIn: Boolean
        get() = prefs.getBoolean("askedSignIn", false)
        set(v) { prefs.edit().putBoolean("askedSignIn", v).apply() }
    var dark: Boolean
        get() = prefs.getBoolean("dark", false)
        set(v) { prefs.edit().putBoolean("dark", v).apply() }

    fun clear() { prefs.edit().clear().commit() }
}
