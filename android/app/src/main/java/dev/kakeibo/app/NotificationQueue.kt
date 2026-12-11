package dev.kakeibo.app

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONObject
import java.io.File

object NotificationQueue {
    private const val FILE_NAME = "notification-queue.jsonl"
    private const val LIMIT = 200
    private val lock = Any()
    private val mainHandler = Handler(Looper.getMainLooper())

    /** Set by the Capacitor plugin while the ledger screen is alive. */
    @Volatile
    var onAppended: (() -> Unit)? = null

    fun append(context: Context, item: JSONObject) {
        synchronized(lock) {
            val file = File(context.filesDir, FILE_NAME)
            file.appendText(item.toString() + "\n")
            val lines = file.readLines().filter { it.isNotBlank() }.takeLast(LIMIT)
            file.writeText(if (lines.isEmpty()) "" else lines.joinToString("\n") + "\n")
        }
        mainHandler.post { onAppended?.invoke() }
    }

    fun drain(context: Context): JSArray {
        synchronized(lock) {
            val file = File(context.filesDir, FILE_NAME)
            val items = JSArray()
            if (!file.exists()) return items
            val lines = file.readLines()
            file.delete()
            for (line in lines) {
                if (line.isBlank()) continue
                try {
                    val obj = JSONObject(line)
                    val js = JSObject()
                    js.put("packageName", obj.optString("packageName"))
                    js.put("title", obj.optString("title"))
                    js.put("text", obj.optString("text"))
                    js.put("postedAt", obj.optLong("postedAt"))
                    items.put(js)
                } catch (_: Exception) {
                    // A broken line is dropped. The queue is only a handoff into the ledger.
                }
            }
            return items
        }
    }
}
