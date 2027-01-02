package com.dayforge.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject

/** Shows the site. Only its own address loads here; every other link opens in the browser. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var frame: FrameLayout
    private var visible = false
    private val site = Uri.parse(BuildConfig.BASE_URL)

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false // Choosing study music starts it, without a second tap on the video.
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.userAgentString += " DayForgeApp/${BuildConfig.VERSION_NAME}"
            addJavascriptInterface(Bridge(), "DayForgeNative")
            webViewClient = Client()
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        frame = FrameLayout(this).apply { addView(web) }
        frame.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(i.left, i.top, i.right, i.bottom)
                WindowInsets.CONSUMED
            } else {
                @Suppress("DEPRECATION") v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                @Suppress("DEPRECATION") insets.consumeSystemWindowInsets()
            }
        }
        setContentView(frame)
        colour(Store(this).dark)
        if (state == null || web.restoreState(state) == null) web.loadUrl(address(intent))
        if (!Access.ready(this) && !Access.prefs(this).getBoolean("setupSeen", false)) startActivity(Intent(this, SetupActivity::class.java))
        Sync.plan(this)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); if (intent.hasExtra("path") || link(intent) != null) web.loadUrl(address(intent)) }
    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); web.saveState(out) }
    override fun onResume() { super.onResume(); visible = true; web.onResume(); Sync.soon(this) }
    override fun onPause() { visible = false; CookieManager.getInstance().flush(); web.onPause(); super.onPause() }
    override fun onDestroy() { web.destroy(); super.onDestroy() }
    @Deprecated("Deprecated in Java") override fun onBackPressed() { if (web.canGoBack()) web.goBack() else moveTaskToBack(true) }

    /** The path of a link to the site that opened the app. */
    private fun link(i: Intent) = i.data?.takeIf { it.scheme == site.scheme && it.authority == site.authority }
        ?.let { (it.encodedPath?.ifEmpty { null } ?: "/") + (it.encodedQuery?.let { q -> "?$q" } ?: "") + (it.encodedFragment?.let { f -> "#$f" } ?: "") }
    private fun address(i: Intent) = BuildConfig.BASE_URL + (link(i) ?: i.getStringExtra("path")?.takeIf { it.startsWith("/") } ?: "/")

    private fun colour(dark: Boolean) {
        val bg = Color.parseColor(if (dark) "#151316" else "#FFF9FA")
        frame.setBackgroundColor(bg); web.setBackgroundColor(bg)
        @Suppress("DEPRECATION")
        window.apply {
            statusBarColor = bg; navigationBarColor = bg
            decorView.systemUiVisibility = if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        }
    }

    /** What the page can call. See src/lib/native.ts. */
    private inner class Bridge {
        @JavascriptInterface fun sync() = Sync.soon(this@MainActivity)
        @JavascriptInterface fun signedOut() = Sync.signedOut(this@MainActivity)
        @JavascriptInterface fun theme(dark: Boolean) { Store(this@MainActivity).dark = dark; runOnUiThread { colour(dark) } }
        @JavascriptInterface fun fix() = runOnUiThread { startActivity(Intent(this@MainActivity, SetupActivity::class.java)) }
        /** Keeps the screen on while music plays, because YouTube stops when it turns off. */
        @JavascriptInterface fun awake(on: Boolean) = runOnUiThread { web.keepScreenOn = on }
        @JavascriptInterface fun share(title: String, url: String) = runOnUiThread {
            startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, "$title: $url"), null))
        }
        @JavascriptInterface fun status(): String = Store(this@MainActivity).let {
            JSONObject().put("notifications", Access.notifications(this@MainActivity)).put("fullScreen", Access.fullScreen(this@MainActivity)).put("exact", Schedule.exactAllowed(this@MainActivity)).put("battery", Access.battery(this@MainActivity))
                .put("scheduled", it.entries.count { e -> e.kind != TASK }).put("syncedAt", it.syncedAt).toString()
        }
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (url.scheme == site.scheme && url.authority == site.authority) return false
            if (url.scheme in listOf("https", "http", "mailto", "tel")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
            return true
        }

        // Android can stop the page to free memory. Without this, the whole app would close.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            if (visible) startActivity(Intent(this@MainActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)) else finish()
            return true
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            val page = """<meta name="viewport" content="width=device-width"><body style="font:16px sans-serif;text-align:center;padding:30vh 24px 0;background:#fff9fa;color:#252329">
                <h2>You're offline</h2><p>Alarms already set on this phone will still ring.</p>
                <p><a href="${BuildConfig.BASE_URL}/" style="color:#c23457;font-weight:bold">Try again</a></p>"""
            view.loadDataWithBaseURL(null, page, "text/html", "utf-8", null)
        }
    }
}
