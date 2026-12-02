package uk.sully.centre

import android.Manifest
import android.app.Activity
import android.content.ContentUris
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.provider.CalendarContract
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** The Home tab: the day at a glance. */
class HomeScreen(private val a: Activity) {
    val view: ScrollView
    private val column: LinearLayout
    private val greeting: TextView
    private val prayerCard = Ui.card(a, Ui.color(a, R.color.green))
    private val modeRow = Ui.row(a)
    private val calendarCard = Ui.card(a)
    private val houseCard = Ui.card(a)
    private var calendarRead = 0L
    private var summaryRead = 0L
    private var summary: org.json.JSONObject? = null
    private var reached: Boolean? = null       // null: not asked yet
    var onOpen: (String) -> Unit = {}

    init {
        val built = Ui.page(a, "Amaanah")
        view = built.first
        column = built.second
        greeting = Ui.text(a, "", 16f, R.color.muted)
        column.addView(greeting)
        column.addView(Ui.gap(a, 12))
        column.addView(prayerCard)
        column.addView(Ui.text(a, "Adhan on this phone", 13f, R.color.muted))
        column.addView(Ui.gap(a, 6))
        column.addView(modeRow)
        column.addView(Ui.gap(a, 16))
        column.addView(calendarCard)
        column.addView(houseCard)
        buildHouse()
    }

    fun refresh(force: Boolean = false) {
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val part = when (hour) { in 5..11 -> "Good morning"; in 12..17 -> "Good afternoon"; else -> "Good evening" }
        greeting.text = "$part · " + SimpleDateFormat("EEEE d MMMM", Locale.UK).format(Date())
        buildPrayer()
        buildModes()
        if (force || System.currentTimeMillis() - calendarRead > 60_000) buildCalendar()
        if (force || System.currentTimeMillis() - summaryRead > 60_000) fetchSummary()
    }

    private fun fetchSummary() {
        summaryRead = System.currentTimeMillis()
        if (!Hub.paired(a)) { reached = null; summary = null; buildHouse(); return }
        Thread {
            val got = Hub.call(a, "/api/summary")
            a.runOnUiThread {
                reached = got != null && !got.has("_failed")
                if (reached == true) summary = got
                buildHouse()
            }
        }.start()
    }

    // ---------------------------------------------------------------- prayer card

