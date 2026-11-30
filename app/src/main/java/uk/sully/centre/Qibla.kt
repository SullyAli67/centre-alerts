package uk.sully.centre

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.Surface
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** The direction and distance to the Kaaba, from anywhere on Earth. */
object QiblaMaths {
    const val KAABA_LAT = 21.422487
    const val KAABA_LON = 39.826206

    /**
     * Bearing in degrees clockwise from TRUE north, along the shortest path over the
     * globe (a "great circle"), which is how the qibla is normally worked out.
     */
    fun bearing(lat: Double, lon: Double): Double {
        val p1 = Math.toRadians(lat)
        val p2 = Math.toRadians(KAABA_LAT)
        val dl = Math.toRadians(KAABA_LON - lon)
        val y = sin(dl) * cos(p2)
        val x = cos(p1) * sin(p2) - sin(p1) * cos(p2) * cos(dl)
        return (Math.toDegrees(atan2(y, x)) + 360) % 360
    }

    fun distanceKm(lat: Double, lon: Double): Int {
        val out = FloatArray(1)
        Location.distanceBetween(lat, lon, KAABA_LAT, KAABA_LON, out)
        return (out[0] / 1000).roundToInt()
    }
}

/** Draws the compass dial, with the Kaaba marker pointing the way. */
class QiblaDial(context: Context) : View(context) {
    var heading = 0f          // which way the top of the phone points (true north = 0)
    var qibla = 0f            // bearing to the Kaaba (true north = 0)
    var aligned = false

    private val gold = Color.parseColor("#F5C542")
    private val green = Color.parseColor("#14532D")
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 6f }
    private val tick = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 3f }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; isFakeBoldText = true }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)

    override fun onDraw(canvas: Canvas) {
        val night = (resources.configuration.uiMode and
            android.content.res.Configuration.UI_MODE_NIGHT_MASK) ==
            android.content.res.Configuration.UI_MODE_NIGHT_YES
        val ink = if (night) Color.parseColor("#F3F4F6") else Color.parseColor("#1F2937")
        val cx = width / 2f
        val cy = height / 2f
        val r = min(cx, cy) * 0.82f

        // A fixed marker at the top: "the way the phone is pointing".
        fill.color = if (aligned) gold else ink
        val top = Path().apply {
            moveTo(cx, cy - r - 34f); lineTo(cx - 16f, cy - r - 8f); lineTo(cx + 16f, cy - r - 8f); close()
        }
        canvas.drawPath(top, fill)

        // The dial turns so that N always points to real north.
        canvas.save()
        canvas.rotate(-heading, cx, cy)
        ring.color = if (aligned) gold else ink
        canvas.drawCircle(cx, cy, r, ring)
        tick.color = ink
        for (d in 0 until 360 step 10) {
            val long = d % 30 == 0
            canvas.save()
            canvas.rotate(d.toFloat(), cx, cy)
            canvas.drawLine(cx, cy - r, cx, cy - r + if (long) 26f else 12f, tick)
            canvas.restore()
        }
        text.color = ink
        text.textSize = r * 0.14f
        for ((label, d) in listOf("N" to 0f, "E" to 90f, "S" to 180f, "W" to 270f)) {
            canvas.save()
            canvas.rotate(d, cx, cy)
            text.color = if (label == "N") Color.parseColor("#DC2626") else ink
            canvas.drawText(label, cx, cy - r + r * 0.32f, text)
            canvas.restore()
        }

        // The qibla needle, ending in a small Kaaba (a square with a gold band).
        canvas.save()
        canvas.rotate(qibla, cx, cy)
        fill.color = if (aligned) gold else green
        val needle = Path().apply {
            moveTo(cx, cy - r * 0.62f); lineTo(cx - 14f, cy); lineTo(cx + 14f, cy); close()
        }
        canvas.drawPath(needle, fill)
        val s = r * 0.16f
        val ky = cy - r * 0.62f - s - 6f
        fill.color = Color.BLACK
        canvas.drawRect(cx - s / 2, ky, cx + s / 2, ky + s, fill)
        fill.color = gold
        canvas.drawRect(cx - s / 2, ky + s * 0.22f, cx + s / 2, ky + s * 0.36f, fill)
        canvas.restore()
        canvas.restore()

        fill.color = ink
        canvas.drawCircle(cx, cy, 10f, fill)
    }
}

