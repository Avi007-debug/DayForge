package com.dayforge.app

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** One of the coming days' tasks, as the widget shows it. */
data class DayTask(val id: String, val title: String, val date: String, val time: String, val done: Boolean)

/** Today's tasks on the home screen. It reads what Sync last stored, so it also works offline. */
class Widget : AppWidgetProvider() {
    override fun onUpdate(c: Context, manager: AppWidgetManager, ids: IntArray) { draw(c, manager, ids); Sync.plan(c) }

    companion object {
        fun today(c: Context): String = LocalDate.now(Store(c).zone).toString()
        /** Open tasks first; the server already sorted them by time. */
        fun tasks(c: Context) = today(c).let { day -> Store(c).days.filter { it.date == day } }.sortedBy { it.done }

        fun refresh(c: Context) {
            val manager = AppWidgetManager.getInstance(c) ?: return
            val ids = manager.getAppWidgetIds(ComponentName(c, Widget::class.java))
            if (ids.isNotEmpty()) draw(c, manager, ids)
        }

        private fun draw(c: Context, manager: AppWidgetManager, ids: IntArray) {
            val list = tasks(c)
            val day = LocalDate.parse(today(c)).format(DateTimeFormatter.ofPattern("EEE, dd/MM/yy", Locale.ENGLISH))
            for (id in ids) {
                val v = RemoteViews(c.packageName, R.layout.widget)
                v.setTextViewText(R.id.day, day)
                v.setTextViewText(R.id.count, if (list.isEmpty()) "" else "${list.count { it.done }} of ${list.size} done")
                v.setTextViewText(R.id.empty, if (Store(c).syncedAt == 0L) "Open DayForge and sign in to see your tasks here" else "Nothing planned today")
                v.setOnClickPendingIntent(R.id.head, Notify.open(c, "/"))
                v.setOnClickPendingIntent(R.id.empty, Notify.open(c, "/"))
                v.setOnClickPendingIntent(R.id.add, Notify.open(c, "/?new=1"))
                // The address makes each widget's list its own.
                v.setRemoteAdapter(R.id.list, Intent(c, WidgetList::class.java).setData(Uri.parse("dayforge:widget/$id")))
                v.setEmptyView(R.id.list, R.id.empty)
                // Rows fill in which task was tapped, so this one intent has to be changeable.
                val changeable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                v.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(c, 0, Intent(c, WidgetTap::class.java), PendingIntent.FLAG_UPDATE_CURRENT or changeable))
                manager.updateAppWidget(id, v)
            }
            @Suppress("DEPRECATION") manager.notifyAppWidgetViewDataChanged(ids, R.id.list)
        }
    }
}

class WidgetList : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent) = object : RemoteViewsFactory {
        private var list = emptyList<DayTask>()
        override fun onCreate() {}
        override fun onDestroy() {}
        override fun onDataSetChanged() { list = Widget.tasks(applicationContext) }
        override fun getCount() = list.size
        override fun getViewAt(i: Int): RemoteViews {
            val v = RemoteViews(packageName, R.layout.widget_row)
            val t = list.getOrNull(i) ?: return v
            // Two views, because a colour set from here would stay the same when the phone turns dark.
            v.setTextViewText(R.id.title, t.title)
            v.setTextViewText(R.id.title_done, t.title)
            v.setInt(R.id.title_done, "setPaintFlags", Paint.ANTI_ALIAS_FLAG or Paint.STRIKE_THRU_TEXT_FLAG)
            v.setViewVisibility(R.id.title, if (t.done) View.GONE else View.VISIBLE)
            v.setViewVisibility(R.id.title_done, if (t.done) View.VISIBLE else View.GONE)
            v.setTextViewText(R.id.time, if (t.time.isEmpty()) "" else Notify.clock(t.time))
            v.setViewVisibility(R.id.time, if (t.time.isEmpty()) View.GONE else View.VISIBLE)
            v.setImageViewResource(R.id.check, if (t.done) R.drawable.widget_checked else R.drawable.widget_unchecked)
            v.setContentDescription(R.id.check, "${if (t.done) "Mark not done" else "Mark done"}: ${t.title}")
            v.setOnClickFillInIntent(R.id.check, Intent().putExtra("id", t.id).putExtra("done", !t.done))
            v.setOnClickFillInIntent(R.id.body, Intent().putExtra("id", t.id))
            return v
        }
        override fun getLoadingView() = RemoteViews(packageName, R.layout.widget_row)
        override fun getViewTypeCount() = 1
        override fun getItemId(i: Int) = list.getOrNull(i)?.id?.hashCode()?.toLong() ?: 0
        override fun hasStableIds() = true
    }
}

/** Never visible. A list has room for one kind of tap, so this decides between ticking a task off and opening it. */
class WidgetTap : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val id = intent.getStringExtra("id")
        if (id != null && intent.hasExtra("done")) Sync.complete(this, id, intent.getBooleanExtra("done", true))
        else startActivity(Intent(this, MainActivity::class.java).putExtra("path", if (id == null) "/" else "/?task=$id").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }
}
