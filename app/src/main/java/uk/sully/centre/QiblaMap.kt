package uk.sully.centre

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView

/**
 * The qibla on a satellite map. The direction comes from your position on the map,
 * so the phone's compass (and the Fold's hinge magnets) play no part.
 */
class QiblaMapActivity : Activity() {
    private lateinit var web: WebView
    private var ready = false
    private var pending: Location? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.addJavascriptInterface(Bridge(), "Android")
        web.webViewClient = object : android.webkit.WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) {
                ready = true
                pending?.let(::send)
            }
        }
        // A WebView ignores its own padding, so it sits inside a frame that is padded
        // clear of the status bar, the navigation bar and the Fold's taskbar.
        val frame = android.widget.FrameLayout(this)
        frame.setBackgroundColor(android.graphics.Color.parseColor("#FFF8E7"))
        frame.addView(web, android.widget.FrameLayout.LayoutParams(-1, -1))
        setContentView(frame)
        padForSystemBars(frame)
        web.loadUrl("file:///android_asset/qibla.html")

        val fine = Manifest.permission.ACCESS_FINE_LOCATION
        val coarse = Manifest.permission.ACCESS_COARSE_LOCATION
        if (checkSelfPermission(fine) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(coarse) == PackageManager.PERMISSION_GRANTED
        ) {
            locate()
        } else {
            requestPermissions(arrayOf(fine, coarse), 8)
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (results.any { it == PackageManager.PERMISSION_GRANTED }) locate()
    }

    @SuppressLint("MissingPermission")
    private fun locate() {
        val lm = getSystemService(LocationManager::class.java) ?: return
        val providers = try { lm.getProviders(true) } catch (_: Exception) { return }
        try {
            providers.mapNotNull { lm.getLastKnownLocation(it) }.maxByOrNull { it.time }?.let(::send)
        } catch (_: SecurityException) { return }
        if (Build.VERSION.SDK_INT >= 30) {
            // Ask for a fresh fix, preferring GPS for a precise spot on the map.
            for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.FUSED_PROVIDER,
                LocationManager.NETWORK_PROVIDER)) {
                if (provider !in providers) continue
                try {
                    lm.getCurrentLocation(provider, null, mainExecutor) { it?.let(::send) }
                } catch (_: Exception) { }
            }
        }
    }

    private fun send(place: Location) {
        if (!ready) { pending = place; return }
        val accuracy = if (place.hasAccuracy()) place.accuracy else 999f
        web.evaluateJavascript("setPlace(${place.latitude}, ${place.longitude}, $accuracy)", null)
    }

    inner class Bridge {
        @JavascriptInterface
        fun compass() = runOnUiThread {
            startActivity(Intent(this@QiblaMapActivity, QiblaActivity::class.java))
        }

        @JavascriptInterface
        fun locate() = runOnUiThread { this@QiblaMapActivity.locate() }
    }
}
