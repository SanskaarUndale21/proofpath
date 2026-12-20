package com.hireup.app

import android.app.DownloadManager
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.URLUtil
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

// Native helpers for the web shell: save files the site builds in the page (credential PDF, exports)
// into Downloads, hand http downloads to the system DownloadManager, and open a saved file.
class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "hireup/native").setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    "saveBytes" -> {
                        val name = safeName(call.argument<String>("name") ?: "hireup-file")
                        val mime = call.argument<String>("mime") ?: "application/octet-stream"
                        val bytes = call.argument<ByteArray>("bytes") ?: ByteArray(0)
                        result.success(saveBytes(name, mime, bytes))
                    }
                    "enqueue" -> {
                        val url = call.argument<String>("url")!!
                        val mime = call.argument<String>("mime") ?: ""
                        val disp = call.argument<String>("disposition") ?: ""
                        val name = safeName(URLUtil.guessFileName(url, disp.ifEmpty { null }, mime.ifEmpty { null }))
                        val req = DownloadManager.Request(Uri.parse(url))
                            .setTitle(name)
                            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                        else req.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name)
                        if (mime.isNotEmpty()) req.setMimeType(mime)
                        call.argument<String>("cookie")?.takeIf { it.isNotEmpty() }?.let { req.addRequestHeader("Cookie", it) }
                        call.argument<String>("ua")?.takeIf { it.isNotEmpty() }?.let { req.addRequestHeader("User-Agent", it) }
                        (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(req)
                        result.success(true)
                    }
                    "open" -> {
                        val uri = Uri.parse(call.argument<String>("uri")!!)
                        val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, call.argument<String>("mime") ?: "*/*")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(Intent.createChooser(i, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        result.success(true)
                    }
                    else -> result.notImplemented()
                }
            } catch (e: Exception) {
                result.error("native", e.message, null)
            }
        }
    }

    private fun safeName(n: String) = n.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "hireup-file" }

    private fun saveBytes(name: String, mime: String, bytes: ByteArray): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)!!
            contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
            values.clear(); values.put(MediaStore.Downloads.IS_PENDING, 0)
            contentResolver.update(uri, values, null, null)
            return uri.toString()
        }
        // Android 9 and older: the app's own Downloads folder needs no storage permission.
        val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
        val f = File(dir, name)
        f.writeBytes(bytes)
        return FileProvider.getUriForFile(this, "$packageName.hireup.files", f).toString()
    }
}
