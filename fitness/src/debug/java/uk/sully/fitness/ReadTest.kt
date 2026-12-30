package uk.sully.fitness

import android.app.Activity
import android.graphics.BitmapFactory
import android.os.Bundle
import com.google.mlkit.vision.common.InputImage
import org.json.JSONObject
import java.io.File
import java.net.URL

/** Test builds only: reads the sample pictures, looks one barcode up, and tries an address that must be refused. */
class ReadTest : Activity() {
    private val out = JSONObject()
    private var left = 5

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val drawn = android.graphics.Bitmap.createBitmap(600, 800, android.graphics.Bitmap.Config.ARGB_8888).apply { eraseColor(0xFF2563C9.toInt()) }
        val id = Pictures.save(this, drawn)
        val there = Pictures.forScreen(this, id, 300).length > 200
        Pictures.delete(this, id)
        out.put("pictures", there && Pictures.forScreen(this, id, 300) == "" && Pictures.forScreen(this, "../../x", 300) == "")
        fun picture(n: String) = InputImage.fromBitmap(assets.open(n).use { BitmapFactory.decodeStream(it) }, 0)
        for (n in listOf("label1", "label2", "watch")) Reader.words(picture("$n.jpg")) { save(n, it) }
        Reader.barcodes().process(picture("barcode.png"))
            .addOnSuccessListener { save("barcode", it.firstOrNull()?.rawValue) }.addOnFailureListener { save("barcode", "failed $it") }
        Thread {
            val (s, p) = Lookup.product("3017620422003", "test")
            val refused = listOf("https://firebaselogging.googleapis.com/", "https://www.google.com/").all { u ->
                try { URL(u).openConnection().getInputStream().close(); false } catch (e: javax.net.ssl.SSLException) { true } catch (e: Exception) { false }
            }
            runOnUiThread { out.put("lookup", s).put("product", p); save("refused", refused) }
        }.start()
    }

    private fun save(k: String, v: Any?) {
        out.put(k, v ?: "nothing")
        if (--left == 0) File(filesDir, "read.json").writeText(out.toString())
    }
}
