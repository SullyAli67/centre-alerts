package uk.sully.centre

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Starts listening again after the phone restarts or the app is updated. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Schedule.arm(context)
        ListenerService.start(context)
    }
}

/** The Play and Stop buttons on notifications. */
class ActionReceiver : BroadcastReceiver() {
    companion object {
        const val PLAY = "uk.sully.centre.PLAY"
        const val STOP = "uk.sully.centre.STOP"
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            STOP -> AdhanPlayer.stop(context)
            PLAY -> {
                context.getSystemService(android.app.NotificationManager::class.java)
                    .cancel(Notifier.ID_ADHAN)
                val problem = AdhanPlayer.play(context, intent.getStringExtra("prayer"))
                if (problem != null) Notifier.post(context, Notifier.WARNINGS, "Couldn't play the adhan", problem)
            }
        }
    }
}
