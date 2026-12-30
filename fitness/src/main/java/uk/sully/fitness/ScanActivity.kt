package uk.sully.fitness

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.WindowInsets
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import com.google.mlkit.vision.common.InputImage
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors

/**
 * The camera screen. "code" watches for a barcode; "label" takes one photo and reads its words.
 * "watch" does the same for a watch face. Those photos are only held in memory and never saved.
 * "picture" takes a progress picture, with a timer and a faint copy of the last one to line up with.
 */
class ScanActivity : ComponentActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var view: PreviewView
    private lateinit var message: TextView
    private lateinit var shutter: TextView
    private var camera: Camera? = null
    private var capture: ImageCapture? = null
    private var done = false
    private var lastSeen = ""
    private val scanner by lazy { Reader.barcodes() }
    private val mode get() = intent.getStringExtra(MODE) ?: "code"
    private val picture get() = mode == "picture"
    private val label get() = mode == "label" || mode == "watch"
    private val still get() = label || picture
    private var front = true
    private var timer = true
    private var ghost: ImageView? = null
    private val clock = Handler(Looper.getMainLooper())

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        view = PreviewView(this).apply { scaleType = if (still) PreviewView.ScaleType.FIT_CENTER else PreviewView.ScaleType.FILL_CENTER }
        message = text(when (mode) {
            "label" -> "Fill the screen with the nutrition table, flat and in focus"
            "watch" -> "Fill the screen with the watch face"
            "picture" -> "Prop the phone up, tap Take photo, then step back"
            else -> "Point at the barcode"
        }).apply { setPadding(dp(18), dp(12), dp(18), dp(12)) }
        shutter = button("Take photo") { shoot() }
        val light = button("Light") { camera?.let { c -> c.cameraControl.enableTorch(c.cameraInfo.torchState.value != 1) } }
        val row = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            addView(button("Cancel") { finish() }, side())
            if (still) addView(shutter, side())
            if (picture) {
                addView(button("Flip") { front = !front; start() }, side())
                addView(button("Timer on") { }.apply { setOnClickListener { timer = !timer; text = if (timer) "Timer on" else "Timer off" } }, side())
            } else addView(light, side())
        }
        val bars = FrameLayout(this).apply {
            addView(message, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { setMargins(dp(16), dp(16), dp(16), 0) })
            addView(row, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply { bottomMargin = dp(20) })
        }
        setContentView(FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(view, FrameLayout.LayoutParams(-1, -1))
            if (picture) Pictures.load(this@ScanActivity, lastPicture(), 1200)?.let { last ->
                ghost = ImageView(this@ScanActivity).apply { setImageBitmap(last); scaleType = ImageView.ScaleType.FIT_CENTER; alpha = 0.28f }
                addView(ghost, FrameLayout.LayoutParams(-1, -1))
            }
            addView(bars, FrameLayout.LayoutParams(-1, -1))
            setOnApplyWindowInsetsListener { _, i ->
                val s = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                bars.setPadding(s.left, s.top, s.right, s.bottom)
                i
            }
        })
        if (picture) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) start()
        else if (state == null) requestPermissions(arrayOf(Manifest.permission.CAMERA), 1)
    }

    @Deprecated("Deprecated in Java")
    override fun onRequestPermissionsResult(code: Int, names: Array<String>, results: IntArray) {
        @Suppress("DEPRECATION")
        super.onRequestPermissionsResult(code, names, results)
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) start()
        else if (results.isNotEmpty()) { setResult(RESULT_OK, Intent().putExtra("denied", true)); finish() }
    }

    private fun lastPicture() = try { JSONObject(intent.getStringExtra(BACK) ?: "{}").optString("last") } catch (e: org.json.JSONException) { "" }

    private fun start() {
        val soon = ProcessCameraProvider.getInstance(this)
        soon.addListener({
            if (isDestroyed) return@addListener
            try {
                val cameras = soon.get()
                val preview = Preview.Builder().build().also { it.setSurfaceProvider(view.surfaceProvider) }
                cameras.unbindAll()
                val lens = if (picture && front && cameras.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                ghost?.scaleX = if (lens == CameraSelector.DEFAULT_FRONT_CAMERA) -1f else 1f   // the front camera's view is a mirror
                camera = if (still) {
                    capture = ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY).build()
                    cameras.bindToLifecycle(this, lens, preview, capture)
                } else {
                    val watch = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                    watch.setAnalyzer(worker) { look(it) }
                    cameras.bindToLifecycle(this, lens, preview, watch)
                }
            } catch (e: Exception) { message.text = "The camera couldn't start. Close other camera apps and try again." }
        }, mainExecutor)
    }

    @OptIn(ExperimentalGetImage::class)
    private fun look(frame: ImageProxy) {
        val image = frame.image
        if (image == null || done) return frame.close()
        scanner.process(InputImage.fromMediaImage(image, frame.imageInfo.rotationDegrees)).addOnSuccessListener { found ->
            // The same number twice running, so a half-seen barcode isn't taken as another product.
            val code = found.firstNotNullOfOrNull { it.rawValue }?.takeIf { c -> c.length in 8..14 && c.all(Char::isDigit) } ?: return@addOnSuccessListener
            if (code != lastSeen) { lastSeen = code; return@addOnSuccessListener }
            if (done) return@addOnSuccessListener
            done = true
            view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
            setResult(RESULT_OK, Intent().putExtra("code", code))
            finish()
        }.addOnCompleteListener { frame.close() }
    }

    private fun shoot() {
        if (capture == null) return
        shutter.isEnabled = false
        if (picture && timer) count(10) else take()
    }

    private fun count(left: Int) {
        if (left == 0) return take()
        message.text = "$left"
        message.textSize = 44f
        clock.postDelayed({ count(left - 1) }, 1000)
    }

    private fun take() {
        val c = capture ?: return
        message.textSize = 17f
        message.text = "Hold still"
        c.takePicture(worker, object : ImageCapture.OnImageCapturedCallback() {
            override fun onCaptureSuccess(photo: ImageProxy) {
                val picture = try {
                    val bytes = photo.planes[0].buffer.let { b -> ByteArray(b.remaining()).also(b::get) }
                    upright(bytes, photo.imageInfo.rotationDegrees)
                } catch (e: Exception) { null } finally { photo.close() }
                runOnUiThread { if (picture == null) failed() else if (this@ScanActivity.picture) keep(picture) else read(picture) }
            }
            override fun onError(e: ImageCaptureException) = runOnUiThread { failed() }
        })
    }

    /** Turned the right way up and no larger than reading needs. */
    private fun upright(bytes: ByteArray, turn: Int): Bitmap {
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        var step = 1
        while (maxOf(size.outWidth, size.outHeight) / (step * 2) >= 2400) step *= 2
        val b = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = step })
        return Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postRotate(turn.toFloat()) }, true)
    }

    private fun keep(photo: Bitmap) {
        val k = minOf(1f, 1600f / maxOf(photo.width, photo.height))
        val id = Pictures.save(this, Bitmap.createScaledBitmap(photo, (photo.width * k).toInt(), (photo.height * k).toInt(), true))
        setResult(RESULT_OK, Intent().putExtra("picture", id).putExtra(BACK, intent.getStringExtra(BACK)))
        finish()
    }

    private fun read(picture: Bitmap) {
        message.text = if (mode == "watch") "Reading the watch" else "Reading the label"
        Reader.words(InputImage.fromBitmap(picture, 0)) { words ->
            if (isDestroyed) return@words
            if (words == null) return@words failed()
            val k = minOf(1f, 1100f / maxOf(picture.width, picture.height))
            val small = Bitmap.createScaledBitmap(picture, (picture.width * k).toInt(), (picture.height * k).toInt(), true)
            val jpeg = ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray()
            // Too big to hand over directly, so it goes through a private temporary file that is deleted on arrival.
            File(cacheDir, HANDOVER).writeText(JSONObject().put("words", words)
                .put("photo", "data:image/jpeg;base64," + Base64.encodeToString(jpeg, Base64.NO_WRAP))
                .put("back", intent.getStringExtra(BACK) ?: "{}").toString())
            setResult(RESULT_OK, Intent().putExtra("label", true))
            finish()
        }
    }

    private fun failed() {
        shutter.isEnabled = true
        message.text = "That photo didn't work. Try again."
    }

    override fun onDestroy() {
        worker.shutdown()
        clock.removeCallbacksAndMessages(null)
        if (mode == "code") scanner.close()
        super.onDestroy()
    }

    private fun dp(n: Int) = (n * resources.displayMetrics.density).toInt()
    private fun side() = LinearLayout.LayoutParams(-2, dp(56)).apply { setMargins(dp(4), 0, dp(4), 0) }
    private fun text(t: String) = TextView(this).apply {
        text = t; textSize = 17f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        background = GradientDrawable().apply { setColor(0xD917222E.toInt()); cornerRadius = dp(10).toFloat() }
    }
    private fun button(t: String, tap: () -> Unit) = text(t).apply {
        setPadding(dp(if (picture) 13 else 20), 0, dp(if (picture) 13 else 20), 0); isClickable = true; isFocusable = true
        typeface = android.graphics.Typeface.DEFAULT_BOLD
        setOnClickListener { tap() }
    }

    companion object { const val MODE = "mode"; const val BACK = "back"; const val HANDOVER = "label.json" }
}
