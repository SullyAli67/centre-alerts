package uk.sully.fitness

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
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
        // Things the app puts in by itself on a new phone never replace what a backup holds.
        val first = record.optBoolean("seed").also { record.remove("seed") }
        box.put(id, record.put("t", if (first) 1L else System.currentTimeMillis()))
        save(c)
        Home.changed(c)
    }

    fun remove(c: Context, kind: String, id: String) = put(c, kind, id, JSONObject().put("gone", true))

    /** Restoring a copy. What was there before is kept beside it. */
    @Synchronized fun replace(c: Context, text: String) {
        val new = JSONObject(text)
        require(new.optJSONObject("workouts") != null && new.optJSONObject("meta") != null) { "not a copy from this app" }
        File(c.filesDir, "fitness-before-restore.json").writeText(all(c))
        // Everything restored counts as changed now, and anything not in the copy as deleted, so the backup follows.
        val now = System.currentTimeMillis()
        val old = load(c)
        for (kind in old.keys()) {
            val box = new.optJSONObject(kind) ?: JSONObject().also { new.put(kind, it) }
            for (id in old.optJSONObject(kind)?.keys() ?: continue) if (!box.has(id) && kind != "pictures") box.put(id, JSONObject().put("gone", true))
        }
        for (kind in new.keys()) new.optJSONObject(kind)?.let { box -> for (id in box.keys()) box.optJSONObject(id)?.put("t", now) }
        old.optJSONObject("pictures")?.let { new.put("pictures", it) }     // pictures aren't in a copy, so leave them alone
        data = new
        save(c)
        Home.changed(c)
    }

    /** [[kind, id, record], ...] for everything changed at or after a time. */
    @Synchronized fun changedSince(c: Context, t: Long): JSONArray {
        val out = JSONArray()
        val d = load(c)
        for (kind in d.keys()) {
            val box = d.optJSONObject(kind) ?: continue
            for (id in box.keys()) { val r = box.optJSONObject(id) ?: continue; if (r.optLong("t") >= t) out.put(JSONArray().put(kind).put(id).put(r)) }
        }
        return JSONArray(out.toString())        // a snapshot, so later changes can't alter it
    }

    /** Records from the backup: each replaces ours only if it is newer. */
    @Synchronized fun merge(c: Context, records: JSONArray) {
        val d = load(c)
        for (i in 0 until records.length()) {
            val r = records.getJSONArray(i)
            val box = d.optJSONObject(r.getString(0)) ?: JSONObject().also { d.put(r.getString(0), it) }
            val new = r.getJSONObject(2)
            val old = box.optJSONObject(r.getString(1))
            if (old != null && old.optLong("t") >= new.optLong("t")) continue
            box.put(r.getString(1), new)
            if (r.getString(0) == "pictures" && new.optBoolean("gone")) try { Pictures.delete(c, r.getString(1)) } catch (_: IllegalArgumentException) { }
        }
        save(c)
    }

    @Synchronized fun live(c: Context, kind: String): List<String> {
        val box = load(c).optJSONObject(kind) ?: return emptyList()
        return box.keys().asSequence().filter { !box.getJSONObject(it).optBoolean("gone") }.toList()
    }

    /** For tests: forget everything, as on a new phone. */
    @Synchronized fun wipe(c: Context) { data = null; c.filesDir.listFiles()?.forEach { it.deleteRecursively() } }

    @Synchronized fun workoutsBetween(c: Context, from: String, to: String): Int {
        val s = load(c).optJSONObject("sessions") ?: return 0
        return s.keys().asSequence().map { s.getJSONObject(it) }
            .count { !it.optBoolean("gone") && it.optString("date") in from..to }
    }
}
