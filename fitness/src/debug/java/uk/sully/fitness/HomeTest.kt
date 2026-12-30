package uk.sully.fitness

import android.app.Activity
import android.graphics.Bitmap
import android.os.Bundle
import org.json.JSONObject
import java.io.File

/** Test builds only: connects to the backup, syncs, wipes the app as if it were a new phone, and brings everything back. */
class HomeTest : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val c = applicationContext
        Thread {
            val out = JSONObject()
            try {
                fun wait(what: String, ok: () -> Boolean) { val end = System.currentTimeMillis() + 45_000; while (!ok()) { if (System.currentTimeMillis() > end) error("$what: ${Home.status(c)}"); Thread.sleep(300) } }
                fun synced(): Boolean { val done = java.util.concurrent.CompletableFuture<Boolean>(); Home.sync(c) { done.complete(it) }; return done.get() }
                Store.put(c, "days", "2026-12-29", JSONObject().put("s", "good"))
                val from = System.currentTimeMillis()
                Home.connect(c)
                wait("connect") { Home.linked(c) }
                out.put("connected_ms", System.currentTimeMillis() - from)
                val id = Pictures.save(c, Bitmap.createBitmap(1200, 1600, Bitmap.Config.ARGB_8888).apply { eraseColor(-0xda9c37) })
                Store.put(c, "pictures", id, JSONObject().put("date", "2026-12-30").put("pose", "front"))
                Store.put(c, "workouts", "push", JSONObject().put("name", "My push day"))
                check(synced()) { "sync " + Home.status(c) }
                val size = Pictures.file(c, id).length()
                Home.leave(c)
                Store.wipe(c)
                Store.put(c, "workouts", "push", JSONObject().put("name", "Push").put("seed", true))
                check(Store.get(c, "days", "2026-12-29") == null)
                Home.connect(c)
                wait("connect again") { Home.linked(c) }
                check(synced()) { "second sync " + Home.status(c) }
                check(Store.get(c, "days", "2026-12-29")?.optString("s") == "good") { "day not restored" }
                check(Store.get(c, "workouts", "push")?.optString("name") == "My push day") { "own workout was replaced by the starter one" }
                check(Pictures.file(c, id).length() == size) { "picture not restored" }
                Store.remove(c, "pictures", id); Pictures.delete(c, id)
                check(synced()); check(!Pictures.file(c, id).exists()) { "deleted picture came back" }
                check(JSONObject(Home.status(c)).getInt("waiting") == 0) { "still waiting " + Home.status(c) }
                out.put("ok", true)
            } catch (e: Throwable) { out.put("ok", false).put("why", e.toString()) }
            File(cacheDir, "home.json").writeText(out.put("end", 1).toString())
        }.start()
    }
}
