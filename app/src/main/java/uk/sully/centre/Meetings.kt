package uk.sully.centre

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances

/** Reads the phone's calendar to tell whether you're in a meeting right now. */
object Meetings {
    /**
     * The title of an event happening now that marks you as busy, or null if there isn't one.
     * All-day events, events shown as "free", and events you declined don't count.
     */
    fun current(context: Context): String? {
        if (context.checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
            return null
        }
        val now = System.currentTimeMillis()
        val uri = Instances.CONTENT_URI.buildUpon().also {
            ContentUris.appendId(it, now - 60_000)
            ContentUris.appendId(it, now + 60_000)
        }.build()
        val columns = arrayOf(Instances.TITLE, Instances.BEGIN, Instances.END)
        val where = "${Instances.ALL_DAY} = 0 AND ${Instances.AVAILABILITY} = ${Events.AVAILABILITY_BUSY}" +
            " AND ${Instances.SELF_ATTENDEE_STATUS} != ${Attendees.ATTENDEE_STATUS_DECLINED}" +
            " AND ${Instances.STATUS} != ${Events.STATUS_CANCELED}" +
            " AND ${Instances.VISIBLE} = 1"
        return try {
            context.contentResolver.query(uri, columns, where, null, null)?.use { c ->
                while (c.moveToNext()) {
                    if (c.getLong(1) <= now && now < c.getLong(2)) {
                        return c.getString(0)?.takeIf { it.isNotBlank() } ?: "a meeting"
                    }
                }
                null
            }
        } catch (_: Exception) {
            null
        }
    }
}
