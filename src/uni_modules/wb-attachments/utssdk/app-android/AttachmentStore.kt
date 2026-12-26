package uts.sdk.modules.wbAttachments

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.util.concurrent.Executors

object AttachmentStore {
    private const val MAX = 20 * 1024 * 1024
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val suffix = Regex("[a-zA-Z0-9]{1,12}")

    private fun run(done: (String, String) -> Unit, block: () -> String) {
        worker.execute {
            try {
                val value = block()
                main.post { done(value, "") }
            } catch (e: Exception) {
                val message = when (e) {
                    is ImportError -> e.message ?: "附件导入失败"
                    is SecurityException -> "文件未授权，请保存到本机后重选"
                    else -> "附件读写失败，请重选 (" + e.javaClass.simpleName + ")"
                }
                main.post { done("", message) }
            }
        }
    }

    private class ImportError(message: String) : Exception(message)

    fun capture(context: Context, result: Intent, limit: Int, done: (String, String) -> Unit) {
        val app = context.applicationContext
        val selected = linkedSetOf<Uri>()
        result.data?.let { selected.add(it) }
        result.clipData?.let { clip ->
            for (i in 0 until minOf(clip.itemCount, limit)) clip.getItemAt(i).uri?.let { selected.add(it) }
        }
        run(done) {
            if (selected.isEmpty()) throw ImportError("没有取得文件授权")
            val files = mutableListOf<File>()
            try {
                val items = JSONArray()
                for (uri in selected.take(limit)) {
                    if (uri.scheme != "content") throw ImportError("文件来源不支持，请从系统文件管理器重选")
                    val resolver = app.contentResolver
                    var name = ""
                    var expected = 0L
                    // 元数据可以缺失。绝不从 _data 或 document id 猜测磁盘路径。
                    runCatching {
                        resolver.query(uri, null, null, null, null)?.use { c ->
                            if (c.moveToFirst()) {
                                val n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                                val s = c.getColumnIndex(OpenableColumns.SIZE)
                                if (n >= 0) name = c.getString(n).orEmpty().substringAfterLast('/').substringAfterLast('\\')
                                if (s >= 0 && !c.isNull(s)) expected = c.getLong(s)
                            }
                        }
                    }
                    if (expected > MAX) throw ImportError("文件超过 20 MB 上限")
                    val type = runCatching { resolver.getType(uri) }.getOrNull().orEmpty()
                    val ext = name.substringAfterLast('.', "").takeIf { suffix.matches(it) }
                        ?: MimeTypeMap.getSingleton().getExtensionFromMimeType(type) ?: "bin"
                    if (name.isBlank()) name = "attachment-" + (items.length() + 1) + "." + ext
                    val file = File.createTempFile("wb-import-", "." + ext, app.cacheDir)
                    files.add(file)
                    val stream = try { resolver.openInputStream(uri) } catch (_: Exception) { null }
                        ?: resolver.openAssetFileDescriptor(uri, "r")?.createInputStream()
                        ?: throw ImportError("文件提供方无法打开所选内容")
                    var size = 0
                    stream.use { input ->
                        file.outputStream().use { output ->
                            val buffer = ByteArray(65536)
                            while (true) {
                                val n = input.read(buffer)
                                if (n < 0) break
                                if (n == 0) throw ImportError("文件读取中断")
                                size += n
                                if (size > MAX) throw ImportError("文件超过 20 MB 上限")
                                output.write(buffer, 0, n)
                            }
                        }
                    }
                    if (size == 0 || (expected > 0 && expected != size.toLong()) ||
                        file.length() != size.toLong() || file.inputStream().use { it.read() } < 0)
                        throw ImportError("附件为空或复制不完整，请重选")
                    items.put(JSONObject().put("path", Uri.fromFile(file).toString()).put("size", size)
                        .put("name", name).put("mediaType", type))
                }
                items.toString()
            } catch (e: Exception) {
                files.forEach { it.delete() }
                throw e
            }
        }
    }

    /** 系统相机返回的缩略图写入私有缓存，作为普通图片附件继续上传。 */
    fun capturePhoto(context: Context, result: Intent, done: (String, String) -> Unit) {
        val app = context.applicationContext
        run(done) {
            @Suppress("DEPRECATION")
            val bitmap = result.extras?.get("data") as? Bitmap ?: throw ImportError("没有拍到照片")
            val file = File.createTempFile("wb-import-camera-", ".jpg", app.cacheDir)
            try {
                file.outputStream().use { output ->
                    if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 88, output)) {
                        throw ImportError("照片保存失败")
                    }
                }
            } catch (e: Exception) {
                file.delete()
                throw e
            }
            val size = file.length()
            if (size <= 0 || size > MAX) {
                file.delete()
                throw ImportError("照片为空或过大")
            }
            val item = JSONObject()
                .put("path", Uri.fromFile(file).toString())
                .put("size", size)
                .put("name", "camera-" + System.currentTimeMillis() + ".jpg")
                .put("mediaType", "image/jpeg")
            JSONArray().put(item).toString()
        }
    }

    private fun cached(context: Context, path: String): File {
        val uri = Uri.parse(path)
        val file = File(uri.path ?: "").canonicalFile
        if (uri.scheme != "file" || file.parentFile != context.cacheDir.canonicalFile ||
            !Regex("""wb-import-[-\w]+\.[a-zA-Z0-9]{1,12}""").matches(file.name))
            throw ImportError("附件已失效，请重新选择")
        return file
    }

    fun read(context: Context, path: String, offset: Int, length: Int, done: (String, String) -> Unit) {
        run(done) {
            val file = cached(context, path)
            if (length !in 1..393216 || offset < 0 || offset > MAX - length || file.length() < offset + length)
                throw ImportError("附件缓存已失效，请重选")
            val bytes = ByteArray(length)
            RandomAccessFile(file, "r").use { it.seek(offset.toLong()); it.readFully(bytes) }
            Base64.encodeToString(bytes, Base64.NO_WRAP)
        }
    }

    fun remove(context: Context, path: String) {
        worker.execute { runCatching { cached(context, path).delete() } }
    }
}
