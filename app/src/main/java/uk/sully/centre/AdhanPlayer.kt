package uk.sully.centre

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.VolumeProvider
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.PowerManager
import android.os.SystemClock
import java.io.File

/**
 * Plays the full adhan through the phone's ALARM sound channel, which is why it
 * still plays when the phone is on silent or vibrate (like an alarm clock does).
 *
 * While it plays, any of these stops it straight away:
 *  - either volume button (even with the screen off or locked),
 *  - turning the phone face down,
 *  - a headphone or earbud button,
 *  - the Stop button (or a tap) on its notification.
 */
object AdhanPlayer {
    private var player: MediaPlayer? = null
    private var savedVolume = -1
    private var focus: AudioFocusRequest? = null
    private var session: MediaSession? = null
    private var flip: SensorEventListener? = null

    fun file(context: Context, fajr: Boolean): File? {
        val main = File(context.filesDir, "adhan")
        val dawn = File(context.filesDir, "fajr")
        return when {
            fajr && dawn.exists() -> dawn
            main.exists() -> main
            else -> null
        }
    }

    val isPlaying: Boolean
        @Synchronized get() = player != null

    /** Returns null if it started playing, or the reason it couldn't. */
    @Synchronized
    fun play(context: Context, prayer: String?): String? {
        val app = context.applicationContext
        stop(app)
        val sound = file(app, prayer == "fajr")
            ?: return "No adhan sound chosen yet. Open Amaanah › More and choose one."
        val am = app.getSystemService(AudioManager::class.java)
        if (am.mode == AudioManager.MODE_IN_CALL || am.mode == AudioManager.MODE_IN_COMMUNICATION) {
            return "You were on a call, so it didn't play out loud."
        }
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()

        val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
        savedVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
        val wanted = maxOf(1, (max * Settings(app).volume + 50) / 100)
        try {
            am.setStreamVolume(AudioManager.STREAM_ALARM, wanted, 0)
        } catch (_: SecurityException) {
            savedVolume = -1 // Do Not Disturb wouldn't let us; play at the current volume
        }
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .build()
            .also { am.requestAudioFocus(it) }

        val mp = MediaPlayer()
        try {
            mp.setAudioAttributes(attrs)
            mp.setWakeMode(app, PowerManager.PARTIAL_WAKE_LOCK)
            mp.setDataSource(sound.absolutePath)
            mp.setOnCompletionListener { stop(app) }
            mp.setOnErrorListener { _, _, _ -> stop(app); true }
            mp.prepare()
            mp.start()
        } catch (e: Exception) {
            mp.release()
            release(app)
            return "The adhan sound couldn't be played (${e.javaClass.simpleName}). Try choosing it again."
        }
        player = mp
        watchVolumeKeys(app)
        watchFaceDown(app)
        Notifier.playing(app, prayer)
        return null
    }

    @Synchronized
    fun stop(context: Context) {
        val app = context.applicationContext
        player?.let {
            try { it.stop() } catch (_: Exception) { }
            it.release()
        }
        val wasPlaying = player != null
        player = null
        release(app)
        if (wasPlaying) Notifier.cancelPlaying(app)
    }

    /**
     * A media session that claims the volume buttons while the adhan plays. Android sends
     * volume presses to the active "remote" session instead of changing a volume, so any
     * press reaches onAdjustVolume, which stops the adhan.
     */
    private fun watchVolumeKeys(app: Context) {
        try {
            val ms = MediaSession(app, "adhan")
            ms.setPlaybackToRemote(object : VolumeProvider(VOLUME_CONTROL_RELATIVE, 1, 1) {
                override fun onAdjustVolume(direction: Int) {
                    if (direction != 0) stop(app)
                }
                override fun onSetVolumeTo(volume: Int) = stop(app)
            })
            ms.setCallback(object : MediaSession.Callback() {
                override fun onStop() = stop(app)
                override fun onPause() = stop(app)
                override fun onPlay() = stop(app) // a play/pause headphone button
            })
            ms.setPlaybackState(PlaybackState.Builder()
                .setState(PlaybackState.STATE_PLAYING, 0, 1f)
                .setActions(PlaybackState.ACTION_STOP or PlaybackState.ACTION_PAUSE or
                    PlaybackState.ACTION_PLAY_PAUSE)
                .build())
            ms.isActive = true
            session = ms
        } catch (_: Exception) { }
    }

    /**
     * Stops the adhan when the phone is turned face down (screen to the table) for half a second.
     * It must be seen face up (or held) first, so a phone already lying face down when the
     * adhan starts still plays it.
     */
    private fun watchFaceDown(app: Context) {
        val sm = app.getSystemService(SensorManager::class.java) ?: return
        val sensor = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
        val listener = object : SensorEventListener {
            var armed = false
            var downSince = 0L
            override fun onSensorChanged(e: SensorEvent) {
                val z = e.values[2] // about +9.8 face up, -9.8 face down
                val now = SystemClock.elapsedRealtime()
                when {
                    z > -3f -> { armed = true; downSince = 0L }
                    z < -8f && armed -> {
                        if (downSince == 0L) downSince = now
                        else if (now - downSince > 500) stop(app)
                    }
                    else -> downSince = 0L
                }
            }
            override fun onAccuracyChanged(s: Sensor?, accuracy: Int) { }
        }
        sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_UI)
        flip = listener
    }

    private fun release(app: Context) {
        session?.let {
            try { it.isActive = false; it.release() } catch (_: Exception) { }
        }
        session = null
        flip?.let { app.getSystemService(SensorManager::class.java)?.unregisterListener(it) }
        flip = null
        val am = app.getSystemService(AudioManager::class.java)
        focus?.let { am.abandonAudioFocusRequest(it) }
        focus = null
        if (savedVolume >= 0) {
            try { am.setStreamVolume(AudioManager.STREAM_ALARM, savedVolume, 0) } catch (_: SecurityException) { }
        }
        savedVolume = -1
    }
}
