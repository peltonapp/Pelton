package app.pelton.mobile

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * New-mail notifications. A tap opens Pelton with the data the notification
 * was posted with, which [PeltonActivity] hands to Go.
 */
object MailNotifications {
    const val MAIL_CHANNEL = "new_mail"
    const val CONNECTION_CHANNEL = "connection"
    const val CONNECTION_ID = 1
    const val EXTRA_USER_INFO = "app.pelton.mobile.USER_INFO"

    private const val GROUP = "app.pelton.mobile.NEW_MAIL"
    private const val SUMMARY_ID = 2

    // The keys Go puts in a notification's data (notify.go).
    private val DATA_KEYS = listOf("messageId", "feedEntryId", "chatRoom")

    /**
     * New mail is shown without a sound or vibration, as on the desktop: what
     * Pelton should make a noise about is its own question. The user can
     * change that per channel in the system settings.
     */
    fun createChannels(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        val mail = NotificationChannel(
            MAIL_CHANNEL,
            context.getString(R.string.channel_new_mail),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = context.getString(R.string.channel_new_mail_description)
            setSound(null, null)
            enableVibration(false)
        }
        val connection = NotificationChannel(
            CONNECTION_CHANNEL,
            context.getString(R.string.channel_connection),
            NotificationManager.IMPORTANCE_MIN,
        ).apply {
            description = context.getString(R.string.channel_connection_description)
            setShowBadge(false)
        }
        manager.createNotificationChannels(listOf(mail, connection))
    }

    /** json: {"id", "title", "body"} and the data keys a tap hands back. */
    fun post(context: Context, json: String) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val opts = JSONObject(json)
        val data = JSONObject()
        for (key in DATA_KEYS) {
            if (opts.has(key)) {
                data.put(key, opts.get(key))
            }
        }
        val id = notificationId(opts, data)
        val body = opts.optString("body")
        val notification = NotificationCompat.Builder(context, MAIL_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pelton)
            .setContentTitle(opts.optString("title"))
            .setContentText(body.substringBefore('\n'))
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_EMAIL)
            .setGroup(GROUP)
            .setAutoCancel(true)
            .setContentIntent(tapIntent(context, id, data))
            .build()
        val manager = NotificationManagerCompat.from(context)
        manager.notify(id, notification)
        postSummary(context, manager)
    }

    // Two or more new-mail notifications are bundled under a summary.
    private fun postSummary(context: Context, manager: NotificationManagerCompat) {
        val count = manager.activeNotifications.count {
            it.notification.group == GROUP && it.id != SUMMARY_ID
        }
        if (count < 2) {
            return
        }
        val summary = NotificationCompat.Builder(context, MAIL_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pelton)
            .setContentTitle(context.getString(R.string.new_mail_summary))
            .setCategory(NotificationCompat.CATEGORY_EMAIL)
            .setGroup(GROUP)
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setAutoCancel(true)
            .setContentIntent(tapIntent(context, SUMMARY_ID, JSONObject()))
            .build()
        manager.notify(SUMMARY_ID, summary)
    }

    // A message keeps its notification id, so it is never shown twice.
    private fun notificationId(opts: JSONObject, data: JSONObject): Int {
        val key = if (data.has("messageId")) "message-" + data.get("messageId") else opts.optString("id")
        val hash = key.hashCode() and 0x7fffffff
        return if (hash <= SUMMARY_ID) hash + SUMMARY_ID + 1 else hash
    }

    private fun tapIntent(context: Context, requestCode: Int, data: JSONObject): PendingIntent {
        val intent = Intent(context, PeltonActivity::class.java)
            .putExtra(EXTRA_USER_INFO, data.toString())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
