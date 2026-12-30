package uk.sully.fitness

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File

/** Progress pictures: kept in the app's private folder, which other apps and the gallery can't see. */
object Pictures {
    fun file(c: Context, id: String): File {
        require(id.matches(Regex("[a-z0-9]{4,24}")))
        return File(File(c.filesDir, "pictures").apply { mkdirs() }, "$id.jpg")
    }

    fun save(c: Context, picture: Bitmap): String {
        val id = "p" + System.currentTimeMillis().toString(36)
        file(c, id).outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, 88, it) }
        return id
    }

    /** A picture coming back from the backup. */
    fun keep(c: Context, id: String, bytes: ByteArray) {
        val to = file(c, id)
        val spare = File(to.path + ".new")
        spare.writeBytes(bytes)
        spare.renameTo(to)
    }

    fun load(c: Context, id: String, most: Int): Bitmap? {
        val path = try { file(c, id) } catch (e: IllegalArgumentException) { return null }
        if (!path.exists()) return null
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path.path, size)
        var step = 1
        while (maxOf(size.outWidth, size.outHeight) / (step * 2) >= most) step *= 2
        return BitmapFactory.decodeFile(path.path, BitmapFactory.Options().apply { inSampleSize = step })
    }

    fun forScreen(c: Context, id: String, most: Int): String {
        val b = load(c, id, most) ?: return ""
        val out = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    fun delete(c: Context, id: String) { file(c, id).delete() }
}
