package uk.sully.centre

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkAddress
import android.net.NetworkCapabilities
import java.net.Inet4Address

/**
 * Works out whether the phone is at home, without needing location permission.
 *
 * Every Wi-Fi network has a router address (the "gateway", e.g. 192.168.68.1) and an
 * address range (e.g. 192.168.68.0/22). Together they make a fingerprint. When you tap
 * "This Wi-Fi is my home", the app saves the fingerprint; afterwards, being on a Wi-Fi
 * network with the same fingerprint means you're home.
 */
object HomeNet {
    fun fingerprint(context: Context): String? {
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return null
        @Suppress("DEPRECATION")
        for (network in cm.allNetworks) {
            val caps = cm.getNetworkCapabilities(network) ?: continue
            if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue
            val links = cm.getLinkProperties(network) ?: continue
            val gateway = links.routes.firstOrNull {
                it.isDefaultRoute && it.gateway is Inet4Address
            }?.gateway?.hostAddress
            val range = links.linkAddresses.firstOrNull { it.address is Inet4Address }?.let(::rangeOf)
            if (gateway != null || range != null) return "$gateway|$range"
        }
        return null
    }

    private fun rangeOf(link: LinkAddress): String {
        val b = link.address.address
        val ip = ((b[0].toInt() and 0xff) shl 24) or ((b[1].toInt() and 0xff) shl 16) or
            ((b[2].toInt() and 0xff) shl 8) or (b[3].toInt() and 0xff)
        val prefix = link.prefixLength
        val mask = if (prefix == 0) 0 else (-1 shl (32 - prefix))
        val n = ip and mask
        return "${(n ushr 24) and 0xff}.${(n ushr 16) and 0xff}.${(n ushr 8) and 0xff}.${n and 0xff}/$prefix"
    }

    fun atHome(context: Context): Boolean {
        val saved = Settings(context).homeNet ?: return false
        return fingerprint(context) == saved
    }
}

object Modes {
    val order = listOf("auto", "home", "out", "silent")

    /** The mode actually in force: Auto becomes Home or Out depending on the Wi-Fi. */
    fun effective(context: Context): String {
        val mode = Settings(context).mode
        if (mode != "auto") return mode
        return if (HomeNet.atHome(context)) "home" else "out"
    }

    fun label(mode: String) = when (mode) {
        "home" -> "Home"
        "out" -> "Out"
        "silent" -> "Silent"
        else -> "Auto"
    }

    /** E.g. "Auto (home)" or "Out". */
    fun describe(context: Context): String {
        val mode = Settings(context).mode
        val now = effective(context)
        return if (mode == "auto") "Auto (${label(now).lowercase()})" else label(mode)
    }

    fun next(mode: String) = order[(order.indexOf(mode) + 1) % order.size]
}
