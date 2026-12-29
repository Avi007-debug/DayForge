package com.dayforge.app

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.UserManager
import android.util.Log
import android.webkit.CookieManager
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Copies alarms and reminders from the server to this phone, using the session the page signed in with. */
object Sync {
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private val queue = Any()
    @Volatile private var version = 0
    private class Refused(val status: Int) : Exception("Server answered $status")

    /** Syncs in a moment. Calls close together become one. */
    fun soon(c: Context, delayMs: Long = 800) {
        val app = c.applicationContext
        val mine = ++version
        worker.schedule({ if (mine == version) run(app) }, delayMs, TimeUnit.MILLISECONDS)
    }

    fun signedOut(c: Context) {
        val app = c.applicationContext
        version++
        worker.execute { Schedule.replace(app, emptyList()); Store(app).clear(); Widget.refresh(app) }
    }

    /** Saved first, so an answer given offline still reaches the server later. */
    fun answer(c: Context, id: String, action: String) {
        // Its own lock: run() holds the other one during network calls, and this is called from the screen.
        synchronized(queue) {
            val store = Store(c)
            store.pending = store.pending.filter { it.getString("id") != id } + JSONObject().put("id", id).put("action", action).put("until", System.currentTimeMillis() + 4 * 60_000)
        }
        soon(c, 0)
        plan(c)
    }

    /** Ticks a task on the widget at once, and tells the server as soon as it can be reached. */
    fun complete(c: Context, id: String, done: Boolean) {
        synchronized(queue) {
            val store = Store(c)
            store.days = store.days.map { if (it.id == id) it.copy(done = done) else it }
            store.ticks = store.ticks.filter { it.getString("id") != id } + JSONObject().put("id", id).put("done", done).put("at", Instant.now().toString())
        }
        Widget.refresh(c)
        soon(c, 0)
        plan(c)
    }

