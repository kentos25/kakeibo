package dev.kakeibo.app

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject

class PaymentNotificationService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val source = sbn.packageName ?: return
        if (source != PAYPAY_PACKAGE && source != RAKUTEN_PACKAGE) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.joinToString("\n") { it.toString() }
            .orEmpty()
        val body = listOf(text, big, lines).filter { it.isNotBlank() }.distinct().joinToString("\n")
        val blob = "$title\n$body"
        if (!blob.contains("円") && !blob.contains("¥") && !blob.contains("￥")) return
        if (SENSITIVE.any { blob.contains(it) }) return

        val item = JSONObject()
            .put("packageName", source)
            .put("title", title)
            .put("text", body)
            .put("postedAt", sbn.postTime)
        NotificationQueue.append(this, item)
    }

    companion object {
        // Keep these in sync with src/parse/packages.ts.
        const val PAYPAY_PACKAGE = "jp.ne.paypay.android.app"
        const val RAKUTEN_PACKAGE = "jp.co.rakuten.kc.rakutencardapp.android"
        private val SENSITIVE = listOf("認証", "ログイン", "パスワード", "ワンタイム")
    }
}
