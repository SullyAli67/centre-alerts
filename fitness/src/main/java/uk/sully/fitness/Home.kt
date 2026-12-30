package uk.sully.fitness

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Executors

/**
 * The backup on the command centre. The phone's own copy is always the one in use; this keeps the
 * two the same whenever the phone is on the home Wi-Fi. If both changed something, the later change wins.
 */
object Home {
    private val worker = Executors.newSingleThreadExecutor()
    @Volatile private var doing = ""                 // "", searching, asking, syncing
    @Volatile private var number = ""
    @Volatile private var trouble = ""               // "", away, notfound, refused, busy
    @Volatile var tell: (() -> Unit)? = null         // the screen, while it's open

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("home", Context.MODE_PRIVATE)
    private fun key(c: Context) = prefs(c).getString("key", "")!!.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    fun linked(c: Context) = prefs(c).getString("key", "")!!.isNotEmpty()

    fun status(c: Context): String {
        val p = prefs(c)
        val state = when { doing == "searching" || doing == "asking" -> doing; linked(c) -> "linked"; else -> "none" }
        return JSONObject().put("state", state).put("number", number).put("trouble", trouble).put("syncing", doing == "syncing")
            .put("last", p.getLong("last", 0)).put("waiting", if (linked(c)) Store.changedSince(c, p.getLong("pushed", 0)).length() else 0).toString()
    }

    private fun now(state: String, problem: String = trouble) { doing = state; trouble = problem; tell?.invoke() }

    // ---------------------------------------------------------------- connecting

    fun connect(c: Context) {
        if (doing.isNotEmpty()) return
        now("searching", "")
        worker.execute {
            try {
                if (!Wire.onWifi(c)) return@execute now("", "away")
                val host = Wire.find(c, prefs(c).getString("host", "")!!) ?: return@execute now("", "notfound")
                val offer = Wire.Offer()
                val (code, answer) = Wire.plain(c, host, "/ask", JSONObject().put("number", offer.number).put("name", Build.MODEL).toString())
                if (code != 200) return@execute now("", "busy")
                val reply = JSONObject(answer)
                val key = offer.agree(reply.getString("number"))
                number = Wire.checkNumber(key)
                now("asking", "")
                val until = System.currentTimeMillis() + 10 * 60_000
                while (doing == "asking" && System.currentTimeMillis() < until) {
                    Thread.sleep(2500)
                    val state = try { JSONObject(Wire.plain(c, host, "/asked", JSONObject().put("id", reply.getString("id")).toString()).second).optString("state") } catch (_: IOException) { "wait" }
                    if (state == "yes" && doing == "asking") {
                        prefs(c).edit().putString("key", key.joinToString("") { "%02x".format(it) }).putString("host", host)
                            .putLong("pushed", 0).putInt("rev", 0).putLong("last", 0).commit()
                        doing = ""
                        plan(c)
                        run(c)
                        return@execute
                    }
                    if (state == "no") return@execute now("", "refused")
                }
                now("", if (doing == "asking") "refused" else "")
            } catch (e: Exception) { now("", "notfound") }
        }
    }

    fun stopAsking() { if (doing == "asking") now("", "") }

    fun leave(c: Context) {
        prefs(c).edit().remove("key").remove("pushed").remove("rev").remove("last").apply()
        c.getSystemService(JobScheduler::class.java).cancelAll()
        now("", "")
    }

    // ---------------------------------------------------------------- syncing

    fun sync(c: Context, then: (Boolean) -> Unit = {}) { worker.execute { then(if (linked(c)) run(c) else true) } }

    private fun run(c: Context): Boolean {
        val p = prefs(c)
        if (!Wire.onWifi(c)) { now("", "away"); return false }
        now("syncing")
        try {
            var host = p.getString("host", "")!!
            val answer = try { exchange(c, host) } catch (e: Wire.Refused) { throw e } catch (e: IOException) {
                // The command centre may have a new address. Looking takes a few seconds, so not on every try.
                if (System.currentTimeMillis() - p.getLong("looked", 0) < 10 * 60_000 && tell == null) throw e
                p.edit().putLong("looked", System.currentTimeMillis()).apply()
                host = Wire.find(c, host) ?: throw e
                p.edit().putString("host", host).apply()
                exchange(c, host)
            }
            pictures(c, host, answer.getJSONArray("pictures"))
            p.edit().putLong("last", System.currentTimeMillis()).apply()
            now("", "")
            return true
        } catch (e: Wire.Refused) { now("", "refused") } catch (e: Exception) { now("", "away") }
        return false
    }

    private fun exchange(c: Context, host: String, again: Boolean = false): JSONObject {
        val p = prefs(c)
        val since = p.getInt("rev", 0)
        val from = System.currentTimeMillis()
        val out = Store.changedSince(c, p.getLong("pushed", 0))
        val answer = JSONObject(Wire.box(c, host, key(c), "sync", JSONObject().put("since", since).put("records", out).toString()).first)
        if (answer.getInt("rev") < since && !again) {          // the backup was lost or replaced: send everything again
            p.edit().putInt("rev", 0).putLong("pushed", 0).commit()
            return exchange(c, host, true)
        }
        val got = answer.getJSONArray("records")
        if (got.length() > 0) { Store.merge(c, got); Widget.refresh(c) }
        p.edit().putInt("rev", answer.getInt("rev")).putLong("pushed", from).commit()
        return answer
    }

    private fun pictures(c: Context, host: String, there: JSONArray) {
        val held = (0 until there.length()).map { there.getString(it) }.toSet()
        for (id in Store.live(c, "pictures")) {
            val file = Pictures.file(c, id)
            val head = JSONObject().put("id", id).toString()
            if (file.exists() && id !in held) Wire.box(c, host, key(c), "put", head, file.readBytes())
            else if (!file.exists() && id in held) {
                val bytes = Wire.box(c, host, key(c), "get", head).second
                if (bytes.size > 100) Pictures.keep(c, id, bytes)
            }
        }
    }

    // ---------------------------------------------------------------- doing it without being asked

    private val wifi = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build()

    private fun job(c: Context, id: Int) = JobInfo.Builder(id, ComponentName(c, HomeJob::class.java)).setRequiredNetwork(wifi)

    /** Every hour while there's Wi-Fi. */
    fun plan(c: Context) {
        val jobs = c.getSystemService(JobScheduler::class.java)
        if (linked(c) && jobs.getPendingJob(1) == null) jobs.schedule(job(c, 1).setPeriodic(3_600_000).setPersisted(true).build())
    }

    /** Soon after a change, or as soon as there's Wi-Fi again; every 15 minutes or so until it gets through. */
    fun changed(c: Context) {
        if (!linked(c)) return
        val jobs = c.getSystemService(JobScheduler::class.java)
        if (jobs.getPendingJob(2) == null) jobs.schedule(job(c, 2).setMinimumLatency(10_000)
            .setBackoffCriteria(15 * 60_000, JobInfo.BACKOFF_POLICY_LINEAR).setPersisted(true).build())
    }
}

class HomeJob : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        Home.sync(applicationContext) { ok -> jobFinished(p, !ok && p.jobId == 2) }
        return true
    }
    override fun onStopJob(p: JobParameters) = p.jobId == 2
}
