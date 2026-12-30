package uk.sully.fitness

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.time.DayOfWeek
import java.time.temporal.TemporalAdjusters

/** The home screen widget: the week as a barbell, and three buttons for today. */
class Widget : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = ids.forEach { m.updateAppWidget(it, build(c)) }

    override fun onReceive(c: Context, intent: Intent) {
        if (intent.action == MARK) {
            val v = intent.getStringExtra("v")
            if (v in BUTTONS.keys) {
                val day = Store.today().toString()
                val before = Store.get(c, "days", day)
                if (before?.optString("s") != v) {
                    val why = if (v == "good") JSONArray() else before?.optJSONArray("why") ?: JSONArray()
                    Store.put(c, "days", day, JSONObject().put("s", v).put("why", why))
                }
            }
            refresh(c)
        } else super.onReceive(c, intent)
    }

    companion object {
        const val MARK = "uk.sully.fitness.MARK"
        private class Look(val view: Int, val on: Int, val text: Int, val plate: Int, val height: Float)
        private val BUTTONS = linkedMapOf(
            "good" to Look(R.id.good, R.drawable.on_blue, Color.WHITE, 0xFF3B76DB.toInt(), 86f),
            "ok" to Look(R.id.ok, R.drawable.on_yellow, 0xFF17222E.toInt(), 0xFFE5AA0C.toInt(), 60f),
            "off" to Look(R.id.off, R.drawable.on_red, Color.WHITE, 0xFFD5483A.toInt(), 36f))

        fun refresh(c: Context) {
            val m = AppWidgetManager.getInstance(c)
            val ids = m.getAppWidgetIds(ComponentName(c, Widget::class.java))
            if (ids.isNotEmpty()) m.updateAppWidget(ids, build(c))
        }

        fun build(c: Context): RemoteViews {
            val v = RemoteViews(c.packageName, R.layout.widget)
            val today = Store.today()
            val monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            val week = (0L..6L).map { Store.get(c, "days", monday.plusDays(it).toString())?.optString("s") }
            val now = week[today.dayOfWeek.value - 1]
            val good = week.count { it == "good" }
            val trained = Store.workoutsBetween(c, monday.toString(), monday.plusDays(6).toString())
            val sum = "$good good ${if (good == 1) "day" else "days"}, $trained ${if (trained == 1) "workout" else "workouts"} this week"
            v.setTextViewText(R.id.line, if (now == null) "How did today go?" else sum)
            v.setImageViewBitmap(R.id.bar, barbell(week, today.dayOfWeek.value - 1))
            v.setContentDescription(R.id.bar, sum)
            BUTTONS.entries.forEachIndexed { i, (key, look) ->
                if (key == now) {
                    v.setInt(look.view, "setBackgroundResource", look.on)
                    v.setTextColor(look.view, look.text)
                }
                v.setOnClickPendingIntent(look.view, PendingIntent.getBroadcast(c, i + 1,
                    Intent(c, Widget::class.java).setAction(MARK).putExtra("v", key),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            }
            v.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, 0,
                Intent(c, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            return v
        }

        private fun barbell(week: List<String?>, now: Int): Bitmap {
            val k = 3f
            val b = Bitmap.createBitmap((340 * k).toInt(), (90 * k).toInt(), Bitmap.Config.ARGB_8888)
            val g = Canvas(b).apply { scale(k, k) }
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            p.color = 0xFF8D9BAA.toInt()
            g.drawRoundRect(0f, 42f, 340f, 48f, 3f, 3f, p)
            g.drawRoundRect(20f, 32f, 28f, 58f, 2f, 2f, p)
            g.drawRoundRect(312f, 32f, 320f, 58f, 2f, 2f, p)
            week.forEachIndexed { i, s ->
                val x = 38 + i * 38.5f
                val look = BUTTONS[s]
                if (look != null) {
                    p.style = Paint.Style.FILL
                    p.color = look.plate
                    g.drawRoundRect(x, 45 - look.height / 2, x + 33, 45 + look.height / 2, 6f, 6f, p)
                } else {
                    // An empty slot: clear the bar behind it, then outline it, thicker for today.
                    p.style = Paint.Style.FILL
                    p.xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.CLEAR)
                    g.drawRoundRect(x, 27f, x + 33, 63f, 6f, 6f, p)
                    p.xfermode = null
                    p.style = Paint.Style.STROKE
                    p.strokeWidth = if (i == now) 3f else 1.2f
                    p.color = 0xFF8D9BAA.toInt()
                    g.drawRoundRect(x + 1.5f, 28.5f, x + 31.5f, 61.5f, 6f, 6f, p)
                }
            }
            return b
        }
    }
}
