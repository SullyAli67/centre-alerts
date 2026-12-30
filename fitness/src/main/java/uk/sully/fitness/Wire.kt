package uk.sully.fitness

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.math.BigInteger
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Talking to fitness.py on the command centre: finding it, and sending it sealed messages.
 * Every step here matches one in fitness.py. It only ever connects to addresses inside the home network.
 */
object Wire {
    const val PORT = 8847
    private const val MOST = 14_000_000
    private val random = SecureRandom()

    // ---------------------------------------------------------------- agreeing a key (RFC 3526, group 14)

    private val PRIME = BigInteger(
        "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22" +
        "514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6" +
        "F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3D" +
        "C2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB" +
        "9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3BE39E772C180E8603" +
        "9B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510" +
        "15728E5A8AACAA68FFFFFFFFFFFFFFFF", 16)

    class Offer { private val secret = BigInteger(512, random).setBit(0)
        val number: String = BigInteger.TWO.modPow(secret, PRIME).toString(16)
        fun agree(theirs: String): ByteArray {
            val n = BigInteger(theirs, 16)
            require(n >= BigInteger.TWO && n <= PRIME - BigInteger.TWO)
            val raw = n.modPow(secret, PRIME).toByteArray().dropWhile { it == 0.toByte() }.toByteArray()
            return MessageDigest.getInstance("SHA-256").run { update("fitness".toByteArray()); update(ByteArray(256 - raw.size)); digest(raw) }
        }
    }

    // ---------------------------------------------------------------- sealing messages