class QiblaActivity : Activity(), SensorEventListener {
    private lateinit var dial: QiblaDial
    private lateinit var info: TextView
    private lateinit var hint: TextView
    private lateinit var sensors: SensorManager
    private var lat = 52.4655        // until the phone knows where it is: Sparkbrook, Birmingham
    private var lon = -1.8690
    private var placeKnown = false
    private var declination = 0f     // gap between magnetic north and true north here
    private var smooth = Float.NaN
    private var wasAligned = false
    private val rotation = FloatArray(9)
    private val remapped = FloatArray(9)
    private val angles = FloatArray(3)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        sensors = getSystemService(SensorManager::class.java)
        dial = QiblaDial(this)
        val muted = resources.getColor(R.color.muted, theme)
        val ink = resources.getColor(R.color.ink, theme)
        val title = TextView(this).apply {
            text = "Qibla"; textSize = 28f; setTextColor(resources.getColor(R.color.green, theme))
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        info = TextView(this).apply { textSize = 17f; setTextColor(ink); gravity = Gravity.CENTER }
        hint = TextView(this).apply { textSize = 14f; setTextColor(muted); gravity = Gravity.CENTER }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
            fitsSystemWindows = true
            addView(title)
            addView(dial, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(info)
            addView(hint)
        }
        setContentView(page)
        dial.qibla = QiblaMaths.bearing(lat, lon).toFloat()
        updateText(Float.NaN)

        if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            locate()
        } else {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION), 7)
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) locate()
    }

    /** One rough location fix is enough: the qibla barely changes across a city. */
    @SuppressLint("MissingPermission")
    private fun locate() {
        val lm = getSystemService(LocationManager::class.java) ?: return
        val providers = lm.getProviders(true)
        providers.mapNotNull { lm.getLastKnownLocation(it) }.maxByOrNull { it.time }?.let(::use)
        if (Build.VERSION.SDK_INT >= 30) {
            val provider = when {
                LocationManager.FUSED_PROVIDER in providers -> LocationManager.FUSED_PROVIDER
                LocationManager.NETWORK_PROVIDER in providers -> LocationManager.NETWORK_PROVIDER
                providers.isNotEmpty() -> providers.first()
                else -> return
            }
            lm.getCurrentLocation(provider, null, mainExecutor) { it?.let(::use) }
        }
    }

    private fun use(place: Location) {
        lat = place.latitude
        lon = place.longitude
        placeKnown = true
        declination = GeomagneticField(lat.toFloat(), lon.toFloat(), place.altitude.toFloat(),
            System.currentTimeMillis()).declination
        dial.qibla = QiblaMaths.bearing(lat, lon).toFloat()
        updateText(smooth)
    }

    override fun onResume() {
        super.onResume()
        val sensor = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
        if (sensor == null) {
            hint.text = "This phone has no compass sensor."
        } else {
            sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)
        }
        if (!placeKnown) {
            // Before a location fix, use Birmingham's magnetic declination for today.
            declination = GeomagneticField(lat.toFloat(), lon.toFloat(), 0f, System.currentTimeMillis()).declination
        }
    }

    override fun onPause() {
        sensors.unregisterListener(this)
        super.onPause()
    }

    override fun onSensorChanged(event: SensorEvent) {
        SensorManager.getRotationMatrixFromVector(rotation, event.values)
        // Allow for the screen being turned sideways (e.g. the Fold's inner screen).
        @Suppress("DEPRECATION")
        val turned = windowManager.defaultDisplay.rotation
        val (x, y) = when (turned) {
            Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
            Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
            Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
            else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
        }
        SensorManager.remapCoordinateSystem(rotation, x, y, remapped)
        SensorManager.getOrientation(remapped, angles)
        val magnetic = Math.toDegrees(angles[0].toDouble()).toFloat()
        val trueHeading = (magnetic + declination + 360) % 360

        // Smooth out the jitter, taking the short way round past 0°/360°.
        smooth = if (smooth.isNaN()) trueHeading else {
            var d = trueHeading - smooth
            if (d > 180) d -= 360
            if (d < -180) d += 360
            (smooth + d * 0.15f + 360) % 360
        }
        dial.heading = smooth
        var off = dial.qibla - smooth
        if (off > 180) off -= 360
        if (off < -180) off += 360
        dial.aligned = abs(off) <= 3
        if (dial.aligned && !wasAligned) dial.performHapticFeedback(
            if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
        wasAligned = dial.aligned
        dial.invalidate()
        updateText(off)
    }

    override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {
        if (accuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW) {
            hint.text = "Compass needs calibrating: move the phone in a figure-of-eight a few times, " +
                "away from metal and magnets (including a magnetic case)."
        }
    }

    private fun updateText(off: Float) {
        val bearing = dial.qibla.roundToInt()
        val where = if (placeKnown) "from where you are" else "from Birmingham (finding your location…)"
        info.text = when {
            off.isNaN() -> "Qibla: $bearing° $where"
            abs(off) <= 3 -> "✓ You're facing the qibla"
            off > 0 -> "Turn right ${off.roundToInt()}°"
            else -> "Turn left ${(-off).roundToInt()}°"
        }
        if (!hint.text.startsWith("Compass needs")) {
            hint.text = "Qibla bearing $bearing° from true north · Makkah is " +
                "${"%,d".format(QiblaMaths.distanceKm(lat, lon))} km away\n" +
                "Hold the phone flat, away from metal. The ring turns gold and the phone taps when you're facing it."
        }
    }
}
