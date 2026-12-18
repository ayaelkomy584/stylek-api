package com.stylek.stylek

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        createBookingChannel()
        // The one thing Dart cannot do: send a person to this app's own
        // notification settings after Android has stopped offering the dialog.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "stylek/settings")
            .setMethodCallHandler { call, result ->
                if (call.method == "openNotificationSettings") {
                    val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(intent)
                    result.success(true)
                } else {
                    result.notImplemented()
                }
            }
    }

    /**
     * Android drops a notification silently when the push names a channel this
     * app never created, and nothing anywhere reports it. The id below is the
     * one the server must name in its push.
     */
    private fun createBookingChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            BOOKING_CHANNEL_ID,
            "الحجوزات",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "حجز جديد، تأكيد، إلغاء، وتذكير قبل الميعاد."
        }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    companion object {
        const val BOOKING_CHANNEL_ID = "stylek_notifications"
    }
}
