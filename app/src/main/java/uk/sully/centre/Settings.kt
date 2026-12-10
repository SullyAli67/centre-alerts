package uk.sully.centre

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Everything the app remembers, kept in the phone's private app storage. */
class Settings(context: Context) {
    private val p = context.applicationContext.getSharedPreferences("centre", Context.MODE_PRIVATE)

    private fun str(key: String, default: String) = p.getString(key, default) ?: default
    private fun put(key: String, value: String?) = p.edit().putString(key, value).apply()

    var server: String
        get() = str("server", "https://ntfy.sh")
        set(v) = put("server", v.trim().trimEnd('/'))

    var topic: String
        get() = str("topic", "")
        set(v) = put("topic", v.trim())

    /** The command centre on the home Wi-Fi, from the pairing code. */
    var hubHost: String
        get() = str("hubHost", "")
        set(v) = put("hubHost", v)

    var hubPort: Int
        get() = p.getInt("hubPort", 8820)
        set(v) = p.edit().putInt("hubPort", v).apply()

    var hubToken: String
        get() = str("hubToken", "")
        set(v) = put("hubToken", v)

    /** Whose phone this is, e.g. "Sully". Alerts addressed to someone else are not shown. */
    var myName: String
        get() = str("myName", "")
        set(v) = put("myName", v)

    /** auto, home, out or silent. */
    var mode: String
        get() = str("mode", "auto")
        set(v) = put("mode", v)

    /** The home Wi-Fi's "fingerprint" (its router address and address range). */
    var homeNet: String?
        get() = p.getString("homeNet", null)
        set(v) = put("homeNet", v)

    /** The last message read, so nothing is missed after a dropped connection. */
    var lastId: String?
        get() = p.getString("lastId", null)
        set(v) = put("lastId", v)

    /** When the command centre last sent anything (its hourly check-in included). */
    var lastSeen: Long
        get() = p.getLong("lastSeen", 0)
        set(v) = p.edit().putLong("lastSeen", v).apply()

    var warnedOffline: Boolean
        get() = p.getBoolean("warnedOffline", false)
        set(v) = p.edit().putBoolean("warnedOffline", v).apply()

    /** Adhan volume, as a percentage of the phone's alarm volume. */
    var volume: Int
        get() = p.getInt("volume", 80)
        set(v) = p.edit().putInt("volume", v.coerceIn(5, 100)).apply()

    var adhanOn: Boolean
        get() = p.getBoolean("adhanOn", true)
        set(v) = p.edit().putBoolean("adhanOn", v).apply()

    /** Don't play the adhan out loud while the calendar shows you in a meeting. */
    var quietInMeetings: Boolean
        get() = p.getBoolean("quietInMeetings", true)
        set(v) = p.edit().putBoolean("quietInMeetings", v).apply()

    var recitationOn: Boolean
        get() = p.getBoolean("recitationOn", true)
        set(v) = p.edit().putBoolean("recitationOn", v).apply()

    var alertsOn: Boolean
        get() = p.getBoolean("alertsOn", true)
        set(v) = p.edit().putBoolean("alertsOn", v).apply()

    var adhanName: String?
        get() = p.getString("adhanName", null)
        set(v) = put("adhanName", v)

    var fajrName: String?
        get() = p.getString("fajrName", null)
        set(v) = put("fajrName", v)

    /** The connection's state, shown in the app and the always-on notification. */
    var status: String
        get() = str("status", "Starting…")
        set(v) = put("status", v)

    val log: List<String>
        get() = str("log", "").split("\n").filter { it.isNotBlank() }

    fun addLog(line: String) {
        val stamp = SimpleDateFormat("EEE HH:mm", Locale.UK).format(Date())
        val lines = listOf("$stamp  $line") + log
        put("log", lines.take(25).joinToString("\n"))
    }
}
