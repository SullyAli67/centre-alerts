package uk.sully.centre

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/** All the app's notifications, each on its own channel so you can tune them in Settings. */
object Notifier {
    const val SERVICE = "service"
    const val ADHAN = "adhan"
    /** "playing" was the old, low-importance channel; a channel's importance can't be raised later. */
    const val PLAYING = "adhan_playing"
    const val UPDATES = "updates"
    const val QUIET = "quiet"
    const val WARNINGS = "warnings"

    const val ID_SERVICE = 1
    const val ID_PLAYING = 2
    const val ID_ADHAN = 3
    const val ID_WARNING = 4
    private var nextId = 100

    fun setup(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        fun channel(id: String, name: String, importance: Int, about: String, silent: Boolean = false) {
            val c = NotificationChannel(id, name, importance)
            c.description = about
            if (silent) c.setSound(null, null)
            nm.createNotificationChannel(c)
        }
        channel(SERVICE, "Connection (always on)", NotificationManager.IMPORTANCE_MIN,
            "Keeps the app connected to the command centre. You can hide it.", silent = true)
        channel(ADHAN, "Adhan when out", NotificationManager.IMPORTANCE_HIGH,
            "Prayer-time notification in Out mode. Change its sound here.")
        nm.deleteNotificationChannel("playing")
        channel(PLAYING, "Adhan playing", NotificationManager.IMPORTANCE_HIGH,
            "Pops up while the full adhan plays, with a Stop button. Leave this on.", silent = true)
        channel(UPDATES, "Command centre messages", NotificationManager.IMPORTANCE_DEFAULT,
            "Recitations and other alerts from the command centre.")
        channel(QUIET, "Silent mode messages", NotificationManager.IMPORTANCE_LOW,
            "Messages that arrive in Silent mode, or were missed while offline.", silent = true)
        channel(WARNINGS, "Warnings", NotificationManager.IMPORTANCE_DEFAULT,
            "For example, when the command centre stops checking in.")
    }

    private fun openApp(context: Context): PendingIntent =
        PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun action(context: Context, what: String, prayer: String?, code: Int): PendingIntent {
        val i = Intent(context, ActionReceiver::class.java).setAction(what)
        if (prayer != null) i.putExtra("prayer", prayer)
        return PendingIntent.getBroadcast(context, code, i,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun builder(context: Context, channel: String, title: String, text: String) =
        Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(openApp(context))
            .setColor(0xFF14532D.toInt())

    private fun show(context: Context, id: Int, n: Notification) {
        try {
            context.getSystemService(NotificationManager::class.java).notify(id, n)
        } catch (_: SecurityException) {
            // Notifications not allowed yet; the app asks for permission when opened.
        }
    }

    fun service(context: Context): Notification {
        val s = Settings(context)
        return builder(context, SERVICE, "Amaanah · Adhan: ${Modes.describe(context)}", s.status)
            .setOngoing(true)
            .setShowWhen(false)
            .build()
    }

    fun updateService(context: Context) = show(context, ID_SERVICE, service(context))

    /** Out mode: a notification with a Play button for the full adhan. */
    fun adhanOut(context: Context, prayer: String?, title: String, text: String) {
        val n = builder(context, ADHAN, title, text)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .addAction(Notification.Action.Builder(null, "▶ Play adhan",
                action(context, ActionReceiver.PLAY, prayer, 11)).build())
            .build()
        show(context, ID_ADHAN, n)
    }

    fun playing(context: Context, prayer: String?) {
        val name = prayer?.replaceFirstChar { it.uppercase() }
        val stop = action(context, ActionReceiver.STOP, null, 12)
        val n = builder(context, PLAYING, if (name != null) "$name adhan" else "Adhan",
            "Tap here, press a volume button, or turn the phone face down to stop.")
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(stop)
            .addAction(Notification.Action.Builder(null, "■ Stop",
                stop).build())
            .setDeleteIntent(action(context, ActionReceiver.STOP, null, 13))
            .build()
        show(context, ID_PLAYING, n)
    }

    fun cancelPlaying(context: Context) =
        context.getSystemService(NotificationManager::class.java).cancel(ID_PLAYING)

    fun post(context: Context, channel: String, title: String, text: String) =
        show(context, nextId++, builder(context, channel, title, text).setAutoCancel(true).build())

    fun warn(context: Context, title: String, text: String) =
        show(context, ID_WARNING, builder(context, WARNINGS, title, text).setAutoCancel(true).build())
}
