package uk.sully.centre

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Stays connected to the relay (ntfy) and waits for messages from the command centre.
 *
 * It holds one long-lived connection open; the relay sends each message down it the
 * moment the command centre publishes one, and a small "keepalive" every 45 seconds or so.
 */
class ListenerService : Service() {

    companion object {
        const val REFRESH = "uk.sully.centre.REFRESH"
        const val RECONNECT = "uk.sully.centre.RECONNECT"
        private const val STALE_MS = 3 * 60 * 1000L          // older than this: don't play
        private const val OFFLINE_MS = 3 * 60 * 60 * 1000L   // no check-in for 3 hours: warn

        fun start(context: Context, action: String? = null) {
            val i = Intent(context, ListenerService::class.java)
            if (action != null) i.action = action
            try {
                context.startForegroundService(i)
            } catch (_: Exception) {
                // Android may refuse while the app is in the background; the next open or boot starts it.
            }
        }
    }

    @Volatile private var running = false
    @Volatile private var kicked = false
    @Volatile private var conn: HttpURLConnection? = null
    private var worker: Thread? = null
    private var lastHome: Boolean? = null

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(n: Network) = changed()
        override fun onLost(n: Network) = changed()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Notifier.setup(this)
        Schedule.arm(this)
        val n = Notifier.service(this)
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(Notifier.ID_SERVICE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(Notifier.ID_SERVICE, n)
        }
        running = true
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
        worker = Thread({ loop() }, "centre-listener").also { it.start() }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            RECONNECT -> kick()
            REFRESH -> Notifier.updateService(this)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        kick()
        try {
            getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
        } catch (_: Exception) { }
        super.onDestroy()
    }

    /** The network changed: reconnect straight away, and update the Home/Out status. */
    private fun changed() {
        val home = HomeNet.atHome(this)
        if (home != lastHome) {
            lastHome = home
            Notifier.updateService(this)
        }
        kick()
    }

    private fun kick() {
        kicked = true
        try { conn?.disconnect() } catch (_: Exception) { }
    }

    private fun status(text: String) {
        val s = Settings(this)
        if (s.status != text) {
            s.status = text
            Notifier.updateService(this)
        }
    }

    private fun pause(ms: Long) {
        val until = System.currentTimeMillis() + ms
        while (running && !kicked && System.currentTimeMillis() < until) {
            try { Thread.sleep(500) } catch (_: InterruptedException) { return }
        }
    }

    private fun loop() {
        var backoff = 5_000L
        while (running) {
            kicked = false
            val s = Settings(this)
            val topic = s.topic
            if (topic.isBlank()) {
                status("Not set up: type your topic into the app")
                pause(30_000)
                continue
            }
            try {
                var url = "${s.server}/${URLEncoder.encode(topic, "UTF-8")}/json"
                s.lastId?.let { url += "?since=" + URLEncoder.encode(it, "UTF-8") }
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 15_000
                c.readTimeout = 120_000
                c.setRequestProperty("User-Agent", "CentreAlerts/1")
                conn = c
                if (c.responseCode != 200) throw IOException("the relay answered ${c.responseCode}")
                status("Connected")
                backoff = 5_000
                c.inputStream.bufferedReader().use { reader ->
                    while (running) {
                        val line = reader.readLine() ?: break
                        if (line.isNotBlank()) handle(line)
                    }
                }
            } catch (e: Exception) {
                if (!running) break
                if (!kicked) status("Reconnecting… (${e.message ?: e.javaClass.simpleName})")
            } finally {
                try { conn?.disconnect() } catch (_: Exception) { }
                conn = null
            }
            if (!running) break
            if (kicked) {
                pause(1_500)
            } else {
                pause(backoff)
                backoff = minOf(backoff * 2, 60_000)
            }
        }
    }

    private fun handle(line: String) {
        val o = try { JSONObject(line) } catch (_: Exception) { return }
        when (o.optString("event")) {
            "open" -> status("Connected")
            "keepalive" -> { status("Connected"); watchdog(); Updater.checkSoon(this) }
            "message" -> message(o)
        }
    }

    private fun message(o: JSONObject) {
        val s = Settings(this)
        val id = o.optString("id")
        if (id.isNotEmpty()) s.lastId = id

        val tags = mutableListOf<String>()
        o.optJSONArray("tags")?.let { for (i in 0 until it.length()) tags += it.optString(i).lowercase() }
        val now = System.currentTimeMillis()
        val sent = o.optLong("time", now / 1000) * 1000

        // Anything from the command centre counts as a sign of life.
        s.lastSeen = maxOf(s.lastSeen, sent)
        s.warnedOffline = false
        if ("ping" in tags) return
        // Addressed to particular people (e.g. a task for Wife)? Only show it on their phones.
        val forWhom = tags.filter { it.startsWith("for-") }
        val me = "for-" + s.myName.lowercase()
        if (forWhom.isNotEmpty() && s.myName.isNotBlank() && me !in forWhom) return
        if ("schedule" in tags) {
            Schedule.save(this, o.optString("message"))
            return
        }

        val type = when {
            "adhan" in tags -> "adhan"
            "recitation" in tags -> "recitation"
            else -> "alert"
        }
        val prayer = tags.firstOrNull { it in Router.prayers }
        // If the phone's own alarm already played this adhan, don't play it again.
        if (type == "adhan" && prayer != null && "test" !in tags && !Schedule.claim(this, prayer, sent)) {
            s.addLog("${Schedule.name(prayer)} adhan — already played by the phone's alarm")
            return
        }
        val wake = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "centre:message")
        wake.acquire(10_000)
        try {
            Router.handle(this, type, prayer, o.optString("title"), o.optString("message"),
                stale = now - sent > STALE_MS)
        } finally {
            if (wake.isHeld) wake.release()
        }
    }

    /** If the command centre stops its hourly check-ins, say so once. */
    private fun watchdog() {
        val s = Settings(this)
        if (s.lastSeen == 0L || s.warnedOffline) return
        if (System.currentTimeMillis() - s.lastSeen > OFFLINE_MS) {
            val at = SimpleDateFormat("EEE HH:mm", Locale.UK).format(Date(s.lastSeen))
            Notifier.warn(this, "Command centre is quiet",
                "It hasn't checked in since $at, so the adhan may not reach this phone. " +
                    "Check the command centre phone is on and online.")
            s.warnedOffline = true
            s.addLog("Command centre quiet since $at")
        }
    }
}