    private fun buildPrayer() {
        prayerCard.removeAllViews()
        val white = 0xFFFFFFFF.toInt()
        val soft = 0xCCFFFFFF.toInt()
        val gold = Ui.color(a, R.color.gold)
        val today = Schedule.today(a)
        val next = Schedule.next(a)
        if (today.isEmpty() && next == null) {
            prayerCard.addView(label("Prayer times", 18f, white, true))
            prayerCard.addView(label("Waiting for the times from the command centre. Send /phone times to the bot.", 14f, soft))
            return
        }
        if (next != null) {
            val (at, prayer) = next
            val mins = ((at - System.currentTimeMillis()) / 60_000).coerceAtLeast(0)
            val until = when {
                mins < 1 -> "now"
                mins < 60 -> "in $mins min"
                else -> "in ${mins / 60} h ${mins % 60} min"
            }
            val clock = SimpleDateFormat("HH:mm", Locale.UK).format(Date(at))
            prayerCard.addView(label("Next: ${Schedule.name(prayer)}", 15f, soft))
            prayerCard.addView(label("$clock  ·  $until", 30f, white, true))
        }
        // Today's five, the next one in gold.
        val row = Ui.row(a)
        row.setPadding(0, Ui.dp(a, 12), 0, 0)
        val nextKey = next?.let { if (sameDay(it.first)) it.second else null }
        for ((prayer, hm, at) in today) {
            val passed = at < System.currentTimeMillis() - 60_000 && prayer != nextKey
            val cell = LinearLayout(a).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
            }
            val colour = when { prayer == nextKey -> gold; passed -> 0x88FFFFFF.toInt(); else -> white }
            cell.addView(label(Schedule.name(prayer), 13f, colour, prayer == nextKey).apply { gravity = Gravity.CENTER })
            cell.addView(label(hm, 16f, colour, true).apply { gravity = Gravity.CENTER })
            row.addView(cell)
        }
        prayerCard.addView(row)
        val mosque = Schedule.mosque(a)
        if (mosque.isNotBlank()) prayerCard.addView(label(mosque, 12f, soft).apply {
            gravity = Gravity.END; setPadding(0, Ui.dp(a, 10), 0, 0)
        })
        prayerCard.setOnClickListener { a.startActivity(Intent(a, QiblaMapActivity::class.java)) }
    }

    private fun sameDay(ms: Long): Boolean {
        val f = SimpleDateFormat("yyyyMMdd", Locale.UK)
        return f.format(Date(ms)) == f.format(Date())
    }

    private fun label(s: String, size: Float, colour: Int, bold: Boolean = false) = TextView(a).apply {
        text = s; textSize = size; setTextColor(colour)
        if (bold) setTypeface(typeface, Typeface.BOLD)
        layoutParams = LinearLayout.LayoutParams(-1, -2)
    }

    // ---------------------------------------------------------------- adhan mode

    private fun buildModes() {
        modeRow.removeAllViews()
        val s = Settings(a)
        for (mode in Modes.order) {
            modeRow.addView(Ui.chip(a, Modes.label(mode), s.mode == mode) {
                s.mode = mode
                Notifier.updateService(a)
                refresh()
            })
        }
    }

    // ---------------------------------------------------------------- calendar

    private fun buildCalendar() {
        calendarRead = System.currentTimeMillis()
        calendarCard.removeAllViews()
        val head = Ui.row(a)
        head.addView(Ui.text(a, "Calendar", 18f, R.color.ink, bold = true).apply {
            layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
        })
        head.addView(TextView(a).apply {
            text = "+ Add"
            textSize = 15f
            setTextColor(Ui.color(a, R.color.green))
            setTypeface(typeface, Typeface.BOLD)
            setPadding(Ui.dp(a, 8), 0, 0, 0)
            setOnClickListener {
                try {
                    a.startActivity(Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI))
                } catch (_: Exception) { }
            }
        })
        calendarCard.addView(head)
        calendarCard.addView(Ui.gap(a, 6))

        if (a.checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
            calendarCard.addView(Ui.text(a, "Show your shared Google Calendar here.", 15f, R.color.muted))
            calendarCard.addView(Ui.text(a, "Tap to allow", 15f, R.color.green, bold = true).apply {
                setPadding(0, Ui.dp(a, 8), 0, 0)
                setOnClickListener { a.requestPermissions(arrayOf(Manifest.permission.READ_CALENDAR), 30) }
            })
            return
        }
        val events = readEvents()
        if (events.isEmpty()) {
            calendarCard.addView(Ui.text(a, "Nothing today or tomorrow.", 15f, R.color.muted))
            return
        }
        var lastDay = ""
        for (e in events) {
            val dayLabel = if (sameDay(e.begin)) "Today" else "Tomorrow"
            if (dayLabel != lastDay) {
                calendarCard.addView(Ui.text(a, dayLabel, 13f, R.color.muted, bold = true).apply {
                    setPadding(0, Ui.dp(a, 8), 0, Ui.dp(a, 2))
                })
                lastDay = dayLabel
            }
            val line = Ui.row(a).apply {
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, Ui.dp(a, 5), 0, Ui.dp(a, 5))
                setOnClickListener {
                    try {
                        a.startActivity(Intent(Intent.ACTION_VIEW,
                            ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, e.id)))
                    } catch (_: Exception) { }
                }
            }
            line.addView(android.view.View(a).apply {
                background = GradientDrawable().apply { cornerRadius = Ui.dp(a, 4).toFloat(); setColor(e.colour or 0xFF000000.toInt()) }
                layoutParams = LinearLayout.LayoutParams(Ui.dp(a, 5), Ui.dp(a, 32)).apply { marginEnd = Ui.dp(a, 10) }
            })
            val words = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL; layoutParams = LinearLayout.LayoutParams(0, -2, 1f) }
            words.addView(Ui.text(a, e.title, 15f, R.color.ink, bold = true))
            val f = SimpleDateFormat("HH:mm", Locale.UK)
            words.addView(Ui.text(a, (if (e.allDay) "All day" else "${f.format(Date(e.begin))}–${f.format(Date(e.end))}") +
                "  ·  ${e.calendar}", 13f, R.color.muted))
            line.addView(words)
            calendarCard.addView(line)
        }
    }

    private class Event(val id: Long, val title: String, val begin: Long, val end: Long,
                        val allDay: Boolean, val colour: Int, val calendar: String)

    private fun readEvents(): List<Event> {
        val now = System.currentTimeMillis()
        val endOfTomorrow = Calendar.getInstance().apply {
            add(Calendar.DAY_OF_YEAR, 2); set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0)
        }.timeInMillis
        val uri = CalendarContract.Instances.CONTENT_URI.buildUpon().also {
            ContentUris.appendId(it, now - 12 * 3600_000L)
            ContentUris.appendId(it, endOfTomorrow)
        }.build()
        val out = mutableListOf<Event>()
        try {
            a.contentResolver.query(uri, arrayOf(
                CalendarContract.Instances.EVENT_ID, CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN, CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.DISPLAY_COLOR,
                CalendarContract.Instances.CALENDAR_DISPLAY_NAME,
            ), null, null, "${CalendarContract.Instances.BEGIN} ASC")?.use { c ->
                while (c.moveToNext() && out.size < 8) {
                    val allDay = c.getInt(4) == 1
                    var begin = c.getLong(2)
                    var end = c.getLong(3)
                    if (allDay) {
                        // All-day events are stored in UTC midnights; show them on their own day.
                        val tz = java.util.TimeZone.getDefault()
                        begin -= tz.getOffset(begin); end -= tz.getOffset(end)
                    }
                    if (end <= now && !allDay) continue
                    if (allDay && end <= now) continue
                    out += Event(c.getLong(0), c.getString(1) ?: "(no title)", begin, end, allDay,
                        c.getInt(5), c.getString(6) ?: "")
                }
            }
        } catch (_: SecurityException) { }
        return out
    }

    // ---------------------------------------------------------------- house

    private fun buildHouse() {
        houseCard.removeAllViews()
        houseCard.addView(Ui.text(a, "House and family", 18f, R.color.ink, bold = true))
        houseCard.addView(Ui.gap(a, 4))
        val s = summary
        when {
            !Hub.paired(a) -> {
                houseCard.addView(Ui.text(a, "Pair Amaanah with the command centre to see the house, " +
                    "tasks, the baby log and more here.", 14f, R.color.muted))
                houseCard.addView(link("Pair in More ›") { onOpen("more") })
                return
            }
            reached == false && s == null -> {
                houseCard.addView(Ui.text(a, "Away from home, or the command centre is off. The house " +
                    "and family parts work on the home Wi-Fi.", 14f, R.color.muted))
                return
            }
            s == null -> {
                houseCard.addView(Ui.text(a, "Checking…", 14f, R.color.muted))
                return
            }
        }
        val lines = s!!.optJSONArray("lines")
        for (i in 0 until (lines?.length() ?: 0)) {
            houseCard.addView(Ui.text(a, lines!!.optString(i), 15f, R.color.ink).apply {
                setPadding(0, Ui.dp(a, 4), 0, Ui.dp(a, 4))
                setOnClickListener { onOpen("family") }
            })
        }
        val house = s.optJSONObject("house")
        for (key in listOf("heating", "playing")) {
            val text = house?.optString(key).orEmpty().lineSequence().firstOrNull().orEmpty()
            if (text.isNotBlank() && !text.startsWith("Checking")) houseCard.addView(Ui.text(a, text, 15f, R.color.ink).apply {
                setPadding(0, Ui.dp(a, 4), 0, Ui.dp(a, 4))
                setOnClickListener { onOpen("control") }
            })
        }
        if (reached == false) houseCard.addView(Ui.text(a, "(Not on the home Wi-Fi: this was the last update.)", 13f, R.color.muted))
        houseCard.addView(Ui.gap(a, 8))
        val scenes = listOf("movie" to "🎬 Movie", "evening" to "🌆 Evening", "dinner" to "🍽️ Dinner",
            "bright" to "💡 Bright", "nightlight" to "🌙 Night", "goodnight" to "😴 Goodnight")
        for (pair in scenes.chunked(3)) {
            val row = Ui.row(a).apply { setPadding(0, 0, 0, Ui.dp(a, 6)) }
            for ((scene, label) in pair) row.addView(Ui.chip(a, label, false) { runScene(scene) })
            houseCard.addView(row)
        }
        val links = Ui.row(a)
        links.addView(link("Control ›") { onOpen("control") }.apply { layoutParams = android.widget.LinearLayout.LayoutParams(0, -2, 1f) })
        links.addView(link("Family ›") { onOpen("family") }.apply { layoutParams = android.widget.LinearLayout.LayoutParams(0, -2, 1f) })
        houseCard.addView(links)
    }

    private fun link(text: String, onTap: () -> Unit) = TextView(a).apply {
        this.text = text
        textSize = 15f
        setTextColor(Ui.color(a, R.color.green))
        setTypeface(typeface, Typeface.BOLD)
        setPadding(0, Ui.dp(a, 10), 0, Ui.dp(a, 4))
        setOnClickListener { onTap() }
    }

    private fun runScene(scene: String) {
        android.widget.Toast.makeText(a, "Running $scene…", android.widget.Toast.LENGTH_SHORT).show()
        Thread {
            val got = Hub.call(a, "/api/say", org.json.JSONObject().put("text", "/scene $scene"))
            val replies = got?.optJSONArray("replies")
            val text = if (got == null) "Can't reach the command centre (home Wi-Fi only)."
            else if (replies != null && replies.length() > 0) replies.getJSONObject(replies.length() - 1).optString("text")
            else "Done."
            a.runOnUiThread { android.widget.Toast.makeText(a, text.take(140), android.widget.Toast.LENGTH_LONG).show() }
        }.start()
    }
}
