package uk.sully.fitness

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Asks Open Food Facts about one barcode. Only the barcode number is sent. */
object Lookup {
    private const val FIELDS = "code,product_name,product_name_en,brands,quantity,serving_quantity,nutrition_data_per,nutriments"

    /** Returns (state, product): found, missing, busy or offline. */
    fun product(code: String, version: String): Pair<String, JSONObject?> {
        require(code.matches(Regex("\\d{8,14}")))
        return try {
            val conn = URL("https://world.openfoodfacts.org/api/v2/product/$code.json?fields=$FIELDS").openConnection() as HttpURLConnection
            conn.connectTimeout = 10_000
            conn.readTimeout = 15_000
            conn.setRequestProperty("User-Agent", "SullyFitness/$version (https://github.com/SullyAli67/centre-alerts)")
            try {
                when (conn.responseCode) {
                    200 -> {
                        val answer = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                        val product = answer.optJSONObject("product")
                        if (answer.optInt("status") == 1 && product != null) "found" to product else "missing" to null
                    }
                    404 -> "missing" to null
                    else -> "busy" to null
                }
            } finally { conn.disconnect() }
        } catch (e: org.json.JSONException) { "busy" to null } catch (e: java.io.IOException) { "offline" to null }
    }
}
