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
import java.io.File

/** Shows the screens, which are files inside the app, and saves what they send. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var ready = false
    private val waiting = ArrayDeque<String>()   // answers that arrive before the screen has loaded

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
                override fun onPageFinished(v: WebView, url: String) {
                    ready = true
                    while (waiting.isNotEmpty()) web.evaluateJavascript(waiting.removeFirst(), null)
                }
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
        Home.plan(this)
    }

    /** The widget may have marked the day while the app was in the background. */
    override fun onResume() {
        super.onResume()
        refresh("")
        Home.tell = { runOnUiThread { if (!isDestroyed) tell("onHome()") } }
        if (Home.linked(this)) Home.sync(applicationContext)
    }

    override fun onPause() {
        Home.tell = null
        super.onPause()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private fun tell(js: String) { if (ready) web.evaluateJavascript(js, null) else waiting.add(js) }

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
        if (result != RESULT_OK || intent == null) return
        if (request == SCAN) return scanned(intent)
        val uri = intent.data ?: return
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

    private fun scanned(from: Intent) {
        val code = from.getStringExtra("code")
        when {
            code != null -> tell("onScan('code', ${JSONObject.quote(code)})")
            from.getStringExtra("picture") != null -> tell("onPicture(${JSONObject.quote(from.getStringExtra("picture"))}, ${JSONObject.quote(from.getStringExtra(ScanActivity.BACK) ?: "{}")})")
            from.getBooleanExtra("denied", false) -> tell("onScan('denied')")
            from.getBooleanExtra("label", false) -> {
                val file = File(cacheDir, ScanActivity.HANDOVER)
                val json = try { JSONObject(file.readText()) } catch (e: Exception) { return } finally { file.delete() }
                tell("onLabel($json)")
            }
        }
    }

    inner class Bridge {
        @JavascriptInterface fun scan(mode: String, back: String) = runOnUiThread {
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(this@MainActivity, ScanActivity::class.java)
                .putExtra(ScanActivity.MODE, mode).putExtra(ScanActivity.BACK, back), SCAN)
        }

        @JavascriptInterface fun home(): String = Home.status(this@MainActivity)
        @JavascriptInterface fun homeConnect() = Home.connect(applicationContext)
        @JavascriptInterface fun homeCancel() = Home.stopAsking()
        @JavascriptInterface fun homeSync() = Home.sync(applicationContext)
        @JavascriptInterface fun homeLeave() = Home.leave(applicationContext)

        @JavascriptInterface fun picture(id: String, most: Int): String = Pictures.forScreen(this@MainActivity, id, most)
        @JavascriptInterface fun dropPicture(id: String) = Pictures.delete(this@MainActivity, id)

        /** While pictures are open: no screenshots, and a blank card in the recent apps list. */
        @JavascriptInterface fun secret(on: Boolean) = runOnUiThread {
            val flag = android.view.WindowManager.LayoutParams.FLAG_SECURE
            if (on) window.addFlags(flag) else window.clearFlags(flag)
        }

        @JavascriptInterface fun lookup(code: String) {
            val version = version()
            Thread {
                val (state, product) = Lookup.product(code, version)
                runOnUiThread { if (!isDestroyed) tell("onLookup(${JSONObject.quote(code)}, '$state', ${product ?: "null"})") }
            }.start()
        }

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

    private companion object { const val SAVE = 1; const val LOAD = 2; const val SCAN = 3 }
}
