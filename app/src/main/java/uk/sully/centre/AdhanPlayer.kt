package uk.sully.centre

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.PowerManager
import java.io.File

/**
 * Plays the full adhan through the phone's ALARM sound channel, which is why it
 * still plays when the phone is on silent or vibrate (like an alarm clock does).
 */
object AdhanPlayer {
    private var player: MediaPlayer? = null
    private var savedVolume = -1
    private var focus: AudioFocusRequest? = null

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

    private fun release(app: Context) {
        val am = app.getSystemService(AudioManager::class.java)
        focus?.let { am.abandonAudioFocusRequest(it) }
        focus = null
        if (savedVolume >= 0) {
            try { am.setStreamVolume(AudioManager.STREAM_ALARM, savedVolume, 0) } catch (_: SecurityException) { }
        }
        savedVolume = -1
    }
}
