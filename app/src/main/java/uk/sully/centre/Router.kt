package uk.sully.centre

import android.content.Context

/** Decides what each message from the command centre does, based on the mode. */
object Router {
    val prayers = listOf("fajr", "dhuhr", "asr", "maghrib", "isha", "jumuah")

    /**
     * @param type   "adhan", "recitation" or "alert"
     * @param stale  true if the message is more than a few minutes old (the phone was offline),
     *               so an adhan is never played long after its time.
     */
    fun handle(context: Context, type: String, prayer: String?, title: String, text: String, stale: Boolean) {
        val s = Settings(context)
        val mode = Modes.effective(context)
        val heading = title.ifBlank { if (type == "adhan") "Adhan" else "Command centre" }

        when (type) {
            "adhan" -> {
                if (!s.adhanOn) return s.addLog("$heading (adhan alerts are off)")
                if (stale) {
                    s.addLog("$heading — missed while offline")
                    return Notifier.post(context, Notifier.QUIET, heading, "Missed while your phone was offline. $text".trim())
                }
                when (mode) {
                    "home" -> {
                        val meeting = if (s.quietInMeetings) Meetings.current(context) else null
                        if (meeting != null) {
                            s.addLog("$heading — notification (in a meeting: $meeting)")
                            return Notifier.adhanOut(context, prayer, heading,
                                "$text\nYou're in \u201c$meeting\u201d, so it didn't play out loud.".trim())
                        }
                        val problem = AdhanPlayer.play(context, prayer)
                        if (problem == null) {
                            s.addLog("$heading — played (home)")
                        } else {
                            s.addLog("$heading — $problem")
                            Notifier.adhanOut(context, prayer, heading, "$text\n$problem".trim())
                        }
                    }
                    "out" -> {
                        s.addLog("$heading — notification (out)")
                        Notifier.adhanOut(context, prayer, heading, text)
                    }
                    else -> {
                        s.addLog("$heading — silent")
                        Notifier.post(context, Notifier.QUIET, heading, text)
                    }
                }
            }
            "recitation", "alert" -> {
                val on = if (type == "recitation") s.recitationOn else s.alertsOn
                if (!on) return
                s.addLog(heading + if (text.isNotBlank()) ": ${text.take(60)}" else "")
                val channel = if (mode == "silent" || stale) Notifier.QUIET else Notifier.UPDATES
                Notifier.post(context, channel, heading, text)
            }
        }
    }
}
