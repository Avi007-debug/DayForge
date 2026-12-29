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
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Explains and asks for each permission. Shown on first launch, and from the Reminders page if something is missing. */
class SetupActivity : Activity() {
    override fun onResume() { super.onResume(); draw() }
    override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) = draw()
    override fun onStop() { Access.prefs(this).edit().putBoolean("setupSeen", true).apply(); super.onStop() }

    private fun draw() {
        val dark = Store(this).dark
        val ink = Color.parseColor(if (dark) "#F5EEF0" else "#252329")
        val muted = Color.parseColor(if (dark) "#B9ADB2" else "#6B6268")
        val bg = Color.parseColor(if (dark) "#151316" else "#FFF9FA")
        val unit = resources.displayMetrics.density
        fun dp(n: Int) = (n * unit).toInt()
        fun text(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply { text = value; textSize = size; setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD }
        fun button(value: String, fill: Int, on: Int, tap: () -> Unit) = Button(this).apply {
            text = value; isAllCaps = false; setTextColor(on); stateListAnimator = null; defaultFocusHighlightEnabled = false
            background = GradientDrawable().apply { cornerRadius = 10 * unit; setColor(fill) }
            setOnClickListener { tap() }
        }
        val brand = getColor(R.color.brand)
        val soft = Color.parseColor(if (dark) "#2B2328" else "#FBE4E9")

        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(32), dp(24), dp(24))
            addView(text("Let DayForge ring on time", 26f, ink, bold = true))
            addView(text("Android needs your OK for a few things. You can change them later in Settings.", 16f, muted).apply { setPadding(0, dp(8), 0, dp(12)) })
            for (step in Access.steps(this@SetupActivity)) addView(LinearLayout(context).apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(12), 0, dp(12))
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(text(step.title, 17f, ink, bold = true)); addView(text(step.why, 14f, muted))
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginEnd = dp(16) })
                if (step.done == true) addView(text("Allowed", 15f, Color.parseColor(if (dark) "#7FD1A0" else "#1F7A4A"), bold = true))
                else addView(button(if (step.done == null) "Open" else "Allow", soft, if (dark) ink else brand) { runCatching { step.ask() } }.apply { contentDescription = "$text: ${step.title}" }, LinearLayout.LayoutParams(dp(92), dp(48)))
            })
        }
        val done = Access.ready(this)
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bg)
            addView(ScrollView(context).apply { addView(list) }, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            addView(button(if (done) "Continue" else "Not now", if (done) brand else soft, if (done) Color.WHITE else ink) { finish() }.apply { textSize = 17f },
                LinearLayout.LayoutParams(MATCH_PARENT, dp(54)).apply { setMargins(dp(24), dp(8), dp(24), dp(20)) })
            setOnApplyWindowInsetsListener { v, insets ->
                if (Build.VERSION.SDK_INT >= 30) insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()).let { v.setPadding(it.left, it.top, it.right, it.bottom) }
                else @Suppress("DEPRECATION") v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                insets
            }
        }
        @Suppress("DEPRECATION")
        window.apply {
            statusBarColor = bg; navigationBarColor = bg
            decorView.systemUiVisibility = if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        }
        setContentView(page)
    }
}
