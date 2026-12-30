package uk.sully.fitness

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject

/** Shows the screens, which are files inside the app, and saves what they send. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var ready = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.blockNetworkLoads = true
            settings.textZoom = (resources.configuration.fontScale * 100).toInt().coerceIn(85, 130)
            setBackgroundColor(getColor(R.color.page))
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true
                override fun onPageFinished(v: WebView, url: String) { ready = true }
            }
            addJavascriptInterface(Bridge(), "Phone")
            loadUrl("file:///android_asset/index.html")
        }
        val frame = FrameLayout(this).apply { addView(web, ViewGroup.LayoutParams(-1, -1)) }
        // Keep clear of the status bar, the camera hole, the gesture bar and the keyboard.
        frame.setOnApplyWindowInsetsListener { v, i ->
            val s = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            v.setPadding(s.left, s.top, s.right, s.bottom)
            WindowInsets.CONSUMED
        }
        setContentView(frame)
    }

    /** The widget may have marked the day while the app was in the background. */
    override fun onResume() {
        super.onResume()
        refresh("")
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private fun refresh(message: String) {
        if (ready) web.evaluateJavascript("refresh(${JSONObject.quote(message)})", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        web.evaluateJavascript("goBack()") { if (it != "true") finish() }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(request: Int, result: Int, intent: Intent?) {
        super.onActivityResult(request, result, intent)
        val uri = intent?.data ?: return
        if (result != RESULT_OK) return
        try {
            if (request == SAVE) {
                contentResolver.openOutputStream(uri, "wt")!!.use { it.write(Store.all(this).toByteArray()) }
                refresh("Copy saved")
            } else if (request == LOAD) {
                Store.replace(this, contentResolver.openInputStream(uri)!!.bufferedReader().use { it.readText() })
                Widget.refresh(this)
                refresh("Copy restored")
            }
        } catch (e: Exception) {
            refresh(if (request == SAVE) "The copy couldn't be saved there. Try another folder." else "That file isn't a copy from this app. Nothing was changed.")
        }
    }

    inner class Bridge {
        @JavascriptInterface fun all() = Store.all(this@MainActivity)
        @JavascriptInterface fun version(): String = packageManager.getPackageInfo(packageName, 0).versionName ?: ""

        @JavascriptInterface fun put(kind: String, id: String, json: String) {
            Store.put(this@MainActivity, kind, id, JSONObject(json))
            if (kind == "days" || kind == "sessions") Widget.refresh(this@MainActivity)
        }

        @JavascriptInterface fun remove(kind: String, id: String) {
            Store.remove(this@MainActivity, kind, id)
            if (kind == "days" || kind == "sessions") Widget.refresh(this@MainActivity)
        }

        @JavascriptInterface fun saveCopy() = runOnUiThread {
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json").putExtra(Intent.EXTRA_TITLE, "fitness-copy-${Store.today()}.json"), SAVE)
        }

        @JavascriptInterface fun restoreCopy() = runOnUiThread {
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), LOAD)
        }
    }

    private companion object { const val SAVE = 1; const val LOAD = 2 }
}
