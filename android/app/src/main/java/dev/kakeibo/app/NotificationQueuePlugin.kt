package dev.kakeibo.app

import android.content.Intent
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "NotificationQueue")
class NotificationQueuePlugin : Plugin() {
    override fun load() {
        NotificationQueue.onAppended = {
            notifyListeners("captured", JSObject(), true)
        }
    }

    override fun handleOnDestroy() {
        NotificationQueue.onAppended = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun drain(call: PluginCall) {
        val result = JSObject()
        result.put("items", NotificationQueue.drain(context))
        call.resolve(result)
    }

    @PluginMethod
    fun isEnabled(call: PluginCall) {
        val listeners = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: ""
        val result = JSObject()
        result.put("enabled", listeners.contains(context.packageName))
        call.resolve(result)
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        call.resolve()
    }
}
