package uk.sully.centre

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.view.View
import android.view.WindowInsets
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * The phone's own copy of the coming prayer times.
 *
 * The command centre sends the next few days' times a few times a day. The phone then
 * sets its own alarm for each adhan, the same way an alarm clock does, so the adhan plays
 * on time even if Samsung has put the app's internet connection to sleep.
 * Whichever arrives first (the alarm or the command centre's message) plays it; the other
 * is ignored, so it never plays twice.
 */
object Schedule {
    private val order = listOf("fajr", "dhuhr", "asr", "maghrib", "isha")
    private const val ACTION = "uk.sully.centre.ADHAN_TIME"
    private const val LATE_MS = 3 * 60 * 1000L

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("schedule", Context.MODE_PRIVATE)
    private fun day(ms: Long) = SimpleDateFormat("yyyy-MM-dd", Locale.UK).format(Date(ms))
    fun name(prayer: String) = prayer.replaceFirstChar { it.uppercase() }

    /** A new timetable from the command centre (the JSON text of its message). */
    fun save(context: Context, text: String) {
        try { JSONObject(text) } catch (_: Exception) { return }
        prefs(context).edit().putString("json", text).putLong("received", System.currentTimeMillis()).apply()
        arm(context)
    }

    /** Has this prayer already played today, by alarm or by message? Marks it if not. */
    fun claim(context: Context, prayer: String, atMs: Long): Boolean {
        val key = "${day(atMs)}|$prayer"
        val p = prefs(context)
        val played = (p.getStringSet("played", emptySet()) ?: emptySet()).toMutableSet()
        if (key in played) return false
        val keep = day(System.currentTimeMillis() - 3 * 86_400_000L)
        played.removeAll { it.substringBefore("|") < keep }
        played += key
        p.edit().putStringSet("played", played).apply()
        return true
    }

    /** Every coming adhan in the timetable, soonest first: (time in ms, prayer). */
    private fun upcoming(context: Context): List<Pair<Long, String>> {
        val text = prefs(context).getString("json", null) ?: return emptyList()
        val days = try { JSONObject(text).getJSONObject("days") } catch (_: Exception) { return emptyList() }
        val out = mutableListOf<Pair<Long, String>>()
        val now = System.currentTimeMillis()
        for (date in days.keys()) {
            val times = days.optJSONObject(date) ?: continue
            for (prayer in order) {
                val hm = times.optString(prayer, "")
                val parts = hm.split(":")
                if (parts.size < 2) continue
                val ymd = date.split("-")
                if (ymd.size != 3) continue
                val cal = Calendar.getInstance()
                try {
                    cal.set(ymd[0].toInt(), ymd[1].toInt() - 1, ymd[2].toInt(), parts[0].toInt(), parts[1].toInt(), 0)
                } catch (_: NumberFormatException) { continue }
                cal.set(Calendar.MILLISECOND, 0)
                if (cal.timeInMillis > now - LATE_MS) out += cal.timeInMillis to prayer
            }
        }
        return out.sortedBy { it.first }
    }

    /** Today's adhan times (prayer, "HH:MM", time in ms), passed ones included. */
    fun today(context: Context): List<Triple<String, String, Long>> {
        val text = prefs(context).getString("json", null) ?: return emptyList()
        val date = day(System.currentTimeMillis())
        val times = try { JSONObject(text).getJSONObject("days").optJSONObject(date) } catch (_: Exception) { null }
            ?: return emptyList()
        val ymd = date.split("-").map { it.toInt() }
        return order.mapNotNull { prayer ->
            val hm = times.optString(prayer, "").split(":")
            if (hm.size < 2) return@mapNotNull null
            val cal = Calendar.getInstance()
            try {
                cal.set(ymd[0], ymd[1] - 1, ymd[2], hm[0].toInt(), hm[1].toInt(), 0)
            } catch (_: NumberFormatException) { return@mapNotNull null }
            cal.set(Calendar.MILLISECOND, 0)
            Triple(prayer, "${hm[0].padStart(2, '0')}:${hm[1]}", cal.timeInMillis)
        }
    }

    fun mosque(context: Context): String = try {
        JSONObject(prefs(context).getString("json", "{}")!!).optString("mosque", "")
    } catch (_: Exception) { "" }

    fun next(context: Context): Pair<Long, String>? {
        val played = prefs(context).getStringSet("played", emptySet()) ?: emptySet()
        return upcoming(context).firstOrNull { "${day(it.first)}|${it.second}" !in played }
    }

    fun describeNext(context: Context): String? {
        val (at, prayer) = next(context) ?: return null
        val today = day(System.currentTimeMillis()) == day(at)
        val time = SimpleDateFormat(if (today) "HH:mm" else "EEE HH:mm", Locale.UK).format(Date(at))
        return "${name(prayer)} $time"
    }

    /** Set an alarm for the next adhan. Called after every change, adhan and restart. */
    fun arm(context: Context) {
        val c = context.applicationContext
        val am = c.getSystemService(AlarmManager::class.java) ?: return
        val intent = Intent(c, AlarmReceiver::class.java).setAction(ACTION)
        val next = next(c)
        if (next == null) {
            am.cancel(PendingIntent.getBroadcast(c, 40, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            return
        }
        intent.putExtra("prayer", next.second).putExtra("at", next.first)
        val pi = PendingIntent.getBroadcast(c, 40, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val at = maxOf(next.first, System.currentTimeMillis() + 1000)
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (_: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        }
    }

    fun fire(context: Context, prayer: String, at: Long) {
        val c = context.applicationContext
        if (claim(c, prayer, at)) {
            val mosque = try {
                JSONObject(prefs(c).getString("json", "{}")!!).optString("mosque", "")
            } catch (_: Exception) { "" }
            val time = SimpleDateFormat("HH:mm", Locale.UK).format(Date(at))
            Router.handle(c, "adhan", prayer, "${name(prayer)} adhan",
                listOf(mosque, time).filter { it.isNotBlank() }.joinToString(" · "),
                stale = System.currentTimeMillis() - at > LATE_MS)
        }
        arm(c)
    }
}

/** The phone's own adhan alarm going off. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prayer = intent.getStringExtra("prayer") ?: return Schedule.arm(context)
        ListenerService.start(context)   // keeps the app alive while the adhan plays
        Schedule.fire(context, prayer, intent.getLongExtra("at", System.currentTimeMillis()))
    }
}

/** Keep a screen's content clear of the status bar and the navigation bar. */
fun padForSystemBars(view: View) {
    val l = view.paddingLeft; val t = view.paddingTop; val r = view.paddingRight; val b = view.paddingBottom
    view.setOnApplyWindowInsetsListener { v, insets ->
        if (Build.VERSION.SDK_INT >= 30) {
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                or WindowInsets.Type.tappableElement())
            v.setPadding(l + bars.left, t + bars.top, r + bars.right, b + bars.bottom)
        } else {
            @Suppress("DEPRECATION")
            v.setPadding(l + insets.systemWindowInsetLeft, t + insets.systemWindowInsetTop,
                r + insets.systemWindowInsetRight, b + insets.systemWindowInsetBottom)
        }
        insets
    }
    view.requestApplyInsets()
}
