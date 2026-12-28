package com.dayforge.app

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Space
import android.widget.TextView

/** The full-screen alarm, shown over the lock screen. */
class RingActivity : Activity() {
    private val change = { draw() }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        @Suppress("DEPRECATION")
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or if (Build.VERSION.SDK_INT < 27) WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON else 0)
        draw()
        RingService.onChange = change
    }

    override fun onDestroy() { if (RingService.onChange === change) RingService.onChange = null; super.onDestroy() }

    // Going back must not hide a ringing alarm.
    @Deprecated("Deprecated in Java") override fun onBackPressed() {}

    private fun draw() {
        val e = RingService.current ?: return finish()
        val dark = Store(this).dark
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val ink = Color.parseColor(if (dark) "#F5EEF0" else "#252329")
        val unit = resources.displayMetrics.density
        fun text(value: String, size: Float, bold: Boolean = false) = TextView(this).apply { text = value; textSize = size; gravity = Gravity.CENTER; setTextColor(ink); if (bold) typeface = Typeface.DEFAULT_BOLD }
        fun button(value: String, action: String, fill: Int, on: Int) = Button(this).apply {
            text = value; textSize = 19f; isAllCaps = false; setTextColor(on); stateListAnimator = null; defaultFocusHighlightEnabled = false
            background = GradientDrawable().apply { cornerRadius = 14 * unit; setColor(fill) }
            layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, (64 * unit).toInt()).apply { topMargin = (14 * unit).toInt() }
            setOnClickListener { startService(RingService.intent(this@RingActivity, action)) }
        }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor(if (dark) "#151316" else "#FFF9FA"))
            setPadding((28 * unit).toInt(), (120 * unit).toInt(), (28 * unit).toInt(), (64 * unit).toInt())
            addView(text(Notify.clock(e.time), 56f, bold = true))
            addView(text(e.title, 24f).apply { setPadding(0, (12 * unit).toInt(), 0, 0) })
            addView(Space(context), LinearLayout.LayoutParams(0, 0, 1f))
            addView(button("Dismiss", RingService.DISMISS, getColor(R.color.brand), Color.WHITE))
            addView(button("Snooze ${e.snooze} min", RingService.SNOOZE, Color.parseColor(if (dark) "#2B2328" else "#FDF0F2"), ink))
        })
    }
}
