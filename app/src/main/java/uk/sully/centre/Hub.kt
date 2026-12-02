package uk.sully.centre

import android.content.Context
import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Talking to the command centre over the home Wi-Fi (the amaanah.py module). */
object Hub {
    fun paired(c: Context) = Settings(c).hubToken.isNotBlank() && Settings(c).hubHost.isNotBlank()

    fun base(c: Context): String {
        val s = Settings(c)
        return "http://${s.hubHost}:${s.hubPort}"
    }

    /** The web screens, e.g. page(c, "family"). */
    fun page(c: Context, tab: String) = "${base(c)}/app?t=${Settings(c).hubToken}#$tab"

    /** GET or POST some JSON. Returns null if the command centre can't be reached. Call off the main thread. */
    fun call(c: Context, path: String, body: JSONObject? = null, timeoutMs: Int = 5000): JSONObject? {
        if (!paired(c)) return null
        return try {
            val conn = URL(base(c) + path).openConnection() as HttpURLConnection
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs + 8000
            conn.setRequestProperty("X-Token", Settings(c).hubToken)
            conn.setRequestProperty("Content-Type", "application/json")
            if (body != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val ok = conn.responseCode in 200..299
            val text = (if (ok) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: "{}"
            conn.disconnect()
            JSONObject(text).also { if (!ok) it.put("_failed", conn.responseCode) }
        } catch (_: Exception) {
            null
        }
    }

    /**
     * A pairing code from /amaanah pair NAME: "AMN1-" then the details, encoded.
     * Returns the person's name if it worked, or null.
     */
    fun pair(c: Context, code: String): String? {
        val raw = code.trim().removePrefix("AMN1-").trim()
        val json = try {
            JSONObject(String(Base64.decode(raw, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)))
        } catch (_: Exception) { return null }
        val host = json.optString("h"); val token = json.optString("t"); val name = json.optString("n")
        if (host.isBlank() || token.isBlank() || name.isBlank()) return null
        val s = Settings(c)
        s.hubHost = host
        s.hubPort = json.optInt("p", 8820)
        s.hubToken = token
        s.myName = name
        val topic = json.optString("c")
        if (topic.isNotBlank()) {
            if (topic != s.topic) s.lastId = null
            s.topic = topic
            json.optString("s").takeIf { it.isNotBlank() }?.let { s.server = it }
        }
        return name
    }
}