    private fun mac(key: ByteArray, vararg parts: ByteArray): ByteArray =
        Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); parts.forEach(::update); doFinal() }

    private fun stream(key: ByteArray, nonce: ByteArray, data: ByteArray): ByteArray {
        val m = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }
        val out = ByteArray(data.size)
        val count = ByteArray(8)
        var at = 0
        var i = 0L
        while (at < data.size) {
            for (b in 0..7) count[b] = (i shr (56 - 8 * b)).toByte()
            m.update(nonce)
            val block = m.doFinal(count)
            var j = 0
            while (j < 32 && at < data.size) { out[at] = (data[at].toInt() xor block[j].toInt()).toByte(); at++; j++ }
            i++
        }
        return out
    }

    private fun seal(key: ByteArray, context: ByteArray, data: ByteArray): ByteArray {
        val nonce = ByteArray(16).also(random::nextBytes)
        val hidden = stream(mac(key, "hide".toByteArray(), "up".toByteArray()), nonce, data)
        return nonce + hidden + mac(mac(key, "sign".toByteArray(), "up".toByteArray()), context, "|".toByteArray(), nonce, hidden)
    }

    private fun unseal(key: ByteArray, context: ByteArray, box: ByteArray): ByteArray {
        if (box.size < 48) throw IOException("too short")
        val nonce = box.copyOfRange(0, 16)
        val hidden = box.copyOfRange(16, box.size - 32)
        val sign = mac(mac(key, "sign".toByteArray(), "down".toByteArray()), context, "|".toByteArray(), nonce, hidden)
        if (!MessageDigest.isEqual(sign, box.copyOfRange(box.size - 32, box.size))) throw IOException("not from the command centre")
        return stream(mac(key, "hide".toByteArray(), "down".toByteArray()), nonce, hidden)
    }

    /** The four digits both sides show. */
    fun checkNumber(key: ByteArray): String =
        "%04d".format((BigInteger(1, mac(key, "check".toByteArray()).copyOf(4)).toLong() % 10000))

    // ---------------------------------------------------------------- the connection

    class Refused : IOException("refused")

    @Suppress("DEPRECATION")
    private fun wifi(c: Context): Pair<Network, LinkProperties>? {
        val cm = c.getSystemService(ConnectivityManager::class.java)
        for (n in cm.allNetworks) {
            val can = cm.getNetworkCapabilities(n) ?: continue
            if (can.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && !can.hasTransport(NetworkCapabilities.TRANSPORT_VPN))
                return n to (cm.getLinkProperties(n) ?: continue)
        }
        return null
    }

    fun onWifi(c: Context) = wifi(c) != null

    /** Straight over the Wi-Fi, so a VPN or ad blocker on the phone doesn't get in the way; the ordinary way if that's not allowed. */
    private fun connect(net: Network?, host: String, port: Int, wait: Int): Socket {
        val address = InetAddress.getByName(host)
        if (!address.isSiteLocalAddress) throw IOException("not a home address")
        for (n in if (net == null) listOf(null) else listOf(net, null)) {
            val s = Socket()
            try {
                n?.bindSocket(s)
                s.connect(InetSocketAddress(address, port), wait)
                return s
            } catch (e: IOException) {
                s.close()
                if (n == null) throw e
            }
        }
        throw IOException("no way there")
    }

    /** One small web request. The reply always ends the connection, which keeps this simple. */
    private fun ask(net: Network?, host: String, path: String, body: ByteArray?, wait: Int = 4000): Pair<Int, ByteArray> =
        connect(net, host, PORT, wait).use { s ->
            s.soTimeout = if (body != null && body.size > 50_000) 60_000 else maxOf(wait, 2000) * 4
            val head = "${if (body == null) "GET" else "POST"} $path HTTP/1.0\r\nHost: $host\r\nContent-Length: ${body?.size ?: 0}\r\n\r\n"
            s.getOutputStream().run { write(head.toByteArray()); body?.let(::write); flush() }
            val all = ByteArrayOutputStream()
            val part = ByteArray(16_384)
            while (true) {
                val n = s.getInputStream().read(part)
                if (n < 0) break
                all.write(part, 0, n)
                if (all.size() > MOST) throw IOException("too much")
            }
            val bytes = all.toByteArray()
            val end = (0..bytes.size - 4).firstOrNull { bytes[it] == 13.toByte() && bytes[it + 1] == 10.toByte() && bytes[it + 2] == 13.toByte() && bytes[it + 3] == 10.toByte() }
                ?: throw IOException("no answer")
            val lines = String(bytes, 0, end).split("\r\n")
            val code = lines[0].split(" ").getOrNull(1)?.toIntOrNull() ?: throw IOException("odd answer")
            val size = lines.firstOrNull { it.startsWith("Content-Length:", true) }?.substringAfter(":")?.trim()?.toIntOrNull()
            val rest = bytes.copyOfRange(end + 4, bytes.size)
            if (size != null && rest.size != size) throw IOException("cut short")
            code to rest
        }

    fun plain(c: Context, host: String, path: String, body: String): Pair<Int, String> =
        ask(wifi(c)?.first, host, path, body.toByteArray(), 5000).let { it.first to String(it.second) }

    /** A sealed request. Returns the answer's first line and whatever follows it. */
    fun box(c: Context, host: String, key: ByteArray, op: String, head: String, body: ByteArray = ByteArray(0)): Pair<String, ByteArray> {
        val sent = seal(key, op.toByteArray(), (head + "\n").toByteArray() + body)
        val (code, back) = ask(wifi(c)?.first, host, "/box/$op", sent)
        if (code == 403) throw Refused()
        if (code != 200) throw IOException("answer $code")
        val plain = unseal(key, op.toByteArray() + sent.copyOf(16), back)
        val cut = plain.indexOf(10)
        return String(plain, 0, cut) to plain.copyOfRange(cut + 1, plain.size)
    }

    private fun isHome(net: Network?, host: String, wait: Int) = try {
        ask(net, host, "/who", null, wait).let { it.first == 200 && String(it.second).startsWith("fitness-home") }
    } catch (_: IOException) { false }

    /** Looks for the command centre at the last known address, then along the whole home network. */
    fun find(c: Context, last: String): String? {
        val (net, links) = wifi(c) ?: return null
        if (last.isNotBlank() && isHome(net, last, 2500)) return last
        val me = links.linkAddresses.firstOrNull { it.address is Inet4Address && it.address.isSiteLocalAddress } ?: return null
        val mine = me.address.address.fold(0) { n, b -> (n shl 8) or (b.toInt() and 255) }
        val bits = me.prefixLength.coerceIn(22, 30)
        val first = mine and (-1 shl (32 - bits))
        val all = (1 until (1 shl (32 - bits)) - 1).map { first + it }.filter { it != mine }
            .sortedBy { if (it ushr 8 == mine ushr 8) 0 else 1 }
        val pool = Executors.newFixedThreadPool(96)
        val found = java.util.concurrent.LinkedBlockingQueue<String>()
        all.forEach { n -> pool.execute {
            val host = "${n ushr 24 and 255}.${n ushr 16 and 255}.${n ushr 8 and 255}.${n and 255}"
            if (found.isEmpty() && !Thread.interrupted() && isHome(net, host, 700)) found.add(host)
        } }
        pool.shutdown()
        try {
            while (true) {
                found.poll(200, TimeUnit.MILLISECONDS)?.let { return it }
                if (pool.isTerminated) return found.poll()
            }
        } finally { pool.shutdownNow() }
    }
}
