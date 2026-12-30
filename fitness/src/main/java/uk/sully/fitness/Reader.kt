package uk.sully.fitness

import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.hypot

/** Reads barcodes and printed words on the phone itself. Both readers are built into the app. */
object Reader {
    fun barcodes(): BarcodeScanner = BarcodeScanning.getClient(BarcodeScannerOptions.Builder()
        .setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E).build())

    /** Every word with its centre, size and tilt; label.js works out the table from these. */
    fun words(image: InputImage, done: (JSONArray?) -> Unit) {
        val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        reader.process(image).addOnSuccessListener { text ->
            val out = JSONArray()
            for (block in text.textBlocks) for (line in block.lines) for (e in line.elements) {
                val p = e.cornerPoints ?: continue
                out.put(JSONObject().put("t", e.text)
                    .put("x", p.sumOf { it.x } / 4.0).put("y", p.sumOf { it.y } / 4.0)
                    .put("w", hypot((p[1].x - p[0].x).toDouble(), (p[1].y - p[0].y).toDouble()))
                    .put("h", hypot((p[3].x - p[0].x).toDouble(), (p[3].y - p[0].y).toDouble()))
                    .put("a", line.angle.toDouble()))
            }
            done(out)
        }.addOnFailureListener { done(null) }.addOnCompleteListener { reader.close() }
    }
}
