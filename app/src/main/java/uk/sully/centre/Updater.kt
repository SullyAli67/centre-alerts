package uk.sully.centre

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Keeps Amaanah up to date by itself.
 *
 * It checks the GitHub releases page a few times a day. When there's a newer build, it
 * downloads it and installs it with Android's own installer. Android only accepts it if
 * it's signed with the same private key as the app already installed, so nobody else can
 * slip in a fake update. The first time, Android asks you to confirm; once Amaanah has
 * installed itself, Android normally lets it install its own updates without asking.
 */
object Updater {
    private const val RELEASES = "https://api.github.com/repos/SullyAli67/centre-alerts/releases/latest"
    private const val EVERY_MS = 6 * 3600_000L
    const val ID_UPDATE = 5

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("updater", Context.MODE_PRIVATE)

    fun installed(c: Context): Long {
        val info = c.packageManager.getPackageInfo(c.packageName, 0)
        return if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
    }

    var status: String = ""
        private set

    fun lastStatus(c: Context): String = prefs(c).getString("status", "") ?: ""

    private fun say(c: Context, text: String) {
        status = text
        prefs(c).edit().putString("status", text).apply()
    }

    /** Check now if it's been a while (or if forced). Runs in the background. */
    fun checkSoon(c: Context, force: Boolean = false) {
        val app = c.applicationContext
        val last = prefs(app).getLong("checked", 0)
        if (!force && System.currentTimeMillis() - last < EVERY_MS) return
        prefs(app).edit().putLong("checked", System.currentTimeMillis()).apply()
        Thread { try { check(app) } catch (e: Exception) { say(app, "Couldn't check for updates (${e.javaClass.simpleName}).") } }.start()
    }

    private fun check(c: Context) {
        val conn = URL(RELEASES).openConnection() as HttpURLConnection
        conn.connectTimeout = 15_000; conn.readTimeout = 20_000
        conn.setRequestProperty("Accept", "application/vnd.github+json")
        conn.setRequestProperty("User-Agent", "Amaanah")
        val release = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
        val build = release.optString("tag_name").removePrefix("build-").toLongOrNull() ?: return say(c, "No releases found.")
        if (build <= installed(c)) return say(c, "Up to date (version 1.0.${installed(c)}).")
        val assets = release.optJSONArray("assets") ?: return
        var url: String? = null
        for (i in 0 until assets.length()) {
            val a = assets.getJSONObject(i)
            if (a.optString("name").endsWith(".apk")) url = a.optString("browser_download_url")
        }
        if (url == null) return say(c, "The new version has no app file yet.")
        if (Build.VERSION.SDK_INT >= 26 && !c.packageManager.canRequestPackageInstalls()) {
            say(c, "Version 1.0.$build is ready. Allow Amaanah to install updates (More › Updates).")
            return notify(c, "Amaanah update ready",
                "Tap to allow Amaanah to install its own updates.",
                Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${c.packageName}")))
        }
        say(c, "Downloading version 1.0.$build…")
        val file = File(c.cacheDir, "amaanah-update.apk")
        download(url, file)
        install(c, file, build)
    }

    private fun download(address: String, to: File) {
        var url = address
        repeat(5) {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15_000; conn.readTimeout = 60_000
            conn.setRequestProperty("User-Agent", "Amaanah")
            val code = conn.responseCode
            if (code in 300..399) {
                url = conn.getHeaderField("Location") ?: throw IllegalStateException("redirect with no address")
                conn.disconnect()
                return@repeat
            }
            if (code != 200) throw IllegalStateException("download failed ($code)")
            conn.inputStream.use { input -> to.outputStream().use { input.copyTo(it) } }
            return
        }
        throw IllegalStateException("too many redirects")
    }

    private fun install(c: Context, apk: File, build: Long) {
        val installer = c.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(c.packageName)
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        if (Build.VERSION.SDK_INT >= 34) params.setRequestUpdateOwnership(true)
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("amaanah.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val done = Intent(c, UpdateReceiver::class.java).putExtra("build", build)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            session.commit(PendingIntent.getBroadcast(c, id, done, flags).intentSender)
        }
        say(c, "Installing version 1.0.$build…")
    }

    fun notify(c: Context, title: String, text: String, open: Intent?) {
        Notifier.setup(c)
        val pi = open?.let {
            PendingIntent.getActivity(c, 51, it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val n = android.app.Notification.Builder(c, Notifier.WARNINGS)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(android.app.Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .apply { if (pi != null) setContentIntent(pi) }
            .build()
        try { c.getSystemService(NotificationManager::class.java).notify(ID_UPDATE, n) } catch (_: SecurityException) { }
    }

    internal fun saidByReceiver(c: Context, text: String) = say(c, text)
}

/** Android reporting back on an update install. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val build = intent.getLongExtra("build", 0)
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                Updater.saidByReceiver(context, "Version 1.0.$build is ready: tap the notification to finish.")
                try {
                    // If Amaanah is open, show Android's confirmation straight away.
                    context.startActivity(Intent(confirm).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (_: Exception) { }
                Updater.notify(context, "Amaanah update ready", "Tap to install version 1.0.$build.", confirm)
            }
            PackageInstaller.STATUS_SUCCESS -> {
                Updater.saidByReceiver(context, "Updated to version 1.0.$build.")
                Updater.notify(context, "Amaanah updated", "Now on version 1.0.$build.", null)
            }
            else -> {
                val why = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "unknown reason"
                Updater.saidByReceiver(context, "The update didn't install: $why")
            }
        }
    }
}
