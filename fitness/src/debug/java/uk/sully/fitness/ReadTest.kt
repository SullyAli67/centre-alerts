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
    private var left = 4

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        fun picture(n: String) = InputImage.fromBitmap(assets.open(n).use { BitmapFactory.decodeStream(it) }, 0)
        for (n in listOf("label1", "label2")) Reader.words(picture("$n.jpg")) { save(n, it) }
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
