package uk.sully.centre

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * One of the tabs served by the command centre (Control, Family, Watch).
 * Made the first time the tab is opened; keeps its place when you switch away.
 */
class WebScreen(private val a: Activity, private val tab: String, private val holder: FrameLayout) {
    private var web: WebView? = null
    private var loadedFor = ""
    private var fullscreen: View? = null
    private var fullscreenDone: WebChromeClient.CustomViewCallback? = null

    fun show() {
        if (!Hub.paired(a)) return notPaired()
        val url = Hub.page(a, tab)
        if (web == null || loadedFor != url) {
            holder.removeAllViews()
            web = make().also { holder.addView(it, FrameLayout.LayoutParams(-1, -1)) }
            loadedFor = url
            web!!.loadUrl(url)
        }
    }

    fun reload() {
        loadedFor = ""
        web = null
        show()
    }

    /** Back button: go back inside the page if it can. */
    fun back(): Boolean {
        if (fullscreen != null) { exitFullscreen(); return true }
        val w = web ?: return false
        if (w.canGoBack()) { w.goBack(); return true }
        return false
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun make(): WebView = WebView(a).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        setBackgroundColor(Ui.color(a, R.color.page))
        webViewClient = object : WebViewClient() {
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) offline(view)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                // Pages on the home network open here; anything else opens in the browser.
                val host = uri.host ?: return false
                val local = host == Settings(a).hubHost || host.startsWith("192.168.") || host.startsWith("10.")
                if (local) return false
                try { a.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, uri)) } catch (_: Exception) { }
                return true
            }
        }
        webChromeClient = object : WebChromeClient() {   // also shows the pages' confirm boxes
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                val decor = a.window.decorView as ViewGroup
                view.setBackgroundColor(Color.BLACK)
                decor.addView(view, ViewGroup.LayoutParams(-1, -1))
                fullscreen = view
                fullscreenDone = callback
                a.requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR
            }

            override fun onHideCustomView() = removeFullscreen()
        }
    }

    /** The back button during a full-screen video. */
    private fun exitFullscreen() {
        val done = fullscreenDone
        removeFullscreen()
        done?.onCustomViewHidden()
    }

    private fun removeFullscreen() {
        val view = fullscreen ?: return
        (a.window.decorView as ViewGroup).removeView(view)
        fullscreen = null
        fullscreenDone = null
    }

    private fun offline(view: WebView) {
        val retry = Uri.encode(loadedFor)
        view.loadDataWithBaseURL(null, """
            <html><body style="font-family:sans-serif;background:#FFF8E7;color:#1F2937;padding:28px">
            <h2 style="color:#14532D">Can't reach the command centre</h2>
            <p>This part of Amaanah works on your home Wi-Fi. Check you're connected at home,
            and that the command centre phone is on.</p>
            <p><a href="${Uri.decode(retry)}" style="display:inline-block;background:#14532D;color:#fff;
            padding:12px 18px;border-radius:14px;text-decoration:none">Try again</a></p>
            </body></html>""".trimIndent(), "text/html", "utf-8", null)
    }

    private fun notPaired() {
        holder.removeAllViews()
        web = null
        loadedFor = ""
        holder.addView(ComingSoon.build(a, "Pair first",
            "Connect Amaanah to the command centre to use this tab.",
            listOf("In Telegram, send the bot: /amaanah pair YOUR-NAME",
                "Copy the code it sends back",
                "In Amaanah, open More, paste it under “Pair with the command centre”, and tap Pair")))
    }
}
