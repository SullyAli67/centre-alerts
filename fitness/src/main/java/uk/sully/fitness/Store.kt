package uk.sully.fitness

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime

/**
 * Everything the app knows, in one file on the phone.
 *
 * Shape: kind -> id -> record, e.g. days -> 2026-12-30 -> {"s":"good","t":...}.
 * "t" is when the record last changed. Deleted records stay as {"gone":true} so that
 * syncing with the command centre can pass deletions on.
 */
object Store {
    private var data: JSONObject? = null

    /** Up to 3 in the morning still counts as the day before (calc.js has the same rule). */
    fun today(): LocalDate = LocalDateTime.now().minusHours(3).toLocalDate()

    private fun file(c: Context) = AtomicFile(File(c.filesDir, "fitness.json"))
    private fun spare(c: Context) = File(c.filesDir, "fitness-spare.json")

    @Synchronized
    private fun load(c: Context): JSONObject {
        data?.let { return it }
        val main = File(c.filesDir, "fitness.json")
        val read = try { JSONObject(String(file(c).readFully())) } catch (e: Exception) {
            // Unreadable: keep the damaged file for inspection and go back to yesterday's spare.
            if (main.exists()) main.copyTo(File(c.filesDir, "fitness-damaged.json"), overwrite = true)
            try { JSONObject(spare(c).readText()) } catch (_: Exception) { JSONObject() }
        }
        return read.also { data = it }
    }

    private fun save(c: Context) {
        val text = load(c).toString()
        val main = File(c.filesDir, "fitness.json")
        if (main.exists() && System.currentTimeMillis() - spare(c).lastModified() > 86_400_000L) {
            main.copyTo(spare(c), overwrite = true)
        }
        val f = file(c)
        val out = f.startWrite()
        try { out.write(text.toByteArray()); f.finishWrite(out) } catch (e: Exception) { f.failWrite(out); throw e }
    }

    @Synchronized fun all(c: Context): String = load(c).toString()

    @Synchronized fun get(c: Context, kind: String, id: String): JSONObject? =
        load(c).optJSONObject(kind)?.optJSONObject(id)?.takeIf { !it.optBoolean("gone") }

    @Synchronized fun put(c: Context, kind: String, id: String, record: JSONObject) {
        val d = load(c)
        val box = d.optJSONObject(kind) ?: JSONObject().also { d.put(kind, it) }
        box.put(id, record.put("t", System.currentTimeMillis()))
        save(c)
    }

    fun remove(c: Context, kind: String, id: String) = put(c, kind, id, JSONObject().put("gone", true))

    /** Restoring a copy. What was there before is kept beside it. */
    @Synchronized fun replace(c: Context, text: String) {
        val new = JSONObject(text)
        require(new.optJSONObject("workouts") != null && new.optJSONObject("meta") != null) { "not a copy from this app" }
        File(c.filesDir, "fitness-before-restore.json").writeText(all(c))
        data = new
        save(c)
    }

    @Synchronized fun workoutsBetween(c: Context, from: String, to: String): Int {
        val s = load(c).optJSONObject("sessions") ?: return 0
        return s.keys().asSequence().map { s.getJSONObject(it) }
            .count { !it.optBoolean("gone") && it.optString("date") in from..to }
    }
}
