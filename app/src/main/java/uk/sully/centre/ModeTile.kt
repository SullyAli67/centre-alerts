package uk.sully.centre

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/**
 * A button in the swipe-down Quick Settings panel. Each tap moves to the next mode:
 * Auto → Home → Out → Silent → Auto.
 */
class ModeTile : TileService() {
    override fun onStartListening() = refresh()

    override fun onClick() {
        val s = Settings(this)
        s.mode = Modes.next(s.mode)
        refresh()
        Notifier.updateService(this)
    }

    private fun refresh() {
        val tile = qsTile ?: return
        val mode = Settings(this).mode
        tile.label = "Adhan: ${Modes.label(mode)}"
        tile.subtitle = when (mode) {
            "auto" -> if (Modes.effective(this) == "home") "At home: full adhan" else "Away: notification"
            "home" -> "Full adhan"
            "out" -> "Notification"
            else -> "No sound"
        }
        tile.state = if (mode == "silent") Tile.STATE_INACTIVE else Tile.STATE_ACTIVE
        tile.updateTile()
    }
}