    /** Asks Android to sync about every 15 minutes, and once as soon as there is a connection. */
    fun plan(c: Context) {
        if (!c.getSystemService(UserManager::class.java).isUserUnlocked) return
        val jobs = c.getSystemService(JobScheduler::class.java)
        fun job(id: Int) = JobInfo.Builder(id, ComponentName(c, SyncJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        if (jobs.getPendingJob(1) == null) jobs.schedule(job(1).setPeriodic(15 * 60_000L).setPersisted(true).build())
        jobs.schedule(job(2).setMinimumLatency(5000).build())
    }

    private fun call(path: String, cookie: String, body: JSONObject? = null): String {
        val con = URL(BuildConfig.BASE_URL + path).openConnection() as HttpURLConnection
        try {
            con.connectTimeout = 15_000; con.readTimeout = 30_000; con.instanceFollowRedirects = false
            con.setRequestProperty("cookie", cookie)
            if (body != null) { con.requestMethod = "POST"; con.doOutput = true; con.setRequestProperty("content-type", "application/json"); con.outputStream.use { it.write(body.toString().toByteArray()) } }
            if (con.responseCode !in 200..299) throw Refused(con.responseCode)
            return con.inputStream.bufferedReader().use { it.readText() }
        } finally { con.disconnect() }
    }

    /** True when the phone matches the server. */
    @Synchronized fun run(c: Context): Boolean {
        if (!c.getSystemService(UserManager::class.java).isUserUnlocked) return false
        val cookie = CookieManager.getInstance().getCookie(BuildConfig.BASE_URL)?.takeIf { "df_session=" in it } ?: return expired(c)
        return try {
            val store = Store(c)
            for (p in store.pending) {
                val path = "/api/alarms/${p.getString("id")}/action"
                // A snooze sent too late would ring again at the wrong time.
                val action = if (p.getString("action") == "snooze" && System.currentTimeMillis() > p.getLong("until")) "dismiss" else p.getString("action")
                try {
                    call(path, cookie, JSONObject().put("action", "fire"))
                    call(path, cookie, JSONObject().put("action", action).put("offline", true))
                } catch (e: Refused) { if (e.status == 401 || e.status >= 500) throw e /* Otherwise the alarm was deleted. */ }
                synchronized(queue) { store.pending = store.pending.filter { it.toString() != p.toString() } }
            }
            for (t in store.ticks) {
                try { call("/api/tasks/${t.getString("id")}/complete", cookie, JSONObject().put("done", t.getBoolean("done")).put("at", t.getString("at"))) }
                catch (e: Refused) { if (e.status == 401 || e.status >= 500) throw e /* Otherwise the task was deleted. */ }
                synchronized(queue) { store.ticks = store.ticks.filter { it.toString() != t.toString() } }
            }
            val asked = version
            val data = JSONObject(call("/api/device", cookie))
            // Something changed while waiting, and another sync is on its way.
            if (asked != version) return true
            apply(c, data)
            true
        } catch (e: Refused) { if (e.status == 401) expired(c) else { Log.w(RingService.TAG, "Sync: ${e.message}"); false } }
        catch (e: Exception) { Log.w(RingService.TAG, "Sync: $e"); false }
    }

    /** The alarms already on the phone keep working, but new ones can't arrive. */
    private fun expired(c: Context): Boolean {
        val store = Store(c)
        if (store.syncedAt > 0 && !store.askedSignIn) { store.askedSignIn = true; Notify.message(c, "sign-in", "Sign in to DayForge", "Your alarms still ring, but changes won't reach this phone until you sign in.", "/") }
        return true
    }

    private fun apply(c: Context, data: JSONObject) {
        val store = Store(c)
        val now = System.currentTimeMillis()
        val zone = ZoneId.of(data.getString("timezone"))
        store.zone = zone
        val had = store.entries.associateBy { it.key }
        val alarms = data.getJSONArray("alarms").objects().mapNotNull { a ->
            val at = if (a.isNull("at")) 0L else a.getLong("at")
            val e = Entry(a.getString("kind"), a.getString("id"), a.getString("label"), at, time = a.getString("time"), repeat = a.getJSONArray("repeat").ints(), sound = a.getString("sound"), volume = a.getInt("volume"), snooze = a.getInt("snoozeMinutes"))
            // The server may fire a moment before this phone's clock gets there. Let the phone ring too.
            val mine = had[e.key]?.takeIf { a.getBoolean("ringing") && it.at in now..now + 120_000 }
            mine ?: if (at > now) e else e.next(zone, now)
        }
        val tasks = data.getJSONArray("tasks").objects().map { Entry(TASK, it.getString("id"), it.getString("title"), it.getLong("at"), it.getString("body")) }.filter { it.at > now }
        Schedule.replace(c, alarms + tasks)

        synchronized(queue) {
            // A tick made while this answer was on its way is newer than the answer.
            val newer = store.ticks.associate { it.getString("id") to it.getBoolean("done") }
            store.days = data.optJSONArray("days")?.objects().orEmpty().map { DayTask(it.getString("id"), it.getString("title"), it.getString("date"), if (it.isNull("time")) "" else it.getString("time"), newer[it.getString("id")] ?: it.getBoolean("done")) }
        }

        val seen = store.noticeAt
        val notices = data.getJSONArray("notices").objects()
        // The first sync only notes where to start, so old messages aren't shown.
        if (seen > 0) notices.filter { it.getLong("at") > seen }.forEach { Notify.message(c, it.getString("id"), it.getString("title"), it.getString("body"), it.getString("url")) }
        store.noticeAt = maxOf(seen, notices.maxOfOrNull { it.getLong("at") } ?: 0, if (seen == 0L) data.getLong("now") else 0)
        store.syncedAt = now
        store.askedSignIn = false
        Widget.refresh(c)
        Log.i(RingService.TAG, "Synced: ${alarms.size} alarms, ${tasks.size} reminders")
    }
}

class SyncJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        Thread { val ok = Sync.run(applicationContext); Update.check(applicationContext); jobFinished(params, !ok && params.jobId == 2) }.start()
        return true
    }
    override fun onStopJob(params: JobParameters) = params.jobId == 2
}
